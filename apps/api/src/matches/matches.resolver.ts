import { ParseUUIDPipe } from "@nestjs/common";
import { Args, ID, Mutation, Query, Resolver } from "@nestjs/graphql";
import { CurrentUser } from "../auth/auth.context";
import type { Principal } from "../auth/auth.service";
import { PaginationArgs, validatePagination } from "../graphql/pagination.args";
import { MatchModel } from "./match.model";
import { MatchesService } from "./matches.service";

@Resolver(() => MatchModel)
export class MatchesResolver {
  constructor(private readonly service: MatchesService) {}

  @Query(() => [MatchModel])
  matches(
    @Args() page: PaginationArgs,
    @CurrentUser() principal: Principal,
  ): Promise<MatchModel[]> {
    validatePagination(page);
    return this.service.list(page.limit, page.offset, principal);
  }

  @Mutation(() => MatchModel, {
    description:
      "Confirms the caller's side of a match: the trip's driver or the load's shipper.",
  })
  confirmMatch(
    @Args("id", { type: () => ID }, ParseUUIDPipe) id: string,
    @CurrentUser() principal: Principal,
  ): Promise<MatchModel> {
    return this.service.confirm(id, principal);
  }

  @Mutation(() => MatchModel, {
    description:
      "Withdraws the caller's confirmation from a match that is not final yet.",
  })
  withdrawMatchConfirmation(
    @Args("id", { type: () => ID }, ParseUUIDPipe) id: string,
    @CurrentUser() principal: Principal,
  ): Promise<MatchModel> {
    return this.service.withdraw(id, principal);
  }

  @Mutation(() => MatchModel, {
    description:
      "Declines a match that is not final yet, closing it for both sides.",
  })
  declineMatch(
    @Args("id", { type: () => ID }, ParseUUIDPipe) id: string,
    @CurrentUser() principal: Principal,
  ): Promise<MatchModel> {
    return this.service.decline(id, principal);
  }

  @Query(() => MatchModel, { nullable: true })
  match(
    @Args("id", { type: () => ID }, ParseUUIDPipe) id: string,
    @CurrentUser() principal: Principal,
  ): Promise<MatchModel | null> {
    return this.service.findById(id, principal);
  }
}
