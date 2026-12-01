import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import type { FindOptionsWhere } from "typeorm";
import type { Principal } from "../auth/auth.service";
import { parseTimeWindow } from "../graphql/creation-validation";
import { toGeoPoint } from "../graphql/geo-point";
import { Match } from "../matches/match.entity";
import { Truck } from "../trucks/truck.entity";
import { UserRole } from "../users/user.entity";
import { CreateTripInput } from "./create-trip.input";
import { Trip } from "./trip.entity";

@Injectable()
export class TripsService {
  constructor(
    @InjectRepository(Trip) private readonly repository: Repository<Trip>,
  ) {}

  async create(
    truckId: string,
    driverId: string,
    input: CreateTripInput,
  ): Promise<Trip> {
    const { start, end } = parseTimeWindow(
      input.departureAt,
      input.latestArrivalAt,
    );
    if (
      !(await this.repository.manager.existsBy(Truck, {
        id: truckId,
        driverId,
      }))
    ) {
      throw new BadRequestException("truckId must refer to one of your trucks");
    }
    return this.repository.save(
      this.repository.create({
        ...input,
        departureAt: start,
        latestArrivalAt: end,
        truckId,
        origin: toGeoPoint(input.origin),
        destination: toGeoPoint(input.destination),
      }),
    );
  }

  /** Lists the driver's own trips; administrators see every trip. */
  list(limit: number, offset: number, principal: Principal): Promise<Trip[]> {
    const where: FindOptionsWhere<Trip> =
      principal.role === UserRole.Admin
        ? {}
        : { truck: { driverId: principal.id } };
    return this.repository.find({
      where,
      take: limit,
      skip: offset,
      order: { id: "ASC" },
    });
  }

  /**
   * Finds a trip visible to the caller: an administrator, the driver who owns
   * its truck, or a shipper whose load has a match with it. Other callers get
   * null, so they cannot tell whether the trip exists.
   */
  async findById(id: string, principal: Principal): Promise<Trip | null> {
    const trip = await this.repository.findOneBy({ id });
    if (!trip || principal.role === UserRole.Admin) return trip;
    const { manager } = this.repository;
    const visible =
      principal.role === UserRole.Driver
        ? await manager.existsBy(Truck, {
            id: trip.truckId,
            driverId: principal.id,
          })
        : await manager.existsBy(Match, {
            tripId: id,
            load: { shipperId: principal.id },
          });
    return visible ? trip : null;
  }
}
