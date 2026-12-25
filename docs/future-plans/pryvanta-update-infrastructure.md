# Pryvanta update infrastructure

Status: not started, and not authorised. Both update mechanisms are off.

## Current state

| Mechanism | Switch | Effect while off |
|---|---|---|
| Server release check | `UPDATE_SOURCE_URL` in `backend/src/updates/update-source.ts` is `null` | No request, no stored release is served, no banner. `UPDATE_CHECK_ENABLED` cannot turn it on. |
| Windows application updater | `UPDATE_FEED_ENABLED` in `desktop/src/shell/update-feed.ts` is `false` | electron-updater is never configured; the tray item is disabled. |

The `publish` block of `desktop/electron-builder.yml` names
`marcoslt13-star/Pryvanta`. It only records where a build would be published.

Nothing pulls code from Monize: there is no sync workflow and no upstream
remote is configured by the repository. Taking a change from Monize is a manual,
reviewed merge, so that it cannot silently replace Pryvanta's own code.

## Needed before turning updates on

1. A release location that installations can read without credentials. The
   source repository is private, so its releases cannot serve this.
2. A release process for Pryvanta: versioning, release notes, signed Windows
   installer (the existing signing steps run only for the upstream owner).
3. Published `ghcr.io/marcoslt13-star/pryvanta-*` images; the compose files and
   the chart name them and none has been published.
4. Validation that an upgrade from one Pryvanta version to the next keeps the
   data, then the two switches above, in one reviewed change.
