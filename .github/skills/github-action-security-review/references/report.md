# Report contract

Use these headings in order. Keep empty sections with "Not observed in reviewed
scope", "Not applicable" or "Unknown" and a reason. Cite repository-relative
`path:line` or `path:start-end` from the exact reviewed commit for all file
evidence and responsible code paths; never include absolute local paths. Link
to that commit where possible. For settings/API observations cite the source and
retrieval date instead. Never include secret values. Split large tables per
action; do not omit nested actions.

## Scope and verdict

Repository, commit, date, subpaths/actions, dirty state, available evidence,
offline/network mode, exclusions, top risks and adoption/maintenance decision
with conditions. Distinguish verified facts from inference.

## Findings summary

Give a concise, prominent summary of confirmed vulnerabilities, unverified
risks and observations, including when none were confirmed in the reviewed
scope. Link IDs to detailed findings and highlight evidence-supported severities
using the exact labels `🔴 CRITICAL`, `🟠 HIGH`, `🟡 MEDIUM`, `⚪ LOW`, or a
Markdown callout. Do not equate no confirmed findings with safety.

## Capabilities

| Action / metadata | Runtime and pre/main/post | What it does / side effects | Outputs | Required capabilities / caller assumptions | Evidence |
|---|---|---|---|---|---|

Include local/nested reachability, shipped bundle versus source, Docker build
versus runtime, and unavailable external action implementations.

## Documented access vs implementation

| Action / documented claim | Claim evidence | Metadata and implementation | Implementation evidence | Comparison / caller requirements |
|---|---|---|---|---|

For each action compare README claims on permissions, token scope and reads,
writes, API calls and other side effects with metadata and reachable code.
Explain matched claims and mismatches with their conditions. Cite both sides;
when documentation or implementation is missing, ambiguous or opaque, identify
the gap rather than inventing a comparison. Distinguish caller workflow
permissions and explicitly supplied credentials from action metadata, which
does not grant permissions. Cover nested actions independently when applicable.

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

## Coverage-completion ledger

| Parent / reference | Requested / resolved ref | Status | Reason / evidence |
|---|---|---|---|

List every discoverable external action, reusable workflow and direct or
transitive dependency separately, including refs in inspected external code.
Use exactly `inspected`, `unavailable` or `out of scope` for the status and
give the reason and repository-relative evidence. Differentiate a known ref
from an inspected implementation. Record opaque or missing dependency trees as
unknown frontiers; do not suggest undiscoverable transitives were enumerated.
State the scope and whether the ledger is complete for discoverable refs.

## Dependency-tree scan options

List detected manifests and lockfiles with repository-relative evidence. Offer
copyable commands only for detected ecosystems and available input formats;
state the working directory relative to the repository root and prerequisites.
For example, where applicable: `npm audit`, `pip-audit -r requirements.txt`,
`dotnet list package --vulnerable --include-transitive`, `govulncheck ./...`,
`cargo audit`, `bundle audit`, or `composer audit`. Adapt to actual manifests,
lockfiles and installed tool versions; do not suggest `requirements.txt` if it
is absent. If none are detected, say so without inventing a scan.

Explain each option's direct/transitive and advisory coverage limits, required
tools, possible network/registry disclosures, and possible file changes or
dependency resolution. A package scan does not establish shipped bundle
contents, runtime downloads, exploitability or safety. Ask whether the user
wants help running the options; offering them is not permission to run scans,
install tools, execute target code or use the network. Any subsequent action
requires explicit authorization and the safety checks in the skill.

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

Order by risk. Each finding has an ID, title, kind (confirmed vulnerability,
unverified conditional risk, hardening or observation), behavior confidence
(high/medium/low), exploitability confidence (high/medium/low or unknown),
source, path/sink, prerequisites/guards, impact, exact evidence, uncertainty
and targeted fix where applicable. Explain both confidence assessments:
confidence in observed behavior is not confidence in exploitation. If an
unsafe downstream sink, attacker control, impact or necessary condition has
not been established, explicitly report exploitability as unknown. Assign a severity
only when evidence supports it; otherwise explicitly say severity is
unassessed and explain the missing evidence. For each severity-rated finding
use a Markdown callout or the exact label `🔴 CRITICAL`, `🟠 HIGH`, `🟡 MEDIUM`
or `⚪ LOW`. Separate absence of evidence from evidence of absence. Do not
label every network operation exfiltration or every untrusted input command
injection. A heuristic scanner is not a sanitizer or security boundary.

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
