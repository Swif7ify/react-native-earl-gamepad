import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
} from "react";
import { Platform } from "react-native";
import WebView, { WebViewMessageEvent } from "react-native-webview";
import type { GamepadBridgeProps, GamepadMessage } from "./types";

type BatchEnvelope = {
	type: "__batch";
	messages: GamepadMessage[];
};

const clampDeadzone = (value: number): number =>
	Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.15;

const clampUnit = (value: number, fallback: number): number =>
	Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;

const clampDuration = (value: number): number =>
	Number.isFinite(value) ? Math.max(0, value) : 500;

const normalizeGamepadIndex = (value?: number): number | null =>
	typeof value === "number" && Number.isInteger(value) && value >= 0
		? value
		: null;

// Minimal HTML bridge that polls navigator.getGamepads and posts button/axis changes.
const buildBridgeHtml = (
	initialDeadzone: number,
	initialGamepadIndex: number | null,
) => `
<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#000">
<script>
(function(){
  let deadzone = ${initialDeadzone};
  let targetPadIndex = ${initialGamepadIndex === null ? "null" : initialGamepadIndex};
  const post = (payload) => {
    if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  };
  const flush = (batch) => {
    if (!batch.length) return;
    if (batch.length === 1) {
      post(batch[0]);
    } else {
      post({ type: '__batch', messages: batch });
    }
  };
  const buttonNames = ['a','b','x','y','lb','rb','lt','rt','back','start','ls','rs','dpadUp','dpadDown','dpadLeft','dpadRight','home','touchpad'];
  const axisNames = ['leftX','leftY','rightX','rightY'];
  const EMPTY_AXES = { leftX: 0, leftY: 0, rightX: 0, rightY: 0 };
  let prevButtons = [];
  let prevAxes = [];
  let prevInfoKey = '';
  let prevStateJson = '';
  let activePadIndex = null;
  let rafId = 0;

  const nameForIndex = (index) => buttonNames[index] || ('button-' + index);

  function getActiveGamepad(){
    const pads = (navigator.getGamepads && navigator.getGamepads()) || [];
    if (targetPadIndex !== null) {
      const targeted = pads[targetPadIndex];
      return targeted && targeted.connected !== false ? targeted : null;
    }
    if (activePadIndex !== null) {
      const current = pads[activePadIndex];
      if (current && current.connected !== false) return current;
    }
    if (pads[0] && pads[0].connected !== false) return pads[0];
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (pad && pad.connected !== false) return pad;
    }
    return null;
  }

  function sendState(stateObj, enqueue){
    const nextJson = JSON.stringify(stateObj);
    if (nextJson !== prevStateJson) {
      prevStateJson = nextJson;
      enqueue(stateObj);
    }
  }

  function parseVendorProduct(id){
    const str = id || '';
    const vendorMatch = /Vendor:\\s*([0-9a-fA-F]+)/i.exec(str) || /VID_([0-9a-fA-F]+)/i.exec(str);
    const productMatch = /Product:\\s*([0-9a-fA-F]+)/i.exec(str) || /PID_([0-9a-fA-F]+)/i.exec(str);
    return {
      vendor: vendorMatch ? vendorMatch[1] : null,
      product: productMatch ? productMatch[1] : null,
    };
  }

  function sendInfo(gp, enqueue){
    const connected = !!gp;
    const { vendor, product } = parseVendorProduct(gp?.id || '');
    const info = {
      type: 'info',
      connected,
      index: gp?.index ?? null,
      id: gp?.id ?? null,
      mapping: gp?.mapping ?? null,
      timestamp: gp?.timestamp ?? null,
      canVibrate: !!gp?.vibrationActuator,
      vendor,
      product,
      axes: gp?.axes?.length ?? 0,
      buttons: gp?.buttons?.length ?? 0,
    };
    const metaKey = JSON.stringify([
      connected,
      info.index,
      info.id,
      info.mapping,
      info.canVibrate,
      info.vendor,
      info.product,
      info.axes,
      info.buttons,
    ]);
    if (metaKey !== prevInfoKey) {
      prevInfoKey = metaKey;
      enqueue(info);
    }
  }

  function clearActiveInputs(enqueue){
    if (prevButtons.length) {
      prevButtons.forEach((btn, index) => {
        if (!btn) return;
        if (btn.pressed || btn.value !== 0) {
          const name = nameForIndex(index);
          enqueue({ type:'button', button:name, index, pressed:false, value:0 });
          if (btn.pressed) {
            if (index === 12) enqueue({ type:'dpad', key:'up', pressed:false });
            if (index === 13) enqueue({ type:'dpad', key:'down', pressed:false });
            if (index === 14) enqueue({ type:'dpad', key:'left', pressed:false });
            if (index === 15) enqueue({ type:'dpad', key:'right', pressed:false });
          }
        }
      });
      prevButtons = [];
    }
    if (prevAxes.length) {
      prevAxes.forEach((prevVal, index) => {
        if (prevVal && prevVal !== 0) {
          const name = axisNames[index] || ('axis-' + index);
          enqueue({ type:'axis', axis:name, index, value:0 });
        }
      });
      prevAxes = [];
    }
    sendState({ type:'state', pressed: [], values: {}, axes: { ...EMPTY_AXES } }, enqueue);
  }

  function vibrateOnce(duration, strong, weak){
    const pad = getActiveGamepad();
    if (!pad || !pad.vibrationActuator || !pad.vibrationActuator.playEffect) return;
    try {
      pad.vibrationActuator.playEffect('dual-rumble', {
        duration: duration || 500,
        strongMagnitude: strong ?? 1,
        weakMagnitude: weak ?? 1,
      }).catch(() => {});
    } catch (err) {
      // ignore
    }
  }

  function stopVibration(){
    const pad = getActiveGamepad();
    if (!pad || !pad.vibrationActuator) return;
    if (typeof pad.vibrationActuator.reset === 'function') {
      try { pad.vibrationActuator.reset(); } catch (err) {}
    }
  }

  window.__earlVibrateOnce = vibrateOnce;
  window.__earlStopVibration = stopVibration;
  window.__earlSetDeadzone = function(next){
    if (typeof next === 'number' && Number.isFinite(next)) {
      deadzone = Math.max(0, Math.min(1, next));
    }
  };
  window.__earlSetGamepadIndex = function(next){
    targetPadIndex =
      typeof next === 'number' && Number.isInteger(next) && next >= 0
        ? next
        : null;
  };

  function poll(){
    const batch = [];
    const enqueue = (msg) => batch.push(msg);
    const gp = getActiveGamepad();
    if (gp && activePadIndex !== null && gp.index !== activePadIndex) {
      clearActiveInputs(enqueue);
    }
    activePadIndex = gp ? gp.index : null;
    sendInfo(gp, enqueue);
    if (gp) {
      const pressedNow = [];
      const valueMap = {};
      const axesState = { ...EMPTY_AXES };
      // Buttons
      gp.buttons?.forEach((btn, index) => {
        const name = nameForIndex(index);
        const pressed = !!btn?.pressed;
        const value = btn?.value ?? 0;
        const prevBtn = prevButtons[index] || { pressed:false, value:0 };
        const pressedChanged = prevBtn.pressed !== pressed;
        const valueChanged =
          Math.abs(prevBtn.value - value) > 0.01 ||
          (value === 0 && prevBtn.value !== 0) ||
          (value === 1 && prevBtn.value !== 1);
        if (pressedChanged || valueChanged) {
          enqueue({ type:'button', button:name, index, pressed, value });
          // Also surface d-pad convenience events for the standard indices on press/release
          if (pressedChanged) {
            if (index === 12) enqueue({ type:'dpad', key:'up', pressed });
            if (index === 13) enqueue({ type:'dpad', key:'down', pressed });
            if (index === 14) enqueue({ type:'dpad', key:'left', pressed });
            if (index === 15) enqueue({ type:'dpad', key:'right', pressed });
          }
          prevButtons[index] = { pressed, value };
        }
        const effective = prevButtons[index] || { pressed:false, value:0 };
        if (effective.pressed) pressedNow.push(name);
        valueMap[name] = effective.value;
      });

      // Axes
      gp.axes?.forEach((raw, index) => {
        const name = axisNames[index] || ('axis-' + index);
        const value = Math.abs(raw) < deadzone ? 0 : raw;
        const prevVal = prevAxes[index] ?? 0;
        const changed =
          Math.abs(prevVal - value) > 0.01 ||
          (value === 0 && prevVal !== 0) ||
          (Math.abs(value) === 1 && prevVal !== value);
        if (changed) {
          enqueue({ type:'axis', axis:name, index, value });
          prevAxes[index] = value;
        }
        axesState[name] = prevAxes[index] ?? 0;
      });

      sendState({ type:'state', pressed: pressedNow, values: valueMap, axes: axesState }, enqueue);
    } else {
      clearActiveInputs(enqueue);
    }
    flush(batch);
    rafId = requestAnimationFrame(poll);
  }

  window.addEventListener('gamepadconnected', (event) => {
    const connectedIndex = event?.gamepad?.index;
    if (targetPadIndex !== null && connectedIndex !== undefined && connectedIndex !== targetPadIndex) {
      return;
    }
    post({ type:'status', state:'connected' });
  });
  window.addEventListener('gamepaddisconnected', (event) => {
    const disconnectedIndex = event?.gamepad?.index;
    if (targetPadIndex !== null) {
      if (disconnectedIndex !== undefined && disconnectedIndex !== targetPadIndex) {
        return;
      }
    } else if (activePadIndex !== null && disconnectedIndex !== undefined && disconnectedIndex !== activePadIndex) {
      return;
    }
    const batch = [];
    const enqueue = (msg) => batch.push(msg);
    activePadIndex = null;
    // Clear previously pressed states and active axes so consumers do not get stuck inputs.
    clearActiveInputs(enqueue);
    sendInfo(null, enqueue);
    enqueue({ type:'status', state:'disconnected' });
    flush(batch);
  });
  window.addEventListener('pagehide', () => {
    if (rafId) cancelAnimationFrame(rafId);
  });
  poll();
})();
</script>
</body></html>`;

type WebViewHandle = {
	injectJavaScript: (script: string) => void;
	setNativeProps?: (props: Record<string, unknown>) => void;
	requestFocus?: () => void;
};

export default function GamepadBridge({
	enabled = true,
	axisThreshold = 0.15,
	gamepadIndex,
	onDpad,
	onButton,
	onAxis,
	onStatus,
	onInfo,
	onState,
	vibrationRequest,
	style,
}: GamepadBridgeProps) {
	const webviewRef = useRef<WebViewHandle | null>(null);
	const setWebViewRef = useCallback((node: WebViewHandle | null) => {
		webviewRef.current = node;
	}, []);
	const isLoadedRef = useRef(false);
	const safeThreshold = clampDeadzone(axisThreshold);
	const safeGamepadIndex = normalizeGamepadIndex(gamepadIndex);
	const initialThresholdRef = useRef(safeThreshold);
	const initialGamepadIndexRef = useRef(safeGamepadIndex);
	const thresholdRef = useRef(safeThreshold);
	thresholdRef.current = safeThreshold;
	const gamepadIndexRef = useRef(safeGamepadIndex);
	gamepadIndexRef.current = safeGamepadIndex;

	const callbacksRef = useRef({
		onDpad,
		onButton,
		onAxis,
		onStatus,
		onInfo,
		onState,
	});
	callbacksRef.current = {
		onDpad,
		onButton,
		onAxis,
		onStatus,
		onInfo,
		onState,
	};

	const html = useMemo(
		() =>
			buildBridgeHtml(
				initialThresholdRef.current,
				initialGamepadIndexRef.current,
			),
		[],
	);

	const focusBridge = useCallback(() => {
		// On Android controllers, ensure the WebView is focusable so DPAD events feed navigator.getGamepads
		if (Platform.OS !== "android") return;
		const node = webviewRef.current;
		try {
			node?.setNativeProps?.({
				focusable: true,
				focusableInTouchMode: true,
			});
			node?.requestFocus?.();
		} catch {
			// Safe fallback on React Native New Architecture (Fabric) where setNativeProps may be unsupported
		}
	}, []);

	const syncDeadzone = useCallback((value: number) => {
		const node = webviewRef.current;
		if (!node) return;
		node.injectJavaScript(
			`window.__earlSetDeadzone && window.__earlSetDeadzone(${value}); true;`,
		);
	}, []);

	const syncGamepadIndex = useCallback((value: number | null) => {
		const node = webviewRef.current;
		if (!node) return;
		node.injectJavaScript(
			`window.__earlSetGamepadIndex && window.__earlSetGamepadIndex(${value === null ? "null" : value}); true;`,
		);
	}, []);

	const handleLoad = useCallback(() => {
		isLoadedRef.current = true;
		focusBridge();
		syncDeadzone(thresholdRef.current);
		syncGamepadIndex(gamepadIndexRef.current);
	}, [focusBridge, syncDeadzone, syncGamepadIndex]);

	useEffect(() => {
		if (enabled) {
			focusBridge();
		} else {
			isLoadedRef.current = false;
		}
	}, [enabled, focusBridge]);

	useEffect(() => {
		if (!enabled || !isLoadedRef.current) return;
		syncDeadzone(safeThreshold);
	}, [enabled, safeThreshold, syncDeadzone]);

	useEffect(() => {
		if (!enabled || !isLoadedRef.current) return;
		syncGamepadIndex(safeGamepadIndex);
	}, [enabled, safeGamepadIndex, syncGamepadIndex]);

	useEffect(() => {
		if (!enabled || !vibrationRequest) return;
		const node = webviewRef.current;
		if (!node) return;
		if (vibrationRequest.type === "once") {
			const duration = clampDuration(vibrationRequest.duration);
			const strong = clampUnit(vibrationRequest.strong, 1);
			const weak = clampUnit(vibrationRequest.weak, 1);
			node.injectJavaScript(
				`window.__earlVibrateOnce && window.__earlVibrateOnce(${duration}, ${strong}, ${weak}); true;`,
			);
		} else {
			node.injectJavaScript(
				`window.__earlStopVibration && window.__earlStopVibration(); true;`,
			);
		}
	}, [enabled, vibrationRequest]);

	const handleMessage = useCallback((event: WebViewMessageEvent) => {
		const dispatch = (data: GamepadMessage) => {
			if (data.type === "dpad") {
				callbacksRef.current.onDpad?.(data);
			} else if (data.type === "button") {
				callbacksRef.current.onButton?.(data);
			} else if (data.type === "axis") {
				callbacksRef.current.onAxis?.(data);
			} else if (data.type === "status") {
				callbacksRef.current.onStatus?.(data);
			} else if (data.type === "info") {
				callbacksRef.current.onInfo?.(data);
			} else if (data.type === "state") {
				callbacksRef.current.onState?.(data);
			}
		};

		try {
			const parsed: GamepadMessage | BatchEnvelope = JSON.parse(
				event.nativeEvent.data,
			);
			if (
				parsed &&
				parsed.type === "__batch" &&
				Array.isArray(parsed.messages)
			) {
				for (let i = 0; i < parsed.messages.length; i++) {
					dispatch(parsed.messages[i]);
				}
			} else if (parsed) {
				dispatch(parsed as GamepadMessage);
			}
		} catch {
			// ignore malformed messages
		}
	}, []);

	if (!enabled) return null;

	return (
		<WebView
			ref={setWebViewRef}
			source={{ html }}
			originWhitelist={["*"]}
			onMessage={handleMessage}
			javaScriptEnabled
			onLoad={handleLoad}
			onLayout={focusBridge}
			onTouchStart={focusBridge}
			accessible={false}
			importantForAccessibility="no-hide-descendants"
			scrollEnabled={false}
			bounces={false}
			showsHorizontalScrollIndicator={false}
			showsVerticalScrollIndicator={false}
			style={
				style ?? {
					width: 1,
					height: 1,
					position: "absolute",
					opacity: 0,
				}
			}
		/>
	);
}
