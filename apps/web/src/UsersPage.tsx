import { useEffect, useState } from "react";
import { formatDate } from "./format";
import { errorMessage, isUnauthenticated } from "./graphql";
import { roleLabel } from "./user";
import type { UserRole } from "./user";
import { listUsers } from "./users";
import type { User } from "./users";

type ListState =
  | { state: "loading" }
  | { state: "ready"; users: User[] }
  | { state: "error"; message: string };

type Filter = "All" | UserRole;

const filters: { value: Filter; label: string }[] = [
  { value: "All", label: "All" },
  { value: "Driver", label: "Drivers" },
  { value: "Shipper", label: "Shippers" },
  { value: "Admin", label: "Administrators" },
];

export function UsersPage({
  token,
  currentUserId,
  onSessionEnded,
}: {
  token: string;
  currentUserId: string;
  onSessionEnded: () => void;
}) {
  const [list, setList] = useState<ListState>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Filter>("All");

  useEffect(() => {
    let active = true;
    setList({ state: "loading" });
    listUsers(token)
      .then((users) => {
        if (active) setList({ state: "ready", users });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isUnauthenticated(error)) onSessionEnded();
        else setList({ state: "error", message: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [token, attempt, onSessionEnded]);

  const users = list.state === "ready" ? list.users : [];
  const count = (value: Filter) =>
    value === "All"
      ? users.length
      : users.filter((user) => user.role === value).length;
  const shown =
    filter === "All" ? users : users.filter((user) => user.role === filter);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 id="page-title">Users</h1>
          <p className="muted">
            Everyone registered on the platform, newest first.
          </p>
        </div>
      </div>

      {list.state === "loading" && (
        <p className="muted" role="status">
          Loading users…
        </p>
      )}

      {list.state === "error" && (
        <div className="error-block" role="alert">
          <p className="error">{list.message}</p>
          <button
            className="button button--ghost"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Try again
          </button>
        </div>
      )}

      {list.state === "ready" && (
        <>
          <fieldset className="filter">
            <legend className="visually-hidden">Show role</legend>
            {filters.map(({ value, label }) => (
              <label key={value} className="filter__option">
                <input
                  type="radio"
                  name="role-filter"
                  value={value}
                  checked={filter === value}
                  onChange={() => setFilter(value)}
                />
                <span>
                  {label} <span className="filter__count">{count(value)}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {shown.length === 0 ? (
            <div className="empty">
              <p>No users in this group yet.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <caption className="visually-hidden">Users</caption>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Role</th>
                    <th scope="col">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((user) => (
                    <tr key={user.id}>
                      <td>
                        {user.displayName}
                        {user.id === currentUserId && (
                          <span className="muted"> (you)</span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`badge badge--${user.role.toLowerCase()}`}
                        >
                          {roleLabel[user.role]}
                        </span>
                      </td>
                      <td>{formatDate(user.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
