# React Native Inspect

A lightweight in-app debug overlay for signed APK/IPA builds. It captures network requests, errors, and app logs, and exposes them through an on-device inspector UI.

## Installation

```bash
npm install react-native-inspect
# or
yarn add react-native-inspect
```

## Usage

```tsx
import { InspectProvider, useInspect } from "react-native-inspect";

export default function App() {
  return (
    <InspectProvider enabled={!__DEV__}>
      <YourApp />
    </InspectProvider>
  );
}
```

```tsx
const { log, reportError } = useInspect();
log("Checkout started", { cartId: "123" });
reportError(new Error("Payment failed"), { screen: "Checkout" });
```

## Notes
- If `enabled` is `false`, the inspector UI and interceptors are not installed.
- Storage tab is optional and only shows data if AsyncStorage is available.
- Large payloads are truncated in the UI to avoid perf issues.

## Build (Library)

```bash
yarn build
```

## Obfuscation (Optional)

```bash
yarn build
yarn obfuscate
```

## Example (Expo)
See `example/` for a minimal Expo app wired to this library.
