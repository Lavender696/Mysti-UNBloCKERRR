// Mysti UNBLOCKED - server
// Serves the front-end, the official Scramjet / controller / transport files
// from node_modules, a tiny service worker, and the Wisp websocket backend.
import http from "node:http";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import express from "express";
import { server as wisp, logging } from "@mercuryworkshop/wisp-js/server";

const root = dirname(fileURLToPath(import.meta.url));
const mod = (p) => join(root, "node_modules", "@mercuryworkshop", p);

// Wisp: the backend that opens the real TCP connections for the browser.
// Private/loopback addresses stay blocked (wisp-js default) so the proxy
// cannot be used to reach your own server's internal network.
logging.set_level(logging.ERROR);
Object.assign(wisp.options, {
	allow_udp_streams: false,
	dns_result_order: "ipv4first",
});

const app = express();
app.disable("x-powered-by");

const js = { "Content-Type": "application/javascript; charset=utf-8" };
const files = {
	"/scram/scramjet.js": [mod("scramjet/dist/scramjet.js"), js],
	"/scram/scramjet.wasm": [mod("scramjet/dist/scramjet.wasm"), { "Content-Type": "application/wasm" }],
	"/scram/scramjet-utils.js": [mod("scramjet-utils/dist/scramjet-utils.js"), js],
	"/controller/controller.api.js": [mod("scramjet-controller/dist/controller.api.js"), js],
	"/controller/controller.inject.js": [mod("scramjet-controller/dist/controller.inject.js"), js],
	"/controller/controller.sw.js": [mod("scramjet-controller/dist/controller.sw.js"), js],
	"/transport/libcurl.js": [mod("libcurl-transport/dist/index.js"), js],
};
for (const [route, [file, headers]] of Object.entries(files)) {
	app.get(route, (req, res) => res.set(headers).sendFile(file));
}

// The service worker that hands proxied requests to Scramjet.
app.get("/sw.js", (req, res) => {
	res.set({ ...js, "Service-Worker-Allowed": "/", "Cache-Control": "no-cache" });
	res.send(`importScripts("/controller/controller.sw.js");
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// Chrome stops idle service workers after ~30s and the restarted worker has
// forgotten the page's connection. When a proxied request arrives before the
// page has reconnected, ask every open page to reconnect and wait briefly.
const PREFIX = "/~/sj/";
async function waitForController(e) {
	for (const c of await self.clients.matchAll()) c.postMessage({ $controller$swrevive: {} });
	for (let i = 0; i < 100; i++) {
		if ($scramjetController.shouldRoute(e)) return $scramjetController.route(e);
		await new Promise((r) => setTimeout(r, 50));
	}
	return new Response("Mysti UNBLOCKED lost its connection. Press Home and try again.", { status: 503 });
}

self.addEventListener("fetch", (e) => {
	if ($scramjetController.shouldRoute(e)) e.respondWith($scramjetController.route(e));
	else if (new URL(e.request.url).pathname.startsWith(PREFIX)) e.respondWith(waitForController(e));
});
`);
});

app.use(express.static(join(root, "public"), { extensions: ["html"] }));
app.use((req, res) => { if (process.env.DEBUG) console.log("404", req.url); res.status(404).sendFile(join(root, "public", "404.html")); });

const server = http.createServer(app);
server.on("upgrade", (req, socket, head) => {
	if (req.url.startsWith("/wisp/")) wisp.routeRequest(req, socket, head);
	else socket.end();
});

const port = parseInt(process.env.PORT || "8080", 10);
server.listen(port, "0.0.0.0", () => {
	console.log(`Mysti UNBLOCKED is running on http://localhost:${port}`);
});

for (const sig of ["SIGINT", "SIGTERM"]) {
	process.on(sig, () => {
		server.close();
		process.exit(0);
	});
}
