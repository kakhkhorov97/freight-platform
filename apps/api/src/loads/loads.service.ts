import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import type { Principal } from "../auth/auth.service";
import {
  parseTimeWindow,
  validatePositiveKg,
} from "../graphql/creation-validation";
import { toGeoPoint } from "../graphql/geo-point";
import { Match } from "../matches/match.entity";
import { User, UserRole } from "../users/user.entity";
import { CreateLoadInput } from "./create-load.input";
import { Load } from "./load.entity";

@Injectable()
export class LoadsService {
  constructor(
    @InjectRepository(Load) private readonly repository: Repository<Load>,
  ) {}

  async create(shipperId: string, input: CreateLoadInput): Promise<Load> {
    const { start, end } = parseTimeWindow(
      input.pickupWindowStart,
      input.pickupWindowEnd,
    );
    validatePositiveKg(input.weightKg, "weightKg");
    if (
      !(await this.repository.manager.existsBy(User, {
        id: shipperId,
        role: UserRole.Shipper,
      }))
    ) {
      throw new BadRequestException("shipperId must refer to a shipper");
    }
    return this.repository.save(
      this.repository.create({
        ...input,
        pickupWindowStart: start,
        pickupWindowEnd: end,
        shipperId,
        pickup: toGeoPoint(input.pickup),
        delivery: toGeoPoint(input.delivery),
      }),
    );
  }

  /** Lists the shipper's own loads; administrators see every load. */
  list(limit: number, offset: number, principal: Principal): Promise<Load[]> {
    return this.repository.find({
      where:
        principal.role === UserRole.Admin ? {} : { shipperId: principal.id },
      take: limit,
      skip: offset,
      order: { id: "ASC" },
    });
  }

  /**
   * Finds a load visible to the caller: an administrator, the shipper who
   * owns it, or a driver whose trip has a match with it. Other callers get
   * null, so they cannot tell whether the load exists.
   */
  async findById(id: string, principal: Principal): Promise<Load | null> {
    const load = await this.repository.findOneBy({ id });
    if (
      !load ||
      principal.role === UserRole.Admin ||
      load.shipperId === principal.id
    ) {
      return load;
    }
    const matched =
      principal.role === UserRole.Driver &&
      (await this.repository.manager.existsBy(Match, {
        loadId: id,
        trip: { truck: { driverId: principal.id } },
      }));
    return matched ? load : null;
  }
}
