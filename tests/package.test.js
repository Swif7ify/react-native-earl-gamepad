const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const rootDir = path.join(__dirname, "..");

function requireWithMocks(targetPath) {
	const originalLoad = Module._load;
	Module._load = function (request, parent, isMain) {
		if (request === "react-native") {
			return {
				Platform: { OS: "ios" },
				StyleSheet: { create: (s) => s },
				ScrollView: () => null,
				Text: () => null,
				Pressable: () => null,
				ActivityIndicator: () => null,
				View: () => null,
				useWindowDimensions: () => ({ width: 800, height: 600 }),
			};
		}
		if (request === "react-native-webview") {
			return { __esModule: true, default: () => null };
		}
		return originalLoad.call(this, request, parent, isMain);
	};
	try {
		delete require.cache[require.resolve(targetPath)];
		return require(targetPath);
	} finally {
		Module._load = originalLoad;
	}
}

describe("Package build & exports integrity", () => {
	it("exposes valid main, module, react-native, types, exports, and sideEffects in package.json", () => {
		const pkg = JSON.parse(
			fs.readFileSync(path.join(rootDir, "package.json"), "utf8"),
		);

		assert.equal(pkg.sideEffects, false);
		for (const relPath of [
			pkg.main,
			pkg.module,
			pkg["react-native"],
			pkg.types,
			pkg.exports["."].types,
			pkg.exports["."].import,
			pkg.exports["."].require,
		]) {
			assert.ok(
				fs.existsSync(path.join(rootDir, relPath)),
				`Expected built file to exist: ${relPath}`,
			);
		}
	});

	it("exports all expected runtime APIs from CJS dist/index.js", () => {
		const mod = requireWithMocks(path.join(rootDir, "dist", "index.js"));
		assert.equal(typeof mod.GamepadBridge, "function");
		assert.equal(typeof mod.GamepadDebug, "function");
		assert.equal(typeof mod.useGamepad, "function");
		assert.equal(typeof mod.GamepadProvider, "function");
		assert.equal(typeof mod.useGamepadContext, "function");
	});

	it("exports all expected runtime APIs from ESM dist/esm/index.js", () => {
		const esmIndex = fs.readFileSync(
			path.join(rootDir, "dist", "esm", "index.js"),
			"utf8",
		);
		assert.match(esmIndex, /export \{ default as GamepadBridge \}/);
		assert.match(esmIndex, /export \{ default as GamepadDebug \}/);
		assert.match(esmIndex, /export \{ default as useGamepad \}/);
		assert.match(
			esmIndex,
			/export \{ GamepadProvider, useGamepadContext \}/,
		);
		assert.match(esmIndex, /export \* from '\.\/types'/);
	});

	it("emits all expected TypeScript declarations in dist/types.d.ts", () => {
		const dts = fs.readFileSync(
			path.join(rootDir, "dist", "types.d.ts"),
			"utf8",
		);
		for (const typeName of [
			"DpadKey",
			"GamepadButtonName",
			"StickAxisName",
			"DpadEvent",
			"ButtonEvent",
			"AxisEvent",
			"GamepadInfo",
			"InfoEvent",
			"StateEvent",
			"StatusEvent",
			"GamepadMessage",
			"VibrationRequest",
			"GamepadBridgeProps",
			"UseGamepadOptions",
			"UseGamepadReturn",
			"GamepadDebugProps",
			"GamepadContextValue",
			"GamepadProviderProps",
		]) {
			assert.match(
				dts,
				new RegExp(`export type ${typeName}\\b`),
				`Missing exported type ${typeName} in dist/types.d.ts`,
			);
		}
	});
});
