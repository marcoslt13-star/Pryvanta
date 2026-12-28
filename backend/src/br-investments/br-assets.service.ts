import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { CurrenciesService } from "../currencies/currencies.service";
import { tr } from "../i18n/translate";
import { toBrAssetColumns } from "./br-asset-row";
import { assertBrazilMarketEnabled } from "./br-market.util";
import { BrAssetInput } from "./dto/br-asset.dto";
import { BrApplication } from "./entities/br-application.entity";
import { BrAsset } from "./entities/br-asset.entity";

@Injectable()
export class BrAssetsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly currenciesService: CurrenciesService,
  ) {}

  findAll(userId: string): Promise<BrAsset[]> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      return m
        .getRepository(BrAsset)
        .find({ where: { userId }, order: { name: "ASC", id: "ASC" } });
    });
  }

  findOne(userId: string, id: string): Promise<BrAsset> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      return this.load(m, userId, id);
    });
  }

  create(userId: string, input: BrAssetInput): Promise<BrAsset> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const columns = toBrAssetColumns(input);
      await this.currenciesService.ensureCurrencyForUser(
        userId,
        columns.currencyCode,
      );
      const repo = m.getRepository(BrAsset);
      return repo.save(repo.create({ ...columns, userId }));
    });
  }

  update(userId: string, id: string, input: BrAssetInput): Promise<BrAsset> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const current = await this.load(m, userId, id);
      const columns = toBrAssetColumns(input);
      if (
        (columns.product !== current.product ||
          columns.currencyCode !== current.currencyCode) &&
        (await this.hasPurchases(m, userId, id))
      ) {
        throw new ConflictException(
          tr(
            "errors.brInvestments.assetHeld",
            "This title has purchases registered; undo them first",
          ),
        );
      }
      await this.currenciesService.ensureCurrencyForUser(
        userId,
        columns.currencyCode,
      );
      await m.getRepository(BrAsset).update({ id, userId }, columns);
      return this.load(m, userId, id);
    });
  }

  remove(userId: string, id: string): Promise<void> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      await this.load(m, userId, id);
      if (await this.hasPurchases(m, userId, id)) {
        throw new ConflictException(
          tr(
            "errors.brInvestments.assetHeld",
            "This title has purchases registered; undo them first",
          ),
        );
      }
      await m.getRepository(BrAsset).delete({ id, userId });
    });
  }

  private async hasPurchases(
    m: EntityManager,
    userId: string,
    assetId: string,
  ): Promise<boolean> {
    const count = await m
      .getRepository(BrApplication)
      .count({ where: { userId, assetId } });
    return count > 0;
  }

  private async load(
    m: EntityManager,
    userId: string,
    id: string,
  ): Promise<BrAsset> {
    const asset = await m
      .getRepository(BrAsset)
      .findOne({ where: { id, userId } });
    if (!asset) {
      throw new NotFoundException(
        tr("errors.brInvestments.assetNotFound", "Asset not found"),
      );
    }
    return asset;
  }
}
