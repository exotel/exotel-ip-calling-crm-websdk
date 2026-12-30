// The statement reader must refuse anything malformed.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseFeature, matchStep } = require("./support/gherkin");

const GOOD = "Feature: F\n  Scenario: S\n    Given a\n    When b\n    Then c\n    And d\n";

test("reads a feature, and And takes the kind before it", () => {
  const { title, scenarios } = parseFeature(`${GOOD}`);
  assert.equal(title, "F");
  assert.deepEqual(scenarios[0].steps.map((s) => `${s.kind} ${s.text}`), ["Given a", "When b", "Then c", "Then d"]);
});

test("copies Background steps into every scenario", () => {
  const { scenarios } = parseFeature("Feature: F\nBackground:\nGiven z\nScenario: S\nWhen b\nThen c\nScenario: T\nWhen b\nThen c");
  assert.deepEqual(scenarios.map((s) => s.steps[0].text), ["z", "z"]);
});

for (const [name, source, error] of [
  ["an empty file", "", /no 'Feature/],
  ["a missing Feature title", GOOD.replace("Feature: F", "Feature:"), /expected 'Feature/],
  ["no scenario", "Feature: F\n", /no Scenario/],
  ["a misspelled keyword", GOOD.replace("Then c", "Thne c"), /not a Given/],
  ["a missing Then", "Feature: F\nScenario: S\nGiven a\nWhen b", /no Then step/],
  ["a missing When", "Feature: F\nScenario: S\nGiven a\nThen c", /no When step/],
  ["And with nothing before it", "Feature: F\nScenario: S\nAnd a\nWhen b\nThen c", /And needs a/],
  ["a step before any scenario", "Feature: F\nGiven a\nScenario: S\nWhen b\nThen c", /step before any/],
  ["an unnamed scenario", GOOD.replace("Scenario: S", "Scenario:"), /needs a name/],
  ["a duplicate scenario", GOOD + GOOD.replace("Feature: F\n", ""), /duplicate Scenario/],
  ["an empty Background", GOOD.replace("  Scenario", "  Background:\n  Scenario"), /empty Background/],
  ["a When in the Background", GOOD.replace("  Scenario", "  Background:\n  When x\n  Scenario"), /only Given steps/],
]) {
  test(`refuses ${name}`, () => assert.throws(() => parseFeature(source), error));
}

test("refuses a step with no handler, two handlers, or the wrong kind", () => {
  const step = { kind: "Then", text: "c", line: 5 };
  const run = () => {};
  assert.throws(() => matchStep(step, []), /0 handlers/);
  assert.throws(() => matchStep(step, [["Then", /^c$/, run], ["Then", /c/, run]]), /2 handlers/);
  assert.throws(() => matchStep(step, [["When", /^c$/, run]]), /is a When step, used under Then/);
});
