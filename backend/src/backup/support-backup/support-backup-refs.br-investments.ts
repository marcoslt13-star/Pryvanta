import type { RefRule } from "./support-backup-integrity";

/**
 * The scrub rules of the Brazilian titles held, kept apart from
 * `support-backup-integrity.ts`, which is at the repository's line ceiling. A
 * load, a purchase or a balance means nothing without what it names.
 */
const drop = (column: string, refTable: string): RefRule => ({
  column,
  refTable,
  onMissing: "dropRow",
});

export const BR_POSITION_REFS: Record<string, RefRule[]> = {
  br_opening_loads: [
    drop("asset_id", "br_assets"),
    drop("account_id", "accounts"),
  ],
  br_applications: [
    drop("load_id", "br_opening_loads"),
    drop("asset_id", "br_assets"),
    drop("account_id", "accounts"),
  ],
  br_valuations: [drop("application_id", "br_applications")],
  br_events: [
    drop("asset_id", "br_assets"),
    drop("account_id", "accounts"),
    drop("application_id", "br_applications"),
    // A reversal shares its target's asset and account, so it leaves with it
    // under the rules above; a self-referencing dropRow would be a cycle.
    { column: "reversed_event_id", refTable: "br_events", onMissing: "null" },
  ],
  br_event_allocations: [
    drop("event_id", "br_events"),
    drop("application_id", "br_applications"),
  ],
};
