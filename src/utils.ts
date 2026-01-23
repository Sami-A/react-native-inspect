export function generateId(): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${Date.now()}-${randomPart}`;
}

export function safeStringify(value: unknown, maxDepth = 5, indent = 0): string {
  const seen = new WeakSet<object>();

  const sanitize = (input: unknown, depth: number): unknown => {
    if (input === null || typeof input !== 'object') {
      return input;
    }

    if (seen.has(input as object)) {
      return '[Circular]';
    }

    if (depth >= maxDepth) {
      return '[MaxDepth]';
    }

    seen.add(input as object);

    if (Array.isArray(input)) {
      return input.map((item) => sanitize(item, depth + 1));
    }

    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      output[key] = sanitize(val, depth + 1);
    }
    return output;
  };

  try {
    return JSON.stringify(sanitize(value, 0), null, indent);
  } catch {
    return JSON.stringify("[Unserializable]");
  }
}

export function truncateString(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength)}\n...[truncated]`;
}

export class CircularBuffer<T> {
  private buffer: T[] = [];
  private capacity: number;

  constructor(capacity: number) {
    this.capacity = Math.max(1, capacity);
  }

  push(item: T): void {
    if (this.buffer.length === this.capacity) {
      this.buffer.shift();
    }
    this.buffer.push(item);
  }

  getAll(): T[] {
    return [...this.buffer];
  }

  clear(): void {
    this.buffer = [];
  }
}

export class KeyedCircularBuffer<T> {
  private buffer: T[] = [];
  private indexMap = new Map<string, number>();
  private capacity: number;
  private getKey: (item: T) => string;

  constructor(capacity: number, getKey: (item: T) => string) {
    this.capacity = Math.max(1, capacity);
    this.getKey = getKey;
  }

  upsert(item: T): void {
    const key = this.getKey(item);
    const existingIndex = this.indexMap.get(key);
    if (existingIndex !== undefined) {
      this.buffer[existingIndex] = item;
      return;
    }

    if (this.buffer.length === this.capacity) {
      this.buffer.shift();
      this.rebuildIndexMap();
    }

    this.buffer.push(item);
    this.indexMap.set(key, this.buffer.length - 1);
  }

  getAll(): T[] {
    return [...this.buffer];
  }

  clear(): void {
    this.buffer = [];
    this.indexMap.clear();
  }

  private rebuildIndexMap(): void {
    this.indexMap.clear();
    this.buffer.forEach((entry, index) => {
      this.indexMap.set(this.getKey(entry), index);
    });
  }
}
