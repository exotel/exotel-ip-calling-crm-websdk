// @ts-ignore
import { ExotelWebClient } from "@exotel-npm-dev/webrtc-client-sdk";
// @ts-ignore — webrtc-client-sdk ships JS without full TS types for LogManager
import LogManager from "@exotel-npm-dev/webrtc-client-sdk/src/api/LogManager";

/**
 * SDK logging. Lines carry event and state names only: never SIP
 * credentials, tokens, ciphertext, phone numbers or call payloads.
 * Debug lines are off by default; errors always print, as fixed text.
 */

const PREFIX = "[crm-websdk]";
const REDACTED = "[redacted]";

// Keys whose values are credentials, in objects and in JSON or key=value text.
const SECRET_KEY =
  /^(secret|password|passwd|authorizationpassword|txtpassword|sipsecret|encsipsecret|ciphertext|token|accesstoken|access_token|authorization|credential|txtcredential)$/i;
const SECRET_PAIR =
  /(["']?(?:secret|password|passwd|authorizationPassword|txtPassword|sipSecret|_?EncSipSecret|ciphertext|token|accessToken|access_token|authorization|credential|txtCredential)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,}\]]+)/gi;
// Phone numbers, SIP usernames and other long digit runs.
const LONG_DIGITS = /\d{7,}/g;

let debugEnabled = false;

export function setDebugLogging(enabled: boolean): void {
  debugEnabled = !!enabled;
}

export function isDebugLogging(): boolean {
  return debugEnabled;
}

export function redact(text: string): string {
  return String(text)
    .replace(SECRET_PAIR, (_m, key) => `${key}"${REDACTED}"`)
    .replace(LONG_DIGITS, REDACTED);
}

function redactValue(value: unknown): string {
  if (typeof value === "string") return redact(value);
  try {
    const json = JSON.stringify(value, (key, v) =>
      key && SECRET_KEY.test(key) ? REDACTED : v
    );
    return redact(json === undefined ? String(value) : json);
  } catch {
    return "[unserializable]";
  }
}

/** Debug line, printed only after setDebugLogging(true). */
export function logDebug(event: string): void {
  if (debugEnabled) console.info(`${PREFIX} ${redact(event)}`);
}

/** Error line. Pass fixed text, never an error object or a payload. */
export function logError(event: string): void {
  console.error(`${PREFIX} ${redact(event)}`);
}

let dependencyGuardInstalled = false;

/**
 * webrtc-client-sdk prints every log line to the console, including the SIP
 * account with its password, and stores the same lines in localStorage via
 * LogManager. Turn its console output off and redact what LogManager stores.
 */
export function guardDependencyLogging(): void {
  if (dependencyGuardInstalled) return;
  dependencyGuardInstalled = true;

  if (ExotelWebClient && typeof ExotelWebClient.setEnableConsoleLogging === "function") {
    ExotelWebClient.setEnableConsoleLogging(false);
  }

  if (LogManager && typeof LogManager.onLog === "function") {
    const store = LogManager.onLog.bind(LogManager);
    LogManager.onLog = (level: string, msg: unknown, args: unknown[] = []) =>
      store(
        level,
        redactValue(msg),
        (Array.isArray(args) ? args : [args]).map(redactValue)
      );
  }
}
