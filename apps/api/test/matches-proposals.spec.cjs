require("reflect-metadata");
const { test, expect } = require("@jest/globals");
const { MatchesService } = require("../dist/matches/matches.service");

// A fake query builder records the insert and reports which rows were new.
function fakeRepository(identifiers) {
  const calls = { values: undefined, ignored: false };
  const builder = {
    insert: () => builder,
    into: () => builder,
    values: (rows) => ((calls.values = rows), builder),
    orIgnore: () => ((calls.ignored = true), builder),
    execute: async () => ({ identifiers }),
  };
  return { calls, repository: { createQueryBuilder: () => builder } };
}

test("saveProposals does nothing for an empty list", async () => {
  const { calls, repository } = fakeRepository([]);
  const service = new MatchesService(repository);
  expect(await service.saveProposals([])).toBe(0);
  expect(calls.values).toBeUndefined();
});

test("saveProposals inserts ignoring existing pairs and counts new rows", async () => {
  const { calls, repository } = fakeRepository([{ id: "a" }, undefined]);
  const service = new MatchesService(repository);
  const saved = await service.saveProposals([
    { tripId: "t1", loadId: "l1" },
    { tripId: "t2", loadId: "l2" },
  ]);
  expect(saved).toBe(1);
  expect(calls.ignored).toBe(true);
  expect(calls.values).toEqual([
    { tripId: "t1", loadId: "l1" },
    { tripId: "t2", loadId: "l2" },
  ]);
});
