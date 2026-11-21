import type { MigrationInterface, QueryRunner } from "typeorm";

const FINAL = `"driver_confirmed_at" IS NOT NULL AND "shipper_confirmed_at" IS NOT NULL`;

/** A trip and a load can each belong to at most one final match. */
export class AddFinalMatchExclusivity1795256553000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_matches_final_trip" ON "matches" ("trip_id") WHERE ${FINAL}`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_matches_final_load" ON "matches" ("load_id") WHERE ${FINAL}`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "UQ_matches_final_load"');
    await queryRunner.query('DROP INDEX "UQ_matches_final_trip"');
  }
}
