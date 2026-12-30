"""Unit tests for ci/test_guard.py."""
import unittest
import test_guard


class TestFileKind(unittest.TestCase):
    def test_recognizes_guarded_kinds(self):
        self.assertEqual(test_guard.test_file_kind("internal/sweeper/features/stuck.feature"), "feature")
        self.assertEqual(test_guard.test_file_kind("internal/sweeper/sweeper_test.go"), "go")
        self.assertEqual(test_guard.test_file_kind("tests/test_api.py"), "py")
        self.assertEqual(test_guard.test_file_kind("pkg/api_test.py"), "py")
        self.assertEqual(test_guard.test_file_kind("src/app.test.ts"), "js")
        self.assertEqual(test_guard.test_file_kind("src/app.spec.jsx"), "js")

    def test_ignores_vendor_and_production_files(self):
        self.assertIsNone(test_guard.test_file_kind("vendor/foo/bar_test.go"))
        self.assertIsNone(test_guard.test_file_kind("node_modules/x/a.test.js"))
        self.assertIsNone(test_guard.test_file_kind("internal/sweeper/sweeper.go"))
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

    def test_go_removed_func_and_assertion_and_added_skip(self):
        diff = (
            "@@ -5,3 +5,2 @@\n"
            "-func TestOld(t *testing.T) {\n"
            "-    t.Fatalf(\"boom\")\n"
            "+func TestNew(t *testing.T) {\n"
            "+    t.Skip(\"flaky\")\n"
        )
        issues = test_guard.check_unified_diff("x_test.go", "go", diff)
        self.assertEqual(len(issues), 3)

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

        go_diff = (
            "@@ -5,3 +5,2 @@\n"
            "-func TestOld(t *testing.T) {\n"
            '-    t.Fatalf("boom")\n'
            "+func TestRenamed(t *testing.T) {\n"
            '+    t.Skip("flaky")\n'
        )
        issues = test_guard.check_unified_diff("x_test.go", "go", go_diff, allow_edits=True)
        self.assertEqual(len(issues), 1)
        self.assertIn("Skipping Go test", issues[0][1])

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
