// Strict reader for tests/e2e/features/*.feature. Anything it does not
// understand fails the build, so a typo cannot silently drop a statement.
const STEP = /^(Given|When|Then|And|But) (.+)$/;

/** @returns {{title: string, scenarios: {name: string, steps: {kind: string, text: string, line: number}[]}[]}} */
function parseFeature(source, file = "feature") {
  const background = [];
  const scenarios = [];
  let title;
  let block = null; // null in the header, then "Background" or "Scenario"
  let kind = null;

  source.split(/\r?\n/).forEach((raw, index) => {
    const text = raw.trim();
    const line = index + 1;
    const fail = (why) => { throw new Error(`${file}:${line}: ${why}: "${text}"`); };
    if (!text || text.startsWith("#")) return;

    if (title === undefined) {
      title = /^Feature: *(.+)$/.exec(text)?.[1] ?? fail("expected 'Feature: <title>'");
      return;
    }
    if (text.startsWith("Background:")) {
      if (text !== "Background:") fail("Background takes no text");
      if (block) fail("Background must come once, before any Scenario");
      block = "Background";
      return;
    }
    if (text.startsWith("Scenario:")) {
      const name = text.slice("Scenario:".length).trim();
      if (!name) fail("Scenario needs a name");
      if (scenarios.some((scenario) => scenario.name === name)) fail("duplicate Scenario");
      if (block === "Background" && !background.length) fail("empty Background above");
      scenarios.push({ name, steps: [...background] });
      block = "Scenario";
      kind = null;
      return;
    }

    const step = STEP.exec(text);
    if (!block) {
      if (step) fail("step before any Scenario");
      return; // free text under the Feature title
    }
    if (!step) fail("not a Given / When / Then / And / But step");
    if (step[1] !== "And" && step[1] !== "But") kind = step[1];
    if (!kind) fail(`${step[1]} needs a Given, When or Then before it`);
    if (block === "Background" && kind !== "Given") fail("Background allows only Given steps");
    const steps = block === "Background" ? background : scenarios[scenarios.length - 1].steps;
    steps.push({ kind, text: step[2], line });
  });

  if (title === undefined) throw new Error(`${file}: no 'Feature: <title>'`);
  if (!scenarios.length) throw new Error(`${file}: no Scenario`);
  for (const { name, steps } of scenarios) {
    for (const needed of ["When", "Then"]) {
      if (!steps.some((step) => step.kind === needed)) {
        throw new Error(`${file}: Scenario "${name}" has no ${needed} step`);
      }
    }
  }
  return { title, scenarios };
}

/** Finds the one handler for a step. Handlers are [kind, pattern, run]. */
function matchStep(step, handlers) {
  const matches = handlers.filter(([, pattern]) => pattern.test(step.text));
  if (matches.length !== 1) {
    throw new Error(`line ${step.line}: ${matches.length} handlers match "${step.text}", need exactly 1`);
  }
  const [kind, pattern, run] = matches[0];
  if (kind !== step.kind) {
    throw new Error(`line ${step.line}: "${step.text}" is a ${kind} step, used under ${step.kind}`);
  }
  return (world) => run(world, ...pattern.exec(step.text).slice(1));
}

module.exports = { parseFeature, matchStep };
