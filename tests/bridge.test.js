const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const distBridgePath = path.join(__dirname, "..", "dist", "GamepadBridge.js");

function loadBridgeScript(initialDeadzone = 0.15, initialGamepadIndex = null) {
	const src = fs.readFileSync(distBridgePath, "utf8");
	const match = src.match(
		/const buildBridgeHtml = \(initialDeadzone, initialGamepadIndex\) => `([\s\S]*?)`;/,
	);
	assert.ok(match, "Could not find buildBridgeHtml in dist/GamepadBridge.js");
	const html = new Function(
		"initialDeadzone",
		"initialGamepadIndex",
		"return `" + match[1] + "`;",
	)(initialDeadzone, initialGamepadIndex);
	const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
	assert.ok(scriptMatch, "Could not find <script> block in bridge HTML");
	return scriptMatch[1];
}

function createHarness({ deadzone = 0.15, gamepadIndex = null } = {}) {
	const bridgeScript = loadBridgeScript(deadzone, gamepadIndex);
	const rawMessages = [];
	const listeners = {};
	let rafCallback = null;
	let nextRafId = 1;
	const cancelledRafIds = [];
	let pads = [];

	const sandbox = {
		window: {
			ReactNativeWebView: {
				postMessage: (str) => rawMessages.push(JSON.parse(str)),
			},
			addEventListener: (event, fn) => {
				listeners[event] = fn;
			},
		},
		navigator: {
			getGamepads: () => pads,
		},
		requestAnimationFrame: (fn) => {
			rafCallback = fn;
			return nextRafId++;
		},
		cancelAnimationFrame: (id) => {
			cancelledRafIds.push(id);
		},
		Math,
		Number,
		JSON,
		Array,
		Object,
		RegExp,
	};
	sandbox.window.window = sandbox.window;

	vm.runInNewContext(bridgeScript, sandbox);

	const unpack = (batch) =>
		batch.flatMap((m) => (m.type === "__batch" ? m.messages : [m]));

	const bootMessages = unpack(rawMessages.splice(0));

	return {
		bootMessages,
		window: sandbox.window,
		cancelledRafIds,
		setPads(nextPads) {
			pads = nextPads;
		},
		tick() {
			rawMessages.length = 0;
			rafCallback();
			return {
				rawCount: rawMessages.length,
				messages: unpack(rawMessages),
			};
		},
		emitWindowEvent(name, event) {
			rawMessages.length = 0;
			listeners[name]?.(event);
			return {
				rawCount: rawMessages.length,
				messages: unpack(rawMessages),
			};
		},
	};
}

function makePad(overrides = {}) {
	return {
		index: 0,
		connected: true,
		id: "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
		mapping: "standard",
		timestamp: 100,
		axes: [0, 0, 0, 0],
		buttons: Array.from({ length: 18 }, () => ({
			pressed: false,
			value: 0,
		})),
		vibrationActuator: null,
		...overrides,
	};
}

describe("GamepadBridge WebView script", () => {
	it("parses Vendor/Product IDs with spaces, without spaces, and VID/PID format", () => {
		const h = createHarness();

		h.setPads([
			makePad({
				id: "DualSense (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
			}),
		]);
		let info = h.tick().messages.find((m) => m.type === "info");
		assert.equal(info.vendor, "054c");
		assert.equal(info.product, "0ce6");

		h.setPads([
			makePad({
				id: "Xbox Controller (Vendor:045e Product:02ea)",
			}),
		]);
		info = h.tick().messages.find((m) => m.type === "info");
		assert.equal(info.vendor, "045e");
		assert.equal(info.product, "02ea");

		h.setPads([
			makePad({
				id: "8BitDo Pro 2 (VID_2DC8&PID_6003)",
			}),
		]);
		info = h.tick().messages.find((m) => m.type === "info");
		assert.equal(info.vendor, "2DC8");
		assert.equal(info.product, "6003");

		h.setPads([makePad({ id: "Generic Gamepad" })]);
		info = h.tick().messages.find((m) => m.type === "info");
		assert.equal(info.vendor, null);
		assert.equal(info.product, null);
	});

	it("does not spam info messages when only timestamp changes", () => {
		const h = createHarness();
		const pad = makePad({ timestamp: 100 });
		h.setPads([pad]);

		const first = h.tick();
		assert.equal(first.rawCount, 1);
		assert.ok(first.messages.some((m) => m.type === "info"));

		pad.timestamp = 250;
		const second = h.tick();
		assert.equal(second.rawCount, 0);
		assert.equal(second.messages.length, 0);
	});

	it("falls back to first connected pad when slot 0 is null and supports gamepadIndex targeting", () => {
		const h = createHarness();
		const pad1 = makePad({ index: 1, id: "Pad 1 (Vendor: 1111 Product: 2222)" });
		const pad2 = makePad({ index: 2, id: "Pad 2 (Vendor: 3333 Product: 4444)" });
		h.setPads([null, pad1, pad2]);

		let res = h.tick();
		let info = res.messages.find((m) => m.type === "info");
		assert.equal(info.index, 1);
		assert.equal(info.vendor, "1111");

		// Switch dynamically to slot 2
		h.window.__earlSetGamepadIndex(2);
		res = h.tick();
		info = res.messages.find((m) => m.type === "info");
		assert.equal(info.index, 2);
		assert.equal(info.vendor, "3333");

		// Disconnecting unrelated slot 1 should be ignored when targeting slot 2
		const unrelatedDc = h.emitWindowEvent("gamepaddisconnected", {
			gamepad: { index: 1 },
		});
		assert.equal(unrelatedDc.rawCount, 0);

		// Targeting an empty slot disconnects cleanly
		h.window.__earlSetGamepadIndex(3);
		res = h.tick();
		info = res.messages.find((m) => m.type === "info");
		assert.equal(info.connected, false);
	});

	it("releases the previous pad's inputs before reporting the new slot's inputs", () => {
		const h = createHarness();
		const pad = makePad();
		pad.buttons[6] = { pressed: false, value: 0.4 };
		pad.buttons[15] = { pressed: true, value: 1 };
		pad.axes[3] = -0.75;
		const compact = makePad({
			index: 1,
			buttons: [{ pressed: true, value: 1 }],
			axes: [0, 0],
		});
		h.setPads([pad, compact]);
		h.tick();

		const select = (index) => {
			h.window.__earlSetGamepadIndex(index);
			return h.tick().messages.filter(
				(m) => m.type !== "info" && m.type !== "state",
			);
		};
		assert.deepEqual(select(0), []);
		assert.deepEqual(select(null), []);
		assert.deepEqual(select(1), [
			{ type: "button", button: "lt", index: 6, pressed: false, value: 0 },
			{ type: "button", button: "dpadRight", index: 15, pressed: false, value: 0 },
			{ type: "dpad", key: "right", pressed: false },
			{ type: "axis", axis: "rightY", index: 3, value: 0 },
			{ type: "button", button: "a", index: 0, pressed: true, value: 1 },
		]);
		assert.deepEqual(select(0), [
			{ type: "button", button: "a", index: 0, pressed: false, value: 0 },
			{ type: "button", button: "lt", index: 6, pressed: false, value: 0.4 },
			{ type: "button", button: "dpadRight", index: 15, pressed: true, value: 1 },
			{ type: "dpad", key: "right", pressed: true },
			{ type: "axis", axis: "rightY", index: 3, value: -0.75 },
		]);
	});

	it("emits slow stick and analog trigger movements without drift drops and suppresses sub-0.01 noise", () => {
		const h = createHarness({ deadzone: 0.15 });
		const pad = makePad();
		h.setPads([pad]);
		h.tick();

		// Initial move outside deadzone
		pad.axes[0] = 0.2;
		let res = h.tick();
		assert.equal(res.rawCount, 1);
		assert.equal(res.messages.find((m) => m.type === "axis").value, 0.2);

		// Sub-0.01 micro-movement: does not fire yet, does not spam state
		pad.axes[0] = 0.206;
		res = h.tick();
		assert.equal(res.rawCount, 0);

		// Cumulative > 0.01 slow move: MUST fire
		pad.axes[0] = 0.212;
		res = h.tick();
		assert.equal(res.rawCount, 1);
		assert.equal(res.messages.find((m) => m.type === "axis").value, 0.212);

		// Reaches exact 1.0 boundary from 0.995
		pad.axes[0] = 0.995;
		h.tick();
		pad.axes[0] = 1.0;
		res = h.tick();
		assert.equal(res.messages.find((m) => m.type === "axis").value, 1.0);

		// Slow analog trigger (LT = index 6) pull & exact release to 0
		pad.buttons[6] = { pressed: false, value: 0.006 };
		assert.equal(h.tick().rawCount, 0);
		pad.buttons[6] = { pressed: false, value: 0.012 };
		res = h.tick();
		assert.equal(res.messages.find((m) => m.type === "button").button, "lt");
		assert.equal(res.messages.find((m) => m.type === "button").value, 0.012);

		pad.buttons[6] = { pressed: false, value: 0 };
		res = h.tick();
		assert.equal(res.messages.find((m) => m.type === "button").value, 0);
	});

	it("updates deadzone dynamically via __earlSetDeadzone without reloading", () => {
		const h = createHarness({ deadzone: 0.1 });
		const pad = makePad({ axes: [0.25, 0, 0, 0] });
		h.setPads([pad]);
		let res = h.tick();
		assert.equal(res.messages.find((m) => m.type === "axis").value, 0.25);

		h.window.__earlSetDeadzone(0.3);
		res = h.tick();
		assert.equal(res.messages.find((m) => m.type === "axis").value, 0);

		// Clamps out-of-range deadzone values safely
		h.window.__earlSetDeadzone(5);
		pad.axes[0] = 0.99;
		assert.equal(h.tick().rawCount, 0);
	});

	it("emits dpad events only on press/release transitions, not analog jitter", () => {
		const h = createHarness();
		const pad = makePad();
		h.setPads([pad]);
		h.tick();

		pad.buttons[12] = { pressed: true, value: 0.7 };
		let res = h.tick();
		assert.equal(res.messages.filter((m) => m.type === "dpad").length, 1);

		pad.buttons[12] = { pressed: true, value: 0.9 };
		res = h.tick();
		assert.equal(res.messages.filter((m) => m.type === "dpad").length, 0);
		assert.equal(res.messages.filter((m) => m.type === "button").length, 1);

		pad.buttons[12] = { pressed: false, value: 0 };
		res = h.tick();
		const dpad = res.messages.find((m) => m.type === "dpad");
		assert.deepEqual(dpad, { type: "dpad", key: "up", pressed: false });
	});

	it("supports asymmetric dual-rumble vibration and stopVibration on active pad", () => {
		const calls = [];
		const h = createHarness();
		const pad = makePad({
			index: 1,
			vibrationActuator: {
				playEffect: (type, opts) => {
					calls.push({ type, opts: { ...opts } });
					return Promise.resolve();
				},
				reset: () => calls.push({ reset: true }),
			},
		});
		h.setPads([null, pad]);
		h.tick();

		h.window.__earlVibrateOnce(600, 0.9, 0.25);
		h.window.__earlStopVibration();

		assert.deepEqual(calls, [
			{
				type: "dual-rumble",
				opts: {
					duration: 600,
					strongMagnitude: 0.9,
					weakMagnitude: 0.25,
				},
			},
			{ reset: true },
		]);
	});

	it("clears buttons, dpad, and axes on gamepaddisconnected and cancels rAF on pagehide", () => {
		const h = createHarness();
		const pad = makePad();
		pad.buttons[0] = { pressed: true, value: 1 };
		pad.buttons[14] = { pressed: true, value: 1 };
		pad.axes[0] = 0.85;
		pad.axes[3] = -0.75;
		h.setPads([pad]);
		h.tick();

		h.setPads([null]);
		const dc = h.emitWindowEvent("gamepaddisconnected", {
			gamepad: { index: 0 },
		});
		assert.equal(dc.rawCount, 1);
		assert.ok(
			dc.messages.some(
				(m) => m.type === "button" && m.button === "a" && m.pressed === false,
			),
		);
		assert.ok(
			dc.messages.some(
				(m) => m.type === "dpad" && m.key === "left" && m.pressed === false,
			),
		);
		assert.ok(
			dc.messages.some(
				(m) => m.type === "axis" && m.axis === "leftX" && m.value === 0,
			),
		);
		assert.ok(
			dc.messages.some(
				(m) => m.type === "axis" && m.axis === "rightY" && m.value === 0,
			),
		);
		assert.ok(
			dc.messages.some(
				(m) => m.type === "status" && m.state === "disconnected",
			),
		);
		const state = dc.messages.find((m) => m.type === "state");
		assert.deepEqual(state.axes, {
			leftX: 0,
			leftY: 0,
			rightX: 0,
			rightY: 0,
		});

		h.emitWindowEvent("pagehide");
		assert.ok(h.cancelledRafIds.length > 0);
	});
});
