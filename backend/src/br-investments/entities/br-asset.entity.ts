import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import type {
  BrBrokerFeeKind,
  BrComeCotas,
  BrDayCount,
  BrFgcCoverage,
  BrFundCategory,
  BrFundStructure,
  BrIndexer,
  BrInterestPayment,
  BrIpcaReference,
  BrLiquidity,
  BrPrincipalRepayment,
  BrProduct,
  BrRateForm,
  BrRemunerationKind,
  BrTaxRegime,
  BrTitleKind,
} from "../br-asset.constants";

const numericTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

/**
 * A registered instrument of the Brazilian market and its contracted terms. It
 * never holds an account, an amount invested, a quantity or a balance
 * (specification section 2).
 */
@Entity("br_assets")
export class BrAsset {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @Column({ type: "varchar", length: 20 })
  product: BrProduct;

  @Column({ type: "varchar", length: 255 })
  name: string;

  @Column({ type: "varchar", length: 255, name: "issuer_name", nullable: true })
  issuerName: string | null;

  @Column({
    type: "varchar",
    length: 14,
    name: "issuer_registry_number",
    nullable: true,
  })
  issuerRegistryNumber: string | null;

  @Column({ type: "varchar", length: 40, nullable: true })
  code: string | null;

  @Column({ type: "varchar", length: 12, nullable: true })
  isin: string | null;

  @Column({ type: "varchar", length: 3, name: "currency_code" })
  currencyCode: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  distributor: string | null;

  @Column({
    type: "varchar",
    length: 255,
    name: "reference_document",
    nullable: true,
  })
  referenceDocument: string | null;

  @Column({ type: "varchar", length: 2000, nullable: true })
  note: string | null;

  @Column({ type: "varchar", length: 12, name: "rate_form", nullable: true })
  rateForm: BrRateForm | null;

  @Column({
    type: "numeric",
    precision: 12,
    scale: 4,
    transformer: numericTransformer,
    name: "contracted_rate",
    nullable: true,
  })
  contractedRate: number | null;

  @Column({
    type: "varchar",
    length: 10,
    name: "remuneration_kind",
    nullable: true,
  })
  remunerationKind: BrRemunerationKind | null;

  @Column({ type: "varchar", length: 10, nullable: true })
  indexer: BrIndexer | null;

  @Column({ type: "varchar", length: 30, name: "title_kind", nullable: true })
  titleKind: BrTitleKind | null;

  @Column({ type: "date", name: "conversion_date", nullable: true })
  conversionDate: string | null;

  @Column({ type: "date", name: "issue_date", nullable: true })
  issueDate: string | null;

  @Column({ type: "date", name: "maturity_date", nullable: true })
  maturityDate: string | null;

  @Column({
    type: "varchar",
    length: 12,
    name: "interest_payment",
    nullable: true,
  })
  interestPayment: BrInterestPayment | null;

  @Column({ type: "date", name: "first_interest_date", nullable: true })
  firstInterestDate: string | null;

  @Column({ type: "varchar", length: 12, nullable: true })
  liquidity: BrLiquidity | null;

  @Column({ type: "date", name: "grace_end_date", nullable: true })
  graceEndDate: string | null;

  @Column({ type: "varchar", length: 8, name: "day_count", nullable: true })
  dayCount: BrDayCount | null;

  @Column({
    type: "varchar",
    length: 16,
    name: "ipca_reference",
    nullable: true,
  })
  ipcaReference: BrIpcaReference | null;

  @Column({ type: "varchar", length: 12, name: "fgc_coverage", nullable: true })
  fgcCoverage: BrFgcCoverage | null;

  @Column({ type: "varchar", length: 255, nullable: true })
  guarantee: string | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    transformer: numericTransformer,
    name: "nominal_value",
    nullable: true,
  })
  nominalValue: number | null;

  @Column({
    type: "varchar",
    length: 12,
    name: "broker_fee_kind",
    nullable: true,
  })
  brokerFeeKind: BrBrokerFeeKind | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    transformer: numericTransformer,
    name: "broker_fee_value",
    nullable: true,
  })
  brokerFeeValue: number | null;

  @Column({ type: "varchar", length: 255, name: "debtor_name", nullable: true })
  debtorName: string | null;

  @Column({ type: "varchar", length: 40, name: "issue_number", nullable: true })
  issueNumber: string | null;

  @Column({ type: "varchar", length: 40, nullable: true })
  series: string | null;

  @Column({
    type: "varchar",
    length: 14,
    name: "principal_repayment",
    nullable: true,
  })
  principalRepayment: BrPrincipalRepayment | null;

  @Column({
    type: "varchar",
    length: 1000,
    name: "payment_schedule",
    nullable: true,
  })
  paymentSchedule: string | null;

  @Column({ type: "varchar", length: 255, nullable: true })
  trustee: string | null;

  @Column({
    type: "varchar",
    length: 14,
    name: "fund_registry_number",
    nullable: true,
  })
  fundRegistryNumber: string | null;

  @Column({
    type: "varchar",
    length: 16,
    name: "fund_category",
    nullable: true,
  })
  fundCategory: BrFundCategory | null;

  @Column({
    type: "varchar",
    length: 8,
    name: "fund_structure",
    nullable: true,
  })
  fundStructure: BrFundStructure | null;

  @Column({ type: "varchar", length: 100, name: "fund_class", nullable: true })
  fundClass: string | null;

  @Column({ type: "varchar", length: 20, name: "tax_regime", nullable: true })
  taxRegime: BrTaxRegime | null;

  @Column({ type: "varchar", length: 16, name: "come_cotas", nullable: true })
  comeCotas: BrComeCotas | null;

  @Column({ type: "integer", name: "quotation_days", nullable: true })
  quotationDays: number | null;

  @Column({ type: "integer", name: "settlement_days", nullable: true })
  settlementDays: number | null;

  @Column({ type: "varchar", length: 255, nullable: true })
  administrator: string | null;

  @Column({ type: "varchar", length: 255, nullable: true })
  manager: string | null;

  @Column({ type: "varchar", length: 20, name: "anbima_code", nullable: true })
  anbimaCode: string | null;

  @Column({ type: "varchar", length: 60, nullable: true })
  benchmark: string | null;

  @Column({ type: "varchar", length: 40, name: "risk_rating", nullable: true })
  riskRating: string | null;

  @Column({
    type: "numeric",
    precision: 12,
    scale: 4,
    transformer: numericTransformer,
    name: "admin_fee_percent",
    nullable: true,
  })
  adminFeePercent: number | null;

  @Column({
    type: "varchar",
    length: 255,
    name: "performance_fee",
    nullable: true,
  })
  performanceFee: string | null;

  @Column({ type: "date", name: "start_date", nullable: true })
  startDate: string | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;
}
