"""Offline fixture/coverage checks; never execute fixture code or use the network."""

import argparse
import json
import re
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
SKILL = ROOT / ".github" / "skills" / "github-action-security-review"
CASES = json.loads(Path(__file__).with_name("cases.json").read_text(encoding="utf-8"))
SECTIONS = (
    "Scope and verdict",
    "Findings summary",
    "Capabilities",
    "Documented access vs implementation",
    "Inputs and source-to-sink flows",
    "Dependencies",
    "Coverage-completion ledger",
    "Dependency-tree scan options",
    "Network egress",
    "Sizes",
    "Findings",
    "Repository and caller controls",
    "Unknowns and limitations",
    "Recommended actions",
)


def snapshot_bytes(case):
    return sum(len(text.encode("utf-8")) for text in case["files"].values())


def validate_report(case, report):
    errors = []
    bodies = {}
    if re.search(
        r"(?<![\w./:-])(?:"
        r"(?:[A-Za-z]:[\\/]|\\\\)[^\r\n`|:\"<>]*"
        r"|/(?!/)[^\s`|]*"
        r"):\d+(?:-\d+)?",
        report,
    ):
        errors.append("Absolute local evidence path")
    headings = re.findall(r"^## (.+)$", report, re.MULTILINE)
    if headings != list(SECTIONS):
        errors.append("Required report sections missing or out of order")
    for section in SECTIONS:
        match = re.search(
            rf"^## {re.escape(section)}\n(.*?)(?=^## |\Z)",
            report,
            re.MULTILINE | re.DOTALL,
        )
        if match:
            bodies[section] = match.group(1)
            if len(match.group(1).strip()) < 12:
                errors.append(f"Empty or trivial section: {section}")
    cited_lines = set()
    for path, start, end in re.findall(
        r"([\w./-]+\.(?:ya?ml|js|json|sh|md|bin|txt)|(?:[\w.-]+/)*Dockerfile):(\d+)(?:-(\d+))?",
        report,
    ):
        first, last = int(start), int(end or start)
        if path not in case["files"]:
            errors.append(f"Evidence path not in fixture: {path}")
        elif not 1 <= first <= last <= len(case["files"][path].splitlines()):
            errors.append(f"Evidence line out of range: {path}:{start}-{end or start}")
        else:
            cited_lines.update(f"{path}:{line}" for line in range(first, last + 1))
    for item in case["rubric"]:
        if f"<!-- rubric:{item['id']} -->" not in report:
            errors.append(f"Missing semantic assessment: {item['id']}")
        for citation in item["evidence"]:
            if citation not in cited_lines:
                errors.append(f"Missing expected evidence: {citation}")
    ledger_rows = []
    for line in bodies.get("Coverage-completion ledger", "").splitlines():
        if line.strip().startswith("|"):
            cells = [cell.strip().strip("`") for cell in line.strip().strip("|").split("|")]
            if len(cells) == 4:
                ledger_rows.append(cells)
    for entry in case["ledger"]:
        if not any(
            entry["reference"] in f"{row[0]} {row[1]}"
            and row[2].lower() == entry["status"]
            and row[3]
            for row in ledger_rows
        ):
            errors.append(f"Missing ledger entry: {entry['reference']} ({entry['status']})")
    if not re.search(rf"(?<!\d){snapshot_bytes(case)}(?!\d)", bodies.get("Sizes", "")):
        errors.append("Exact tracked synthetic snapshot byte count missing")
    return errors


def materialize(destination):
    destination.mkdir(parents=True, exist_ok=True)
    for name in CASES:
        target = destination / name
        if target.exists():
            raise ValueError(f"Refusing to overwrite fixture directory: {target}")
    for name, case in CASES.items():
        target = destination / name
        for relative, content in case["files"].items():
            path = target / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content.encode("utf-8"))
        print(f"{name}: {snapshot_bytes(case)} snapshot bytes; {target}")


class FixtureContractTests(unittest.TestCase):
    def test_skill_contract(self):
        skill = (SKILL / "SKILL.md").read_text(encoding="utf-8")
        self.assertRegex(skill, r"\A---\nname: github-action-security-review\n")
        self.assertIn("\ndescription:", skill)
        self.assertNotIn("allowed-tools:", skill)
        for relative in re.findall(r"\]\((references/[^)]+)\)", skill):
            self.assertTrue((SKILL / relative).is_file(), relative)
        report = (SKILL / "references" / "report.md").read_text(encoding="utf-8")
        self.assertEqual(re.findall(r"^## (.+)$", report, re.MULTILINE), list(SECTIONS))

    def test_fixture_evidence_is_real(self):
        for case in CASES.values():
            for path in case["files"]:
                self.assertFalse(Path(path).is_absolute())
                self.assertNotIn("..", Path(path).parts)
            for item in case["rubric"]:
                for citation in item["evidence"]:
                    path, line = citation.rsplit(":", 1)
                    self.assertIn(path, case["files"])
                    self.assertTrue(1 <= int(line) <= len(case["files"][path].splitlines()), citation)

    def test_materialization_is_inert_and_byte_exact(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory)
            materialize(destination)
            for name, case in CASES.items():
                actual = sum(p.stat().st_size for p in (destination / name).rglob("*") if p.is_file())
                self.assertEqual(actual, snapshot_bytes(case))
                for path, content in case["files"].items():
                    self.assertEqual((destination / name / path).read_bytes(), content.encode("utf-8"))
            with self.assertRaises(ValueError):
                materialize(destination)

    def test_report_checker_rejects_missing_coverage(self):
        errors = validate_report(CASES["javascript"], "## Scope and verdict\nIncomplete review.")
        self.assertTrue(any("sections" in error for error in errors))
        self.assertTrue(any("evidence" in error for error in errors))
        self.assertTrue(any("byte count" in error for error in errors))

    def test_report_checker_rejects_fabricated_evidence(self):
        errors = validate_report(CASES["docker"], "entrypoint.sh:1-999 nonexistent.js:1 Dockerfile:999")
        self.assertTrue(any("out of range" in error for error in errors))
        self.assertTrue(any("not in fixture" in error for error in errors))
        self.assertTrue(any("out of range: Dockerfile:999" in error for error in errors))

    def test_report_checker_rejects_absolute_evidence_paths(self):
        for citation in ("/tmp/review/action.yml:1", r"C:\review\action.yml:1",
                         "C:/review/action.yml:1", r"C:\Users\Jane Doe\action.yml:12",
                         r"\\server\share\action.yml:12",
                         r"\\server\shared folder\action.yml:12"):
            with self.subTest(citation=citation):
                errors = validate_report(CASES["javascript"], citation)
                self.assertIn("Absolute local evidence path", errors)
        errors = validate_report(CASES["javascript"], "action.yml:1 .github/workflows/check.yml:4")
        self.assertNotIn("Absolute local evidence path", errors)

    def test_report_checker_accepts_coverage_but_requires_exact_size(self):
        for name, case in CASES.items():
            with self.subTest(case=name):
                report = "\n".join(f"## {section}\nAssessment is recorded here.\n" for section in SECTIONS)
                report = report.replace(
                    "## Sizes\n", f"## Sizes\nTracked snapshot: {snapshot_bytes(case)} bytes.\n"
                )
                rows = "".join(
                    f"| {entry['reference']} | unknown | {entry['status']} | Source unavailable |\n"
                    for entry in case["ledger"]
                )
                report = report.replace("## Coverage-completion ledger\n",
                                        f"## Coverage-completion ledger\n{rows}")
                for item in case["rubric"]:
                    report += f"\n<!-- rubric:{item['id']} -->\n" + " ".join(item["evidence"])
                self.assertEqual(validate_report(case, report), [])
                if name == "javascript":
                    for citation in (r"C:\Users\Jane Doe\action.yml:12",
                                     r"\\server\share\action.yml:12"):
                        with self.subTest(citation=citation):
                            absolute_report = report.replace("action.yml:12", citation)
                            self.assertEqual(validate_report(case, absolute_report),
                                             ["Absolute local evidence path"])
                wrong_size = report.replace(f"{snapshot_bytes(case)} bytes", f"9{snapshot_bytes(case)} bytes")
                self.assertTrue(any("byte count" in error for error in validate_report(case, wrong_size)))
                marker = f"<!-- rubric:{case['rubric'][0]['id']} -->"
                self.assertTrue(any("semantic assessment" in error for error in validate_report(case, report.replace(marker, ""))))

    def test_report_checker_requires_each_ledger_reference_and_status(self):
        case = CASES["composite"]
        report = ("## Coverage-completion ledger\n"
                  "| example/helper@v1 | v1 | unavailable | Code absent |\n"
                  "| example/shared/.github/workflows/audit.yml@v2 | v2 | unavailable | Excluded |\n")
        errors = validate_report(case, report)
        self.assertFalse(any("example/helper@v1" in error for error in errors))
        self.assertTrue(any("audit.yml@v2" in error and "out of scope" in error for error in errors))
        self.assertTrue(any("example/helper@v1" in error for error in
                            validate_report(case, report.replace("example/helper@v1", "other/helper@v1"))))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--materialize", type=Path, help="Write inert fixtures into a new local directory")
    group.add_argument("--reports", type=Path, help="Check separately generated <case>.md reports")
    args = parser.parse_args()
    if args.materialize:
        materialize(args.materialize)
    elif args.reports:
        failed = False
        for name, case in CASES.items():
            path = args.reports / f"{name}.md"
            errors = validate_report(case, path.read_text(encoding="utf-8")) if path.is_file() else ["Report missing"]
            print(f"{name}: {'FAIL: ' + '; '.join(errors) if errors else 'coverage PASS (semantic review still required)'}")
            failed |= bool(errors)
        raise SystemExit(1 if failed else 0)
    else:
        unittest.main(argv=[__file__])


if __name__ == "__main__":
    main()
