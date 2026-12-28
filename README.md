# alternative-github-actions-marketplace

Alternative for the GitHub Marketplace, hosting my own version with more information and some default filtering that the official marketplace is missing

[![Install - VS Code](https://img.shields.io/badge/Install-VS%20Code-007ACC)](https://marketplace.visualstudio.com/items?itemName=RobBos.actions-marketplace) [![VS Code installs](https://vsmarketplacebadges.dev/installs-short/RobBos.actions-marketplace.svg?label=VS%20Code%20installs)](https://marketplace.visualstudio.com/items?itemName=RobBos.actions-marketplace) [![Install - Open VSX](https://img.shields.io/badge/Install-Open%20VSX-00B4D8?logo=openvsx)](https://open-vsx.org/extension/RobBos/actions-marketplace) [![Open VSX downloads](https://img.shields.io/open-vsx/dt/RobBos/actions-marketplace?label=Open%20VSX%20downloads)](https://open-vsx.org/extension/RobBos/actions-marketplace)

## Components

This repository consists of four main components:

### Frontend Application

**[Frontend](src/frontend/README.md)** - React-based web interface for browsing and searching GitHub Actions

- Browse over 20,000+ GitHub Actions
- Search by action name or owner
- Filter by action type (Node/JavaScript, Docker, Composite)
- View detailed action information including dependents count
- View action README files

### Backend API

**[Backend API](src/backend/README.md)** - Azure Functions API for serving action metadata

- RESTful API endpoints
- Azure Table Storage integration
- Authentication and authorization

### VS Code Extension

**[VS Code Extension](vscode-extension/README.md)** - Browse the marketplace from
your editor, and give AI agents the real latest version and commit SHA of any action

- Contributes language model tools so GitHub Copilot resolves action versions
  instead of recalling stale ones from training data
- Caches a compact snapshot of the whole dataset locally, refreshed at most once
  a day, so search and version lookups work offline
- Stats and search panel mirroring the website, plus copy/insert of SHA-pinned
  `uses:` values

### Client Package

**[@devops-actions/actions-marketplace-client](src/backend/README.md)** - Client library for uploading GitHub Actions metadata to the marketplace API

- [Installation and Usage](src/backend/README.md#installation)
- [Release Documentation](src/backend/README.md#releasing-a-new-version) - How to publish new versions of the client package

### GitHub Action security review skill

The [review skill](.github/skills/github-action-security-review/SKILL.md) helps
inspect JavaScript, composite and Docker action implementations, dependencies,
network flows, caller permissions and footprint. It defaults to static,
read-only inspection and does not authorize network access or execute target code.
Reports compare documented access claims with implementation, summarize verified
findings separately from uncertainties, and offer applicable dependency-scan
options for user approval rather than running them automatically. A coverage
ledger tracks external references and unknown transitive dependencies; findings
separate confidence in observed behavior from confidence in exploitability.

This [repository](https://github.com/devops-actions/alternative-github-actions-marketplace)
is the canonical source, not an automatic organization-wide installation or
hosted review service. For a supported Copilot host, copy the entire
`.github/skills/github-action-security-review` directory from a reviewed commit
into the target repository's `.github/skills/`, or into
`~/.copilot/skills/` for personal use. Record the source repository and commit,
and review changes before updating the copy. A feature-branch version is not
available from the default branch until merged. See GitHub's
[skill installation guidance](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills)
for host support and locations.

#### Install with Agent Package Manager

With [Microsoft APM](https://microsoft.github.io/apm/getting-started/installation/),
initialize a new consumer project for Copilot if it does not already have an
`apm.yml`. Replace `<reviewed-commit-sha>` with the full 40-character commit
SHA of a reachable revision containing this skill:

```shell
apm init -y --target copilot
apm install 'devops-actions/alternative-github-actions-marketplace/.github/skills/github-action-security-review#<reviewed-commit-sha>' --target copilot
```

For an existing APM project, omit `apm init` and add the dependency with the
install command. APM records the reference in `apm.yml`, locks the resolved
commit and file hashes in `apm.lock.yaml`, and deploys the skill for Copilot at
`.agents/skills/github-action-security-review/`. Commit the manifest and
lockfile; teammates can restore them with `apm install --frozen --target copilot`.
To update, review the new revision and change the pinned SHA deliberately. A
pin records the selected content; it is not a security guarantee. See APM's
[package references](https://microsoft.github.io/apm/consumer/install-packages/)
and [target locations](https://microsoft.github.io/apm/consumer/choose-harnesses/).

This installs directly from Git, not a skill registry. The selected commit must
be accessible and contain the skill; use a reviewed merged commit for a durable
default-branch reference after this change is merged.

Invoke it with a target and revision, for example: "Use
github-action-security-review to review this action repository at the checked-out
commit, offline; do not execute its code." The [offline evaluation suite](tests/github-action-security-review/README.md)
uses synthetic fixtures; its mechanical checker does not replace semantic review.

The skill and evaluation suite originated in
[devops-actions/.github at commit cf695e5](https://github.com/devops-actions/.github/commit/cf695e52697ee0faa77634aa0ac62752efb53cf4).

## Architecture

The application is deployed to Azure using:
- **Azure Static Web Apps** (Free tier) - Hosts the frontend
- **Azure Functions** (Consumption plan) - Hosts the backend API
- **Azure Table Storage** - Stores action metadata
- **Private Azure Blob Storage** - Stores oversized action payloads and the separate precomputed overview and versions feeds
