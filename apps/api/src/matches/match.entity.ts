import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from "typeorm";
import { Load } from "../loads/load.entity";
import { Trip } from "../trips/trip.entity";
import { UserRole } from "../users/user.entity";

/** Both sides have confirmed; trips and loads may each have one such match. */
const FINAL = `"driver_confirmed_at" IS NOT NULL AND "shipper_confirmed_at" IS NOT NULL`;

@Entity("matches")
@Unique("UQ_matches_trip_load", ["tripId", "loadId"])
@Index("IDX_matches_load_id", ["loadId"])
@Index("UQ_matches_final_trip", ["tripId"], { unique: true, where: FINAL })
@Index("UQ_matches_final_load", ["loadId"], { unique: true, where: FINAL })
@Check(
  "CHK_matches_decline_pair",
  '("declined_at" IS NULL) = ("declined_by" IS NULL)',
)
@Check("CHK_matches_declined_by", `"declined_by" <> 'Admin'`)
@Check(
  "CHK_matches_declined_not_final",
  '"declined_at" IS NULL OR "driver_confirmed_at" IS NULL OR "shipper_confirmed_at" IS NULL',
)
export class Match {
  @PrimaryGeneratedColumn("uuid", { primaryKeyConstraintName: "PK_matches_id" })
  id!: string;

  @Column({ name: "trip_id", type: "uuid" })
  tripId!: string;

  @ManyToOne(() => Trip, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({
    name: "trip_id",
    foreignKeyConstraintName: "FK_matches_trip_id",
  })
  trip!: Trip;

  @Column({ name: "load_id", type: "uuid" })
  loadId!: string;

  @ManyToOne(() => Load, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({
    name: "load_id",
    foreignKeyConstraintName: "FK_matches_load_id",
  })
  load!: Load;

  @Column({ name: "driver_confirmed_at", type: "timestamptz", nullable: true })
  driverConfirmedAt: Date | null = null;

  @Column({ name: "shipper_confirmed_at", type: "timestamptz", nullable: true })
  shipperConfirmedAt: Date | null = null;

  /** Set when the driver or the shipper declines; the match is then closed. */
  @Column({ name: "declined_at", type: "timestamptz", nullable: true })
  declinedAt: Date | null = null;

  @Column({
    name: "declined_by",
    type: "enum",
    enum: UserRole,
    enumName: "user_role",
    nullable: true,
  })
  declinedBy: UserRole | null = null;

  get isFinal(): boolean {
    return this.driverConfirmedAt !== null && this.shipperConfirmedAt !== null;
  }

  @CreateDateColumn({
    name: "created_at",
    type: "timestamptz",
    default: () => "now()",
  })
  createdAt!: Date;

  @UpdateDateColumn({
    name: "updated_at",
    type: "timestamptz",
    default: () => "now()",
  })
  updatedAt!: Date;
}
