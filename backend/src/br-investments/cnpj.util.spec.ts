import { isValidCnpj, normalizeCnpj } from "./cnpj.util";

describe("CNPJ", () => {
  // The worked example of the official Serpro manual.
  it("accepts the alphanumeric example of the official rule", () => {
    expect(normalizeCnpj("12.abc.345/01de-35")).toBe("12ABC34501DE35");
    expect(isValidCnpj("12ABC34501DE35")).toBe(true);
  });

  it("accepts a numeric CNPJ", () => {
    expect(isValidCnpj("11222333000181")).toBe(true);
  });

  it.each([
    "12ABC34501DE36",
    "11222333000180",
    "12ABC34501DEAB",
    "1222333000181",
    "12abc34501de35",
  ])("refuses %s", (value) => {
    expect(isValidCnpj(value)).toBe(false);
  });
});
