import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { BrApplication } from "./br-application.entity";
import { BrEvent } from "./br-event.entity";
import { brNumericTransformer } from "./br-numeric.transformer";

/** What a movement consumed from one purchase. */
@Entity("br_event_allocations")
export class BrEventAllocation {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @Column({ type: "uuid", name: "event_id" })
  eventId: string;

  @Column({ type: "uuid", name: "application_id" })
  applicationId: string;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "principal",
    transformer: brNumericTransformer,
    nullable: true,
  })
  principal: number | null;

  @Column({
    type: "numeric",
    precision: 24,
    scale: 8,
    name: "quantity",
    transformer: brNumericTransformer,
    nullable: true,
  })
  quantity: number | null;

  @Column({ type: "boolean", default: false })
  closes: boolean;

  @ManyToOne(() => BrEvent, { onDelete: "CASCADE" })
  @JoinColumn({ name: "event_id" })
  event?: BrEvent;

  @ManyToOne(() => BrApplication, { onDelete: "CASCADE" })
  @JoinColumn({ name: "application_id" })
  application?: BrApplication;
}
