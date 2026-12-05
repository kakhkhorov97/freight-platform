import type { EntityManager } from "typeorm";
import { Load } from "../loads/load.entity";
import { Trip } from "../trips/trip.entity";
import type { SnapshotLoad, SnapshotTrip } from "./snapshot";

const MAX_PER_SIDE = 50;

/** A trip or load with a final match is taken; its side of the pair is gone. */
const FINAL = `m."driver_confirmed_at" IS NOT NULL AND m."shipper_confirmed_at" IS NOT NULL`;

export interface OpenRecords {
  readonly trips: SnapshotTrip[];
  readonly loads: SnapshotLoad[];
}

/**
 * Reads the trips and loads that can still be matched at `nowMs`: not yet
 * past their deadline and without a final match. At most 50 of each are
 * returned, soonest deadline first, to fit one matching job.
 */
export async function readOpenRecords(
  manager: EntityManager,
  nowMs: number,
): Promise<OpenRecords> {
  const now = new Date(nowMs);
  const trips = await manager
    .createQueryBuilder(Trip, "trip")
    .innerJoinAndSelect("trip.truck", "truck")
    .where("trip.latestArrivalAt > :now", { now })
    .andWhere(
      `NOT EXISTS (SELECT 1 FROM matches m WHERE m.trip_id = trip.id AND ${FINAL})`,
    )
    .orderBy("trip.latestArrivalAt", "ASC")
    .addOrderBy("trip.id", "ASC")
    .take(MAX_PER_SIDE)
    .getMany();
  const loads = await manager
    .createQueryBuilder(Load, "load")
    .where("load.pickupWindowEnd > :now", { now })
    .andWhere(
      `NOT EXISTS (SELECT 1 FROM matches m WHERE m.load_id = load.id AND ${FINAL})`,
    )
    .orderBy("load.pickupWindowEnd", "ASC")
    .addOrderBy("load.id", "ASC")
    .take(MAX_PER_SIDE)
    .getMany();
  return {
    trips: trips.map((trip) => ({
      id: trip.id,
      capacityKg: trip.truck.capacityKg,
      origin: [trip.origin.coordinates[0]!, trip.origin.coordinates[1]!],
      destination: [
        trip.destination.coordinates[0]!,
        trip.destination.coordinates[1]!,
      ],
      departureAtMs: trip.departureAt.getTime(),
      latestArrivalAtMs: trip.latestArrivalAt.getTime(),
    })),
    loads: loads.map((load) => ({
      id: load.id,
      weightKg: load.weightKg,
      pickup: [load.pickup.coordinates[0]!, load.pickup.coordinates[1]!],
      delivery: [load.delivery.coordinates[0]!, load.delivery.coordinates[1]!],
      pickupWindowStartMs: load.pickupWindowStart.getTime(),
      pickupWindowEndMs: load.pickupWindowEnd.getTime(),
    })),
  };
}
