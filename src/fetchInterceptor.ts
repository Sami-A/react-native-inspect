import { NetworkEntry } from './types';
import { generateId, safeStringify } from './utils';

const DEFAULT_MAX_BODY_SIZE = 32 * 1024;

type FetchInterceptorOptions = {
  maxBodySize?: number;
};

let isInstalled = false;
let originalFetch: typeof fetch | null = null;
let captureHandler: ((entry: NetworkEntry) => void) | null = null;
let currentOptions: Required<FetchInterceptorOptions> = {
  maxBodySize: DEFAULT_MAX_BODY_SIZE,
};

export function installFetchInterceptor(
  onCapture: (entry: NetworkEntry) => void,
  options?: FetchInterceptorOptions,
): void {
  captureHandler = onCapture;
  currentOptions = {
    ...currentOptions,
    ...options,
  };

  if (isInstalled) {
    return;
  }

  if (typeof globalThis.fetch !== 'function') {
    return;
  }

  originalFetch = globalThis.fetch;
  isInstalled = true;

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const startedAt = Date.now();
    const id = generateId();
    const method = resolveMethod(input, init);
    const url = resolveUrl(input);
    const requestHeaders = resolveRequestHeaders(input, init);
    const requestBodyPromise = readRequestBody(input, init, currentOptions.maxBodySize);
    const pendingEntry: NetworkEntry = {
      id,
      timestamp: startedAt,
      method,
      url,
      pending: true,
      duration: 0,
      requestHeaders,
    };

    safeCapture(pendingEntry);

    try {
      const response = await originalFetch!(input as RequestInfo, init);
      const duration = Date.now() - startedAt;
      const responseHeaders = headersToObject(response.headers);
      const responseBody = await readResponseBody(response, currentOptions.maxBodySize);
      const requestBody = await requestBodyPromise;

      safeCapture({
        ...pendingEntry,
        pending: false,
        status: response.status,
        duration,
        requestHeaders,
        requestBody,
        responseHeaders,
        responseBody,
      });

      return response;
    } catch (error) {
      const duration = Date.now() - startedAt;
      const requestBody = await requestBodyPromise;
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'string'
            ? error
            : safeStringify(error, 2);

      safeCapture({
        ...pendingEntry,
        pending: false,
        duration,
        requestHeaders,
        requestBody,
        error: message,
      });

      throw error;
    }
  };
}

// Used by stream.ts so its /ping, /pair, /ingest calls bypass this very
// interceptor — otherwise each flush would generate a NetworkEntry, which
// gets enqueued, which triggers another flush: an infinite feedback loop.
export function getOriginalFetch(): typeof fetch {
  return originalFetch ?? globalThis.fetch;
}

export function uninstallFetchInterceptor(): void {
  if (!isInstalled) {
    return;
  }

  if (originalFetch) {
    globalThis.fetch = originalFetch;
  }

  originalFetch = null;
  captureHandler = null;
  isInstalled = false;
}

function safeCapture(entry: NetworkEntry): void {
  if (!captureHandler) {
    return;
  }

  try {
    captureHandler(entry);
  } catch {
    // Ignore capture errors to avoid affecting app flow.
  }
}

function resolveMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) {
    return init.method;
  }

  if (isRequest(input)) {
    return input.method || 'GET';
  }

  return 'GET';
}

function resolveUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }

  if (typeof URL !== 'undefined' && input instanceof URL) {
    return input.toString();
  }

  if (isRequest(input)) {
    return input.url;
  }

  return String(input);
}

function resolveRequestHeaders(
  input: RequestInfo | URL,
  init?: RequestInit,
): Record<string, string> | undefined {
  if (init?.headers) {
    return headersToObject(init.headers);
  }

  if (isRequest(input)) {
    return headersToObject(input.headers);
  }

  return undefined;
}

function readRequestBody(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  maxBodySize: number,
): Promise<string | undefined> {
  if (init && 'body' in init && init.body != null) {
    const body = truncateBody(bodyToString(init.body), maxBodySize);
    return Promise.resolve(body);
  }

  if (isRequest(input)) {
    try {
      const cloned = input.clone();
      return cloned
        .text()
        .then((text) => truncateBody(text, maxBodySize))
        .catch(() => undefined);
    } catch {
      return Promise.resolve(undefined);
    }
  }

  return Promise.resolve(undefined);
}

async function readResponseBody(
  response: Response,
  maxBodySize: number,
): Promise<string | undefined> {
  try {
    const text = await response.clone().text();
    return truncateBody(text, maxBodySize);
  } catch {
    return undefined;
  }
}

function truncateBody(body: string | undefined, maxBodySize: number): string | undefined {
  if (!body) {
    return body;
  }

  if (body.length <= maxBodySize) {
    return body;
  }

  return `${body.slice(0, maxBodySize)}...[truncated]`;
}

function bodyToString(body: BodyInit): string | undefined {
  if (typeof body === 'string') {
    return body;
  }

  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
    return body.toString();
  }

  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    return serializeFormData(body);
  }

  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    return serializeBlob(body);
  }

  if (typeof ArrayBuffer !== 'undefined' && body instanceof ArrayBuffer) {
    return safeStringify(
      { __inspectType: 'ArrayBuffer', byteLength: body.byteLength },
      2,
    );
  }

  if (ArrayBuffer.isView(body)) {
    return safeStringify(
      {
        __inspectType: 'ArrayBufferView',
        byteLength: body.byteLength,
        byteOffset: body.byteOffset,
      },
      2,
    );
  }

  if (typeof body === 'object') {
    return safeStringify(body, 2);
  }

  return undefined;
}

function serializeFormData(formData: FormData): string {
  const entries: Array<{ key: string; value: unknown }> = [];
  const maxEntries = 24;

  try {
    const entriesFn = (formData as { entries?: () => Iterable<[string, unknown]> }).entries;
    if (typeof entriesFn === 'function') {
      for (const [key, value] of entriesFn.call(formData)) {
        entries.push({ key, value: formatFormValue(value) });
        if (entries.length >= maxEntries) {
          break;
        }
      }
    } else if (
      Array.isArray((formData as unknown as { _parts?: Array<[string, unknown]> })._parts)
    ) {
      for (const [key, value] of (
        formData as unknown as { _parts: Array<[string, unknown]> }
      )._parts) {
        entries.push({ key, value: formatFormValue(value) });
        if (entries.length >= maxEntries) {
          break;
        }
      }
    }
  } catch {
    // Best-effort only.
  }

  const truncated = entries.length >= maxEntries;
  return safeStringify({ __inspectType: 'FormData', entries, truncated }, 3);
}

function serializeBlob(blob: Blob): string {
  return safeStringify(
    { __inspectType: 'Blob', size: blob.size, type: blob.type || 'unknown' },
    2,
  );
}

function formatFormValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value;
  }

  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return { __inspectType: 'Blob', size: value.size, type: value.type || 'unknown' };
  }

  if (value && typeof value === 'object') {
    const maybeFile = value as { uri?: string; name?: string; type?: string; size?: number };
    if (maybeFile.uri || maybeFile.name || maybeFile.type) {
      return {
        uri: maybeFile.uri,
        name: maybeFile.name,
        type: maybeFile.type,
        size: maybeFile.size,
      };
    }
  }

  return value;
}

function headersToObject(headers: HeadersInit): Record<string, string> | undefined {
  try {
    const result: Record<string, string> = {};

    if (typeof Headers !== 'undefined' && headers instanceof Headers) {
      headers.forEach((value: string, key: string) => {
        result[key] = value;
      });
      return result;
    }

    if (Array.isArray(headers)) {
      for (const [key, value] of headers) {
        result[key] = String(value);
      }
      return result;
    }

    for (const [key, value] of Object.entries(headers as Record<string, string>)) {
      result[key] = String(value);
    }

    return result;
  } catch {
    return undefined;
  }
}

function isRequest(input: RequestInfo | URL): input is Request {
  return typeof Request !== 'undefined' && input instanceof Request;
}
