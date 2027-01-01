import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { BrApplication } from "./br-application.entity";
import { brNumericTransformer } from "./br-numeric.transformer";

export type BrValuationSource = "INFORMED" | "TREASURY";

/** A balance on a date, informed or worked out. It moves no money. */
@Entity("br_valuations")
export class BrValuation {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @Column({ type: "uuid", name: "application_id" })
  applicationId: string;

  @Column({ type: "date", name: "valuation_date" })
  valuationDate: string;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "gross_balance",
    nullable: true,
    transformer: brNumericTransformer,
  })
  grossBalance: number | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "net_balance",
    nullable: true,
    transformer: brNumericTransformer,
  })
  netBalance: number | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "income_tax",
    nullable: true,
    transformer: brNumericTransformer,
  })
  incomeTax: number | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "iof",
    nullable: true,
    transformer: brNumericTransformer,
  })
  iof: number | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "custody_fee",
    nullable: true,
    transformer: brNumericTransformer,
  })
  custodyFee: number | null;

  @Column({ type: "varchar", length: 10, default: "INFORMED" })
  source: BrValuationSource;

  @ManyToOne(() => BrApplication, { onDelete: "CASCADE" })
  @JoinColumn({ name: "application_id" })
  application?: BrApplication;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
