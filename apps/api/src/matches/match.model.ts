import { Field, GraphQLISODateTime, ID, ObjectType } from "@nestjs/graphql";
import { UserRole } from "../users/user.entity";
// Registers the UserRole GraphQL enum.
import "../users/user.model";

@ObjectType("Match")
export class MatchModel {
  @Field(() => ID)
  id!: string;

  @Field(() => ID)
  tripId!: string;

  @Field(() => ID)
  loadId!: string;

  @Field(() => GraphQLISODateTime, { nullable: true })
  driverConfirmedAt!: Date | null;

  @Field(() => GraphQLISODateTime, { nullable: true })
  shipperConfirmedAt!: Date | null;

  @Field(() => GraphQLISODateTime, { nullable: true })
  declinedAt!: Date | null;

  @Field(() => UserRole, {
    nullable: true,
    description: "The side that declined: Driver or Shipper.",
  })
  declinedBy!: UserRole | null;

  @Field(() => Boolean)
  isFinal!: boolean;

  @Field(() => GraphQLISODateTime)
  createdAt!: Date;

  @Field(() => GraphQLISODateTime)
  updatedAt!: Date;
}
