import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Account } from "../../accounts/entities/account.entity";
import { BrApplication } from "./br-application.entity";
import { BrAsset } from "./br-asset.entity";
import { brNumericTransformer } from "./br-numeric.transformer";

export const BR_EVENT_TYPES = [
  "BUY",
  "INTEREST",
  "AMORTISATION",
  "REDEMPTION",
  "MATURITY",
  "FEE",
  "COME_COTAS",
  "REVERSAL",
] as const;
export type BrEventType = (typeof BR_EVENT_TYPES)[number];

/** One movement of a title held. Never updated (INV-BR-001). */
@Entity("br_events")
export class BrEvent {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @Column({ type: "uuid", name: "asset_id" })
  assetId: string;

  @Column({ type: "uuid", name: "account_id" })
  accountId: string;

  /** The purchase a BUY created. */
  @Column({ type: "uuid", name: "application_id", nullable: true })
  applicationId: string | null;

  @Column({ type: "uuid", name: "reversed_event_id", nullable: true })
  reversedEventId: string | null;

  @Column({ type: "uuid", name: "idempotency_key" })
  idempotencyKey: string;

  @Column({ type: "varchar", length: 20, name: "event_type" })
  eventType: BrEventType;

  @Column({ type: "date", name: "trade_date" })
  tradeDate: string;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "gross",
    transformer: brNumericTransformer,
  })
  gross: number;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "income_tax",
    transformer: brNumericTransformer,
  })
  incomeTax: number;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "iof",
    transformer: brNumericTransformer,
  })
  iof: number;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "fees",
    transformer: brNumericTransformer,
  })
  fees: number;

  @Column({ type: "varchar", length: 500, nullable: true })
  note: string | null;

  /** The account entry this movement posted; `null` is history only. */
  @Column({ type: "uuid", name: "cash_transaction_id", nullable: true })
  cashTransactionId: string | null;

  @ManyToOne(() => BrAsset, { onDelete: "CASCADE" })
  @JoinColumn({ name: "asset_id" })
  asset?: BrAsset;

  @ManyToOne(() => Account, { onDelete: "CASCADE" })
  @JoinColumn({ name: "account_id" })
  account?: Account;

  @ManyToOne(() => BrApplication, { onDelete: "CASCADE" })
  @JoinColumn({ name: "application_id" })
  application?: BrApplication;

  @ManyToOne(() => BrEvent, {
    onDelete: "CASCADE",
    deferrable: "INITIALLY DEFERRED",
  })
  @JoinColumn({ name: "reversed_event_id" })
  reversedEvent?: BrEvent;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
