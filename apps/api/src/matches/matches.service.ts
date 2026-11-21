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
   * Records the caller's confirmation: the trip's driver confirms the driver
   * side, the load's shipper the shipper side. Repeating a confirmation keeps
   * the first timestamp. The database rejects the confirmation that would
   * give a trip or load a second final match.
   */
  async confirm(id: string, principal: Principal): Promise<Match> {
    if (
      principal.role !== UserRole.Driver &&
      principal.role !== UserRole.Shipper
    ) {
      throw new ForbiddenException(
        "Only the assigned driver or shipper can confirm a match",
      );
    }
    // Visibility doubles as the ownership check; hide matches the caller
    // cannot see rather than revealing that they exist.
    const match = await this.findById(id, principal);
    if (!match) throw new NotFoundException("Match not found");

    const driverSide = principal.role === UserRole.Driver;
    if (driverSide ? match.driverConfirmedAt : match.shipperConfirmedAt) {
      return match;
    }
    try {
      // Only fill a still-empty timestamp, so concurrent confirmations of the
      // same side cannot overwrite each other.
      await this.repository.update(
        driverSide
          ? { id, driverConfirmedAt: IsNull() }
          : { id, shipperConfirmedAt: IsNull() },
        driverSide
          ? { driverConfirmedAt: () => "now()" }
          : { shipperConfirmedAt: () => "now()" },
      );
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
}
