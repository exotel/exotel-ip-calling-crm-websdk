# AGENTS.md

Browser SDK that lets a CRM make and receive Exotel calls. Published to npm as `@exotel-npm-dev/exotel-ip-calling-crm-websdk`, and as a script bundle on GitHub Releases.

adlc-test: npm test
adlc-qa-tests: tests/e2e/features/

This repository is public. Never add internal links, hostnames, customer names or credentials.

## Rules for this repo

- Call app callbacks only through `notifyApp` in `src/ExotelWebPhoneSDK.ts`. A missing or throwing callback must not interrupt the SDK.
- Log only through `src/log.ts`. Never log credentials, tokens or phone numbers.
- A change to a packaged file needs a new version in `package.json` and a section in `CHANGELOG.md`. Never republish a version.

## Testing

- **Unit tests**: `test/*.test.js`.
- **English QA statements**: `tests/e2e/features/<area>.feature`. The step handlers and runner are in `test/statements.test.js`. They run the real bundle against a fake SIP server.

When adding or changing behaviour:

1. Write the `Given / When / Then` statements on the Jira card first, exact boundary values included, and get a second person to comment `agreed` after the last edit.
2. Add them word for word to `tests/e2e/features/<area>.feature`, and add any new step handler. Every `.feature` file there runs automatically.
3. Do not edit, weaken or delete existing statements or tests. `ci/test_guard.py` fails the build, and CI runs the base branch's tests on your code (`ci/phase1.sh`) before the full suite.
   - **Agreed rule change**: once a second person comments `agreed` on the card, add the commit trailer `Statements-Change-Agreed: KEY-123`. New test skips stay blocked and the full suite must still pass.
4. A malformed step, a step with no handler, an empty `.feature` file, or a scenario without a `When` and a `Then` fails the build.
