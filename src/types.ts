export type LogLevel = 'info' | 'warn' | 'error';

export interface NetworkEntry {
  id: string;
  timestamp: number;
  method: string;
  url: string;
  pending?: boolean;
  status?: number;
  duration: number;
  requestHeaders?: Record<string, string>;
  requestBody?: string;
  responseHeaders?: Record<string, string>;
  responseBody?: string;
  error?: string;
}

export interface ErrorEntry {
  id: string;
  timestamp: number;
  message: string;
  stack?: string;
  context?: Record<string, unknown>;
  isFatal: boolean;
}

export interface LogEntry {
  id: string;
  timestamp: number;
  level: LogLevel;
  message: string;
  data?: unknown;
}

export interface NetworkSummaryEntry {
  id: string;
  method: string;
  url: string;
  count: number;
  lastStatus?: number;
  lastDuration: number;
  lastTimestamp: number;
  lastError?: string;
}

export interface InspectStreamConfig {
  enabled?: boolean;
}

export interface InspectConfig {
  enabled: boolean;
  bubbleVisible: boolean;
  maxNetworkEntries: number;
  maxErrors: number;
  maxLogs: number;
  maxBodySize: number;
  panelPosition: 'top' | 'bottom';
  stream?: InspectStreamConfig;
  // How many fingers must land at once to open the inspector from anywhere in
  // the host app. 0 disables it. Safe to leave on: the provider observes the
  // touch without ever capturing it, so the app still gets every gesture.
  openGestureFingers?: number;
}

export interface InspectExport {
  generatedAt: number;
  networkEntries: NetworkEntry[];
  networkSummary: NetworkSummaryEntry[];
  errors: ErrorEntry[];
  logs: LogEntry[];
}

export type StreamStatus =
  | { state: 'idle' }
  | { state: 'searching' }
  // `paused` means Hatch is paired and healthy but its inspector isn't showing
  // the Live tab, so uploads are held on the device. A flag on 'paired' rather
  // than a state of its own: it isn't a different connection, and every
  // `state === 'paired'` check in the UI stays correct.
  | { state: 'paired'; name: string; paused?: boolean }
  | { state: 'unpaired' }
  | { state: 'error'; message: string };

export interface InspectContextValue {
  networkEntries: NetworkEntry[];
  errors: ErrorEntry[];
  logs: LogEntry[];
  bubbleVisible: boolean;
  log: (message: string, data?: unknown, level?: LogLevel) => void;
  reportError: (error: unknown, context?: Record<string, unknown>) => void;
  clearAll: () => void;
  exportData: () => InspectExport;
  show: () => void;
  hide: () => void;
  toggle: () => void;
  showBubble: () => void;
  hideBubble: () => void;
  toggleBubble: () => void;
  streamStatus?: StreamStatus;
  pairStream: (input: string) => void;
  unpairStream: () => void;
}
