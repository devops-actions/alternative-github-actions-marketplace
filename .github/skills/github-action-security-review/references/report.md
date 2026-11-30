# Report contract

Use these headings in order. Keep empty sections with "Not observed in reviewed
scope", "Not applicable" or "Unknown" and a reason. Cite `path:line` or
`path:start-end` from the exact reviewed commit; link to that commit where possible.
For settings/API observations cite the source and retrieval date instead. Never
include secret values. Split large tables per action; do not omit nested actions.

## Scope and verdict

Repository, commit, date, subpaths/actions, dirty state, available evidence,
offline/network mode, exclusions, top risks and adoption/maintenance decision
with conditions. Distinguish verified facts from inference.

## Capabilities

| Action / metadata | Runtime and pre/main/post | What it does / side effects | Outputs | Required capabilities / caller assumptions | Evidence |
|---|---|---|---|---|---|

Include local/nested reachability, shipped bundle versus source, Docker build
versus runtime, and unavailable external action implementations.

## Inputs and source-to-sink flows

| Action / input or other source | Required / default | Attacker control / caller conditions | Validation / transformations | Consumer and sink | Result / evidence |
|---|---|---|---|---|---|

Every declared input gets a row, including unused inputs. Include event/env/file
sources and benign argument-array/data flows; required metadata is not validation.
Connect source and sink citations rather than listing disconnected grep matches.

## Dependencies

| Component / direct or transitive | Build / runtime | Vendored, bundled or fetched | Declared / resolved identity | Pin / integrity / enforcement | Gaps / evidence |
|---|---|---|---|---|---|

Include recursive uses, package trees, binaries/images/installers, opaque code,
bundle/source divergence and unknown advisory status. Do not invent CVEs.

## Network egress

| Category / destination (static or dynamic) | Method / protocol | Data / credentials sent or received | Trigger / validation / redirects | Responsible code / evidence |
|---|---|---|---|---|

Separate third-party uploads/telemetry, downloads, GitHub API/artifacts/caches
and local artifacts. List unknown hosts and unresolved dependency egress.

## Sizes

| Metric / category | Value / units | Method / revision | Included / excluded / uncertainty |
|---|---|---|---|

Separate tracked snapshot, GitHub API KB, checkout, Git history, generated/bundled
code, binaries/assets, LFS/submodules, fetched dependencies/artifacts and
images/runner footprint. Unknown is preferable to a made-up size.

## Findings

Order by risk. Each finding has an ID, title, kind (vulnerability, conditional
risk, hardening or observation), severity (critical/high/medium/low/info),
confidence (high/medium/low), attacker-controlled source, feasible path/sink,
prerequisites/guards, impact, exact evidence, uncertainty and targeted fix.
Separate absence of evidence from evidence of absence. Do not label every network
operation exfiltration or every untrusted input command injection.

## Repository and caller controls

Observed controls and gaps, effective permissions and caller restrictions,
privileged triggers, self-hosted runners, releases/provenance, update practices,
and inaccessible settings. State which concerns belong to consumers rather
than the action publisher.

## Unknowns and limitations

Unresolved dynamic targets, external/transitive code, opaque bundles/images,
unread settings, missing runtime observations, skipped scans/lookups, size gaps
and scope exclusions. State that static review cannot guarantee integrity or
absence of malicious behavior.

## Recommended actions

Prioritized fixes and adoption conditions with owners (publisher/consumer),
verification needed and residual risk. No automatic changes or tool execution.
