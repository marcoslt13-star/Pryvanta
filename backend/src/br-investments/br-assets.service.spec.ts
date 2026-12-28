import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { withScopedDb } from "../common/db/scoped-db";
import { UserPreference } from "../users/entities/user-preference.entity";
import { BrAssetsService } from "./br-assets.service";
import { BrAssetInput } from "./dto/br-asset.dto";

jest.mock("../common/db/scoped-db", () => ({ withScopedDb: jest.fn() }));

const input = {
  product: "FUND",
  name: "Fund",
  currencyCode: "BRL",
  fundRegistryNumber: "11222333000181",
  fundCategory: "FIXED_INCOME",
} as BrAssetInput;

describe("BrAssetsService", () => {
  const assets = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((row) => row),
    save: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn().mockResolvedValue(0),
  };
  const preferences = { findOne: jest.fn() };
  const currencies = { ensureCurrencyForUser: jest.fn() };
  const service = new BrAssetsService({} as never, currencies as never);

  beforeEach(() => {
    jest.clearAllMocks();
    (withScopedDb as jest.Mock).mockImplementation((_source, work) =>
      work({
        getRepository: (entity: unknown) =>
          entity === UserPreference ? preferences : assets,
      }),
    );
  });

  const routes: [string, () => Promise<unknown>][] = [
    ["findAll", () => service.findAll("u")],
    ["findOne", () => service.findOne("u", "a")],
    ["create", () => service.create("u", input)],
    ["update", () => service.update("u", "a", input)],
    ["remove", () => service.remove("u", "a")],
  ];

  describe.each([
    ["without a preferences row", null],
    ["with the market off", { brazilMarketEnabled: false }],
  ])("%s", (_label, row) => {
    it.each(routes)("refuses %s without touching assets", async (_n, call) => {
      preferences.findOne.mockResolvedValue(row);
      await expect(call()).rejects.toThrow(ForbiddenException);
      for (const method of Object.values(assets)) {
        expect(method).not.toHaveBeenCalled();
      }
      expect(currencies.ensureCurrencyForUser).not.toHaveBeenCalled();
    });
  });

  describe("with the market on", () => {
    beforeEach(() =>
      preferences.findOne.mockResolvedValue({ brazilMarketEnabled: true }),
    );

    it("creates an asset owned by the caller", async () => {
      await service.create("u", input);
      expect(currencies.ensureCurrencyForUser).toHaveBeenCalledWith("u", "BRL");
      expect(assets.save).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "u", product: "FUND", series: null }),
      );
    });

    it("answers 404 for an asset that is not the caller's", async () => {
      assets.findOne.mockResolvedValue(null);
      await expect(service.update("u", "a", input)).rejects.toThrow(
        NotFoundException,
      );
      expect(assets.update).not.toHaveBeenCalled();
      expect(assets.findOne).toHaveBeenCalledWith({
        where: { id: "a", userId: "u" },
      });
    });
  });
});
