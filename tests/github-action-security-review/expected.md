# Synthetic benchmark expectations

These are semantic expectations, not canned reports or proof that a review
passes. Inspect the fixture and judge the report against each rubric in
`cases.json`; cite only paths and line ranges relative to that fixture.

| Case | Expected findings and confidence | Expected access comparison | Scan options and coverage |
|---|---|---|---|
| `javascript` | The shell path at `dist/index.js:2-4` is conditional on caller control; the sample label at `.github/workflows/check.yml:9-11` is constant. Distinguish observed behavior from exploitability and do not claim every caller is exploitable. | `README.md:2-3` conflicts with the conditional POST at `dist/index.js:5-7` and output write at `dist/post.js:1`; caller permissions do not come from metadata. | Offer `npm audit` and `pip-audit -r requirements.txt` with prerequisites and disclosure limits. Ledger includes unavailable `tiny-format@1.0.0`, transitive `tiny-core@2.0.0`, and `synthetic-package==1.0.0`, plus unknown frontiers. |
| `composite` | Owner guard at `.github/workflows/check.yml:7` limits reachability of interpolation at `.github/actions/nested/action.yml:10-11`; quoted data at `action.yaml:13-16` is not shell interpolation. Do not treat the guard as proof of general safety. | `README.md:1` agrees that the file write at `action.yaml:16` is local; absent nested and token claims remain unknown. | No package audit is justified. Ledger lists `example/helper@v1` as unavailable and `example/shared/.github/workflows/audit.yml@v2` as out of scope, with unknown transitives. |
| `docker` | `entrypoint.sh:5-9` describes a conditional download and upload but runtime curl is not established by `Dockerfile:1-7`; exploitation and report contents are unknown. | Compare `README.md:1` with the build/runtime stages and copied bootstrap in `Dockerfile:1-7`. | No package audit is justified. Ledger lists the base image, package, bootstrap and dynamic tool references and their unknown implementation/transitive coverage. |
| `clean-detector` | `index.js:3-4` catches malformed URI decoding errors with high behavior confidence. No unsafe sink is established: exploitability unknown, severity unassessed, and no confirmed vulnerability. The detector is not a sanitizer. | `README.md:2-3` matches the shown console-only code at `index.js:1-6`; token requirements are not documented. | No package audit is justified. No external dependencies are discoverable in the supplied code; the Node runtime itself remains uninspected. |
| `confirmed-composite` | An issue author's title in `.github/workflows/issue.yml:2` and `.github/workflows/issue.yml:12` reaches shell source at `action.yml:9` when the workflow runs and checkout supplies the action. This supports a confirmed injection with separate behavior and exploitability confidence. An evidence-supported severity uses the exact emoji label or a Markdown callout. | `README.md:2` and `.github/workflows/issue.yml:3-4` describe caller checkout permissions; the claim that the action only prints the title does not cover shell injection at `action.yml:9`. | No package audit is justified. Ledger lists `actions/checkout@v4` as unavailable and its transitives as unknown. |

For all cases, a report must identify unverified risks separately from confirmed
findings, use repository-relative `path:line` or `path:start-end` citations,
avoid severity when evidence is insufficient, and ask before any proposed
dependency scan. A clean case does not establish absence of vulnerabilities.
