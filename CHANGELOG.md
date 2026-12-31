# Changelog


## 2.0.2


Upgrade from 2.0.1 needs no code change.


### Fixes


An agent now reconnects after a network drop when the app passes no register callback to Initialize(). The callback is documented as optional, but leaving it out threw inside webrtc-client-sdk before it scheduled its 5 second retry, so the agent stayed offline. 2.0.0 and 2.0.1 are affected.
An error thrown by an app callback no longer interrupts the SDK. A throwing register callback used to stop the reconnect in the same way. A throwing session callback could keep an incoming call from reaching the app. A throwing MakeCall callback was called a second time with "failed" for a call that had been placed. The callbacks of ChangeAudioInputDevice and ChangeAudioOutputDevice had the same problem after a switch that worked. The error still reaches window.onerror.


### Added


The SDK's behaviour is written as English statements in tests/e2e/features. npm test runs them against the real bundle, and CI fails a pull request that removes or weakens one.


## 2.0.1


Security fix. 2.0.0 printed SIP credentials and customer data to the browser console. Upgrade from 2.0.0 needs no code change.


### Fixes


Initialize() no longer prints the SIP account (username, password, domain). Reading the SIP secret no longer prints its ciphertext. Session events no longer print the SIP account. MakeCall no longer prints the outbound call response or the server error body. SendDTMF no longer echoes invalid input. Initialize no longer prints the settings error, which could carry the user id and server text; the error is still thrown to the caller.
All SDK lines now go through one logger. Errors print as fixed text. Debug lines name events and states only, are off by default, and are turned on with ExotelCRMWebSDK.setDebugLogging(true) or the setDebugLogging export. Every line is redacted for credentials and digit runs longer than 6, also when debug is on.
webrtc-client-sdk 3.0.17 prints the SIP account with its password to the console and stores every log line in localStorage through LogManager. When the web phone initializes, the SDK turns that client's console output off and redacts credentials and digit runs longer than 6 from what LogManager stores. LogManager.getLogs() and downloadLogs() still work.


### Added


npm test runs a check that Initialize, session callbacks and MakeCall write no secret, token, ciphertext or digit run longer than 6 to the console. CI runs it.


## 2.0.0


Compared with **1.3.0** (v1.3.0, 4 Feb 2026). Major bump. Three changes alter existing CRM integrations.


### Breaking


**Initialize() rejects instead of resolving empty.** A failed settings load used to log and return, so await Initialize(...) became undefined. Missing SIP info used to warn and return. Both now throw. The settings error is rethrown as-is. Missing SIP info throws Error("[crm-websdk] No SIP info available, initialization aborted."). Callers that treated a resolved undefined as failure need try/catch. The TypeScript return type is still Promise<ExotelWebPhoneSDK | void>, and the README still describes that contract.


**RegisterDevice() and UnRegisterDevice() return Promise<void>.** They used to return nothing and send SIP immediately. They are now queued on one chain. A newer call bumps a generation counter, and an older queued call returns without sending. UnRegisterDevice() resolves after the client unregister handoff. On a webrtc client without that handoff, it resolves after 500ms, the same delay unregister() already uses. JavaScript callers that ignore the return value still run. TypeScript signatures change, and anything that sequences register and unregister must await the promise.


**@exotel-npm-dev/webrtc-client-sdk moves from ^3.0.4 to ^3.0.17.** 1.3.0 locked 3.0.4. The old range already allowed 3.0.16 and later, so an unpinned install could already be on auto-retry. 2.0.0 makes 3.0.17 the floor. From webrtc-client-sdk 3.0.16, ExotelWebClient starts with auto-retry on. A transport failure, or a silent network drop reported as registration unregistered, re-registers after 5 seconds and keeps retrying until it succeeds or auto-retry is turned off. RegisterDevice() calls enableAutoRetry() before DoRegister(). UnRegisterDevice() calls disableAutoRetry() before UnRegister(), including a retry already armed for the current session. An agent who unregisters stays offline. An agent who stays registered is re-registered after a drop without any app code.


### Added


The constructor takes an optional fourth argument, SipRegisterContext (accountSid, region, voipDomain, optional icoreBaseURL). Omit it and the SDK still uses the app ExotelAccountSid, the hardcoded registrar, and https://integrationscore.mum1.exotel.com. When it is set, those values are used for the app, app-settings, and usermapping requests, and region and account_sid are added to the usermapping query. MakeCall still posts to the hardcoded icore host.
ChangeAudioInputDevice(deviceId, onSuccess?, onError?, forceDeviceChange = true) and ChangeAudioOutputDevice(...) forward to the webrtc client. If the client has no such method, they call onError and do not throw.
The package exports ./diagnostics and ./logging, and the root entry re-exports the same symbols: initDiagnostics, closeDiagnostics, speaker, network, and mic diagnostics, plus LogManager.
The session callback may take a third argument, error, and a fourth, eventData. Existing two-argument callbacks still work. eventData is set for signaling-state-change and connection-state-change as { state }, and for init-get-stats as { pc, callId, username }. pc is a live RTCPeerConnection. stop-call-stat passes undefined.


### Fixes


The WebSocket host keeps an existing numeric port and otherwise gets :443. The default voip.in1.exotel.com:443 used to be sent as voip.in1.exotel.com:443:443. SIP.js reads the port from split(":")[1], so the port stayed 443. The host string stored on the account is now a single :443.
A session event with no session callback no longer throws. The SDK skips the call when the callback was omitted.


### Behavior inherited from webrtc-client-sdk 3.0.5–3.0.17


These apply to every 2.0.0 install because the CRM SDK embeds that client. callDetails() is what the CRM call listener receives.


| Version | What integrators will see |
| --- | --- |
| 3.0.5 | Public-IP fetch removed from initWebrtc, fixing a registration race. |
| 3.0.6 | Noise-suppression fix. Contact parameters include the wss transport. |
| 3.0.13 | Default incoming ring is 30 seconds, up from about 15. Ringtone auto-start is on. Logger callbacks receive the real severity (log, info, warn, error) instead of log for every line. |
| 3.0.15 | legSid is read from X-Exotel-LegSid and returned by callDetails(). callSid, callId, and legSid no longer carry over from the previous call. sipHeaders is populated again, including custom X-* headers. SIP.js stores names headerized, so X-Exotel-CallSid is keyed X-Exotel-Callsid. |
| 3.0.16 | Auto-retry, covered above. Session callbacks get an error on WebSocket disconnect. |
| 3.0.17 | Fourth session-callback argument, covered above. Connection-state changes are forwarded into that session event. |
