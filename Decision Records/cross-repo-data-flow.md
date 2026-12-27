# Cross-Repository Data Flow

Last checked against the workflows on 2026-12-27.

```mermaid
flowchart TD
  scraper["github-azure-devops-marketplace-extension-news<br/>.NET scraper"]
  blob[("Azure Blob Storage<br/>actions.json, status.json")]
  news["github-actions-marketplace-news<br/>Hugo blog and RSS"]
  checks["actions-marketplace-checks<br/>PowerShell analysis"]
  api["This repository: Functions API<br/>Table storage and payload blobs"]
  feeds[("Precomputed feeds<br/>snapshot, versions")]
  web["Frontend"]
  vscode["VS Code extension"]
  mcp["MCP server"]

  scraper -->|actions.json| blob
  scraper -->|posts| news
  blob <-->|reads actions.json, reads and writes status.json| checks
  checks -->|client package| api
  api --> feeds
  feeds -->|/actions/snapshot| web
  feeds -->|/actions/versions| vscode
  api --> mcp
```

| Repository | Role | Schedule |
| --- | --- | --- |
| `rajbos/github-azure-devops-marketplace-extension-news` | Scrapes the marketplace per character shard, consolidates the result and posts news | `deploy.yml` every 8 hours, `scan-org-actions.yml` daily |
| `rajbos/actions-marketplace-checks` | Mirrors and inspects each action, maintains `status.json` | Analyze, Update Mirrors and release refresh hourly; repo info every 2 hours; descriptions every 6 hours |
| `devops-actions/alternative-github-actions-marketplace` | Stores and serves the records | `StatsWarmup` every 8 hours, `SnapshotWarmup` every 6, `VersionsWarmup` daily |
| `devops-actions/github-actions-marketplace-news` | Publishes the posts to GitHub Pages | On push |

## Points to know

- Records reach the API along two paths. `api-upsert.yml` uploads every 6 hours,
  and the Analyze, Update Mirrors, release refresh, repo info and both description
  workflows also push their own changes after consolidating.
- Those workflows install `@devops-actions/actions-marketplace-client` from
  GitHub Packages. If that install fails, all of them lose the API update.
- The scraper consolidates only after its shards finish, so a hung shard stops
  both `actions.json` and the news posts.
- Several workflows update the same `status.json`; see issue 246 in
  `rajbos/actions-marketplace-checks`.
- Clients that need every record must page `/actions/list`. Everything else
  should use a precomputed feed or `/actions/stats`.
