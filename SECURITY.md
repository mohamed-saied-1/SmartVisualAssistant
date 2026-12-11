# Security policy

## Supported scope

Security reports for the current default branch are welcome.

## Reporting a vulnerability

Please do not publish credentials, private images, or exploitable details in a public issue. Use GitHub's **Report a vulnerability** feature (private vulnerability reporting) when it is enabled for this repository. If private reporting is not enabled, open a minimal issue requesting a private contact channel without including exploit details.

## Security expectations

- Keep the API bound to loopback for local use unless a reviewed deployment design says otherwise.
- Do not commit `.env` files, tokens, private keys, credentials, or private model/data files.
- Keep upload limits and image validation enabled.
- Review dependency alerts and CodeQL findings before merging.
