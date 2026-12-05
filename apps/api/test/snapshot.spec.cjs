const { test, expect } = require("@jest/globals");
const { buildSnapshot } = require("../dist/matching/snapshot");

const HOUR = 3600000;
const trip = (id, capacityKg = 1000) => ({
  id,
  capacityKg,
  origin: [69, 41],
  destination: [67, 39.6],
  departureAtMs: 0,
  latestArrivalAtMs: 20 * HOUR,
});
const load = (id, weightKg = 500, start = HOUR, end = 5 * HOUR) => ({
  id,
  weightKg,
  pickup: [68, 40],
  delivery: [67.5, 40],
  pickupWindowStartMs: start,
  pickupWindowEndMs: end,
});

function router(calls, fail = false) {
  return {
    route: async (points) => {
      calls.push(points.length);
      if (fail) return null;
      const leg = { distanceKm: 10, durationMs: HOUR / 2 };
      return {
        distanceKm: 30,
        durationMs: 1.5 * HOUR,
        legs: points.length === 2 ? [leg] : [leg, leg, leg],
      };
    },
  };
}

test("builds routed pairs with placeholder reliability and price gap", async () => {
  const calls = [];
  const pairs = await buildSnapshot(router(calls), [trip("t")], [load("l")]);
  expect(pairs).toHaveLength(1);
  expect(pairs[0].trip.reliability).toBe(1);
  expect(pairs[0].estimate.priceGapUzs).toBe(0);
  expect(pairs[0].trip.baselineDistanceKm).toBe(30);
  expect(calls).toEqual([2, 4]);
});

test("skips overweight and non-overlapping pairs without routing", async () => {
  const calls = [];
  const pairs = await buildSnapshot(
    router(calls),
    [trip("t", 400)],
    [load("heavy", 500), load("late", 100, 30 * HOUR, 31 * HOUR)],
  );
  expect(pairs).toEqual([]);
  expect(calls).toEqual([]);
});

test("drops pairs with no road route", async () => {
  const pairs = await buildSnapshot(router([], true), [trip("t")], [load("l")]);
  expect(pairs).toEqual([]);
});

test("rejects snapshots over the job size limit", async () => {
  const trips = Array.from({ length: 51 }, (_, i) => trip(`t${i}`));
  await expect(buildSnapshot(router([]), trips, [])).rejects.toThrow(RangeError);
});
