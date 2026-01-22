export function generateId(): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${Date.now()}-${randomPart}`;
}

export function safeStringify(value: unknown, maxDepth = 5): string {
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
    return JSON.stringify(sanitize(value, 0));
  } catch {
    return JSON.stringify('[Unserializable]');
  }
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
