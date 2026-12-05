const { test, expect } = require("@jest/globals");
const { runMatchingCycle } = require("../dist/matching/matching-cycle");
const { processMatchingJob } = require("../dist/matching/matching-job");

const HOUR = 3600000;
const leg = { distanceKm: 10, durationMs: HOUR / 2 };
const router = {
  route: async (points) => ({
    distanceKm: 30,
    durationMs: HOUR,
    legs: points.length === 2 ? [leg] : [leg, leg, leg],
  }),
};
const records = {
  trips: [
    {
      id: "t",
      capacityKg: 1000,
      origin: [69, 41],
      destination: [67, 39],
      departureAtMs: 0,
      latestArrivalAtMs: 20 * HOUR,
    },
  ],
  loads: [
    {
      id: "l",
      weightKg: 100,
      pickup: [68, 40],
      delivery: [67.5, 40],
      pickupWindowStartMs: HOUR,
      pickupWindowEndMs: 5 * HOUR,
    },
  ],
};

function deps(open, saved) {
  return {
    nowMs: () => 0,
    readOpen: async () => open,
    router,
    solve: async (data) => processMatchingJob(data),
    save: async (proposals) => (saved.push(...proposals), proposals.length),
  };
}

test("runs read, snapshot, solve and save", async () => {
  const saved = [];
  const result = await runMatchingCycle(deps(records, saved), {
    maxDetourKm: 50,
  });
  expect(result).toEqual({ candidates: 1, proposed: 1, saved: 1 });
  expect(saved).toEqual([{ tripId: "t", loadId: "l" }]);
});

test("skips solving and saving without candidates", async () => {
  const saved = [];
  const d = {
    ...deps({ trips: [], loads: [] }, saved),
    solve: async () => {
      throw new Error("should not solve");
    },
  };
  expect(await runMatchingCycle(d, { maxDetourKm: 50 })).toEqual({
    candidates: 0,
    proposed: 0,
    saved: 0,
  });
});
