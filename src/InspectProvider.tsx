import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Share, StyleSheet, View } from 'react-native';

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
};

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
    />
  );

  return (
    <InspectContext.Provider value={contextValue}>
      <View style={styles.container} pointerEvents="box-none">
        <View style={styles.appContent}>{children}</View>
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
  // Docked as an absolute overlay, not a flex sibling: the panel's height is
  // animated on open/close/drag, and a plain flex sibling resizes appContent
  // on every animation frame, which is what read as the main app "shaking".
  panelDock: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  panelDockTop: {
    top: 0,
  },
  panelDockBottom: {
    bottom: 0,
  },
});
