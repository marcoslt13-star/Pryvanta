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

  const slip = JSON.stringify({
    date: "2026-12-27",
    total: "41.30",
    merchant: "SHOP ALVOR",
  });
  const lastEntryQuery = (row: unknown) => ({
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(row),
    getCount: jest.fn().mockResolvedValue(0),
  });

  it("repeats the known payee's last entry, all but date and amount", async () => {
    aiService.complete.mockResolvedValue({ content: slip });
    payees.resolveByName.mockResolvedValue({ id: "p1", name: "Shop" });
    manager.getRepository.mockReturnValue({
      ...repo,
      createQueryBuilder: jest.fn(() =>
        lastEntryQuery({
          id: "t0",
          accountId: "a1",
          categoryId: "c1",
          description: "Weekly shop",
          referenceNumber: "123",
          amount: -9,
          transactionDate: "2026-01-02",
        }),
      ),
    });
    repo.findOne.mockResolvedValue({ tags: [{ id: "g1" }, { id: "g2" }] });

    const response = await service.read("u1", photo);

    expect(response).toMatchObject({
      ok: true,
      receipt: {
        date: "2026-12-27",
        amount: 41.3,
        payeeId: "p1",
        accountId: "a1",
        categoryId: "c1",
        description: "Weekly shop",
        tagIds: ["g1", "g2"],
      },
    });
    expect(response).not.toHaveProperty("receipt.referenceNumber");
    expect(repo.findOne).toHaveBeenCalledWith({
      where: { id: "t0", userId: "u1" },
      relations: ["tags"],
    });
  });

  it("proposes no description or tags for a payee not seen before", async () => {
    aiService.complete.mockResolvedValue({ content: slip });
    payees.resolveByName.mockResolvedValue(null);

    await expect(service.read("u1", photo)).resolves.toMatchObject({
      receipt: { description: null, tagIds: [] },
    });
  });
});
