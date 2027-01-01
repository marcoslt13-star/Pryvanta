import { readLatestPrices } from "./br-treasury-file";
import { linesOf } from "./br-treasury-prices.service";

const HEADER =
  "Tipo Titulo;Data Vencimento;Data Base;Taxa Compra Manha;Taxa Venda Manha;PU Compra Manha;PU Venda Manha;PU Base Manha";

async function* lines(rows: string[]) {
  yield* rows;
}

async function* chunks(text: string, size: number) {
  const bytes = new TextEncoder().encode(text);
  for (let at = 0; at < bytes.length; at += size) {
    yield bytes.subarray(at, at + size);
  }
}

describe("readLatestPrices", () => {
  it("keeps only the newest date, whatever the order", async () => {
    const result = await readLatestPrices(
      lines([
        HEADER,
        "Tesouro Selic;01/03/2031;29/12/2026;0,11;0,12;1,00;100,00;1,00",
        "Tesouro IPCA+;15/05/2035;30/12/2026;7,41;7,53;2657,02;2627,92;2627,92",
        "Tesouro Selic;01/03/2031;30/12/2026;0,11;0,12;20545,05;20515,39;20515,39",
        "Tesouro Selic;01/03/2029;28/12/2026;0,11;0,12;1,00;90,00;1,00",
      ]),
    );
    expect(result?.priceDate).toBe("2026-12-30");
    expect([...result!.prices]).toEqual([
      ["Tesouro IPCA+|2035-05-15", 2627.92],
      ["Tesouro Selic|2031-03-01", 20515.39],
    ]);
  });

  it("refuses a file with another header or no usable row", async () => {
    expect(await readLatestPrices(lines(["a;b;c"]))).toBeNull();
    expect(
      await readLatestPrices(lines([HEADER, "x;y;z;0;0;0;0;0"])),
    ).toBeNull();
  });

  it("splits lines across chunks and stops a file that is too large", async () => {
    const read = async (max?: number) => {
      const found: string[] = [];
      for await (const line of linesOf(chunks("ab\ncd\r\nef", 2), max)) {
        found.push(line);
      }
      return found;
    };
    expect(await read()).toEqual(["ab", "cd\r", "ef"]);
    await expect(read(4)).rejects.toThrow("too large");
  });
});
