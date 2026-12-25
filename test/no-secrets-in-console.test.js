// Fails if Initialize, session callbacks or call placement write a secret,
// token, ciphertext or a digit run longer than 6 to the console.
// Runs against the tsc output: `npm test` builds first.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const CryptoJS = require("crypto-js");

// ---- webrtc-client-sdk stub (the real package is browser-only ESM) ----
const stub = { client: null, consoleLogging: true, stored: [] };

class ExotelWebClient {
  constructor() {
    stub.client = this;
    this.callFromNumber = "+919876543210";
  }
  static setEnableConsoleLogging(enable) {
    stub.consoleLogging = enable;
  }
  initWebrtc(sipInfo, registerCb, callCb, sessionCb) {
    this.sipInfo = sipInfo;
    this.registerCb = registerCb;
    this.callCb = callCb;
    this.sessionCb = sessionCb;
    // What webrtc-client-sdk 3.0.17 does at ExWebClient.js:337.
    LogManager.onLog("log", "ExWebClient: initWebrtc: Exotel Client Initialised with " + JSON.stringify(sipInfo), []);
    // What webrtc-core-sdk 3.0.17 does at sipjsphone.js:733.
    LogManager.onLog("log", "sipjsphone: sipRegister: Starting registration with config:", [[{
      authorizationUsername: sipInfo.authUser,
      authorizationPassword: sipInfo.secret,
    }]]);
    return true;
  }
  enableAutoRetry() {}
  disableAutoRetry() {}
  DoRegister() {}
  UnRegister() {}
  getCall() {
    return { callDetails: () => ({ remoteId: "+919876543210" }) };
  }
}

const LogManager = {
  onLog(level, msg, args = []) {
    stub.stored.push(`[${level}] ${msg} ${args.map((a) => JSON.stringify(a)).join(" ")}`);
  },
};

const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request.startsWith("@exotel-npm-dev/webrtc-client-sdk")) return request;
  return resolve.call(this, request, ...rest);
};
require.cache["@exotel-npm-dev/webrtc-client-sdk"] = {
  id: "webrtc-client-sdk", loaded: true, exports: { ExotelWebClient },
};
require.cache["@exotel-npm-dev/webrtc-client-sdk/src/api/LogManager"] = {
  id: "LogManager", loaded: true, exports: { __esModule: true, default: LogManager },
};

const output = path.join(__dirname, "..", "output");
const ExotelCRMWebSDK = require(path.join(output, "ExotelCRMWebSDK.js")).default;
const { publicKey } = require(path.join(output, "Constants.js"));

// ---- fixtures ----
const ACCESS_TOKEN = "Bearer tok_9f8e7d6c5b4a39281706";
const SIP_SECRET = "S1pPassw0rd!xyz";
const SIP_USER = "agent0987654321";
const DIALED = "+918048123456";

function encryptSecret(plain) {
  const iv = "0123456789abcdef0123456789abcdef";
  const enc = CryptoJS.AES.encrypt(plain, CryptoJS.enc.Hex.parse(publicKey), {
    iv: CryptoJS.enc.Hex.parse(iv),
    padding: CryptoJS.pad.NoPadding,
    mode: CryptoJS.mode.CFB,
  });
  return iv + enc.ciphertext.toString(CryptoJS.enc.Hex);
}
const CIPHERTEXT = encryptSecret(SIP_SECRET);

function jsonResponse(body, status = 200) {
  return {
    ok: status < 400,
    status,
    statusText: status < 400 ? "OK" : "Server Error",
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function fakeFetch(outboundStatus = 200) {
  return async (url) => {
    if (url.includes("/v2/integrations/app_setting")) return jsonResponse({ Data: {} });
    if (url.includes("/v2/integrations/app")) return jsonResponse({ Data: { ExotelAccountSid: "exotel1234567" } });
    if (url.includes("/v2/integrations/usermapping")) {
      return jsonResponse({
        Code: 200,
        Data: {
          AppID: "app_5551234567",
          AppUserId: "user_5551234567",
          SipSecret: CIPHERTEXT,
          SipId: `sip:${SIP_USER}`,
          ExotelUserName: "Agent 9988776655",
          customer_id: "cust_1234567890",
        },
      });
    }
    if (url.includes("/outbound_call")) {
      return jsonResponse({ CallSid: "c0ffee", to: DIALED, from: "08047112233", token: ACCESS_TOKEN }, outboundStatus);
    }
    throw new Error("unexpected url");
  };
}

// ---- console capture ----
const METHODS = ["log", "info", "warn", "error", "debug", "trace"];
let lines;
let saved;

beforeEach(() => {
  lines = [];
  saved = {};
  for (const m of METHODS) {
    saved[m] = console[m];
    console[m] = (...args) =>
      lines.push(args.map((a) => (typeof a === "string" ? a : safeJson(a))).join(" "));
  }
});

afterEach(() => {
  for (const m of METHODS) console[m] = saved[m];
  ExotelCRMWebSDK.setDebugLogging(false);
});

function safeJson(v) {
  try { return JSON.stringify(v); } catch { return String(v); }
}

function assertClean(text, where) {
  for (const s of [SIP_SECRET, CIPHERTEXT, ACCESS_TOKEN, "tok_9f8e7d6c5b4a39281706", SIP_USER]) {
    assert.ok(!text.includes(s), `${where} leaked ${s}: ${text}`);
  }
  assert.doesNotMatch(text, /\d{7,}/, `${where} has a digit run longer than 6: ${text}`);
}

async function runFlow(outboundStatus) {
  globalThis.fetch = fakeFetch(outboundStatus);
  const sdk = new ExotelCRMWebSDK(ACCESS_TOKEN, "user_5551234567", true);
  const sessions = [];
  const phone = await sdk.Initialize(() => {}, () => {}, (state, info) => sessions.push([state, info]));

  // The decrypted secret still reaches the webrtc client.
  assert.equal(stub.client.sipInfo.secret, SIP_SECRET);
  assert.equal(stub.client.sipInfo.userName, SIP_USER);

  for (const state of ["registered", "connected", "init-get-stats", "terminated"]) {
    stub.client.sessionCb(state, stub.client.sipInfo, undefined, { state });
  }
  // The integrator's session callback still gets the arguments.
  assert.equal(sessions.length, 4);
  assert.equal(sessions[0][1].secret, SIP_SECRET);

  const result = await new Promise((done) => phone.MakeCall(DIALED, (status, data) => done({ status, data })));
  phone.SendDTMF("98765432100");
  return result;
}

test("Initialize, session events and MakeCall print nothing sensitive (debug off)", async () => {
  const result = await runFlow(200);
  assert.equal(result.status, "success");
  assert.equal(result.data.to, DIALED);
  for (const line of lines) assertClean(line, "console");
});

test("debug on prints event names but still nothing sensitive", async () => {
  ExotelCRMWebSDK.setDebugLogging(true);
  await runFlow(200);
  const all = lines.join("\n");
  assert.match(all, /session event: connected/);
  assert.match(all, /MakeCall: call placed/);
  for (const line of lines) assertClean(line, "console");
});

test("MakeCall failure prints status only", async () => {
  ExotelCRMWebSDK.setDebugLogging(true);
  const result = await runFlow(500);
  assert.equal(result.status, "failed");
  assert.match(lines.join("\n"), /MakeCall failed: HTTP 500/);
  for (const line of lines) assertClean(line, "console");
});

test("Initialize failure does not print the server error or user id", async () => {
  globalThis.fetch = async (url) =>
    url.includes("/usermapping")
      ? jsonResponse({ Code: 500, Error: { user: "user_5551234567", token: ACCESS_TOKEN } }, 500)
      : fakeFetch()(url);
  const sdk = new ExotelCRMWebSDK(ACCESS_TOKEN, "user_5551234567", true);
  await assert.rejects(sdk.Initialize(() => {}));
  assert.match(lines.join("\n"), /Initialization failed/);
  for (const line of lines) assertClean(line, "console");
});

test("webrtc-client-sdk console logging is off and its stored logs are redacted", async () => {
  stub.stored = [];
  await runFlow(200);
  assert.equal(stub.consoleLogging, false);
  assert.ok(stub.stored.length >= 2);
  for (const line of stub.stored) assertClean(line, "LogManager");
});
