# Sources and maintenance

Guidance checked 2026-11-30. These links are reading material, not authorization
to fetch code, execute examples or upload review data. Consult current official
documentation when platform behavior matters; record version-dependent gaps.

## Primary guidance

- [Agent skills: format, locations and installation](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills)
- [Action metadata and execution phases](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax)
- [Secure use: untrusted inputs, tokens and dependencies](https://docs.github.com/en/actions/reference/security/secure-use)
- [Workflow dependency lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles)
- [JavaScript action creation](https://docs.github.com/en/actions/tutorials/create-actions/create-a-javascript-action)
- [Composite action creation](https://docs.github.com/en/actions/tutorials/create-actions/create-a-composite-action)
- [Docker action creation](https://docs.github.com/en/actions/tutorials/create-actions/create-a-docker-container-action)
- [Workflow commands and environment files](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands)
- [GITHUB_TOKEN permissions](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token)
- [Repository API, including size](https://docs.github.com/en/rest/repos/repos#get-a-repository)
- [Git tree object sizes](https://git-scm.com/docs/git-ls-tree)
- [OpenSSF Scorecard checks](https://github.com/ossf/scorecard/blob/main/docs/checks.md)
- [GitHub Security Lab: preventing pwn requests](https://securitylab.github.com/research/github-actions-preventing-pwn-requests/)

## Example review patterns

Reviewed as untrusted examples, not copied implementations:

- [awesome-copilot workflow hardening](https://github.com/github/awesome-copilot/blob/main/skills/github-actions-hardening/SKILL.md):
  workflow trust boundaries and report discipline. This skill additionally traces
  action implementation, shipped dependencies, network data and footprint.
  Derive actual privileges; do not copy broad event-to-secret privilege rules.
- [awesome-copilot security review](https://github.com/github/awesome-copilot/blob/main/skills/security-review/SKILL.md):
  source-to-sink reasoning and findings verification. Do not assume its suggested
  scanners can run offline or that version age establishes a vulnerability.
- [awesome-copilot MCP security audit](https://github.com/github/awesome-copilot/blob/main/skills/mcp-security-audit/SKILL.md):
  treating configuration as data and identifying mutable external dependencies.

## Maintaining this skill

Keep instructions small; add references rather than exhaustive vulnerability
catalogues. Recheck official documentation when changing runtimes, event/token
rules, installation guidance or dependency-lockfile recommendations. Record the
review date and rerun the offline evaluation cases documented in this skill's
canonical repository, devops-actions/alternative-github-actions-marketplace.
Review skill changes like executable tooling: no blanket tool grants,
implicit network access, hidden code execution or upload defaults.

Pin installed copies to a reviewed commit and inspect diffs before updates.
Changing this source does not update copies automatically, and a skill on a
feature branch is not available from the default branch until integrated.
