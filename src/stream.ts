import { Platform } from 'react-native';
import { getOriginalFetch } from './fetchInterceptor';
import { ErrorEntry, LogEntry, NetworkEntry, StreamStatus } from './types';
import { CircularBuffer } from './utils';

const PORT = 4711;
const FLUSH_MS = 250;
// Queue capacity doubles as the per-flush batch cap: CircularBuffer already
// bounds memory (drops oldest on overflow), and since a flush always sends
// the whole snapshot, capping the buffer size caps the batch size too.
const QUEUE_CAPACITY = 300;
const PROBE_TIMEOUT_MS = 300;
const SWEEP_BUDGET_MS = 1000;
const SWEEP_CONCURRENCY = 64;
const RECONNECT_BACKOFF_MS = 3000;
const HEARTBEAT_MS = 5000;

type QueueItem = { kind: 'net' | 'log' | 'error'; entry: NetworkEntry | LogEntry | ErrorEntry };

export type ParsedStreamInput =
  | { mode: 'sweep'; code: string }
  | { mode: 'direct'; host: string; port: number; code: string }
  | { mode: 'invalid' };

const SWEEP_CODE_RE = /^\d{6}$/;
const DIRECT_RE = /^([a-zA-Z0-9.-]+):(\d{1,5}):(\d{6})$/;

// The one input field: 6 digits means "sweep the LAN for me", anything of the
// form host:port:code means "skip the sweep, go straight there".
export function parseStreamInput(raw: string): ParsedStreamInput {
  const input = raw.trim();
  if (SWEEP_CODE_RE.test(input)) {
    return { mode: 'sweep', code: input };
  }
  const match = input.match(DIRECT_RE);
  if (match) {
    return { mode: 'direct', host: match[1], port: Number(match[2]), code: match[3] };
  }
  return { mode: 'invalid' };
}

const UNREACHABLE_MESSAGE = "can't reach your Mac on this network — paste the code from Hatch instead";

// `platform` defaults to the real Platform but is injectable so this stays a
// pure function callers (and tests) can exercise without touching react-native.
// Constants are read defensively (`as` + optional access) since RN's shape
// differs per OS and isn't guaranteed to be fully populated on every device.
// An emulator/AVD reports its raw system-image name as Build.MODEL (e.g.
// "sdk_gphone64_arm64"), not a device name — a real phone's MODEL is already
// what a human calls it ("Pixel 8 Pro"). No dependency-free way to tell the
// two apart except pattern-matching the handful of image name families AOSP
// and Play emulators actually ship.
const EMULATOR_MODEL_RE = /^(sdk_gphone|sdk|generic|emulator|goldfish|ranchu)/i;

export function deviceIdentity(platform: typeof Platform = Platform): { deviceName: string; os: string } {
  if (platform.OS === 'android') {
    const constants = platform.constants as { Brand?: string; Model?: string; Release?: string } | undefined;
    const brand = constants?.Brand;
    const model = constants?.Model;
    const deviceName =
      model && EMULATOR_MODEL_RE.test(model) ? 'Android Emulator'
      : brand && model ? `${brand} ${model}`
      : model || 'Android device';
    const os = constants?.Release ? `Android ${constants.Release}` : `Android ${platform.Version}`;
    return { deviceName, os };
  }
  if (platform.OS === 'ios') {
    // ponytail: RN exposes no real device name without a native dep (e.g.
    // react-native-device-info) — "iPhone"/"iPad" is the best we can do.
    const deviceName = platform.isPad ? 'iPad' : 'iPhone';
    return { deviceName, os: `iOS ${platform.Version}` };
  }
  return { deviceName: platform.OS, os: platform.OS };
}

// ponytail: RN gives no way to read the device's own IP without a native dep,
// so this can't be a real subnet sweep. It covers the emulator/simulator
// loopback hosts plus 192.168.0/1.x (the overwhelming majority of home
// Wi-Fi). Any other subnet (corp Wi-Fi, 10.x, other 192.168.x.0 ranges) needs
// the pasted host:port:code — that's exactly why the paste path exists.
function candidateHosts(): string[] {
  const hosts = ['10.0.2.2', 'localhost', '127.0.0.1'];
  for (const base of ['192.168.0.', '192.168.1.']) {
    for (let i = 1; i <= 254; i++) {
      hosts.push(`${base}${i}`);
    }
  }
  return hosts;
}

async function probePing(host: string, port: number, signal: AbortSignal): Promise<string | null> {
  try {
    const res = await getOriginalFetch()(`http://${host}:${port}/ping`, { signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { hatch?: boolean; name?: string };
    return json?.hatch ? (json.name ?? host) : null;
  } catch {
    return null;
  }
}

async function sweepForHatch(): Promise<{ host: string; name: string } | null> {
  const hosts = candidateHosts();
  const parentController = new AbortController();
  let found: { host: string; name: string } | null = null;
  let cursor = 0;

  async function worker() {
    while (cursor < hosts.length && !found && !parentController.signal.aborted) {
      const host = hosts[cursor++];
      const probeController = new AbortController();
      const timer = setTimeout(() => probeController.abort(), PROBE_TIMEOUT_MS);
      const name = await probePing(host, PORT, probeController.signal);
      clearTimeout(timer);
      if (name && !found) {
        found = { host, name };
        parentController.abort();
      }
    }
  }

  const workers = Array.from({ length: Math.min(SWEEP_CONCURRENCY, hosts.length) }, worker);
  await Promise.race([
    Promise.all(workers),
    new Promise<void>((resolve) => setTimeout(resolve, SWEEP_BUDGET_MS)),
  ]);
  parentController.abort();
  return found;
}

export function createStreamer() {
  let token: string | null = null;
  let hostPort: { host: string; port: number } | null = null;
  let lastCode: string | null = null;
  let status: StreamStatus = { state: 'idle' };
  let reconnecting = false;
  let backoffUntil = 0;
  const queue = new CircularBuffer<QueueItem>(QUEUE_CAPACITY);
  const listeners = new Set<(status: StreamStatus) => void>();

  function setStatus(next: StreamStatus): void {
    status = next;
    listeners.forEach((listener) => listener(next));
  }

  function subscribe(listener: (status: StreamStatus) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function enqueue(kind: QueueItem['kind'], entry: QueueItem['entry']): void {
    queue.push({ kind, entry });
  }

  async function pairAt(host: string, port: number, code: string, name?: string): Promise<void> {
    try {
      const { deviceName, os } = deviceIdentity();
      const res = await getOriginalFetch()(`http://${host}:${port}/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          deviceName,
          os,
          appVersion: '',
          libVersion: '0.0.2',
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { token?: string; name?: string; error?: string }
        | null;
      if (!res.ok || !json?.token) {
        setStatus({ state: 'error', message: json?.error ?? 'pairing failed' });
        return;
      }
      token = json.token;
      hostPort = { host, port };
      // Hatch's own hostname (from /pair) beats the sweep's guess, which
      // beats the bare host:port fallback for a direct paste.
      setStatus({ state: 'paired', name: json.name ?? name ?? `${host}:${port}` });
    } catch {
      setStatus({ state: 'error', message: 'pairing failed' });
    }
  }

  async function pair(input: string): Promise<void> {
    const parsed = parseStreamInput(input);
    if (parsed.mode === 'invalid') {
      setStatus({ state: 'error', message: "that doesn't look like a code" });
      return;
    }

    lastCode = parsed.code;

    if (parsed.mode === 'direct') {
      setStatus({ state: 'searching' });
      await pairAt(parsed.host, parsed.port, parsed.code);
      return;
    }

    setStatus({ state: 'searching' });
    const found = await sweepForHatch();
    if (!found) {
      setStatus({ state: 'error', message: UNREACHABLE_MESSAGE });
      return;
    }
    await pairAt(found.host, PORT, parsed.code, found.name);
  }

  function unpair(): void {
    // Tell Hatch rather than letting its 30s liveness timeout notice. A paired
    // Hatch deliberately shows no pairing code, so a silent local hangup leaves
    // the desktop stuck on a dead device with nothing to reconnect with.
    // Fire-and-forget — the local teardown below happens either way.
    if (token && hostPort) {
      void getOriginalFetch()(`http://${hostPort.host}:${hostPort.port}/unpair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      }).catch(() => {});
    }
    token = null;
    hostPort = null;
    lastCode = null;
    backoffUntil = 0;
    setStatus({ state: 'idle' });
  }

  async function reconnect(): Promise<void> {
    if (reconnecting || !token) return;
    reconnecting = true;
    backoffUntil = Date.now() + RECONNECT_BACKOFF_MS;
    try {
      if (hostPort) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
        const name = await probePing(hostPort.host, hostPort.port, controller.signal);
        clearTimeout(timer);
        if (name) {
          return; // transient blip, same host:port still answers
        }
      }
      const found = await sweepForHatch();
      if (found) {
        hostPort = { host: found.host, port: PORT };
        setStatus({ state: 'paired', name: found.name });
      } else {
        setStatus({ state: 'error', message: UNREACHABLE_MESSAGE });
      }
    } finally {
      reconnecting = false;
    }
  }

  let flushing = false;
  let lastHeartbeatAt = 0;
  async function flush(): Promise<void> {
    if (flushing || !token || !hostPort) return;
    if (Date.now() < backoffUntil) return;
    const items = queue.getAll();
    // Empty queue: Hatch drops the session after 30s of silence, so send a
    // keepalive (empty batch) at most once per HEARTBEAT_MS instead of every
    // flush tick — that'd be 4 req/s of pure noise.
    if (items.length === 0) {
      if (Date.now() - lastHeartbeatAt < HEARTBEAT_MS) return;
      lastHeartbeatAt = Date.now();
    } else {
      queue.clear();
    }

    flushing = true;
    try {
      const res = await getOriginalFetch()(`http://${hostPort.host}:${hostPort.port}/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, batch: items }),
      });
      if (res.status === 401) {
        token = null;
        setStatus({ state: 'unpaired' });
        return;
      }
      if (!res.ok) {
        throw new Error(`ingest failed: ${res.status}`);
      }
      if (status.state !== 'paired') {
        setStatus({ state: 'paired', name: `${hostPort.host}:${hostPort.port}` });
      }
    } catch {
      // Fire-and-forget: a dropped batch is lost (it's still visible in the
      // local buffers), we just kick off a reconnect for next time.
      void reconnect();
    } finally {
      flushing = false;
    }
  }

  function onForeground(): void {
    if (token && hostPort) {
      void reconnect();
    }
  }

  return { pair, enqueue, status: () => status, subscribe, unpair, onForeground, flush };
}

export type Streamer = ReturnType<typeof createStreamer>;

export const STREAM_FLUSH_MS = FLUSH_MS;
