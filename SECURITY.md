# Security Policy

## Supported versions

Only the latest release / current `main` is supported.

## Reporting a vulnerability

Please report privately via GitHub Security Advisories ("Report a vulnerability" on the Security tab). Do not open a public issue for security problems. You should get a response within a week.

## Deployment notes

- `ADMIN_PASSWORD` must be at least 16 characters in production; the dev password is rejected off localhost.
- Add a Cloudflare rate limiting rule for `/api/admin/login` in addition to the in-Worker throttle.
