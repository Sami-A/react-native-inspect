import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, GestureResponderEvent, Share, StyleSheet, View } from 'react-native';

import { installErrorInterceptor, uninstallErrorInterceptor } from './errorInterceptor';
import { installFetchInterceptor, uninstallFetchInterceptor } from './fetchInterceptor';
import { createStreamer, STREAM_FLUSH_MS } from './stream';
import {
  ErrorEntry,
  InspectConfig,
  InspectContextValue,
  InspectExport,
  LogEntry,
  LogLevel,
  NetworkEntry,
  NetworkSummaryEntry,
  StreamStatus,
} from './types';
import {
  CircularBuffer,
  KeyedCircularBuffer,
  generateId,
  safeStringify,
  truncateString,
} from './utils';
import { InspectBubble } from './ui/InspectBubble';
import { InspectorErrorBoundary } from './ui/InspectorErrorBoundary';
import { InspectPanel } from './ui/InspectPanel';
import { colors } from './ui/styles';

export type InspectProviderProps = React.PropsWithChildren<{
  enabled?: boolean;
  bubbleVisible?: boolean;
  config?: Partial<InspectConfig>;
}>;

const DEFAULT_CONFIG: InspectConfig = {
  enabled: false,
  bubbleVisible: true,
  maxNetworkEntries: 50,
  maxErrors: 50,
  maxLogs: 100,
  maxBodySize: 32 * 1024,
  panelPosition: 'bottom',
  // Three at once: a one- or two-finger touch is ordinary app input, a
  // three-finger one essentially never is, so this can stay on without
  // shadowing a real gesture.
  openGestureFingers: 3,
};

// The emulator route in: four taps on one spot, each within half a second of the
// last. Four is past ordinary double/triple-tap UI (a fast double-tap-to-like
// or triple-tap-to-zoom stops at 2-3), and pinning taps to one spot (within
// about a finger's width) rules out ordinary taps on different controls.
const OPEN_TAP_COUNT = 4;
const OPEN_TAP_WINDOW_MS = 500;
const OPEN_TAP_SLOP = 40;

const noopContext: InspectContextValue = {
  networkEntries: [],
  errors: [],
  logs: [],
  bubbleVisible: false,
  log: () => undefined,
  reportError: () => undefined,
  clearAll: () => undefined,
  exportData: () => ({
    generatedAt: Date.now(),
    networkEntries: [],
    networkSummary: [],
    errors: [],
    logs: [],
  }),
  show: () => undefined,
  hide: () => undefined,
  toggle: () => undefined,
  showBubble: () => undefined,
  hideBubble: () => undefined,
  toggleBubble: () => undefined,
  streamStatus: undefined,
  pairStream: () => undefined,
  unpairStream: () => undefined,
};

const InspectContext = createContext<InspectContextValue>(noopContext);

type InspectProviderEnabledProps = React.PropsWithChildren<{
  config: InspectConfig;
}>;

type InspectTabKey = 'logs' | 'network' | 'errors';

export function InspectProvider({ enabled, bubbleVisible, config, children }: InspectProviderProps) {
  const resolvedConfig: InspectConfig = {
    ...DEFAULT_CONFIG,
    ...config,
    enabled: enabled ?? config?.enabled ?? DEFAULT_CONFIG.enabled,
    bubbleVisible: bubbleVisible ?? config?.bubbleVisible ?? DEFAULT_CONFIG.bubbleVisible,
  };

  if (!resolvedConfig.enabled) {
    return <>{children}</>;
  }

  return <InspectProviderEnabled config={resolvedConfig}>{children}</InspectProviderEnabled>;
}

function InspectProviderEnabled({ config, children }: InspectProviderEnabledProps) {
  const networkBuffer = useKeyedCircularBuffer<NetworkEntry>(
    config.maxNetworkEntries,
    (entry) => entry.id,
  );
  const errorBuffer = useCircularBuffer<ErrorEntry>(config.maxErrors);
  const logBuffer = useCircularBuffer<LogEntry>(config.maxLogs);

  const [networkEntries, setNetworkEntries] = useState<NetworkEntry[]>([]);
  const [errors, setErrors] = useState<ErrorEntry[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isVisible, setIsVisible] = useState(false);
  const [isBubbleVisible, setIsBubbleVisible] = useState(
    config.bubbleVisible ?? DEFAULT_CONFIG.bubbleVisible,
  );
  const [panelPosition, setPanelPosition] = useState(config.panelPosition);
  // Height the app gives up to the docked panel, so the two share the screen the
  // way DevTools shares a browser window instead of the panel sitting on top of
  // the app. Only ever set at rest — see onHeightSettled in InspectPanel.
  const [panelInset, setPanelInset] = useState(0);

  const streamEnabled = Boolean(config.stream) && config.stream?.enabled !== false;
  const streamerRef = useRef<ReturnType<typeof createStreamer> | null>(null);
  if (streamEnabled && !streamerRef.current) {
    streamerRef.current = createStreamer();
  }
  const streamer = streamerRef.current;
  const [streamStatus, setStreamStatus] = useState<StreamStatus | undefined>(
    () => streamer?.status(),
  );

  useEffect(() => {
    setNetworkEntries(networkBuffer.getAll());
  }, [networkBuffer]);

  useEffect(() => {
    setErrors(errorBuffer.getAll());
  }, [errorBuffer]);

  useEffect(() => {
    setLogs(logBuffer.getAll());
  }, [logBuffer]);

  useEffect(() => {
    setPanelPosition(config.panelPosition);
  }, [config.panelPosition]);

  useEffect(() => {
    const nextBubbleVisible = config.bubbleVisible ?? DEFAULT_CONFIG.bubbleVisible;
    setIsBubbleVisible(nextBubbleVisible);
    if (!nextBubbleVisible) {
      setIsVisible(false);
    }
  }, [config.bubbleVisible]);

  const handleNetworkCapture = useCallback(
    (entry: NetworkEntry) => {
      networkBuffer.upsert(entry);
      setNetworkEntries(networkBuffer.getAll());
      streamer?.enqueue('net', entry);
    },
    [networkBuffer, streamer],
  );

  const handleErrorCapture = useCallback(
    (entry: ErrorEntry) => {
      errorBuffer.push(entry);
      setErrors(errorBuffer.getAll());
      streamer?.enqueue('error', entry);
    },
    [errorBuffer, streamer],
  );

  const log = useCallback(
    (message: string, data?: unknown, level: LogLevel = 'info') => {
      const entry: LogEntry = {
        id: generateId(),
        timestamp: Date.now(),
        level,
        message,
        data,
      };

      logBuffer.push(entry);
      setLogs(logBuffer.getAll());
      streamer?.enqueue('log', entry);
    },
    [logBuffer, streamer],
  );

  const reportError = useCallback(
    (error: unknown, context?: Record<string, unknown>) => {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'string'
            ? error
            : safeStringify(error, 2);
      const stack = error instanceof Error ? error.stack : undefined;

      const entry: ErrorEntry = {
        id: generateId(),
        timestamp: Date.now(),
        message,
        stack,
        context,
        isFatal: false,
      };

      errorBuffer.push(entry);
      setErrors(errorBuffer.getAll());
      streamer?.enqueue('error', entry);
    },
    [errorBuffer, streamer],
  );

  const pairStream = useCallback(
    (input: string) => {
      void streamer?.pair(input);
    },
    [streamer],
  );

  const unpairStream = useCallback(() => {
    streamer?.unpair();
  }, [streamer]);

  const clearNetwork = useCallback(() => {
    networkBuffer.clear();
    setNetworkEntries([]);
  }, [networkBuffer]);

  const clearErrors = useCallback(() => {
    errorBuffer.clear();
    setErrors([]);
  }, [errorBuffer]);

  const clearLogs = useCallback(() => {
    logBuffer.clear();
    setLogs([]);
  }, [logBuffer]);

  const clearAll = useCallback(() => {
    clearNetwork();
    clearErrors();
    clearLogs();
  }, [clearNetwork, clearErrors, clearLogs]);

  const clearTab = useCallback(
    (tab: InspectTabKey) => {
      if (tab === 'network') {
        clearNetwork();
        return;
      }

      if (tab === 'errors') {
        clearErrors();
        return;
      }

      clearLogs();
    },
    [clearErrors, clearLogs, clearNetwork],
  );

  const exportData = useCallback((): InspectExport => {
    return {
      generatedAt: Date.now(),
      networkEntries,
      networkSummary: buildNetworkSummary(networkEntries),
      errors,
      logs,
    };
  }, [networkEntries, errors, logs]);

  const showBubble = useCallback(() => setIsBubbleVisible(true), []);
  const hideBubble = useCallback(() => {
    setIsVisible(false);
    setIsBubbleVisible(false);
  }, []);
  const toggleBubble = useCallback(() => {
    setIsBubbleVisible((prev) => {
      const next = !prev;
      if (!next) {
        setIsVisible(false);
      }
      return next;
    });
  }, []);

  const show = useCallback(() => {
    setIsBubbleVisible(true);
    setIsVisible(true);
  }, []);
  const hide = useCallback(() => setIsVisible(false), []);
  const toggle = useCallback(() => {
    setIsBubbleVisible(true);
    setIsVisible((prev) => !prev);
  }, []);
  const togglePanelPosition = useCallback(() => {
    setPanelPosition((prev) => (prev === 'bottom' ? 'top' : 'bottom'));
  }, []);
  const handleInspectorRecover = useCallback(() => {
    setIsVisible(false);
    setPanelPosition(config.panelPosition);
  }, [config.panelPosition]);

  const shareData = useCallback(async () => {
    const message = formatSharePayload(exportData());
    if (!message) {
      return;
    }

    try {
      await Share.share({ message, title: 'React Native Inspect' });
    } catch {
      // Ignore share errors to avoid disrupting the host app.
    }
  }, [exportData]);

  const shareNetworkEntry = useCallback(async (entry: NetworkEntry) => {
    const message = formatSharePayload(entry);
    if (!message) {
      return;
    }

    try {
      await Share.share({ message, title: 'React Native Inspect - Network Entry' });
    } catch {
      // Ignore share errors to avoid disrupting the host app.
    }
  }, []);

  useEffect(() => {
    installFetchInterceptor(handleNetworkCapture, {
      maxBodySize: config.maxBodySize,
    });
    installErrorInterceptor(handleErrorCapture);

    return () => {
      uninstallFetchInterceptor();
      uninstallErrorInterceptor();
    };
  }, [handleNetworkCapture, handleErrorCapture, config.maxBodySize]);

  useEffect(() => {
    if (!streamer) return;

    return streamer.subscribe(setStreamStatus);
  }, [streamer]);

  useEffect(() => {
    if (!streamer) return;

    const interval = setInterval(() => streamer.flush(), STREAM_FLUSH_MS);
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        streamer.onForeground();
      }
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [streamer]);

  const contextValue = useMemo<InspectContextValue>(() => {
    return {
      networkEntries,
      errors,
      logs,
      bubbleVisible: isBubbleVisible,
      log,
      reportError,
      clearAll,
      exportData,
      show,
      hide,
      toggle,
      showBubble,
      hideBubble,
      toggleBubble,
      streamStatus,
      pairStream,
      unpairStream,
    };
  }, [
    networkEntries,
    errors,
    logs,
    isBubbleVisible,
    log,
    reportError,
    clearAll,
    exportData,
    show,
    hide,
    toggle,
    showBubble,
    hideBubble,
    toggleBubble,
    streamStatus,
    pairStream,
    unpairStream,
  ]);

  const totalCount = networkEntries.length + errors.length + logs.length;

  const inspectPanel = (
    <InspectPanel
      visible={isBubbleVisible && isVisible}
      position={panelPosition}
      onTogglePosition={togglePanelPosition}
      onClose={hide}
      onClearTab={clearTab}
      onRecover={handleInspectorRecover}
      onShare={shareData}
      onShareNetworkEntry={shareNetworkEntry}
      networkEntries={networkEntries}
      errors={errors}
      logs={logs}
      streamStatus={streamEnabled ? streamStatus : undefined}
      onPairStream={streamEnabled ? pairStream : undefined}
      onUnpairStream={streamEnabled ? unpairStream : undefined}
      onHeightSettled={setPanelInset}
    />
  );

  // Opening the inspector used to mean navigating to one of the few screens
  // wired to toggleBubble(), which is no help when the thing worth inspecting
  // is on some other screen. This makes the gesture global without putting
  // anything on top of the app: onStartShouldSetResponderCapture fires for
  // every touch anywhere inside, and returning false always means the responder
  // still goes to whatever the user actually touched — the app keeps every
  // gesture, this only counts fingers on the way past. toggle() rather than
  // show(), so the same gesture also closes it — otherwise the only way out
  // once opened by gesture is the panel's own Close button.
  //
  // Emulators can't do the finger gesture at all: the Android emulator tops out
  // at two pointers (Ctrl-drag) and the iOS Simulator at two (Option-drag), so
  // three fingers is unreachable with a mouse. Hence the second way in — a burst
  // of taps on one spot, which a mouse does trivially and a real user never does
  // by accident. Both routes are observed the same passive way.
  const openGestureFingers = config.openGestureFingers ?? DEFAULT_CONFIG.openGestureFingers ?? 0;
  const tapBurst = useRef({ count: 0, at: 0, x: 0, y: 0 });
  // toggle() forces the bubble on so the panel it reveals is reachable, but
  // never turns it back off — fine for the bubble's own tap, but a gesture that
  // opens with no bubble on screen (host set bubbleVisible: false) would leave
  // one floating after closing. Gesture close should restore whatever the host
  // configured, not just hide the panel.
  const toggleFromGesture = useCallback(() => {
    setIsVisible((prev) => {
      const next = !prev;
      setIsBubbleVisible(next ? true : config.bubbleVisible ?? DEFAULT_CONFIG.bubbleVisible);
      return next;
    });
  }, [config.bubbleVisible]);
  const handleOpenGesture = useCallback(
    (event: GestureResponderEvent) => {
      const touch = event.nativeEvent;
      if (openGestureFingers > 0 && touch.touches.length >= openGestureFingers) {
        tapBurst.current.count = 0;
        toggleFromGesture();
        return false;
      }

      const now = Date.now();
      const previous = tapBurst.current;
      const continues =
        now - previous.at < OPEN_TAP_WINDOW_MS
        && Math.abs(touch.pageX - previous.x) < OPEN_TAP_SLOP
        && Math.abs(touch.pageY - previous.y) < OPEN_TAP_SLOP;
      const count = continues ? previous.count + 1 : 1;
      tapBurst.current = { count, at: now, x: touch.pageX, y: touch.pageY };
      if (count >= OPEN_TAP_COUNT) {
        tapBurst.current.count = 0;
        toggleFromGesture();
      }
      return false;
    },
    [openGestureFingers, toggleFromGesture],
  );

  return (
    <InspectContext.Provider value={contextValue}>
      <View
        style={styles.container}
        pointerEvents="box-none"
        onStartShouldSetResponderCapture={handleOpenGesture}
      >
        <View
          style={[
            styles.appContent,
            panelPosition === 'top'
              ? { paddingTop: panelInset }
              : { paddingBottom: panelInset },
          ]}
        >
          {children}
        </View>
        {/* Fills the strip the app has vacated. At rest the panel covers it
            exactly; it shows only while a resize drag is shrinking the panel,
            since the inset is not given back until the finger lifts — and a
            sliver of panel-coloured background there reads as the panel, where
            a hole through to whatever is behind would read as a glitch. */}
        {panelInset > 0 ? (
          <View
            style={[
              styles.insetFiller,
              panelPosition === 'top' ? styles.panelDockTop : styles.panelDockBottom,
              { height: panelInset },
            ]}
            pointerEvents="none"
          />
        ) : null}
        <View
          style={[
            styles.panelDock,
            panelPosition === 'top' ? styles.panelDockTop : styles.panelDockBottom,
          ]}
          pointerEvents="box-none"
        >
          {inspectPanel}
        </View>
        {isBubbleVisible ? (
          <InspectorErrorBoundary onRecover={handleInspectorRecover}>
            <InspectBubble count={totalCount} onPress={toggle} hidden={isVisible} />
          </InspectorErrorBoundary>
        ) : null}
      </View>
    </InspectContext.Provider>
  );
}

export function useInspect(): InspectContextValue {
  return useContext(InspectContext);
}

function useCircularBuffer<T>(capacity: number): CircularBuffer<T> {
  const bufferRef = useRef<{ capacity: number; buffer: CircularBuffer<T> }>();

  if (!bufferRef.current || bufferRef.current.capacity !== capacity) {
    const previous = bufferRef.current?.buffer.getAll() ?? [];
    const buffer = new CircularBuffer<T>(capacity);
    previous.forEach((entry) => buffer.push(entry));
    bufferRef.current = { capacity, buffer };
  }

  return bufferRef.current.buffer;
}

function useKeyedCircularBuffer<T>(
  capacity: number,
  getKey: (item: T) => string,
): KeyedCircularBuffer<T> {
  const bufferRef = useRef<{ capacity: number; buffer: KeyedCircularBuffer<T> }>();

  if (!bufferRef.current || bufferRef.current.capacity !== capacity) {
    const previous = bufferRef.current?.buffer.getAll() ?? [];
    const buffer = new KeyedCircularBuffer<T>(capacity, getKey);
    previous.forEach((entry) => buffer.upsert(entry));
    bufferRef.current = { capacity, buffer };
  }

  return bufferRef.current.buffer;
}

function formatSharePayload(payload: unknown): string {
  const formatted = safeStringify(payload, 6, 2);
  return truncateString(formatted, 20000);
}

function buildNetworkSummary(entries: NetworkEntry[]): NetworkSummaryEntry[] {
  const summaryMap = new Map<string, NetworkSummaryEntry>();

  for (const entry of entries) {
    const key = `${entry.method}:${entry.url}`;
    const existing = summaryMap.get(key);
    if (existing) {
      existing.count += 1;
      if (entry.timestamp >= existing.lastTimestamp) {
        existing.lastTimestamp = entry.timestamp;
        existing.lastStatus = entry.status;
        existing.lastDuration = entry.duration;
        existing.lastError = entry.error;
      }
      continue;
    }

    summaryMap.set(key, {
      id: key,
      method: entry.method,
      url: entry.url,
      count: 1,
      lastStatus: entry.status,
      lastDuration: entry.duration,
      lastTimestamp: entry.timestamp,
      lastError: entry.error,
    });
  }

  return Array.from(summaryMap.values()).sort((a, b) => b.lastTimestamp - a.lastTimestamp);
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  appContent: {
    flex: 1,
  },
  // Absolutely positioned, but NOT an overlay that covers the app: appContent is
  // padded by the same height above (panelInset), so the app really does end
  // where the panel begins. The reason the panel isn't a plain flex sibling is
  // timing, not layering — its height is animated on open/close and driven frame
  // by frame during a resize drag, and a flex sibling would re-lay out every
  // screen under it on each of those frames, which is what read as the app
  // shaking. The inset lands once, at rest; only mid-gesture does the panel
  // briefly overlap.
  panelDock: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  insetFiller: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: colors.shell,
  },
  panelDockTop: {
    top: 0,
  },
  panelDockBottom: {
    bottom: 0,
  },
});
