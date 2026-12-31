// A browser page, a SIP server and the Exotel API, all fake, around the real
// SDK bundle (webrtc-client-sdk and SIP.js included).
const path = require("node:path");
const CryptoJS = require("crypto-js");
const { publicKey } = require(path.join(__dirname, "..", "..", "output", "Constants.js"));

// Page time runs 10x faster, so the SDK's 5s reconnect wait takes 0.5s.
const SPEED = 10;
const realSetTimeout = globalThis.setTimeout;
const realSetInterval = globalThis.setInterval;
const define = (name, value) =>
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });

/** Keeps the process alive until the returned function is called. */
function openPage() {
  const timer = realSetInterval(() => {}, 1000);
  return () => clearInterval(timer);
}

/** Waits in page time. */
const wait = (pageMs) => new Promise((resolve) => realSetTimeout(resolve, pageMs / SPEED));

/** Waits until check() holds, for at most 20s of page time. */
async function eventually(check) {
  for (let waited = 0; waited < 20000; waited += 100) {
    if (check()) return true;
    await wait(100);
  }
  return false;
}

// ---- page ----
const page = { errors: [], lines: [], storage: new Map(), refusesDevices: false };

async function useDevice(result) {
  if (page.refusesDevices) throw new Error("NotAllowedError");
  return result;
}

// A browser reports an error thrown by a timer or listener and carries on.
const reporting = (fn) => (...args) => {
  try { fn(...args); } catch (error) { page.errors.push(error); }
};
// SIP.js leaves long timers running; unref lets the test process end. While a
// scenario runs, openPage() keeps it alive.
define("setTimeout", (fn, ms = 0, ...args) => realSetTimeout(reporting(fn), ms / SPEED, ...args).unref());
define("setInterval", (fn, ms = 0, ...args) => realSetInterval(reporting(fn), ms / SPEED, ...args).unref());

for (const method of ["log", "info", "warn", "error", "debug", "trace"]) {
  console[method] = (...args) =>
    page.lines.push(args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg) ?? String(arg))).join(" "));
}

const element = () => ({
  style: {}, setAttribute() {}, appendChild() {}, addEventListener() {},
  play: async () => {}, pause() {}, load() {},
  sinkId: "", setSinkId: () => useDevice(),
});
const audioNode = () => ({
  connect: (next) => next, disconnect() {}, start() {}, stop() {}, gain: { value: 1 },
});
define("window", globalThis);
define("self", globalThis);
define("alert", () => {});
define("addEventListener", () => {});
define("removeEventListener", () => {});
define("location", { protocol: "https:", hostname: "crm.test" });
define("localStorage", {
  getItem: (key) => page.storage.get(key) ?? null,
  setItem: (key, value) => page.storage.set(key, String(value)),
  removeItem: (key) => page.storage.delete(key),
});
define("document", {
  readyState: "complete", createElement: element, body: element(), head: element(),
  getElementById: () => null, querySelector: () => null, addEventListener() {},
});
define("navigator", {
  userAgent: "node",
  mediaDevices: {
    enumerateDevices: async () => [], addEventListener() {},
    getUserMedia: () => useDevice({ getTracks: () => [] }),
  },
});
define("Audio", function Audio() { return element(); });
define("MediaStream", class {});
define("RTCPeerConnection", class {
  createDataChannel() {}
  async createOffer() { return {}; }
  async setLocalDescription() {}
  close() {}
});
define("XMLHttpRequest", class { open() {} send() {} setRequestHeader() {} addEventListener() {} });
define("AudioContext", class {
  createGain() { return audioNode(); }
  createBufferSource() { return audioNode(); }
  createMediaElementSource() { return audioNode(); }
  async decodeAudioData() { return {}; }
  async resume() {}
});

// ---- SIP server ----
const agents = new Map(); // SIP user -> { registrations, online, socket }

class FakeWebSocket {
  constructor() {
    this.readyState = FakeWebSocket.CONNECTING;
    this.listeners = {};
    realSetTimeout(() => {
      this.readyState = FakeWebSocket.OPEN;
      this.emit("open", {});
    }, 1);
  }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  removeEventListener(type, fn) {
    this.listeners[type] = (this.listeners[type] || []).filter((other) => other !== fn);
  }
  emit(type, event) { for (const fn of this.listeners[type] || []) reporting(fn)(event); }
  send(message) {
    if (!message.startsWith("REGISTER")) return;
    const headers = (name) =>
      message.split("\r\n").filter((line) => line.toLowerCase().startsWith(`${name}:`));
    const user = /sip:([^@]+)@/.exec(headers("from")[0])[1];
    const agent = agents.get(user) || { registrations: 0 };
    agent.online = !/expires[=:] ?0\b/i.test(message);
    agent.socket = this;
    if (agent.online) agent.registrations += 1;
    agents.set(user, agent);
    const reply = [
      "SIP/2.0 200 OK", ...headers("via"), ...headers("from"), `${headers("to")[0]};tag=srv`,
      ...headers("call-id"), ...headers("cseq"),
      ...(agent.online ? headers("contact").map((c) => (c.includes("expires=") ? c : `${c};expires=300`)) : []),
      "Content-Length: 0", "", "",
    ].join("\r\n");
    realSetTimeout(() => this.emit("message", { data: reply }), 1);
  }
  close(code = 1000) {
    if (this.readyState >= FakeWebSocket.CLOSING) return;
    this.readyState = FakeWebSocket.CLOSED;
    for (const agent of agents.values()) if (agent.socket === this) agent.online = false;
    realSetTimeout(() => this.emit("close", { code, reason: "", wasClean: code === 1000 }), 1);
  }
}
Object.assign(FakeWebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
define("WebSocket", FakeWebSocket);

// ---- Exotel API ----
const TOKEN = "Bearer tok_9f8e7d6c5b4a39281706";
const SIP_SECRET = "S1pPassw0rd!xyz";
const CUSTOMER = "+918048123456";

function encrypt(plain) {
  const iv = "0123456789abcdef0123456789abcdef";
  const { ciphertext } = CryptoJS.AES.encrypt(plain, CryptoJS.enc.Hex.parse(publicKey), {
    iv: CryptoJS.enc.Hex.parse(iv), padding: CryptoJS.pad.NoPadding, mode: CryptoJS.mode.CFB,
  });
  return iv + ciphertext.toString(CryptoJS.enc.Hex);
}
const CIPHERTEXT = encrypt(SIP_SECRET);

const ExotelCRMWebSDK = require(path.join(__dirname, "..", "..", "target", "crmBundle.js"));

let nextAgent = 9876500000;

/** One app with one agent. Every scenario gets its own. */
class Softphone {
  constructor() {
    this.user = `agent${nextAgent++}`;
    this.autoConnect = true;
    this.callbacks = [];
    this.onCall = () => {};
    this.replies = {}; // API path -> { status, body } overrides
    this.callEvents = [];
    this.registerStates = [];
    this.callResults = [];
    this.callRequests = 0;
    this.onDeviceResult = () => {};
    this.deviceResults = [];
    page.refusesDevices = false;
    page.errors.length = 0;
    page.lines.length = 0;
    page.storage.clear();
    ExotelCRMWebSDK.setDebugLogging(false);
    define("fetch", (url) => this.api(new URL(url).pathname));
  }

  async api(pathname) {
    const call = pathname.split("/").pop();
    if (call === "outbound_call") this.callRequests += 1;
    const body = {
      app: { Data: { ExotelAccountSid: "exotel1234567" } },
      app_setting: { Data: {} },
      usermapping: {
        Code: 200,
        Data: { SipId: `sip:${this.user}`, SipSecret: CIPHERTEXT, AppUserId: "u", AppID: "a", customer_id: "c" },
      },
      outbound_call: { CallSid: "c0ffee", to: CUSTOMER, token: TOKEN },
    }[call];
    const reply = { status: 200, body, ...this.replies[call] };
    return {
      ok: reply.status < 400,
      status: reply.status,
      statusText: "",
      json: async () => reply.body,
    };
  }

  async start() {
    const sdk = new ExotelCRMWebSDK(TOKEN, "u", this.autoConnect);
    this.phone = await sdk.Initialize((event, details) => {
      this.callEvents.push(event);
      this.onCall(event, details);
    }, ...this.callbacks);
  }

  switchDevice(device) {
    const result = (name) => this.onDeviceResult && (() => {
      this.deviceResults.push(name);
      this.onDeviceResult();
    });
    const change = { microphone: "ChangeAudioInputDevice", speaker: "ChangeAudioOutputDevice" }[device];
    this.phone[change]("headset", result("worked"), result("failed"));
  }

  get online() { return agents.get(this.user)?.online === true; }
  get registrations() { return agents.get(this.user)?.registrations ?? 0; }

  dropNetwork() { agents.get(this.user).socket.close(1006); }

  receiveCall() {
    const invite = [
      `INVITE sip:${this.user}@crm.test SIP/2.0`,
      `Via: SIP/2.0/WSS sip.test;branch=z9hG4bK${this.user}`,
      `From: "${CUSTOMER}" <sip:${CUSTOMER}@sip.test>;tag=customer`,
      `To: <sip:${this.user}@crm.test>`,
      `Call-ID: call-${this.user}`, "CSeq: 1 INVITE", "Max-Forwards: 70",
      `Contact: <sip:${CUSTOMER}@sip.test;transport=ws>`, "Content-Length: 0", "", "",
    ].join("\r\n");
    agents.get(this.user).socket.emit("message", { data: invite });
  }
}

const secrets = [TOKEN, TOKEN.slice(7), SIP_SECRET, CIPHERTEXT];

module.exports = { Softphone, ExotelCRMWebSDK, CUSTOMER, page, openPage, wait, eventually, secrets };
