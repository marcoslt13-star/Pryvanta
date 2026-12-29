import type { ExportTableQuery } from "./export-table-queries";

/**
 * The titles of the Brazilian market already held: each table after the one it
 * references. Kept beside `export-table-queries.ts` so that file stays under
 * the line ceiling.
 */
export const BR_POSITION_EXPORTS: readonly ExportTableQuery[] = [
  {
    // References currencies only.
    key: "br_assets",
    sql: "SELECT * FROM br_assets WHERE user_id = $1 ORDER BY name, id",
  },
  {
    key: "br_opening_loads",
    sql: "SELECT * FROM br_opening_loads WHERE user_id = $1 ORDER BY created_at, id",
  },
  {
    key: "br_applications",
    sql: "SELECT * FROM br_applications WHERE user_id = $1 ORDER BY created_at, id",
  },
  {
    key: "br_valuations",
    sql: "SELECT * FROM br_valuations WHERE user_id = $1 ORDER BY application_id, valuation_date",
  },
  {
    // Oldest first: a reversal follows the movement it names.
    key: "br_events",
    sql: "SELECT * FROM br_events WHERE user_id = $1 ORDER BY created_at, id",
  },
  {
    key: "br_event_allocations",
    sql: "SELECT * FROM br_event_allocations WHERE user_id = $1 ORDER BY event_id, id",
  },
];
