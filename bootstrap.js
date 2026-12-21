// Mysti UNBLOCKED - proxy bootstrap
// Registers the service worker, loads Scramjet + its controller + the libcurl
// transport, and returns a ready Scramjet Controller connected to /wisp/.
"use strict";

const MYSTI_PATHS = {
	sw: "/sw.js",
	wisp: "/wisp/",
	scramjet: "/scram/scramjet.js",
	wasm: "/scram/scramjet.wasm",
	utils: "/scram/scramjet-utils.js",
	controllerApi: "/controller/controller.api.js",
	controllerInject: "/controller/controller.inject.js",
	transport: "/transport/libcurl.js",
};

function mystiLoadScript(src) {
	return new Promise((resolve, reject) => {
		const s = document.createElement("script");
		s.src = src;
		s.onload = () => resolve();
		s.onerror = () => reject(new Error("Could not load " + src));
		document.head.appendChild(s);
	});
}

async function mystiRegisterSW() {
	if (!("serviceWorker" in navigator)) {
		if (location.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(location.hostname)) {
			throw new Error("This proxy needs HTTPS: browsers only allow service workers on secure pages.");
		}
		throw new Error("This browser does not support service workers, which the proxy needs.");
	}
	const reg = await navigator.serviceWorker.register(MYSTI_PATHS.sw, {
		scope: "/",
		updateViaCache: "none",
	});
	await navigator.serviceWorker.ready;
	const sw = reg.active || reg.waiting || reg.installing;
	if (sw && sw.state !== "activated") {
		await new Promise((resolve) => {
			sw.addEventListener("statechange", function onChange() {
				if (sw.state === "activated") {
					sw.removeEventListener("statechange", onChange);
					resolve();
				}
			});
		});
	}
	return reg.active;
}

let mystiControllerPromise = null;

function mystiInitProxy() {
	if (mystiControllerPromise) return mystiControllerPromise;
	mystiControllerPromise = (async () => {
		const sw = await mystiRegisterSW();
		await mystiLoadScript(MYSTI_PATHS.scramjet);
		await mystiLoadScript(MYSTI_PATHS.controllerApi);
		await mystiLoadScript(MYSTI_PATHS.utils);
		await mystiLoadScript(MYSTI_PATHS.transport);

		const wispUrl = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + MYSTI_PATHS.wisp;
		const transport = new window.LibcurlTransport.LibcurlClient({ wisp: wispUrl });

		const { Controller, config } = window.$scramjetController;
		config.injectPath = MYSTI_PATHS.controllerInject;
		config.wasmPath = MYSTI_PATHS.wasm;
		config.scramjetPath = MYSTI_PATHS.scramjet;

		const controller = new Controller({ serviceworker: sw, transport });
		await controller.wait();
		// Browsers stop an idle service worker after ~30s, which breaks the
		// proxy's connection to this page. A small ping every 20s keeps it awake.
		setInterval(() => {
			const w = navigator.serviceWorker.controller || sw;
			if (w) w.postMessage({ mystiKeepAlive: Date.now() });
		}, 20000);
		return controller;
	})();
	mystiControllerPromise.catch(() => (mystiControllerPromise = null));
	return mystiControllerPromise;
}
