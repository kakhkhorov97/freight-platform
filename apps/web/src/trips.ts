import { graphql } from "./graphql";
import type { Place } from "./places";

export interface Trip {
  id: string;
  truckId: string;
  /** GeoJSON order: longitude, latitude. */
  origin: { coordinates: number[] };
  destination: { coordinates: number[] };
  departureAt: string;
  latestArrivalAt: string;
  createdAt: string;
}

const PAGE_SIZE = 100; // The API's maximum list limit.
const MAX_PAGES = 20;

export const tripFields = `
  id
  truckId
  origin { coordinates }
  destination { coordinates }
  departureAt
  latestArrivalAt
  createdAt
`;

/**
 * Lists the signed-in driver's trips, soonest departure first. The API scopes
 * `trips` to the driver's own trucks.
 */
export async function listMyTrips(token: string): Promise<Trip[]> {
  const trips: Trip[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await graphql<{ trips: Trip[] }>(
      `
        query Trips($limit: Int!, $offset: Int!) {
          trips(limit: $limit, offset: $offset) {
            ${tripFields}
          }
        }
      `,
      { limit: PAGE_SIZE, offset: page * PAGE_SIZE },
      token,
    );
    trips.push(...data.trips);
    if (data.trips.length < PAGE_SIZE) break;
  }
  return trips.sort((a, b) => a.departureAt.localeCompare(b.departureAt));
}

export interface NewTrip {
  origin: Place;
  destination: Place;
  departureAt: string;
  latestArrivalAt: string;
}

export async function createTrip(
  token: string,
  truckId: string,
  trip: NewTrip,
): Promise<Trip> {
  const point = ({ longitude, latitude }: Place) => ({ longitude, latitude });
  const data = await graphql<{ createTrip: Trip }>(
    `
      mutation CreateTrip($truckId: ID!, $input: CreateTripInput!) {
        createTrip(truckId: $truckId, input: $input) {
          ${tripFields}
        }
      }
    `,
    {
      truckId,
      input: {
        origin: point(trip.origin),
        destination: point(trip.destination),
        departureAt: trip.departureAt,
        latestArrivalAt: trip.latestArrivalAt,
      },
    },
    token,
  );
  return data.createTrip;
}
