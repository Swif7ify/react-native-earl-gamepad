import React, { createContext, useContext, useMemo } from "react";
import useGamepad from "./useGamepad";
import type { GamepadContextValue, GamepadProviderProps } from "./types";

const GamepadContext = createContext<GamepadContextValue | null>(null);

/**
 * Mounts a single hidden {@link GamepadBridge} and shares gamepad state,
 * metadata, and vibration controls with all descendant components via
 * {@link useGamepadContext}.
 */
export function GamepadProvider({
	children,
	enabled = true,
	axisThreshold = 0.15,
	gamepadIndex,
	onButton,
	onAxis,
	onDpad,
	onStatus,
	onInfo,
}: GamepadProviderProps) {
	const {
		pressedButtons,
		axes,
		buttonValues,
		isPressed,
		bridge,
		info,
		vibrate,
		stopVibration,
	} = useGamepad({
		enabled,
		axisThreshold,
		gamepadIndex,
		onButton,
		onAxis,
		onDpad,
		onStatus,
		onInfo,
	});

	const value = useMemo<GamepadContextValue>(
		() => ({
			pressedButtons,
			axes,
			buttonValues,
			isPressed,
			info,
			vibrate,
			stopVibration,
		}),
		[
			pressedButtons,
			axes,
			buttonValues,
			isPressed,
			info,
			vibrate,
			stopVibration,
		],
	);

	return (
		<GamepadContext.Provider value={value}>
			{bridge}
			{children}
		</GamepadContext.Provider>
	);
}

/**
 * Reads shared gamepad state from the nearest {@link GamepadProvider}.
 * Throws an error if called outside a `<GamepadProvider>`.
 */
export function useGamepadContext(): GamepadContextValue {
	const ctx = useContext(GamepadContext);
	if (!ctx) {
		throw new Error(
			"useGamepadContext must be used within a <GamepadProvider>",
		);
	}
	return ctx;
}

export default GamepadProvider;
