"""Unit tests for ci/test_guard.py."""
import unittest
import test_guard


class TestFileKind(unittest.TestCase):
    def test_recognizes_guarded_kinds(self):
        self.assertEqual(test_guard.test_file_kind("tests/e2e/features/calls.feature"), "feature")
        self.assertEqual(test_guard.test_file_kind("tests/test_api.py"), "py")
        self.assertEqual(test_guard.test_file_kind("pkg/api_test.py"), "py")
        self.assertEqual(test_guard.test_file_kind("src/app.test.ts"), "js")
        self.assertEqual(test_guard.test_file_kind("src/app.spec.jsx"), "js")

    def test_ignores_vendor_and_production_files(self):
        self.assertIsNone(test_guard.test_file_kind("vendor/foo/bar.test.js"))
        self.assertIsNone(test_guard.test_file_kind("node_modules/x/a.test.js"))
        self.assertIsNone(test_guard.test_file_kind("src/log.ts"))
        self.assertIsNone(test_guard.test_file_kind("README.md"))


class TestUnifiedDiffGuard(unittest.TestCase):
    def test_feature_additive_passes(self):
        diff = (
            "@@ -10,0 +11,5 @@\n"
            "+  Scenario: New rule\n"
            "+    Given something\n"
            "+    When it runs\n"
            "+    Then it passes\n"
        )
        self.assertEqual(test_guard.check_unified_diff("a.feature", "feature", diff), [])

    def test_feature_edited_then_fails(self):
        diff = (
            "@@ -12 +12 @@\n"
            '-    Then the report is marked "failure"\n'
            '+    Then the report is marked "success"\n'
        )
        issues = test_guard.check_unified_diff("a.feature", "feature", diff)
        self.assertEqual(len(issues), 1)
        self.assertIn("Existing English statement removed or edited", issues[0][1])

    def test_python_removed_assert_and_added_skip(self):
        diff = (
            "@@ -10,2 +10,2 @@\n"
            "-def test_retry():\n"
            "-    assert retry(6) is True\n"
            "+@pytest.mark.skip\n"
            "+def test_retry():\n"
        )
        issues = test_guard.check_unified_diff("tests/test_retry.py", "py", diff)
        self.assertEqual(len(issues), 3)

    def test_js_removed_expect_and_added_skip(self):
        diff = (
            "@@ -4,2 +4,2 @@\n"
            "-it('works', () => {\n"
            "-  expect(ok).toBe(true);\n"
            "+it.skip('works', () => {\n"
        )
        issues = test_guard.check_unified_diff("src/a.test.ts", "js", diff)
        self.assertEqual(len(issues), 3)

    def test_allow_edits_permits_statement_and_test_changes_but_still_blocks_skips(self):
        feat_diff = (
            "@@ -12 +12 @@\n"
            '-    Then the report is marked "failure"\n'
            '+    Then the report is marked "success"\n'
        )
        self.assertEqual(test_guard.check_unified_diff("a.feature", "feature", feat_diff, allow_edits=True), [])

        js_diff = (
            "@@ -5,2 +5,2 @@\n"
            "-test('old name', () => {\n"
            "-  assert.equal(a, 1);\n"
            "+test.skip('new name', () => {\n"
            "+  assert.equal(a, 2);\n"
        )
        issues = test_guard.check_unified_diff("a.test.js", "js", js_diff, allow_edits=True)
        self.assertEqual(len(issues), 1)
        self.assertIn("Skipping JS/TS test", issues[0][1])

    def test_js_every_way_to_leave_a_test_out_is_blocked(self):
        for line in (
            "test.skip('x', () => {",
            "describe.skip('x', () => {",
            "test.todo('x');",
            "test.only('x', () => {",
            "  t.skip();",
            "  t.todo('later');",
            "test('x', { skip: true }, () => {",
            "test('x', { skip: 'flaky' }, () => {",
            "test('x', { timeout: 5, todo: true }, () => {",
            "test('x', { \"only\": true }, () => {",
            "test('x', { skip }, () => {",
            "  skip: true,",
        ):
            with self.subTest(line=line):
                diff = "@@ -0,0 +1 @@\n+" + line + "\n"
                self.assertEqual(len(test_guard.check_unified_diff("a.test.js", "js", diff)), 1)

    def test_js_ordinary_lines_pass(self):
        for line in (
            "test('skips nothing', () => {",
            "test('x', { skip: false }, () => {",
            "  assert.equal(list.skipped, 0);",
            "  // only: the first one",
        ):
            with self.subTest(line=line):
                diff = "@@ -0,0 +1 @@\n+" + line + "\n"
                self.assertEqual(test_guard.check_unified_diff("a.test.js", "js", diff), [])

    def test_js_removed_node_test_forms_fail(self):
        for line in ("describe('x', () => {", "  await t.test('x', () => {", "  assert(ok);", "  assert.strict.equal(a, 1);"):
            with self.subTest(line=line):
                diff = "@@ -1 +0,0 @@\n-" + line + "\n"
                self.assertEqual(len(test_guard.check_unified_diff("a.test.js", "js", diff)), 1)

    def test_parse_agreed_override_requires_valid_jira_key(self):
        self.assertEqual(
            test_guard.parse_agreed_override("KEY-123: change timeout\n\nStatements-Change-Agreed: KEY-123\n"),
            "KEY-123",
        )
        self.assertEqual(
            test_guard.parse_agreed_override("Statements-Change-Agreed:   CCM-42  \n"),
            "CCM-42",
        )
        self.assertIsNone(test_guard.parse_agreed_override("Statements-Change-Agreed: yes"))
        self.assertIsNone(test_guard.parse_agreed_override("Statements-Change-Agreed: inf-6822"))
        self.assertIsNone(test_guard.parse_agreed_override("Statements-Change-Agreed:"))
        self.assertIsNone(test_guard.parse_agreed_override("Regular commit without trailer"))


if __name__ == "__main__":
    unittest.main()
