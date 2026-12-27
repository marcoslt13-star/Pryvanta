import { BadRequestException } from "@nestjs/common";
import { ReceiptReadingService } from "./receipt-reading.service";

const manager = {
  getRepository: jest.fn(),
  query: jest.fn(),
};

jest.mock("../../common/db/scoped-db", () => ({
  withScopedDb: (_ds: unknown, fn: (m: unknown) => unknown) => fn(manager),
}));

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const photo = {
  kind: "image" as const,
  mediaType: "image/png",
  filename: "r.png",
  data: PNG.toString("base64"),
};

describe("ReceiptReadingService", () => {
  const aiService = { complete: jest.fn() };
  const payees = { resolveByName: jest.fn(), createAlias: jest.fn() };
  const service = new ReceiptReadingService(
    {} as never,
    aiService as never,
    payees as never,
  );
  const repo = { find: jest.fn(), findOne: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    manager.getRepository.mockReturnValue(repo);
    repo.find.mockResolvedValue([]);
  });

  it("reports an unreadable photo and writes nothing", async () => {
    aiService.complete.mockResolvedValue({ content: "no idea" });

    await expect(service.read("u1", photo)).resolves.toEqual({
      ok: false,
      reason: "unreadable",
    });
    expect(manager.query).not.toHaveBeenCalled();
  });

  it("refuses a file that is not a photo", async () => {
    await expect(
      service.read("u1", {
        kind: "text",
        mediaType: "text/plain",
        filename: "r.txt",
        data: Buffer.from("x").toString("base64"),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(aiService.complete).not.toHaveBeenCalled();
  });

  it("learns the card and the printed name from the stored row", async () => {
    repo.findOne
      .mockResolvedValueOnce({ accountId: "a1", payeeId: "p1" })
      .mockResolvedValueOnce({ id: "p1" });
    payees.resolveByName.mockResolvedValue(null);

    await service.learn("u1", {
      transactionId: "t1",
      cardLast4: "1125",
      merchantName: "SHOP ALVOR",
    });

    expect(manager.query).toHaveBeenCalledTimes(2);
    expect(manager.query.mock.calls[1][1]).toEqual(["1125", "a1", "u1"]);
    expect(payees.createAlias).toHaveBeenCalledWith("u1", {
      payeeId: "p1",
      alias: "SHOP ALVOR",
    });
  });

  it("adds no alias when the name already resolves to a payee", async () => {
    repo.findOne
      .mockResolvedValueOnce({ accountId: "a1", payeeId: "p1" })
      .mockResolvedValueOnce({ id: "p1" });
    payees.resolveByName.mockResolvedValue({ id: "p1" });

    await service.learn("u1", { transactionId: "t1", merchantName: "Shop" });

    expect(payees.createAlias).not.toHaveBeenCalled();
    expect(manager.query).not.toHaveBeenCalled();
  });

  it("learns nothing from a transaction that is not the user's", async () => {
    repo.findOne.mockResolvedValue(null);

    await service.learn("u1", { transactionId: "t1", cardLast4: "1125" });

    expect(manager.query).not.toHaveBeenCalled();
  });
});
