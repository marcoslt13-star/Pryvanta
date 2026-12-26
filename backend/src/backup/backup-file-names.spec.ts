import {
  classifyBackupFileName,
  retentionSlot,
  isEncryptedBackupFileName,
  PARTIAL_TIER_NAME,
} from "./backup-file-names";

/**
 * The name is the artifact's identity: retention reads its tier from here, and
 * so does the owner-facing listing. The two used to be one function inside
 * retention, so a listing that grew its own regular expression would have been
 * free to admit something retention would never delete -- or to offer a file
 * for download that this module did not write.
 */
describe("classifyBackupFileName", () => {
  it.each([
    ["pryvanta-backup-daily-2026-04-15.json.gz", "daily", "2026-04-15"],
    ["pryvanta-backup-daily-2026-04-15.mzbe", "daily", "2026-04-15"],
    ["pryvanta-backup-weekly-2026-04-14.json.gz", "weekly", "2026-04-14"],
    ["pryvanta-backup-monthly-26-04.mzbe", "monthly", "2026-04-01"],
    [
      "pryvanta-backup-partial-2026-04-15.json.gz",
      PARTIAL_TIER_NAME,
      "2026-04-15",
    ],
  ])("reads %s as a %s covering %s", (name, tier, day) => {
    expect(classifyBackupFileName(name)).toEqual({
      tier,
      date: new Date(`${day}T00:00:00Z`),
    });
  });

  it.each([
    ".pryvanta-backup-daily-2026-04-15.json.gz.tmp-9f2",
    "pryvanta-backup-daily-2026-04-15.json",
    "pryvanta-backup-daily-2026-04-15.zip",
    "monize-backup-hourly-2026-04-15.json.gz",
    "pryvanta-backup-daily-2026-04-15.json.gz.bak",
    "pryvanta-support-backup-2026-04-15.mzbe",
    "notes.txt",
    "",
  ])("does not recognise %s", (name) => {
    expect(classifyBackupFileName(name)).toBeNull();
  });

  it("rejects a well-shaped name whose date is not a date", () => {
    // The shape matches; the value does not. Retention sorts on this date, so a
    // NaN here would order the whole tier arbitrarily.
    expect(
      classifyBackupFileName("pryvanta-backup-daily-2026-13-45.json.gz"),
    ).toBeNull();
  });

  it("does not match a name that merely contains one", () => {
    expect(
      classifyBackupFileName(
        "copy-of-pryvanta-backup-daily-2026-04-15.json.gz",
      ),
    ).toBeNull();
  });
});

describe("isEncryptedBackupFileName", () => {
  it("reads the envelope extension", () => {
    expect(
      isEncryptedBackupFileName("pryvanta-backup-daily-2026-04-15.mzbe"),
    ).toBe(true);
    expect(
      isEncryptedBackupFileName("pryvanta-backup-daily-2026-04-15.json.gz"),
    ).toBe(false);
  });
});

describe("artifacts written before the rename", () => {
  it("share a retention slot with the same artifact under the new name", () => {
    expect(retentionSlot("monize-backup-daily-2026-04-01.mzbe")).toBe(
      retentionSlot("pryvanta-backup-daily-2026-04-01.mzbe"),
    );
    expect(retentionSlot("monize-backup-daily-2026-04-02.mzbe")).not.toBe(
      retentionSlot("pryvanta-backup-daily-2026-04-01.mzbe"),
    );
  });

  it.each([
    ["monize-backup-daily-2026-04-01.json.gz", "daily"],
    ["monize-backup-weekly-2026-04-14.mzbe", "weekly"],
    ["monize-backup-monthly-26-09.mzbe", "monthly"],
    ["monize-backup-partial-2026-04-04.json.gz", "partial"],
  ])("still classifies %s", (name, tier) => {
    expect(classifyBackupFileName(name)?.tier).toBe(tier);
  });
});
