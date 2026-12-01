import { graphql } from "./graphql";
import { loadFields } from "./loads";
import type { Load } from "./loads";
import { tripFields } from "./trips";
import type { Trip } from "./trips";
import type { UserRole } from "./user";

export interface Match {
  id: string;
  tripId: string;
  loadId: string;
  driverConfirmedAt: string | null;
  shipperConfirmedAt: string | null;
  declinedAt: string | null;
  /** The side that declined; a declined match is closed for both sides. */
  declinedBy: Exclude<UserRole, "Admin"> | null;
  isFinal: boolean;
  createdAt: string;
}

/** A match with its trip and load; either is null if the API returns none. */
export interface MatchDetail extends Match {
  trip: Trip | null;
  load: Load | null;
}

const PAGE_SIZE = 100; // The API's maximum list limit.
const MAX_PAGES = 20;
const LOOKUP_BATCH = 50; // Trip or load lookups sent in one request.

const matchFields = `
  id
  tripId
  loadId
  driverConfirmedAt
  shipperConfirmedAt
  declinedAt
  declinedBy
  isFinal
  createdAt
`;

/**
 * Lists the matches the signed-in user may see, newest first. The API scopes
 * `matches` to the assigned driver, the shipper, or an administrator.
 */
async function listMatches(token: string): Promise<Match[]> {
  const matches: Match[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await graphql<{ matches: Match[] }>(
      `
        query Matches($limit: Int!, $offset: Int!) {
          matches(limit: $limit, offset: $offset) {
            ${matchFields}
          }
        }
      `,
      { limit: PAGE_SIZE, offset: page * PAGE_SIZE },
      token,
    );
    matches.push(...data.matches);
    if (data.matches.length < PAGE_SIZE) break;
  }
  return matches;
}

/**
 * Fetches records by ID with aliased `trip(id:)` or `load(id:)` fields,
 * a batch at a time, so each match does not need its own request.
 */
async function lookup<T>(
  token: string,
  field: "trip" | "load",
  fields: string,
  ids: string[],
): Promise<Map<string, T>> {
  const found = new Map<string, T>();
  for (let start = 0; start < ids.length; start += LOOKUP_BATCH) {
    const batch = ids.slice(start, start + LOOKUP_BATCH);
    const params = batch.map((_, i) => `$id${i}: ID!`).join(", ");
    const selections = batch
      .map((_, i) => `r${i}: ${field}(id: $id${i}) { ${fields} }`)
      .join("\n");
    const variables = Object.fromEntries(batch.map((id, i) => [`id${i}`, id]));
    const data = await graphql<Record<string, T | null>>(
      `query Lookup(${params}) { ${selections} }`,
      variables,
      token,
    );
    batch.forEach((id, i) => {
      const record = data[`r${i}`];
      if (record) found.set(id, record);
    });
  }
  return found;
}

/** Lists visible matches with their trip and load details, newest first. */
export async function listMatchDetails(token: string): Promise<MatchDetail[]> {
  const matches = await listMatches(token);
  const unique = (ids: string[]) => [...new Set(ids)];
  const [trips, loads] = await Promise.all([
    lookup<Trip>(
      token,
      "trip",
      tripFields,
      unique(matches.map((m) => m.tripId)),
    ),
    lookup<Load>(
      token,
      "load",
      loadFields,
      unique(matches.map((m) => m.loadId)),
    ),
  ]);
  return matches
    .map((match) => ({
      ...match,
      trip: trips.get(match.tripId) ?? null,
      load: loads.get(match.loadId) ?? null,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Confirms the signed-in user's side of a match. The API decides the side
 * from the role and rejects a match whose trip or load is already taken.
 */
export async function confirmMatch(token: string, id: string): Promise<Match> {
  const data = await graphql<{ confirmMatch: Match }>(
    `
      mutation ConfirmMatch($id: ID!) {
        confirmMatch(id: $id) {
          ${matchFields}
        }
      }
    `,
    { id },
    token,
  );
  return data.confirmMatch;
}

/**
 * Withdraws the signed-in user's confirmation from a match that is not final
 * yet. The API rejects withdrawing from a final match.
 */
export async function withdrawMatchConfirmation(
  token: string,
  id: string,
): Promise<Match> {
  const data = await graphql<{ withdrawMatchConfirmation: Match }>(
    `
      mutation WithdrawMatchConfirmation($id: ID!) {
        withdrawMatchConfirmation(id: $id) {
          ${matchFields}
        }
      }
    `,
    { id },
    token,
  );
  return data.withdrawMatchConfirmation;
}

/**
 * Declines a match that is not final yet, closing it for both sides. The API
 * rejects declining a final match.
 */
export async function declineMatch(token: string, id: string): Promise<Match> {
  const data = await graphql<{ declineMatch: Match }>(
    `
      mutation DeclineMatch($id: ID!) {
        declineMatch(id: $id) {
          ${matchFields}
        }
      }
    `,
    { id },
    token,
  );
  return data.declineMatch;
}
