# Releasing the VS Code extension

The extension is published as `RobBos.actions-marketplace`, with the same publisher
and token-free setup as
[ai-engineering-fluency](https://github.com/rajbos/ai-engineering-fluency).

## One-time setup

1. **VS Code Marketplace:** on the `RobBos` publisher, add a Trusted Publishing
   policy for the repository `devops-actions/alternative-github-actions-marketplace`
   and the workflow file `vscode-extension-release.yml`, without an environment.
2. **Open VSX:** on the `RobBos` namespace, add a
   [trusted publisher](https://open-vsx.org/user-settings/trusted-publishers) for the
   same repository and workflow file, with the environment `open-vsx`.
3. **GitHub:** create the environment `open-vsx` in this repository and allow only the
   `main` branch.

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
