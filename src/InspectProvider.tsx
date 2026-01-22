import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { installErrorInterceptor, uninstallErrorInterceptor } from './errorInterceptor';
import { installFetchInterceptor, uninstallFetchInterceptor } from './fetchInterceptor';
import {
  ErrorEntry,
  InspectConfig,
  InspectContextValue,
  InspectExport,
  LogEntry,
  LogLevel,
  NetworkEntry,
  NetworkSummaryEntry,
} from './types';
import { CircularBuffer, generateId, safeStringify } from './utils';
import { InspectBubble } from './ui/InspectBubble';
import { InspectPanel } from './ui/InspectPanel';

export type InspectProviderProps = React.PropsWithChildren<{
  enabled?: boolean;
  config?: Partial<InspectConfig>;
}>;

const DEFAULT_CONFIG: InspectConfig = {
  enabled: false,
  maxNetworkEntries: 50,
  maxErrors: 50,
  maxLogs: 100,
  maxBodySize: 32 * 1024,
};

const noopContext: InspectContextValue = {
  networkEntries: [],
  errors: [],
  logs: [],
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
};

const InspectContext = createContext<InspectContextValue>(noopContext);

type InspectProviderEnabledProps = React.PropsWithChildren<{
  config: InspectConfig;
}>;

export function InspectProvider({ enabled, config, children }: InspectProviderProps) {
  const resolvedConfig: InspectConfig = {
    ...DEFAULT_CONFIG,
    ...config,
    enabled: enabled ?? config?.enabled ?? DEFAULT_CONFIG.enabled,
  };

  if (!resolvedConfig.enabled) {
    return <>{children}</>;
  }

  return <InspectProviderEnabled config={resolvedConfig}>{children}</InspectProviderEnabled>;
}

function InspectProviderEnabled({ config, children }: InspectProviderEnabledProps) {
  const networkBuffer = useMemo(
    () => new CircularBuffer<NetworkEntry>(config.maxNetworkEntries),
    [config.maxNetworkEntries],
  );
  const errorBuffer = useMemo(
    () => new CircularBuffer<ErrorEntry>(config.maxErrors),
    [config.maxErrors],
  );
  const logBuffer = useMemo(
    () => new CircularBuffer<LogEntry>(config.maxLogs),
    [config.maxLogs],
  );

  const [networkEntries, setNetworkEntries] = useState<NetworkEntry[]>([]);
  const [errors, setErrors] = useState<ErrorEntry[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    setNetworkEntries(networkBuffer.getAll());
  }, [networkBuffer]);

  useEffect(() => {
    setErrors(errorBuffer.getAll());
  }, [errorBuffer]);

  useEffect(() => {
    setLogs(logBuffer.getAll());
  }, [logBuffer]);

  const handleNetworkCapture = useCallback(
    (entry: NetworkEntry) => {
      networkBuffer.push(entry);
      setNetworkEntries(networkBuffer.getAll());
    },
    [networkBuffer],
  );

  const handleErrorCapture = useCallback(
    (entry: ErrorEntry) => {
      errorBuffer.push(entry);
      setErrors(errorBuffer.getAll());
    },
    [errorBuffer],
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
    },
    [logBuffer],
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
    },
    [errorBuffer],
  );

  const clearAll = useCallback(() => {
    networkBuffer.clear();
    errorBuffer.clear();
    logBuffer.clear();
    setNetworkEntries([]);
    setErrors([]);
    setLogs([]);
  }, [networkBuffer, errorBuffer, logBuffer]);

  const exportData = useCallback((): InspectExport => {
    return {
      generatedAt: Date.now(),
      networkEntries,
      networkSummary: buildNetworkSummary(networkEntries),
      errors,
      logs,
    };
  }, [networkEntries, errors, logs]);

  const show = useCallback(() => setIsVisible(true), []);
  const hide = useCallback(() => setIsVisible(false), []);
  const toggle = useCallback(() => setIsVisible((prev) => !prev), []);

  const shareData = useCallback(async () => {
    const message = safeStringify(exportData(), 6);
    if (!message) {
      return;
    }

    try {
      await Share.share({ message, title: 'React Native Inspect' });
    } catch {
      // Ignore share errors to avoid disrupting the host app.
    }
  }, [exportData]);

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

  const contextValue = useMemo<InspectContextValue>(() => {
    return {
      networkEntries,
      errors,
      logs,
      log,
      reportError,
      clearAll,
      exportData,
      show,
      hide,
      toggle,
    };
  }, [
    networkEntries,
    errors,
    logs,
    log,
    reportError,
    clearAll,
    exportData,
    show,
    hide,
    toggle,
  ]);

  const totalCount = networkEntries.length + errors.length + logs.length;

  return (
    <InspectContext.Provider value={contextValue}>
      <View style={styles.container} pointerEvents="box-none">
        {children}
        {!isVisible ? <InspectBubble count={totalCount} onPress={toggle} /> : null}
        <InspectPanel
          visible={isVisible}
          onClose={hide}
          onClear={clearAll}
          onShare={shareData}
          networkEntries={networkEntries}
          errors={errors}
          logs={logs}
        />
      </View>
    </InspectContext.Provider>
  );
}

export function useInspect(): InspectContextValue {
  return useContext(InspectContext);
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
});
