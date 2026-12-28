import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { BrAsset } from "./br-asset.entity";
import { Account } from "../../accounts/entities/account.entity";
import { brNumericTransformer } from "./br-numeric.transformer";

/** One confirmed opening load: one title in one account (specification 9). */
@Entity("br_opening_loads")
export class BrOpeningLoad {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @Column({ type: "uuid", name: "asset_id" })
  assetId: string;

  @Column({ type: "uuid", name: "account_id" })
  accountId: string;

  @Column({ type: "uuid", name: "idempotency_key" })
  idempotencyKey: string;

  @Column({ type: "date", name: "reference_date" })
  referenceDate: string;

  @Column({ type: "boolean", name: "is_aggregate" })
  isAggregate: boolean;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "interest_received",
    nullable: true,
    transformer: brNumericTransformer,
  })
  interestReceived: number | null;

  @ManyToOne(() => BrAsset)
  @JoinColumn({ name: "asset_id" })
  asset?: BrAsset;

  @ManyToOne(() => Account)
  @JoinColumn({ name: "account_id" })
  account?: Account;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
