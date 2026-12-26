import {
  findDeepLinkArgument,
  MAX_DEEP_LINK_LENGTH,
  parseDeepLink,
} from "./deep-link";

const ORIGIN = "http://127.0.0.1:3380";

describe("parseDeepLink", () => {
  it.each([
    ["pryvanta://open/accounts", `${ORIGIN}/accounts`],
    ["pryvanta://open/accounts/", `${ORIGIN}/accounts/`],
    ["pryvanta://open", `${ORIGIN}/`],
    ["pryvanta://open/", `${ORIGIN}/`],
    ["pryvanta://open?tab=1", `${ORIGIN}/?tab=1`],
    [
      "pryvanta://open/reports/net-worth?range=ytd#top",
      `${ORIGIN}/reports/net-worth?range=ytd#top`,
    ],
    ["PRYVANTA://OPEN/accounts", `${ORIGIN}/accounts`],
    ["pryvanta://open/a%20b", `${ORIGIN}/a%20b`],
  ])("maps %s onto the app origin", (raw, expected) => {
    expect(parseDeepLink(raw, ORIGIN)).toBe(expected);
  });

  it.each([
    // Not the route.
    ["another host", "pryvanta://settings/accounts"],
    ["an empty host", "pryvanta:///accounts"],
    ["no slashes", "pryvanta:open/accounts"],
    ["a host that only starts with open", "pryvanta://opener/accounts"],
    ["a host carrying open as a subdomain", "pryvanta://open.evil.example/x"],
    ["a port", "pryvanta://open:3380/accounts"],
    ["credentials", "pryvanta://user:pw@open/accounts"],
    ["a user only", "pryvanta://user@open/accounts"],
    ["open as the user", "pryvanta://open@evil.example/accounts"],
    ["another scheme", "https://open/accounts"],
    ["a lookalike scheme", "pryvantax://open/accounts"],
    ["the scheme without the separator", "pryvanta:"],
    // Leaving the origin.
    ["a protocol-relative path", "pryvanta://open//evil.example/x"],
    [
      "a protocol-relative path after the query mark",
      "pryvanta://open//evil.example?x",
    ],
    ["a backslash", "pryvanta://open/\\evil.example"],
    ["a backslash pair", "pryvanta://open\\\\evil.example"],
    ["an encoded slash", "pryvanta://open/%2fevil.example"],
    ["an encoded slash, upper case", "pryvanta://open/%2Fevil.example"],
    ["an encoded backslash", "pryvanta://open/%5cevil.example"],
    ["an encoded dot segment", "pryvanta://open/%2e%2e/x"],
    ["a double-encoded slash", "pryvanta://open/%252fevil.example"],
    ["a dot-dot segment", "pryvanta://open/../../etc/passwd"],
    ["a dot segment", "pryvanta://open/./accounts"],
    ["a tab the parser would drop", "pryvanta://open/\t/evil.example"],
    ["a newline", "pryvanta://open/accounts\n"],
    ["a space", "pryvanta://open/ accounts"],
    ["a leading space", " pryvanta://open/accounts"],
    ["a NUL", "pryvanta://open/accounts\u0000"],
    ["a non-ASCII character", "pryvanta://open/accounts\u2215evil"],
    ["a javascript: URL", "javascript:alert(1)"],
    ["a file: URL", "file:///C:/Windows/System32/calc.exe"],
    // Not input at all.
    ["an empty string", ""],
    [
      "an over-long link",
      `pryvanta://open/${"a".repeat(MAX_DEEP_LINK_LENGTH)}`,
    ],
  ])("refuses %s", (_name, raw) => {
    expect(parseDeepLink(raw, ORIGIN)).toBeNull();
  });

  it.each([[undefined], [null], [42], [{ href: "pryvanta://open/x" }]])(
    "refuses a non-string (%p)",
    (raw) => {
      expect(parseDeepLink(raw, ORIGIN)).toBeNull();
    },
  );

  it("never yields a URL off the origin, whatever follows the host", () => {
    const tails = ["/", "//", "/@", "/:", "?", "#", "/%40", "/;", "/~", "/.x"];
    for (const tail of tails) {
      const result = parseDeepLink(
        `pryvanta://open${tail}evil.example`,
        ORIGIN,
      );
      if (result !== null) {
        expect(new URL(result).origin).toBe(ORIGIN);
      }
    }
  });
});

describe("findDeepLinkArgument", () => {
  it("finds the link among Chromium's switches", () => {
    expect(
      findDeepLinkArgument([
        "C:\\Program Files\\Pryvanta\\Pryvanta.exe",
        "--allow-file-access-from-files",
        "PRYVANTA://open/accounts",
      ]),
    ).toBe("PRYVANTA://open/accounts");
  });

  it("answers undefined when there is none", () => {
    expect(findDeepLinkArgument(["Pryvanta.exe", "--quit"])).toBeUndefined();
  });
});
