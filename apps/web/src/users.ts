import { graphql } from "./graphql";
import type { UserRole } from "./user";

export interface User {
  id: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

const PAGE_SIZE = 100; // The API's maximum list limit.
const MAX_PAGES = 20;

/** Lists every user, newest first. The API allows this for administrators only. */
export async function listUsers(token: string): Promise<User[]> {
  const users: User[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await graphql<{ users: User[] }>(
      `
        query Users($limit: Int!, $offset: Int!) {
          users(limit: $limit, offset: $offset) {
            id
            displayName
            role
            createdAt
          }
        }
      `,
      { limit: PAGE_SIZE, offset: page * PAGE_SIZE },
      token,
    );
    users.push(...data.users);
    if (data.users.length < PAGE_SIZE) break;
  }
  return users.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
