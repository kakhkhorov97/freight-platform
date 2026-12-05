const { test, expect } = require("@jest/globals");
const { readOpenRecords } = require("../dist/matching/open-records");
const { Trip } = require("../dist/trips/trip.entity");

const point = (x, y) => ({ type: "Point", coordinates: [x, y] });

function fakeManager(trips, loads) {
  const log = [];
  return {
    log,
    createQueryBuilder(entity, alias) {
      const entry = { alias, wheres: [], take: undefined };
      log.push(entry);
      const builder = {};
      for (const name of ["innerJoinAndSelect", "orderBy", "addOrderBy"]) {
        builder[name] = () => builder;
      }
      builder.where = (sql) => (entry.wheres.push(sql), builder);
      builder.andWhere = (sql) => (entry.wheres.push(sql), builder);
      builder.take = (n) => ((entry.take = n), builder);
      builder.getMany = async () => (entity === Trip ? trips : loads);
      return builder;
    },
  };
}

test("maps open trips and loads to snapshot records", async () => {
  const manager = fakeManager(
    [
      {
        id: "t",
        truck: { capacityKg: 900 },
        origin: point(69, 41),
        destination: point(67, 39),
        departureAt: new Date(1000),
        latestArrivalAt: new Date(9000),
      },
    ],
    [
      {
        id: "l",
        weightKg: 100,
        pickup: point(68, 40),
        delivery: point(67.5, 40),
        pickupWindowStart: new Date(2000),
        pickupWindowEnd: new Date(3000),
      },
    ],
  );
  const { trips, loads } = await readOpenRecords(manager, 500);
  expect(trips).toEqual([
    {
      id: "t",
      capacityKg: 900,
      origin: [69, 41],
      destination: [67, 39],
      departureAtMs: 1000,
      latestArrivalAtMs: 9000,
    },
  ]);
  expect(loads[0]).toMatchObject({
    id: "l",
    pickup: [68, 40],
    pickupWindowStartMs: 2000,
    pickupWindowEndMs: 3000,
  });
  expect(manager.log.map((q) => q.take)).toEqual([50, 50]);
  expect(manager.log.every((q) => q.wheres.some((w) => w.includes("NOT EXISTS")))).toBe(true);
});
