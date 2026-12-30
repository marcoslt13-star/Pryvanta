import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { BrOpeningLoad } from "./br-opening-load.entity";
import { BrAsset } from "./br-asset.entity";
import { Account } from "../../accounts/entities/account.entity";
import { brNumericTransformer } from "./br-numeric.transformer";

/** One application (lot). A position is never stored: it is their sum. */
@Entity("br_applications")
export class BrApplication {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @Column({ type: "uuid", name: "load_id", nullable: true })
  loadId: string | null;

  @Column({ type: "uuid", name: "asset_id" })
  assetId: string;

  @Column({ type: "uuid", name: "account_id" })
  accountId: string;

  @Column({ type: "date", name: "application_date", nullable: true })
  applicationDate: string | null;

  @Column({ type: "date", name: "integralisation_date", nullable: true })
  integralisationDate: string | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "amount",
    nullable: true,
    transformer: brNumericTransformer,
  })
  amount: number | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "quantity",
    nullable: true,
    transformer: brNumericTransformer,
  })
  quantity: number | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "purchase_costs",
    nullable: true,
    transformer: brNumericTransformer,
  })
  purchaseCosts: number | null;

  @Column({
    type: "numeric",
    precision: 12,
    scale: 4,
    name: "contracted_rate",
    nullable: true,
    transformer: brNumericTransformer,
  })
  contractedRate: number | null;

  @ManyToOne(() => BrOpeningLoad, { onDelete: "CASCADE" })
  @JoinColumn({ name: "load_id" })
  load?: BrOpeningLoad;

  @ManyToOne(() => BrAsset)
  @JoinColumn({ name: "asset_id" })
  asset?: BrAsset;

  @ManyToOne(() => Account)
  @JoinColumn({ name: "account_id" })
  account?: Account;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
