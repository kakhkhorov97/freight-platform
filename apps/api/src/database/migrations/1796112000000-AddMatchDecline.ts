import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Records which side declined a match and when. A declined match is closed:
 * it can never become final, and only drivers or shippers can decline.
 */
export class AddMatchDecline1796112000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "matches"
        ADD "declined_at" timestamptz,
        ADD "declined_by" "user_role",
        ADD CONSTRAINT "CHK_matches_decline_pair"
          CHECK (("declined_at" IS NULL) = ("declined_by" IS NULL)),
        ADD CONSTRAINT "CHK_matches_declined_by"
          CHECK ("declined_by" <> 'Admin'),
        ADD CONSTRAINT "CHK_matches_declined_not_final"
          CHECK ("declined_at" IS NULL OR "driver_confirmed_at" IS NULL OR "shipper_confirmed_at" IS NULL)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "matches"
        DROP CONSTRAINT "CHK_matches_declined_not_final",
        DROP CONSTRAINT "CHK_matches_declined_by",
        DROP CONSTRAINT "CHK_matches_decline_pair",
        DROP COLUMN "declined_by",
        DROP COLUMN "declined_at"
    `);
  }
}
