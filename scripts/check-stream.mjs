// Checks stream input parsing (sweep vs. direct vs. invalid) and
// deviceIdentity() (the pairing payload's deviceName/os) — the logic that
// decides whether a paired code triggers a LAN sweep or a direct
// host:port connect, and what identity a device reports to Hatch.
//
// This does NOT import lib/index.js: that bundle's top-level code requires
// the real 'react-native' package (Flow syntax), which plain Node can't
// parse — the library is only ever meant to run inside Metro/babel, not
// under bare node. src/stream.ts now imports { Platform } from 'react-native'
// (for deviceIdentity's default arg), so we stub that import out via an
// esbuild plugin rather than letting esbuild bundle the real package — the
// stub is never dereferenced because every test call below passes an
// explicit platform object. No new dependency, no duplicated parser logic.
import assert from 'node:assert';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unlink } from 'node:fs/promises';
import * as esbuild from 'esbuild';

const outfile = join(tmpdir(), `stream-check-${Date.now()}.mjs`);

await esbuild.build({
  entryPoints: [new URL('../src/stream.ts', import.meta.url).pathname],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  plugins: [
    {
      name: 'stub-react-native',
      setup(build) {
        build.onResolve({ filter: /^react-native$/ }, () => ({
          path: 'react-native',
          namespace: 'stub-react-native',
        }));
        build.onLoad({ filter: /.*/, namespace: 'stub-react-native' }, () => ({
          contents: 'export const Platform = {};',
          loader: 'js',
        }));
      },
    },
  ],
});

try {
  const { parseStreamInput, deviceIdentity } = await import(`file://${outfile}`);

  // 6 digits -> sweep
  assert.deepEqual(parseStreamInput('123456'), { mode: 'sweep', code: '123456' });

  // host:port:code -> direct, exact parts
  assert.deepEqual(parseStreamInput('192.168.1.5:4711:123456'), {
    mode: 'direct',
    host: '192.168.1.5',
    port: 4711,
    code: '123456',
  });
  assert.deepEqual(parseStreamInput('localhost:4711:123456'), {
    mode: 'direct',
    host: 'localhost',
    port: 4711,
    code: '123456',
  });

  // garbage / wrong-length digit strings -> rejected
  assert.equal(parseStreamInput('garbage').mode, 'invalid');
  assert.equal(parseStreamInput('12345').mode, 'invalid');
  assert.equal(parseStreamInput('1234567').mode, 'invalid');

  // android, full constants -> brand + model, human release string
  assert.deepEqual(
    deviceIdentity({
      OS: 'android',
      Version: 34,
      constants: { Brand: 'Google', Model: 'Pixel 8 Pro', Release: '14' },
    }),
    { deviceName: 'Google Pixel 8 Pro', os: 'Android 14' },
  );

  // android, missing constants -> falls back to model, then to a plain
  // label, then to the API-level Version for os
  assert.deepEqual(
    deviceIdentity({ OS: 'android', Version: 30, constants: { Model: 'SM-G973F' } }),
    { deviceName: 'SM-G973F', os: 'Android 30' },
  );
  assert.deepEqual(
    deviceIdentity({ OS: 'android', Version: 30, constants: {} }),
    { deviceName: 'Android device', os: 'Android 30' },
  );

  // android emulator (Play/AOSP system images report their raw image name as
  // Model, e.g. "google sdk_gphone64_arm64" — a code name, not a device)
  assert.deepEqual(
    deviceIdentity({
      OS: 'android',
      Version: 34,
      constants: { Brand: 'google', Model: 'sdk_gphone64_arm64', Release: '14' },
    }),
    { deviceName: 'Android Emulator', os: 'Android 14' },
  );
  assert.deepEqual(
    deviceIdentity({ OS: 'android', Version: 30, constants: { Model: 'generic_x86_64' } }),
    { deviceName: 'Android Emulator', os: 'Android 30' },
  );

  // ios, phone vs pad
  assert.deepEqual(deviceIdentity({ OS: 'ios', Version: '17.4', isPad: false }), {
    deviceName: 'iPhone',
    os: 'iOS 17.4',
  });
  assert.deepEqual(deviceIdentity({ OS: 'ios', Version: '17.4', isPad: true }), {
    deviceName: 'iPad',
    os: 'iOS 17.4',
  });

  // unknown platform -> falls back to OS for both, never "undefined"
  assert.deepEqual(deviceIdentity({ OS: 'web', Version: 1 }), { deviceName: 'web', os: 'web' });

  console.log('stream: all checks passed');
} finally {
  await unlink(outfile).catch(() => undefined);
}
