import type { CandidatePair } from "@freight/matcher";
import { estimatePairRoute } from "../routing/pair-estimator";
import type { Coordinate, Router } from "../routing/osrm-client";

export interface SnapshotTrip {
  readonly id: string;
  readonly capacityKg: number;
  readonly origin: Coordinate;
  readonly destination: Coordinate;
  readonly departureAtMs: number;
  readonly latestArrivalAtMs: number;
}

export interface SnapshotLoad {
  readonly id: string;
  readonly weightKg: number;
  readonly pickup: Coordinate;
  readonly delivery: Coordinate;
  readonly pickupWindowStartMs: number;
  readonly pickupWindowEndMs: number;
}

/** The database has no reliability or price data yet, so these are neutral. */
const PLACEHOLDER_RELIABILITY = 1;
const PLACEHOLDER_PRICE_GAP_UZS = 0;

/**
 * Builds matcher candidate pairs from open trips and loads. Pairs that fail a
 * cheap capacity or time-overlap check are not routed, and pairs with no road
 * route are dropped. Routing is sequential to avoid flooding the router.
 * Feasibility limits are applied later by the matcher.
 */
export async function buildSnapshot(
  router: Router,
  trips: readonly SnapshotTrip[],
  loads: readonly SnapshotLoad[],
): Promise<CandidatePair[]> {
  if (trips.length > 50 || loads.length > 50) {
    throw new RangeError("Snapshots support at most 50 trips and 50 loads");
  }
  const pairs: CandidatePair[] = [];
  for (const trip of trips) {
    for (const load of loads) {
      if (
        load.weightKg > trip.capacityKg ||
        load.pickupWindowEndMs < trip.departureAtMs ||
        load.pickupWindowStartMs > trip.latestArrivalAtMs
      ) {
        continue;
      }
      const routed = await estimatePairRoute(router, {
        origin: trip.origin,
        destination: trip.destination,
        pickup: load.pickup,
        delivery: load.delivery,
        departureAtMs: trip.departureAtMs,
        pickupWindowStartMs: load.pickupWindowStartMs,
        priceGapUzs: PLACEHOLDER_PRICE_GAP_UZS,
      });
      if (!routed) continue;
      pairs.push({
        trip: {
          id: trip.id,
          capacityKg: trip.capacityKg,
          departureAtMs: trip.departureAtMs,
          latestArrivalAtMs: trip.latestArrivalAtMs,
          reliability: PLACEHOLDER_RELIABILITY,
          baselineDistanceKm: routed.baselineDistanceKm,
        },
        load: {
          id: load.id,
          weightKg: load.weightKg,
          pickupWindowStartMs: load.pickupWindowStartMs,
          pickupWindowEndMs: load.pickupWindowEndMs,
        },
        estimate: routed.estimate,
      });
    }
  }
  if (pairs.length > 1000) {
    throw new RangeError("Matching jobs support at most 1000 candidate pairs");
  }
  return pairs;
}
