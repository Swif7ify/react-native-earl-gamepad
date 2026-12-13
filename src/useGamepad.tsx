import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import GamepadBridge from "./GamepadBridge";
import type {
	AxisEvent,
	ButtonEvent,
	DpadEvent,
	GamepadButtonName,
	GamepadInfo,
	StickAxisName,
	InfoEvent,
	StateEvent,
	StatusEvent,
} from "./types";

type Options = {
	enabled?: boolean;
	axisThreshold?: number;
	onButton?: (event: ButtonEvent) => void;
	onAxis?: (event: AxisEvent) => void;
	onDpad?: (event: DpadEvent) => void; // backward compat convenience
	onStatus?: (event: StatusEvent) => void;
	onInfo?: (event: InfoEvent) => void;
};

type Return = {
	pressedButtons: Set<GamepadButtonName>;
	axes: Partial<Record<StickAxisName, number>>;
	buttonValues: Partial<Record<GamepadButtonName, number>>;
	isPressed: (key: GamepadButtonName) => boolean;
	bridge: React.ReactNode;
	info: GamepadInfo;
	vibrate: (duration?: number, strength?: number) => void;
	stopVibration: () => void;
};

const DEFAULT_AXES: Partial<Record<StickAxisName, number>> = {
	leftX: 0,
	leftY: 0,
	rightX: 0,
	rightY: 0,
};

function setsEqual<T>(a: Set<T>, b: Set<T>): boolean {
	if (a.size !== b.size) return false;
	for (const item of a) {
		if (!b.has(item)) return false;
	}
	return true;
}

function recordsEqual<K extends string>(
	a: Partial<Record<K, number>>,
	b: Partial<Record<K, number>>,
): boolean {
	const aKeys = Object.keys(a) as K[];
	const bKeys = Object.keys(b) as K[];
	if (aKeys.length !== bKeys.length) return false;
	for (let i = 0; i < aKeys.length; i++) {
		const key = aKeys[i];
		if (a[key] !== b[key]) return false;
	}
	return true;
}

export default function useGamepad({
	enabled = true,
	axisThreshold = 0.15,
	onButton,
	onAxis,
	onDpad,
	onStatus,
	onInfo,
}: Options = {}): Return {
	const [pressedButtons, setPressedButtons] = useState<
		Set<GamepadButtonName>
	>(() => new Set());
	const [buttonValues, setButtonValues] = useState<
		Partial<Record<GamepadButtonName, number>>
	>({});
	const [axes, setAxes] = useState<Partial<Record<StickAxisName, number>>>(
		() => ({ ...DEFAULT_AXES }),
	);
	const [info, setInfo] = useState<GamepadInfo>({
		connected: false,
		index: null,
		id: null,
		mapping: null,
		timestamp: null,
		canVibrate: false,
		vendor: null,
		product: null,
		axes: 0,
		buttons: 0,
	});
	const [vibrationRequest, setVibrationRequest] = useState<
		| {
				type: "once";
				duration: number;
				strong: number;
				weak: number;
				nonce: number;
		  }
		| { type: "stop"; nonce: number }
		| null
	>(null);

	const pressedRef = useRef<Set<GamepadButtonName>>(new Set());
	const committedPressedRef = useRef<Set<GamepadButtonName>>(pressedButtons);
	const committedValuesRef =
		useRef<Partial<Record<GamepadButtonName, number>>>(buttonValues);
	const committedAxesRef =
		useRef<Partial<Record<StickAxisName, number>>>(axes);
	const vibrationNonce = useRef(0);
	const enabledRef = useRef(enabled);
	enabledRef.current = enabled;

	const callbacksRef = useRef({
		onButton,
		onAxis,
		onDpad,
		onStatus,
		onInfo,
	});
	callbacksRef.current = {
		onButton,
		onAxis,
		onDpad,
		onStatus,
		onInfo,
	};

	const resetState = useCallback(() => {
		const cleared = new Set<GamepadButtonName>();
		pressedRef.current = cleared;
		if (committedPressedRef.current.size > 0) {
			committedPressedRef.current = cleared;
			setPressedButtons(cleared);
		}
		const emptyValues: Partial<Record<GamepadButtonName, number>> = {};
		if (!recordsEqual(committedValuesRef.current, emptyValues)) {
			committedValuesRef.current = emptyValues;
			setButtonValues(emptyValues);
		}
		const resetAxes: Partial<Record<StickAxisName, number>> = {
			...DEFAULT_AXES,
		};
		if (!recordsEqual(committedAxesRef.current, resetAxes)) {
			committedAxesRef.current = resetAxes;
			setAxes(resetAxes);
		}
	}, []);

	const handleButton = useCallback((event: ButtonEvent) => {
		// Keep pressedRef synchronously up to date so isPressed() inside onButton reflects the latest event
		const next = new Set(pressedRef.current);
		if (event.pressed) {
			next.add(event.button);
		} else {
			next.delete(event.button);
		}
		pressedRef.current = next;
		callbacksRef.current.onButton?.(event);
	}, []);

	const handleAxis = useCallback((event: AxisEvent) => {
		callbacksRef.current.onAxis?.(event);
	}, []);

	const handleDpad = useCallback((event: DpadEvent) => {
		callbacksRef.current.onDpad?.(event);
	}, []);

	const handleInfo = useCallback(
		(event: InfoEvent) => {
			if (!event.connected) {
				resetState();
			}
			setInfo(event);
			callbacksRef.current.onInfo?.(event);
		},
		[resetState],
	);

	const handleState = useCallback((event: StateEvent) => {
		const nextPressed = new Set(event.pressed);
		pressedRef.current = nextPressed;
		if (!setsEqual(committedPressedRef.current, nextPressed)) {
			committedPressedRef.current = nextPressed;
			setPressedButtons(nextPressed);
		}

		const nextValues = event.values ?? {};
		if (!recordsEqual(committedValuesRef.current, nextValues)) {
			committedValuesRef.current = nextValues;
			setButtonValues(nextValues);
		}

		const nextAxes: Partial<Record<StickAxisName, number>> = {
			...DEFAULT_AXES,
			...(event.axes ?? {}),
		};
		if (!recordsEqual(committedAxesRef.current, nextAxes)) {
			committedAxesRef.current = nextAxes;
			setAxes(nextAxes);
		}
	}, []);

	const handleStatus = useCallback(
		(event: StatusEvent) => {
			if (event.state === "disconnected") {
				resetState();
				setInfo((prev) =>
					prev.connected ? { ...prev, connected: false } : prev,
				);
			}
			callbacksRef.current.onStatus?.(event);
		},
		[resetState],
	);

	const vibrate = useCallback((duration = 800, strength = 1) => {
		if (!enabledRef.current) return;
		vibrationNonce.current += 1;
		const safeDuration = Number.isFinite(duration)
			? Math.max(0, duration)
			: 800;
		const safeStrength = Number.isFinite(strength)
			? Math.max(0, Math.min(strength, 1))
			: 1;
		setVibrationRequest({
			type: "once",
			duration: safeDuration,
			strong: safeStrength,
			weak: safeStrength,
			nonce: vibrationNonce.current,
		});
	}, []);

	const stopVibration = useCallback(() => {
		if (!enabledRef.current) return;
		vibrationNonce.current += 1;
		setVibrationRequest({ type: "stop", nonce: vibrationNonce.current });
	}, []);

	useEffect(() => {
		if (!enabled) {
			resetState();
			setVibrationRequest(null);
			setInfo((prev) =>
				prev.connected ? { ...prev, connected: false } : prev,
			);
		}
	}, [enabled, resetState]);

	const bridge = useMemo(
		() => (
			<GamepadBridge
				enabled={enabled}
				axisThreshold={axisThreshold}
				onDpad={handleDpad}
				onButton={handleButton}
				onAxis={handleAxis}
				onStatus={handleStatus}
				onInfo={handleInfo}
				onState={handleState}
				vibrationRequest={vibrationRequest ?? undefined}
			/>
		),
		[
			enabled,
			axisThreshold,
			handleAxis,
			handleButton,
			handleDpad,
			handleInfo,
			handleStatus,
			handleState,
			vibrationRequest,
		],
	);

	const isPressed = useCallback(
		(key: GamepadButtonName) => pressedRef.current.has(key),
		[],
	);

	return {
		pressedButtons,
		axes,
		buttonValues,
		isPressed,
		bridge,
		info,
		vibrate,
		stopVibration,
	};
}
