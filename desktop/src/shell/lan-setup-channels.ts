/**
 * The "Set up another device" window's IPC, all of it. `lan-setup-preload.ts`
 * carries its own copy of these names (a sandboxed preload cannot load this
 * module); `lan-setup-preload.spec.ts` holds the copies equal.
 */
export const LAN_SETUP_CHANNELS = {
  view: "pryvanta-lan:view",
  saveRoot: "pryvanta-lan:save-root",
  replaceRoot: "pryvanta-lan:replace-root",
  changed: "pryvanta-lan:changed",
} as const;
