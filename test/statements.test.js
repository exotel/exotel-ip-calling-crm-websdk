// Runs every English statement in tests/e2e/features against the real bundle.
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseFeature, matchStep } = require("./support/gherkin");
const { Softphone, ExotelCRMWebSDK, CUSTOMER, page, openPage, wait, eventually, secrets } = require("./support/softphone");

const APP_ERROR = "the app's own error";
const fails = () => { throw new Error(APP_ERROR); };

async function comeOnline(app) {
  await app.start();
  assert.ok(await eventually(() => app.online), "agent did not come online");
}

async function comeBack(app, registrations) {
  assert.ok(await eventually(() => app.online && app.registrations >= registrations), "agent stayed offline");
}

const HANDLERS = [
  // The app
  ["Given", /^an app that gives no register callback$/, (app) => { app.callbacks = []; }],
  ["Given", /^an app that gives empty register and session callbacks$/, (app) => { app.callbacks = [null, null]; }],
  ["Given", /^an app that listens for register events$/, (app) => {
    app.callbacks = [(state) => app.registerStates.push(state)];
  }],
  ["Given", /^an app whose register callback fails$/, (app) => { app.callbacks = [fails]; }],
  ["Given", /^an app whose session callback fails$/, (app) => { app.callbacks = [null, fails]; }],
  ["Given", /^an app whose call callback fails$/, (app) => { app.onCall = fails; }],
  ["Given", /^an app that connects the agent automatically$/, (app) => { app.autoConnect = true; }],
  ["Given", /^an app that does not connect the agent automatically$/, (app) => { app.autoConnect = false; }],
  ["Given", /^the app's call result callback fails$/, (app) => { app.onCallResult = fails; }],
  ["Given", /^the app gives no call result callback$/, (app) => { app.onCallResult = null; }],
  ["Given", /^debug lines are on$/, () => ExotelCRMWebSDK.setDebugLogging(true)],

  ["Given", /^the app's device result callback fails$/, (app) => { app.onDeviceResult = fails; }],
  ["Given", /^the app gives no device result callback$/, (app) => { app.onDeviceResult = undefined; }],
  ["Given", /^a softphone that has not been started$/, async (app) => {
    await app.start();
    app.phone = new app.phone.constructor("token", {});
  }],
  ["Given", /^the browser refuses to switch devices$/, () => { page.refusesDevices = true; }],

  // The server
  ["Given", /^the server answers the (app|app settings|user mapping|call) request with status (\d+)$/, (app, request, status) => {
    const call = { app: "app", "app settings": "app_setting", "user mapping": "usermapping", call: "outbound_call" }[request];
    app.replies[call] = { status: Number(status), body: {} };
  }],
  ["Given", /^the user mapping reply carries code (\d+)$/, async (app, code) => {
    const reply = await (await app.api("/usermapping")).json();
    app.replies.usermapping = { body: { ...reply, Code: Number(code) } };
  }],

  // The agent
  ["Given", /^an agent who is online$/, comeOnline],
  ["Given", /^an agent who has already come back from one network drop$/, async (app) => {
    await comeOnline(app);
    app.dropNetwork();
    await comeBack(app, 2);
  }],

  ["When", /^the app starts the softphone$/, (app) => app.start().catch((error) => { app.startError = error; })],
  ["When", /^the network drops$/, (app) => {
    app.registrationsBeforeDrop = app.registrations;
    app.dropNetwork();
    assert.equal(app.online, false);
  }],
  ["When", /^the agent goes offline on purpose$/, async (app) => {
    await app.phone.UnRegisterDevice();
    assert.ok(await eventually(() => !app.online), "agent did not go offline");
  }],
  ["When", /^the app places a call$/, (app) => app.phone.MakeCall(CUSTOMER, app.onCallResult === null ? undefined : (status) => {
    app.callResults.push(status);
    app.onCallResult?.();
  })],
  ["When", /^a customer calls the agent$/, (app) => app.receiveCall()],
  ["When", /^the app sends the key tones "(.+)"$/, (app, digits) => { app.phone.SendDTMF(digits); }],
  ["When", /^the app switches the (microphone|speaker)$/, (app, device) => app.switchDevice(device)],
  ["When", /^a session event named "(.+)" arrives$/, (app, name) => { app.phone.SessionCallback(name); }],

  ["Then", /^the agent comes online$/, async (app) => assert.ok(await eventually(() => app.online))],
  ["Then", /^the agent comes back online$/, (app) => comeBack(app, app.registrationsBeforeDrop + 1)],
  ["Then", /^the agent has registered (\d+) times in all$/, async (app, times) => {
    await wait(10000); // long enough for a second, unwanted retry
    assert.equal(app.registrations, Number(times));
  }],
  ["Then", /^the agent is still offline (\d+) seconds later$/, async (app, seconds) => {
    const before = app.registrations;
    await wait(Number(seconds) * 1000);
    assert.equal(app.online, false);
    assert.equal(app.registrations, before);
  }],
  ["Then", /^the softphone starts$/, (app) => {
    assert.equal(app.startError, undefined);
    assert.ok(app.phone);
  }],
  ["Then", /^starting fails with "(.+)"$/, (app, message) => {
    assert.ok(app.startError?.message.includes(message), `got: ${app.startError?.message}`);
  }],
  ["Then", /^the app was told "(.+)" and then "(.+)"$/, async (app, first, last) => {
    const told = () => {
      const at = app.registerStates.indexOf(first);
      return at >= 0 && app.registerStates.indexOf(last, at) > at;
    };
    assert.ok(await eventually(told), `got: ${app.registerStates}`);
  }],
  ["Then", /^the app is told "(.+)" once$/, (app, status) => assert.deepEqual(app.callResults, [status])],
  ["Then", /^the app is told once that the switch (worked|failed)$/, async (app, result) => {
    assert.ok(await eventually(() => app.deviceResults.length), "the app was not told");
    await wait(1000); // long enough for a second, unwanted result
    assert.deepEqual(app.deviceResults, [result]);
  }],
  ["Then", /^the app is told about an "(.+)" call$/, async (app, event) => {
    assert.ok(await eventually(() => app.callEvents.includes(event)), `got: ${app.callEvents}`);
  }],
  ["Then", /^the server receives (\d+) call request$/, (app, count) => assert.equal(app.callRequests, Number(count))],
  ["Then", /^the page reports the app's own error$/, async () => {
    assert.ok(await eventually(() => page.errors.some((error) => error.message === APP_ERROR)));
  }],
  ["Then", /^the page reports no error$/, async () => {
    await wait(1000);
    assert.deepEqual(page.errors.map(String), []);
  }],
  ["Then", /^the console shows "(.+)"$/, (app, text) => {
    assert.ok(page.lines.some((line) => line.endsWith(text)), `got: ${page.lines.join("\n")}`);
  }],
  ["Then", /^the console shows no debug lines$/, () => assert.deepEqual(page.lines, [])],
  ["Then", /^neither the console nor the stored logs hold a credential or phone number$/, (app) => {
    const stored = [...page.storage].filter(([key]) => /log/i.test(key)).map(([, value]) => value);
    assert.ok(stored.length, "no stored logs to check");
    const text = [...page.lines, ...stored].join("\n");
    for (const secret of [...secrets, app.user, CUSTOMER]) {
      assert.ok(!text.includes(secret), `found ${secret}`);
    }
  }],
];

const FEATURES = path.join(__dirname, "..", "tests", "e2e", "features");
const files = fs.readdirSync(FEATURES).filter((name) => name.endsWith(".feature"));
assert.ok(files.length, `no .feature files in ${FEATURES}`);

for (const file of files) {
  const { title, scenarios } = parseFeature(fs.readFileSync(path.join(FEATURES, file), "utf8"), file);
  describe(title, () => {
    for (const { name, steps } of scenarios) {
      const run = steps.map((step) => matchStep(step, HANDLERS));
      test(name, async () => {
        const closePage = openPage();
        try {
          const app = new Softphone();
          for (const step of run) await step(app);
        } finally {
          closePage();
        }
      });
    }
  });
}
