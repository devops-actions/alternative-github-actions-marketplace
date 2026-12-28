# Releasing the VS Code extension

The extension is published as `RobBos.actions-marketplace`, with the same publisher
and token-free setup as
[ai-engineering-fluency](https://github.com/rajbos/ai-engineering-fluency).

## One-time setup

1. **GitHub:** the environment `open-vsx` exists in this repository and allows only the
   `main` branch.
2. **VS Code Marketplace:** open the `RobBos` publisher on the
   [management page](https://marketplace.visualstudio.com/manage), go to
   **Trusted Publishing** and create a policy:

   | Field | Value |
   |---|---|
   | Policy name | `actions-marketplace release` |
   | Repository owner | `devops-actions` |
   | Repository | `alternative-github-actions-marketplace` |
   | Workflow | `vscode-extension-release.yml` |
   | Environment | leave empty |

3. **Open VSX:** follow [First release](#first-release). Open VSX only accepts a trusted
   publisher for an extension that already has a published version.

## First release

1. Run the **Release VS Code Extension** workflow from `main` with **Publish to Open VSX**
   turned off.
2. Download `actions-marketplace.vsix` from the GitHub release it created, and publish that
   file to Open VSX by hand, signed in as an owner of the `RobBos` namespace.
3. Add a [trusted publisher](https://open-vsx.org/user-settings/trusted-publishers) for
   `RobBos.actions-marketplace`:

   | Field | Value |
   |---|---|
   | Organization or user name | `devops-actions` |
   | Repository name | `alternative-github-actions-marketplace` |
   | Workflow filename | `vscode-extension-release.yml` |
   | Environment name | `open-vsx` |

From the second release on, the workflow publishes to both.

## Every release

1. In a PR, set the new version in `package.json` (run `npm version <version>
   --no-git-tag-version` so the lockfile follows) and add a `## <version>` section to
   `CHANGELOG.md`. The workflow stops when that section is missing.
2. After merging, run the **Release VS Code Extension** workflow from `main`.

The workflow builds and attests one VSIX, attaches it to a GitHub release tagged
`vscode/v<version>`, and publishes that same file. Running it again for a version that
is already published skips the publish step.

Let the workflow create the GitHub release. A release you create by hand also triggers
`publish-npm.yml`, which publishes the backend package.
