# Repository operations

## Recommended GitHub settings after the first push

1. Set `main` as the default branch.
2. Add branch protection for `main`.
3. Require pull requests before merging.
4. Require the `CI / backend` and `CI / frontend` status checks.
5. Require conversations to be resolved before merging.
6. Enable the dependency graph, Dependabot alerts, and private vulnerability reporting.
7. Keep the CodeQL workflow enabled.

## Automation installed in this repository

| Automation | Trigger | Purpose |
|---|---|---|
| CI | Push / pull request | Backend tests; frontend tests, typecheck, build |
| CodeQL | Push / pull request / weekly schedule | Static code security analysis |
| Dependency Review | Pull request | Review vulnerable dependency changes |
| Dependabot | Weekly | Update pip, npm, and GitHub Actions dependencies |
| pre-commit | Local commit | Formatting hygiene, YAML/JSON validation, key detection, large-file checks |

## Publish from Windows

The companion `Prepare-SmartVisualAssistant-GitHub.ps1` script stages an allowlisted project tree, installs the repository metadata and screenshots, writes a publish audit report, and creates a ZIP archive. It can optionally create and push a **public** GitHub repository using GitHub CLI when called with `-Publish`.
