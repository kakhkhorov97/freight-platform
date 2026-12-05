import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, QueryFailedError, Repository } from "typeorm";
import type { FindOptionsWhere } from "typeorm";
import type { Principal } from "../auth/auth.service";
import { UserRole } from "../users/user.entity";
import { Match } from "./match.entity";

const finalConflicts: Record<string, string> = {
  UQ_matches_final_trip: "This trip already has a confirmed match",
  UQ_matches_final_load: "This load already has a confirmed match",
};

const finalWithdrawal = "A confirmed match cannot be withdrawn";
const finalDecline = "A confirmed match cannot be declined";
const declined = "This match was declined";

const isConstraint = (error: unknown, name: string) =>
  error instanceof QueryFailedError && error.driverError.constraint === name;

@Injectable()
export class MatchesService {
  constructor(
    @InjectRepository(Match) private readonly repository: Repository<Match>,
  ) {}

  private visibility(principal: Principal): FindOptionsWhere<Match> {
    if (principal.role === UserRole.Admin) return {};
    if (principal.role === UserRole.Driver)
      return { trip: { truck: { driverId: principal.id } } };
    return { load: { shipperId: principal.id } };
  }

  list(limit: number, offset: number, principal: Principal): Promise<Match[]> {
    return this.repository.find({
      where: this.visibility(principal),
      take: limit,
      skip: offset,
      order: { id: "ASC" },
    });
  }

  findById(id: string, principal: Principal): Promise<Match | null> {
    return this.repository.findOneBy({ ...this.visibility(principal), id });
  }

  /**
   * Resolves the caller's side of a visible match. Only drivers and
   * shippers have a side; visibility doubles as the ownership check, so a
   * match the caller cannot see is reported as missing.
   */
  private async ownSide(
    id: string,
    principal: Principal,
    action: string,
  ): Promise<{ match: Match; driverSide: boolean }> {
    if (
      principal.role !== UserRole.Driver &&
      principal.role !== UserRole.Shipper
    ) {
      throw new ForbiddenException(
        `Only the assigned driver or shipper can ${action} a match`,
      );
    }
    const match = await this.findById(id, principal);
    if (!match) throw new NotFoundException("Match not found");
    return { match, driverSide: principal.role === UserRole.Driver };
  }

  /**
   * Records the caller's confirmation: the trip's driver confirms the driver
   * side, the load's shipper the shipper side. Repeating a confirmation keeps
   * the first timestamp. The database rejects the confirmation that would
   * give a trip or load a second final match. A declined match cannot be
   * confirmed.
   */
  async confirm(id: string, principal: Principal): Promise<Match> {
    const { match, driverSide } = await this.ownSide(id, principal, "confirm");
    if (match.declinedAt) throw new ConflictException(declined);
    if (driverSide ? match.driverConfirmedAt : match.shipperConfirmedAt) {
      return match;
    }
    try {
      // Only fill a still-empty timestamp on an open match, so concurrent
      // confirmations cannot overwrite each other or reopen a declined match.
      const result = await this.repository.update(
        driverSide
          ? { id, declinedAt: IsNull(), driverConfirmedAt: IsNull() }
          : { id, declinedAt: IsNull(), shipperConfirmedAt: IsNull() },
        driverSide
          ? { driverConfirmedAt: () => "now()" }
          : { shipperConfirmedAt: () => "now()" },
      );
      if (result.affected === 0) {
        const current = await this.repository.findOneByOrFail({ id });
        if (current.declinedAt) throw new ConflictException(declined);
        return current;
      }
    } catch (error) {
      const conflict =
        error instanceof QueryFailedError
          ? finalConflicts[String(error.driverError.constraint)]
          : undefined;
      if (conflict) throw new ConflictException(conflict);
      throw error;
    }
    return this.repository.findOneByOrFail({ id });
  }

  /**
   * Clears the caller's confirmation while the match is not final yet.
   * Withdrawing an unconfirmed side is a no-op. A final match is binding,
   * so withdrawing from it is rejected with a conflict.
   */
  async withdraw(id: string, principal: Principal): Promise<Match> {
    const { match, driverSide } = await this.ownSide(
      id,
      principal,
      "withdraw from",
    );
    if (match.declinedAt) throw new ConflictException(declined);
    if (match.isFinal) throw new ConflictException(finalWithdrawal);
    if (!(driverSide ? match.driverConfirmedAt : match.shipperConfirmedAt)) {
      return match;
    }
    // Clear only while the other side is still empty and nobody declined,
    // so a racing confirmation cannot leave a final match half-withdrawn.
    const result = await this.repository.update(
      driverSide
        ? { id, declinedAt: IsNull(), shipperConfirmedAt: IsNull() }
        : { id, declinedAt: IsNull(), driverConfirmedAt: IsNull() },
      driverSide ? { driverConfirmedAt: null } : { shipperConfirmedAt: null },
    );
    const current = await this.repository.findOneByOrFail({ id });
    if (result.affected === 0) {
      throw new ConflictException(
        current.declinedAt ? declined : finalWithdrawal,
      );
    }
    return current;
  }

  /**
   * Declines a match that is not final yet, closing it for both sides. The
   * caller's role is recorded; confirmations stay as they were. Declining an
   * already declined match returns it unchanged. A final match is binding,
   * and the database rejects a decline that races with finalisation.
   */
  async decline(id: string, principal: Principal): Promise<Match> {
    const { match } = await this.ownSide(id, principal, "decline");
    if (match.declinedAt) return match;
    if (match.isFinal) throw new ConflictException(finalDecline);
    try {
      await this.repository.update(
        { id, declinedAt: IsNull() },
        { declinedAt: () => "now()", declinedBy: principal.role },
      );
    } catch (error) {
      if (isConstraint(error, "CHK_matches_declined_not_final")) {
        throw new ConflictException(finalDecline);
      }
      throw error;
    }
    return this.repository.findOneByOrFail({ id });
  }

  /**
   * Saves matcher proposals as unconfirmed matches. A trip/load pair that
   * already has a row (open, confirmed or declined) is left untouched, so
   * repeated runs and declined pairs are never re-proposed. Returns the
   * number of new rows.
   */
  async saveProposals(
    proposals: readonly { tripId: string; loadId: string }[],
  ): Promise<number> {
    if (proposals.length === 0) return 0;
    const result = await this.repository
      .createQueryBuilder()
      .insert()
      .into(Match)
      .values(proposals.map(({ tripId, loadId }) => ({ tripId, loadId })))
      .orIgnore()
      .execute();
    return result.identifiers.filter(Boolean).length;
  }
}
