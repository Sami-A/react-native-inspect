import { ErrorEntry } from './types';
import { generateId, safeStringify } from './utils';

type ErrorHandler = (error: Error, isFatal?: boolean) => void;

type ErrorUtilsShape = {
  setGlobalHandler?: (handler: ErrorHandler) => void;
  getGlobalHandler?: () => ErrorHandler | undefined;
};

let isInstalled = false;
let previousHandler: ErrorHandler | undefined;
let captureHandler: ((entry: ErrorEntry) => void) | null = null;

export function installErrorInterceptor(
  onCapture: (entry: ErrorEntry) => void,
): void {
  captureHandler = onCapture;

  if (isInstalled) {
    return;
  }

  const errorUtils = getErrorUtils();
  if (!errorUtils?.setGlobalHandler) {
    return;
  }

  previousHandler = errorUtils.getGlobalHandler ? errorUtils.getGlobalHandler() : undefined;

  errorUtils.setGlobalHandler((error, isFatal) => {
    const message = error?.message ?? safeStringify(error, 2);

    safeCapture({
      id: generateId(),
      timestamp: Date.now(),
      message,
      stack: error?.stack,
      isFatal: Boolean(isFatal),
    });

    if (previousHandler) {
      try {
        previousHandler(error, isFatal);
      } catch {
        // Swallow handler errors to avoid cascading crashes.
      }
    }
  });

  isInstalled = true;
}

export function uninstallErrorInterceptor(): void {
  if (!isInstalled) {
    return;
  }

  const errorUtils = getErrorUtils();
  if (errorUtils?.setGlobalHandler && previousHandler) {
    errorUtils.setGlobalHandler(previousHandler);
  }

  previousHandler = undefined;
  captureHandler = null;
  isInstalled = false;
}

function safeCapture(entry: ErrorEntry): void {
  if (!captureHandler) {
    return;
  }

  try {
    captureHandler(entry);
  } catch {
    // Ignore capture errors to avoid affecting app flow.
  }
}

function getErrorUtils(): ErrorUtilsShape | undefined {
  return (globalThis as { ErrorUtils?: ErrorUtilsShape }).ErrorUtils;
}
