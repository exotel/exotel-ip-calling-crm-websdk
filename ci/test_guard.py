"""Catch removal or weakening of existing tests and English statements in a pull request.

Standard library only. Called by ci/pr_checks.py on pull requests so every violation fails the
build and appears as an annotation on the diff.

What this catches on files that already exist on the destination branch (using --no-renames):
  1. Deleting an existing .feature file or Go/Python/JS/TS test file.
  2. Removing or editing any existing Feature/Background/Scenario/step line in a .feature file.
  3. Removing an existing test function, subtest (t.Run), or assertion line in a test file.
  4. Adding test skips (t.Skip*, pytest.skip, @pytest.mark.skip, @unittest.skip*, .skip() in JS/TS).

Intentional rule changes or symbol renames:
  Get a second person to reply 'agreed' to the updated statements on the Jira card, then include
  the commit trailer `Statements-Change-Agreed: KEY-123` (valid Jira key) in a commit on this PR.
  CI prints the override prominently and allows edits/deletions of existing statements and tests
  while still blocking newly added test skips and still requiring the full Phase 2 suite to pass.
"""
import pathlib
import re
import subprocess

SKIP_DIRS = {".git", "node_modules", "__pycache__", "vendor", "third_party"}
AGREED_TRAILER = re.compile(r"^Statements-Change-Agreed:\s*([A-Z][A-Z0-9]+-[0-9]+)\s*$", re.MULTILINE)
OVERRIDE_HINT = (
    "For an intentional rule change or rename agreed on Jira, add commit trailer "
    "'Statements-Change-Agreed: KEY-123'."
)

FEATURE_PROTECTED = re.compile(
    r"^(?:Feature:|Background:|Rule:|Scenario(?: Outline| Template)?:|Examples:|Scenarios:|"
    r"(?:Given|When|Then|And|But)\s+\S)"
)

GO_REMOVED_TEST = re.compile(r"^\s*func\s+(?:Test|Benchmark|Fuzz)\w*\s*\(")
GO_REMOVED_SUBTEST = re.compile(r"\bt\.Run\s*\(")
GO_REMOVED_ASSERT = re.compile(r"\b(?:t\.(?:Fatal|Fatalf|Error|Errorf|Fail|FailNow)|(?:assert|require)\.\w+)\s*\(")
GO_ADDED_SKIP = re.compile(r"\bt\.(?:Skip|Skipf|SkipNow)\s*\(")

PY_REMOVED_TEST = re.compile(r"^\s*(?:async\s+)?def\s+test_\w*\s*\(")
PY_REMOVED_ASSERT = re.compile(r"(?:^\s*assert\b|\bself\.assert\w*\s*\(|\bpytest\.raises\s*\()")
PY_ADDED_SKIP = re.compile(r"(?:@pytest\.mark\.skip\b|@unittest\.skip(?:If|Unless)?\b|\bpytest\.skip\s*\(|\bself\.skipTest\s*\()")

JS_REMOVED_TEST = re.compile(r"^\s*(?:test|it)\s*\(")
JS_REMOVED_ASSERT = re.compile(r"\b(?:expect\s*\(|assert\.\w+\s*\()")
JS_ADDED_SKIP = re.compile(r"\b(?:test|it|describe)\.skip\s*\(")

HUNK_HEADER = re.compile(r"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@")


def is_feature_file(path):
    p = pathlib.PurePosixPath(path)
    return p.suffix == ".feature" and not (SKIP_DIRS & set(p.parts))


def test_file_kind(path):
    """Return 'feature', 'go', 'py', 'js', or None if not a guarded test file."""
    p = pathlib.PurePosixPath(path)
    if SKIP_DIRS & set(p.parts):
        return None
    name = p.name
    if p.suffix == ".feature":
        return "feature"
    if name.endswith("_test.go"):
        return "go"
    if p.suffix == ".py" and (name.startswith("test_") or name.endswith("_test.py")):
        return "py"
    if any(name.endswith(s) for s in (".test.js", ".test.jsx", ".test.ts", ".test.tsx",
                                      ".spec.js", ".spec.jsx", ".spec.ts", ".spec.tsx")):
        return "js"
    return None


test_file_kind.__test__ = False  # helper function, not a pytest test case


def parse_agreed_override(log_text):
    """Return the first valid Jira key from a 'Statements-Change-Agreed: KEY-123' trailer, or None."""
    m = AGREED_TRAILER.search(log_text or "")
    return m.group(1) if m else None


def find_agreed_override():
    """Look for a valid 'Statements-Change-Agreed: KEY-123' trailer in commits unique to this PR."""
    res = _git("log", "--format=%x1e%h%n%B", "FETCH_HEAD..HEAD")
    if res.returncode != 0:
        return None
    for entry in res.stdout.split("\x1e"):
        if not entry.strip():
            continue
        lines = entry.splitlines()
        sha = lines[0].strip()
        body = "\n".join(lines[1:])
        m = AGREED_TRAILER.search(body)
        if m:
            return m.group(1), sha
    return None


def check_unified_diff(path, kind, diff_text, allow_edits=False):
    """Inspect a unified diff (-U0) of one modified test/feature file.

    Returns list of (line_number, summary, fix) tuples.
    When allow_edits=True (via Statements-Change-Agreed), removals/edits of existing
    statements and tests are permitted, while newly added test skips are still blocked.
    """
    issues = []
    new_line = 1
    for raw in diff_text.splitlines():
        m = HUNK_HEADER.match(raw)
        if m:
            new_line = max(1, int(m.group(2)))
            continue
        if raw.startswith(("---", "+++", "diff ", "index ", "\\")):
            continue
        if raw.startswith("-") and not allow_edits:
            body = raw[1:]
            stripped = body.strip()
            if kind == "feature":
                if FEATURE_PROTECTED.match(stripped):
                    issues.append((
                        new_line,
                        f"Existing English statement removed or edited: {stripped[:120]}",
                        f"Keep existing scenarios and steps intact. Add new scenarios to describe new behavior. {OVERRIDE_HINT}",
                    ))
            elif kind == "go":
                if GO_REMOVED_TEST.search(body):
                    issues.append((
                        new_line,
                        f"Existing Go test function removed or renamed: {stripped[:120]}",
                        f"Keep existing Test/Benchmark/Fuzz functions intact; add new tests instead of removing old ones. {OVERRIDE_HINT}",
                    ))
                elif GO_REMOVED_SUBTEST.search(body):
                    issues.append((
                        new_line,
                        f"Existing Go subtest removed or renamed: {stripped[:120]}",
                        f"Keep existing t.Run subtests intact; add new subtests instead. {OVERRIDE_HINT}",
                    ))
                elif GO_REMOVED_ASSERT.search(body):
                    issues.append((
                        new_line,
                        f"Existing Go test assertion removed or weakened: {stripped[:120]}",
                        f"Do not remove or weaken assertions in existing tests. {OVERRIDE_HINT}",
                    ))
            elif kind == "py":
                if PY_REMOVED_TEST.search(body):
                    issues.append((
                        new_line,
                        f"Existing Python test function removed or renamed: {stripped[:120]}",
                        f"Keep existing test_* functions intact; add new tests instead. {OVERRIDE_HINT}",
                    ))
                elif PY_REMOVED_ASSERT.search(body):
                    issues.append((
                        new_line,
                        f"Existing Python test assertion removed or weakened: {stripped[:120]}",
                        f"Do not remove or weaken assertions in existing tests. {OVERRIDE_HINT}",
                    ))
            elif kind == "js":
                if JS_REMOVED_TEST.search(body):
                    issues.append((
                        new_line,
                        f"Existing JS/TS test removed or renamed: {stripped[:120]}",
                        f"Keep existing test()/it() cases intact; add new tests instead. {OVERRIDE_HINT}",
                    ))
                elif JS_REMOVED_ASSERT.search(body):
                    issues.append((
                        new_line,
                        f"Existing JS/TS test assertion removed or weakened: {stripped[:120]}",
                        f"Do not remove or weaken assertions in existing tests. {OVERRIDE_HINT}",
                    ))
        elif raw.startswith("+"):
            body = raw[1:]
            stripped = body.strip()
            if kind == "go" and GO_ADDED_SKIP.search(body):
                issues.append((
                    new_line,
                    f"Skipping Go test weakens coverage: {stripped[:120]}",
                    "Remove t.Skip* so the test runs in CI.",
                ))
            elif kind == "py" and PY_ADDED_SKIP.search(body):
                issues.append((
                    new_line,
                    f"Skipping Python test weakens coverage: {stripped[:120]}",
                    "Remove pytest.skip / unittest.skip / skipTest so the test runs in CI.",
                ))
            elif kind == "js" and JS_ADDED_SKIP.search(body):
                issues.append((
                    new_line,
                    f"Skipping JS/TS test weakens coverage: {stripped[:120]}",
                    "Remove .skip() so the test runs in CI.",
                ))
            new_line += 1
    return issues


def _git(*args):
    return subprocess.run(["git", *args], capture_output=True, text=True)


def check_pr(add_problem):
    """Run the guard against FETCH_HEAD...HEAD (assumes FETCH_HEAD is already fetched)."""
    override = find_agreed_override()
    allow_edits = override is not None
    if override:
        jira_key, sha = override
        where = f" in commit {sha}" if sha else ""
        print(
            f"OVERRIDE: Statements-Change-Agreed: {jira_key} found{where}; "
            f"allowing edits/deletions of existing statements and tests for this PR "
            f"(new test skips are still blocked). Reviewer must verify 'agreed' on {jira_key}."
        )
    status = _git("diff", "--name-status", "--no-renames", "FETCH_HEAD...HEAD")
    if status.returncode != 0:
        status = _git("diff", "--name-status", "--no-renames", "FETCH_HEAD", "HEAD")
    if status.returncode != 0:
        return
    for line in status.stdout.splitlines():
        if not line.strip():
            continue
        parts = line.split("\t", 1)
        if len(parts) != 2:
            continue
        code, path = parts[0].strip(), parts[1].strip()
        kind = test_file_kind(path)
        if not kind:
            continue
        if code == "D":
            if allow_edits:
                continue
            label = "English statement feature file" if kind == "feature" else "test file"
            add_problem(
                path,
                1,
                f"Existing {label} deleted",
                f"Restore {path}. Existing tests and English statements must not be removed. {OVERRIDE_HINT}",
            )
            continue
        if code == "M":
            diff = _git("diff", "-U0", "--no-renames", "FETCH_HEAD...HEAD", "--", path)
            if diff.returncode != 0:
                diff = _git("diff", "-U0", "--no-renames", "FETCH_HEAD", "HEAD", "--", path)
            for line_no, summary, fix in check_unified_diff(path, kind, diff.stdout, allow_edits=allow_edits):
                add_problem(path, line_no, summary, fix)
