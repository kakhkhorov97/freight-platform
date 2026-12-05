import type { CostWeights } from "@freight/matcher";
import type { Router } from "../routing/osrm-client";
import type { MatchingJobData, MatchingJobResult } from "./matching-job";
import type { OpenRecords } from "./open-records";
import { buildSnapshot } from "./snapshot";

export interface MatchingCycleDeps {
  readonly nowMs: () => number;
  readonly readOpen: (nowMs: number) => Promise<OpenRecords>;
  readonly router: Router;
  /** Runs one matching job, normally through the queue and worker. */
  readonly solve: (data: MatchingJobData) => Promise<MatchingJobResult>;
  readonly save: (
    proposals: MatchingJobResult["proposals"],
  ) => Promise<number>;
}

export interface MatchingCycleOptions {
  readonly maxDetourKm: number;
}

/** Reliability and price gap are placeholders, so those terms carry no weight. */
export const CYCLE_WEIGHTS: CostWeights = {
  detour: 1,
  delay: 1,
  priceGap: 0,
  reliability: 0,
};

export interface MatchingCycleResult {
  readonly candidates: number;
  readonly proposed: number;
  readonly saved: number;
}

/**
 * One matching pass: read open records, build candidate pairs, solve, and
 * save the proposals as unconfirmed matches. Skips solving and saving when
 * there are no candidates.
 */
export async function runMatchingCycle(
  deps: MatchingCycleDeps,
  options: MatchingCycleOptions,
): Promise<MatchingCycleResult> {
  const { trips, loads } = await deps.readOpen(deps.nowMs());
  const candidates = await buildSnapshot(deps.router, trips, loads);
  if (candidates.length === 0) return { candidates: 0, proposed: 0, saved: 0 };
  const { proposals } = await deps.solve({
    candidates,
    limits: { maxDetourKm: options.maxDetourKm },
    weights: CYCLE_WEIGHTS,
  });
  const saved = await deps.save(proposals);
  return { candidates: candidates.length, proposed: proposals.length, saved };
}
