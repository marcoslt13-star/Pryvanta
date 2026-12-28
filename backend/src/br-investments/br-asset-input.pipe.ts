import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
  Type,
} from "@nestjs/common";
import { tr } from "../i18n/translate";
import { createGlobalValidationPipe } from "../common/pipes/global-validation.pipe";
import { BR_ENABLED_PRODUCTS, BrEnabledProduct } from "./br-asset.constants";
import {
  BrAssetInput,
  BrBankAssetDto,
  BrCraAssetDto,
  BrFundAssetDto,
  BrTreasuryAssetDto,
} from "./dto/br-asset.dto";

export const BR_ASSET_SCHEMAS: Readonly<
  Record<BrEnabledProduct, Type<BrAssetInput>>
> = {
  CDB: BrBankAssetDto,
  LCI: BrBankAssetDto,
  LCA: BrBankAssetDto,
  TESOURO_DIRETO: BrTreasuryAssetDto,
  CRA: BrCraAssetDto,
  FUND: BrFundAssetDto,
};

/**
 * One schema per product: the body is validated, with the same whitelist the
 * global pipe applies, against the class of the product it names. The global
 * pipe leaves the body alone because a union has no metatype.
 */
@Injectable()
export class BrAssetInputPipe implements PipeTransform {
  private readonly validation = createGlobalValidationPipe();

  async transform(
    value: unknown,
    metadata: ArgumentMetadata,
  ): Promise<BrAssetInput> {
    const product = (value as { product?: unknown } | null)?.product;
    const known = BR_ENABLED_PRODUCTS.find((entry) => entry === product);
    if (!known) {
      throw new BadRequestException(
        tr(
          "errors.brInvestments.unknownProduct",
          "This product is not available for registration",
        ),
      );
    }
    return this.validation.transform(value, {
      ...metadata,
      metatype: BR_ASSET_SCHEMAS[known],
    });
  }
}
