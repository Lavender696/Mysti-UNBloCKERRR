// Mysti UNBLOCKED - page logic
"use strict";

const $ = (id) => document.getElementById(id);
const homeEl = $("home");
const footerEl = $("footer");
const browserEl = $("browser");
const frameEl = $("frame");
const homeForm = $("home-form");
const homeInput = $("home-input");
const tbForm = $("tb-form");
const tbInput = $("tb-input");
const statusEl = $("status");
const engineEl = $("engine");
const loadingEl = $("loading");

const ENGINE_KEY = "mysti-engine2";
const savedEngine = localStorage.getItem(ENGINE_KEY);
if (savedEngine) engineEl.value = savedEngine;
engineEl.addEventListener("change", () => localStorage.setItem(ENGINE_KEY, engineEl.value));

// Turn what the user typed into a URL: a full URL, a bare domain, or a search.
function toUrl(input) {
	const text = input.trim();
	if (!text) return null;
	try {
		const u = new URL(text);
		if (u.protocol === "http:" || u.protocol === "https:") return u.href;
	} catch {}
	if (!/\s/.test(text)) {
		try {
			const u = new URL("https://" + text);
			if (u.hostname.includes(".") || u.hostname === "localhost") return u.href;
		} catch {}
	}
	return engineEl.value.replace("%s", encodeURIComponent(text));
}

let frame = null;

async function getFrame() {
	if (frame) return frame;
	const controller = await mystiInitProxy();
	const U = window.$scramjetUtils;
	const plugins = [
		new U.UrlWatcherPlugin((url) => {
			if (document.activeElement !== tbInput) tbInput.value = url;
		}),
		// Links that try to open a new tab come back into the Mysti shell.
		new U.CatchEscapedLinksPlugin((url) => new URL("/?go=" + encodeURIComponent(url.href), location.origin)),
	];
	try {
		plugins.unshift(new U.HttpCachePlugin());
	} catch {}
	frame = controller.createFrame(frameEl, { plugins });
	return frame;
}

function showBrowser() {
	homeEl.hidden = true;
	footerEl.hidden = true;
	browserEl.hidden = false;
	document.title = "Mysti UNBLOCKED";
}

function showHome() {
	browserEl.hidden = true;
	homeEl.hidden = false;
	footerEl.hidden = false;
	frameEl.removeAttribute("src");
	if (history.state && history.state.mysti) history.replaceState(null, "", "/");
	homeInput.value = "";
	homeInput.focus();
}

async function go(input) {
	const url = toUrl(input);
	if (!url) return;
	statusEl.textContent = "Connecting…";
	statusEl.classList.remove("error");
	try {
		const f = await getFrame();
		showBrowser();
		tbInput.value = url;
		loadingEl.classList.add("on");
		f.go(url);
		statusEl.textContent = "";
	} catch (err) {
		console.error(err);
		showHome();
		homeInput.value = input;
		statusEl.classList.add("error");
		statusEl.textContent = "The proxy could not start: " + (err && err.message ? err.message : err) + " Reload the page and try again.";
	}
}

frameEl.addEventListener("load", () => loadingEl.classList.remove("on"));

homeForm.addEventListener("submit", (e) => {
	e.preventDefault();
	go(homeInput.value);
});
tbForm.addEventListener("submit", (e) => {
	e.preventDefault();
	tbInput.blur();
	go(tbInput.value);
});
tbInput.addEventListener("focus", () => tbInput.select());

document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));

$("btn-home").addEventListener("click", showHome);
$("btn-back").addEventListener("click", () => frame && frame.back());
$("btn-forward").addEventListener("click", () => frame && frame.forward());
$("btn-reload").addEventListener("click", () => {
	if (!frame) return;
	loadingEl.classList.add("on");
	frame.reload();
});
$("btn-full").addEventListener("click", () => {
	if (document.fullscreenElement) document.exitFullscreen();
	else browserEl.requestFullscreen && browserEl.requestFullscreen();
});

// /?go=<url> opens a site straight away (used by links that escaped the frame).
const startUrl = new URLSearchParams(location.search).get("go");
if (startUrl) {
	history.replaceState(null, "", "/");
	homeInput.value = startUrl;
	go(startUrl);
} else {
	// Warm up the service worker in the background so the first Go is fast.
	mystiInitProxy().catch(() => {});
}
