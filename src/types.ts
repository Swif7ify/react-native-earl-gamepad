import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

/** Directional key emitted by {@link DpadEvent}. */
export type DpadKey = "up" | "down" | "left" | "right";

/**
 * Standard gamepad button names (indices 0–17) plus fallback names (`button-N`)
 * for controllers that expose additional buttons.
 */
export type GamepadButtonName =
	| "a"
	| "b"
	| "x"
	| "y"
	| "lb"
	| "rb"
	| "lt"
	| "rt"
	| "back"
	| "start"
	| "ls"
	| "rs"
	| "dpadUp"
	| "dpadDown"
	| "dpadLeft"
	| "dpadRight"
	| "home"
	| "touchpad"
	| `button-${number}`;

/**
 * Standard analog stick axis names (indices 0–3) plus fallback names (`axis-N`)
 * for controllers with additional axes.
 */
export type StickAxisName =
	| "leftX"
	| "leftY"
	| "rightX"
	| "rightY"
	| `axis-${number}`;

/** Convenience press/release event mirrored from standard D-pad buttons (indices 12–15). */
export type DpadEvent = {
	type: "dpad";
	key: DpadKey;
	pressed: boolean;
};

/** Emitted when a button is pressed, released, or changes analog value (e.g., LT/RT triggers). */
export type ButtonEvent = {
	type: "button";
	button: GamepadButtonName;
	index: number;
	pressed: boolean;
	value: number;
};

/** Emitted when a stick axis moves beyond the configured deadzone (`axisThreshold`). */
export type AxisEvent = {
	type: "axis";
	axis: StickAxisName;
	index: number;
	value: number;
};

/** Metadata describing the currently active controller. */
export type GamepadInfo = {
	connected: boolean;
	index: number | null;
	id: string | null;
	mapping: string | null;
	timestamp: number | null;
	canVibrate: boolean;
	vendor: string | null;
	product: string | null;
	axes: number;
	buttons: number;
};

/** Emitted when controller connection status or hardware metadata changes. */
export type InfoEvent = GamepadInfo & {
	type: "info";
};

/** Full snapshot of currently pressed buttons, analog button values, and axis values. */
export type StateEvent = {
	type: "state";
	pressed: GamepadButtonName[];
	values: Partial<Record<GamepadButtonName, number>>;
	axes: Partial<Record<StickAxisName, number>>;
};

/** Emitted when a controller connects or disconnects. */
export type StatusEvent = {
	type: "status";
	state: "connected" | "disconnected";
};

/** Union of all message payloads dispatched by {@link GamepadBridge}. */
export type GamepadMessage =
	| DpadEvent
	| ButtonEvent
	| AxisEvent
	| StatusEvent
	| InfoEvent
	| StateEvent;

/** Imperative vibration command passed to {@link GamepadBridge}. */
export type VibrationRequest =
	| {
			type: "once";
			/** Vibration duration in milliseconds. */
			duration: number;
			/** Strong (low-frequency) motor magnitude in `[0, 1]`. */
			strong: number;
			/** Weak (high-frequency) motor magnitude in `[0, 1]`. */
			weak: number;
			/** Monotonically increasing nonce to trigger repeated identical requests. */
			nonce: number;
	  }
	| {
			type: "stop";
			/** Monotonically increasing nonce to trigger repeated stop requests. */
			nonce: number;
	  };

/** Props for the {@link GamepadBridge} component. */
export type GamepadBridgeProps = {
	/** Mount or unmount the hidden WebView bridge. Defaults to `true`. */
	enabled?: boolean;
	/** Deadzone threshold in `[0, 1]` applied to analog axes. Defaults to `0.15`. */
	axisThreshold?: number;
	/** Optional gamepad slot index (`0`, `1`, …). When omitted, prefers slot `0` and falls back to the first connected pad. */
	gamepadIndex?: number;
	/** Convenience callback for standard D-pad button presses/releases (indices 12–15). */
	onDpad?: (event: DpadEvent) => void;
	/** Called when any button press, release, or analog value changes. */
	onButton?: (event: ButtonEvent) => void;
	/** Called when an axis moves outside the deadzone or returns to rest. */
	onAxis?: (event: AxisEvent) => void;
	/** Called when a gamepad connects or disconnects. */
	onStatus?: (event: StatusEvent) => void;
	/** Called when controller metadata changes. */
	onInfo?: (event: InfoEvent) => void;
	/** Called with a full snapshot whenever pressed buttons, values, or axes change. */
	onState?: (event: StateEvent) => void;
	/** Optional vibration command forwarded to `Gamepad.vibrationActuator`. */
	vibrationRequest?: VibrationRequest;
	/** Optional container style override. Defaults to a hidden 1×1 transparent view. */
	style?: StyleProp<ViewStyle>;
};

/** Options accepted by the {@link useGamepad} hook. */
export type UseGamepadOptions = {
	/** Enable or disable polling. When `false`, state resets and axes zero out. Defaults to `true`. */
	enabled?: boolean;
	/** Deadzone threshold in `[0, 1]` applied to analog axes. Defaults to `0.15`. */
	axisThreshold?: number;
	/** Optional gamepad slot index (`0`, `1`, …). When omitted, prefers slot `0` and falls back to the first connected pad. */
	gamepadIndex?: number;
	/** Called when any button press, release, or analog value changes. */
	onButton?: (event: ButtonEvent) => void;
	/** Called when an axis moves outside the deadzone or returns to rest. */
	onAxis?: (event: AxisEvent) => void;
	/** Convenience callback for standard D-pad button presses/releases (indices 12–15). */
	onDpad?: (event: DpadEvent) => void;
	/** Called when a gamepad connects or disconnects. */
	onStatus?: (event: StatusEvent) => void;
	/** Called when controller metadata changes. */
	onInfo?: (event: InfoEvent) => void;
};

/** Value returned by the {@link useGamepad} hook. */
export type UseGamepadReturn = {
	/** Set of currently pressed button names. */
	pressedButtons: Set<GamepadButtonName>;
	/** Current analog axis values with deadzone applied. */
	axes: Partial<Record<StickAxisName, number>>;
	/** Latest analog values per button (e.g., `lt` and `rt` triggers). */
	buttonValues: Partial<Record<GamepadButtonName, number>>;
	/** Synchronous helper returning whether a given button is currently held. */
	isPressed: (key: GamepadButtonName) => boolean;
	/** Hidden bridge element that must be rendered once in your component tree. */
	bridge: ReactNode;
	/** Metadata for the currently active controller. */
	info: GamepadInfo;
	/** Trigger dual-rumble vibration when supported by the controller. `weakStrength` defaults to `strength`. */
	vibrate: (duration?: number, strength?: number, weakStrength?: number) => void;
	/** Cancel any in-flight vibration when supported by the controller. */
	stopVibration: () => void;
};

/** Props for the {@link GamepadDebug} visual debugger component. */
export type GamepadDebugProps = {
	/** Enable or disable gamepad polling. Defaults to `true`. */
	enabled?: boolean;
	/** Deadzone threshold in `[0, 1]` applied to analog axes. Defaults to `0.15`. */
	axisThreshold?: number;
	/** Optional gamepad slot index (`0`, `1`, …). Defaults to first connected pad. */
	gamepadIndex?: number;
};

/** Value provided by {@link GamepadProvider} and returned by {@link useGamepadContext}. */
export type GamepadContextValue = Omit<UseGamepadReturn, "bridge">;

/** Props for the {@link GamepadProvider} component. */
export type GamepadProviderProps = UseGamepadOptions & {
	children: ReactNode;
};
