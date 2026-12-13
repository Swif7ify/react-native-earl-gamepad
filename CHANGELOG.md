# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.8.0] - 2026-12-13

### Added

- Added `<GamepadProvider>` and `useGamepadContext()` for single-bridge shared gamepad state across component trees.
- Added optional `gamepadIndex?: number` prop/option on `GamepadBridge`, `useGamepad`, `GamepadProvider`, and `GamepadDebug` for targeting a specific controller slot.
- Added optional `weakStrength?: number` parameter to `vibrate(duration?, strength?, weakStrength?)` for asymmetric dual-rumble motor control.
- Exported TypeScript types (`GamepadBridgeProps`, `UseGamepadOptions`, `UseGamepadReturn`, `GamepadDebugProps`, `GamepadProviderProps`, `GamepadContextValue`, `VibrationRequest`) with JSDoc comments.
- Added dual CommonJS + ESM build output (`dist/` and `dist/esm/`), `package.json` `exports`, `"sideEffects": false` for tree-shaking, source/declaration maps, and `typecheck`/`test`/`prepublishOnly` scripts.
- Added automated unit tests (`node --test`) and GitHub Actions CI workflow (Node 22 LTS).

### Fixed

- Fixed `Vendor:`/`Product:` regex escaping inside the WebView bridge template literal so IDs containing spaces parse correctly.
- Fixed slow stick and analog trigger movements silently dropping when per-frame deltas stayed under `0.01`.
- Fixed `onAxis` not receiving `0` reset events on `gamepaddisconnected` and preserved default 4-axis keys in `useGamepad` after disconnect.
- Fixed controllers in non-zero slots (`pads[1+]`) being ignored when slot `0` is empty.
- Fixed duplicate `dpad` events firing on analog value fluctuations while `pressed` stayed unchanged.
- Fixed dynamic `axisThreshold` changes reloading the entire WebView (now updated live via `injectJavaScript`) and removed `.toFixed(2)` precision truncation.
- Fixed stale queued vibrations firing when re-enabling after `enabled={false}`, guarded WebView JS calls, hardened Android `setNativeProps` for React Native New Architecture (Fabric), and fixed RN `0.72` stick guide-line compatibility in `GamepadDebug`.

### Changed

- Batched per-frame WebView messages and excluded `timestamp` from `info` diffing to eliminate 60Hz metadata storms and redundant React re-renders.
- Stabilized `useGamepad` callbacks via refs so inline callbacks no longer invalidate `bridge` memoization, and memoized `GamepadDebug` visual subcomponents.
- Cleaned up unused styles in `GamepadDebug`, matched the `"Vibration, 1 sec"` test button duration to `1000ms`, reconciled `package.json` version with `CHANGELOG.md`, removed redundant `.npmignore`, and updated `README.md` API/troubleshooting docs.

## [0.7.6] - 2026-08-03

### Changed

- Updated documentation in `README.md` to specify compatibility with the entire **8BitDo** controller lineup (SN30 Pro, Pro 2, Ultimate, Lite, Zero 2, Micro, etc.).
- Added explicit notices in `README.md` clarifying that touchpad click and touch/gesture position coordinates may not work or be detected on all devices due to platform-specific OS and WebView Gamepad API limitations.
- Modernized devDependencies and build scripts (`react` 19, `@types/react` 19, `typescript` 5.7+, `rimraf` clean script).

## [0.7.5] - 2026-01-18

### Added

- Added CHANGELOG.md file

## [0.7.4] - 2026-01-03

### Fixed

- Fixed joystick inversion and keys stuck issue where buttons would remain in a stuck state ([#11](https://github.com/Swif7ify/react-native-earl-gamepad/pull/11), [#12](https://github.com/Swif7ify/react-native-earl-gamepad/pull/12))

## [0.6.0] - 2025-12-23

### Fixed

- Resolved joystick inversion causing keys to get stuck after controller disconnect

## [0.5.2] - 2025-12-22

### Changed

- Improved visual debugger design with enhanced UI/UX ([#10](https://github.com/Swif7ify/react-native-earl-gamepad/pull/10))
- Updated README.md with comprehensive documentation ([#9](https://github.com/Swif7ify/react-native-earl-gamepad/pull/9))

### Added

- Added version bump workflow for automated releases ([#8](https://github.com/Swif7ify/react-native-earl-gamepad/pull/8))
- Auto focus on app feature to ensure gamepad input is properly captured ([#7](https://github.com/Swif7ify/react-native-earl-gamepad/pull/7))
- Added troubleshooting documentation for `[Invariant Violation: Tried to register two views with the same name RNCWebView]` error ([#6](https://github.com/Swif7ify/react-native-earl-gamepad/pull/6))

## [0.4.0] - 2025-12-21

### Added

- Added real controller design visualization in `GamepadDebug` component ([#4](https://github.com/Swif7ify/react-native-earl-gamepad/pull/4))
- Added images folder for documentation assets ([#5](https://github.com/Swif7ify/react-native-earl-gamepad/pull/5))
- Added trigger threshold support for analog triggers ([#3](https://github.com/Swif7ify/react-native-earl-gamepad/pull/3))
- Added comprehensive gamepad metadata support: vendor/product info, vibration capability, timestamps ([#2](https://github.com/Swif7ify/react-native-earl-gamepad/pull/2))
- Added GamepadDebug visual component with:
    - Controller diagram with button highlight states
    - Per-stick plots with axis values and crosshairs
    - Touchpad click indicator
    - Vibration test buttons

### Changed

- Updated README with comprehensive API documentation, usage examples, and video demos

## [0.1.0] - 2025-12-21

### Added

- Initial release of `react-native-earl-gamepad`
- `GamepadBridge` component for hidden WebView gamepad polling
- `useGamepad` hook for stateful gamepad consumption
- `GamepadDebug` drop-in debug component
- Button, axis, d-pad, and status event support
- Deadzone handling with configurable `axisThreshold` (default: 0.15)
- Auto-clear on disconnect to prevent stuck buttons
- Support for standard gamepad mapping (PS4, generic Bluetooth controllers)
- Typed events: `ButtonEvent`, `AxisEvent`, `DpadEvent`, `StatusEvent`, `StateEvent`
- Vibration support via `vibrate()` and `stopVibration()` methods
- MIT License
