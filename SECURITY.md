# Security Policy

## Supported scope

This repository provides an authentication library, an Express integration, and a demonstration browser client. Security reports should cover the code in this repository and its documented integration behavior.

## Reporting a vulnerability

Do not publish an unpatched vulnerability in a public issue. Use GitHub's private security advisory workflow for this repository and include:

- Affected component and version
- Reproduction steps or a minimal proof of concept
- Expected and observed behavior
- Suggested remediation, when available

The maintainers will acknowledge reports, assess severity, prepare a fix, and coordinate disclosure.

## Security expectations

- Keep secrets outside source control and use a secret manager in production.
- Use HTTPS for browser and API traffic.
- Apply the Prisma migrations before starting production.
- Use PostgreSQL-backed rate limiting for horizontally scaled deployments.
- Configure Resend and verified sender identity before enabling production email flows.
- Restrict `TRUST_PROXY_HOPS` to the exact trusted proxy path.
- Review application authorization separately from authentication; this package does not authorize application data.
- Run the test suite, dependency audit, and an independent security review before a production release.

## Out of scope

- Security of a host application's custom routes or data model
- Security of third-party provider accounts or infrastructure
- A claim of regulatory compliance or certification
- Vulnerabilities that require a user to disclose their own secrets
