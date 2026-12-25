/**
 * Where the server reads Pryvanta releases from.
 *
 * `null` because Pryvanta has no release infrastructure of its own yet, so no
 * request is made whatever `UPDATE_CHECK_ENABLED` says. It is a constant rather
 * than a setting so that turning updates on is a reviewed change:
 * `docs/future-plans/pryvanta-update-infrastructure.md`.
 */
export const UPDATE_SOURCE_URL: string | null = null;
