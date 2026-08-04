# React Native Inspect — In‑App Debug Overlay for React Native (APK/IPA)

A lightweight in‑app debug overlay for React Native signed APK/IPA builds. It captures network requests, errors, and app logs, and exposes them through an on‑device inspector UI.

## Installation (npm / Yarn) — `@live-inspect/react-native-inspect`

```bash
npm install @live-inspect/react-native-inspect
# or
yarn add @live-inspect/react-native-inspect
```

## Usage

```tsx
import { InspectProvider, useInspect } from "@live-inspect/react-native-inspect";

export default function App() {
  return (
    <InspectProvider enabled={!__DEV__} bubbleVisible={true /* optional */}>
      <YourApp />
    </InspectProvider>
  );
}
```

```tsx
const { log, reportError, toggleBubble } = useInspect();
log("Checkout started", { cartId: "123" });
reportError(new Error("Payment failed"), { screen: "Checkout" });
// Optional: let users show/hide the bubble.
toggleBubble();
```

### Screenshots

<div style="display:flex; gap:12px; background:transparent; padding:12px; border-radius:12px;">
  <img src="https://unpkg.com/@live-inspect/react-native-inspect@latest/assets/01.png" alt="Inspector bubble closed" width="200" style="border-radius:10px; box-shadow:0 1px 3px rgba(0,0,0,0.25), 0 0 0 1px rgba(255,255,255,0.08);" />
  <img src="https://unpkg.com/@live-inspect/react-native-inspect@latest/assets/02.png" alt="Inspector open" width="200" style="border-radius:10px; box-shadow:0 1px 3px rgba(0,0,0,0.25), 0 0 0 1px rgba(255,255,255,0.08);" />
  <img src="https://unpkg.com/@live-inspect/react-native-inspect@latest/assets/03.png" alt="Inspector resized large" width="200" style="border-radius:10px; box-shadow:0 1px 3px rgba(0,0,0,0.25), 0 0 0 1px rgba(255,255,255,0.08);" />
</div>

### InspectProvider options

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | Enables the inspector (UI + interceptors). |
| `bubbleVisible` | `boolean` | `true` | Shows/hides the floating bubble (panel is also forced closed when hidden). |
| `config` | `Partial<InspectConfig>` | — | Advanced config (buffers, panel position, etc.). |

### Opening the inspector from anywhere

Wiring a button to `toggleBubble()`/`toggle()` only opens the inspector from the screens that have that button. `InspectProvider` also watches for a global gesture, on by default, so any screen can open (or close) it without adding navigation or extra buttons:

- **Three fingers touching the screen at once.** The most reliable trigger on a real device — ordinary taps use one or two fingers, so this practically never fires by accident.
- **Four taps in the same spot within half a second of each other**, as a fallback for the iOS Simulator and Android Emulator, which cap out at two simulated pointers (Option-drag / Ctrl-drag) and can't send a three-finger touch at all.

Both routes toggle the same state, so the same gesture also closes the inspector. Set `config.openGestureFingers` to change the finger count, or `0` to disable the gesture entirely:

```tsx
<InspectProvider enabled={!__DEV__} config={{ openGestureFingers: 0 /* disable */ }}>
```

The gesture is observed passively (it never captures the touch), so the host app still receives every tap and gesture as normal.

### useInspect() values & functions

| Name | Type | Description |
| --- | --- | --- |
| `bubbleVisible` | `boolean` | Current bubble visibility state. |
| `log` | `(message, data?, level?) => void` | Adds a log entry (`level`: `info`/`warn`/`error`). |
| `reportError` | `(error, context?) => void` | Adds an error entry. |
| `showBubble` | `() => void` | Shows the bubble. |
| `hideBubble` | `() => void` | Hides the bubble (and closes the panel). |
| `toggleBubble` | `() => void` | Toggles bubble visibility (closing panel when turning off). |

## Notes

- If `enabled` is `false`, the inspector UI and interceptors are not installed.
- Bubble visibility defaults to `true` and can be set via `InspectProvider` `bubbleVisible`.
- Storage tab is optional and only shows data if AsyncStorage is available.
- Large payloads are truncated in the UI to avoid perf issues.

## Example (Expo)

See `example/` for a minimal Expo app wired to this library.
