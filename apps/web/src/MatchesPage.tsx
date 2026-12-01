import { useEffect, useState } from "react";
import { formatDateTime, formatKg } from "./format";
import { errorMessage, isUnauthenticated } from "./graphql";
import {
  confirmMatch,
  listMatchDetails,
  withdrawMatchConfirmation,
} from "./matches";
import type { Match, MatchDetail } from "./matches";
import { placeName } from "./places";
import type { UserRole } from "./user";

type ListState =
  | { state: "loading" }
  | { state: "ready"; matches: MatchDetail[] }
  | { state: "error"; message: string };

type Tone = "final" | "action" | "wait";

/** Describes where a match stands, from the viewer's side. */
function matchStatus(
  match: MatchDetail,
  role: UserRole,
): { label: string; tone: Tone } {
  if (match.isFinal) return { label: "Confirmed", tone: "final" };
  const driver = match.driverConfirmedAt !== null;
  const shipper = match.shipperConfirmedAt !== null;
  if (role === "Driver") {
    return driver
      ? { label: "Waiting for shipper", tone: "wait" }
      : { label: "Needs your confirmation", tone: "action" };
  }
  if (role === "Shipper") {
    return shipper
      ? { label: "Waiting for driver", tone: "wait" }
      : { label: "Needs your confirmation", tone: "action" };
  }
  if (!driver && !shipper)
    return { label: "Waiting for both sides", tone: "wait" };
  return {
    label: driver ? "Waiting for shipper" : "Waiting for driver",
    tone: "wait",
  };
}

const summaries: Record<UserRole, string> = {
  Driver: "Loads proposed for your return trips.",
  Shipper: "Return trips proposed for your loads.",
  Admin: "Every proposed and confirmed match on the platform.",
};

export function MatchesPage({
  token,
  role,
  onSessionEnded,
}: {
  token: string;
  role: UserRole;
  onSessionEnded: () => void;
}) {
  const [list, setList] = useState<ListState>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  // Only one confirmation awaits "Yes" at a time, and only one request is in
  // flight at a time.
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const busy = busyId !== null;
  const [rowError, setRowError] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const canConfirm = role !== "Admin";

  useEffect(() => {
    let active = true;
    setList({ state: "loading" });
    listMatchDetails(token)
      .then((matches) => {
        if (active) setList({ state: "ready", matches });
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

  function applyUpdated(updated: Match) {
    setList((prev) =>
      prev.state === "ready"
        ? {
            state: "ready",
            matches: prev.matches.map((m) =>
              m.id === updated.id ? { ...m, ...updated } : m,
            ),
          }
        : prev,
    );
  }

  async function runAction(
    id: string,
    action: (token: string, id: string) => Promise<Match>,
  ) {
    setBusyId(id);
    setRowError(null);
    try {
      applyUpdated(await action(token, id));
      setPendingId(null);
    } catch (error) {
      if (isUnauthenticated(error)) {
        onSessionEnded();
        return;
      }
      setRowError({ id, message: errorMessage(error) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 id="page-title">Matches</h1>
          <p className="muted">
            {summaries[role]} A match is final once the driver and the shipper
            have both confirmed; until then, either side can withdraw its
            confirmation. A final match cannot be withdrawn.
          </p>
        </div>
      </div>

      {list.state === "loading" && (
        <p className="muted" role="status">
          Loading matches…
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

      {list.state === "ready" && list.matches.length === 0 && (
        <div className="empty">
          <p>No matches yet.</p>
          <p className="muted">
            {role === "Admin"
              ? "Matches appear here once the matcher proposes them."
              : "Proposals appear here once the matcher pairs a trip with a load."}
          </p>
        </div>
      )}

      {list.state === "ready" && list.matches.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="table">
              <caption className="visually-hidden">Matches</caption>
              <thead>
                <tr>
                  <th scope="col">Status</th>
                  <th scope="col">Load</th>
                  <th scope="col" className="num">
                    Weight
                  </th>
                  <th scope="col">Pickup window</th>
                  <th scope="col">Trip</th>
                  <th scope="col">Departs</th>
                  {canConfirm && (
                    <th scope="col">
                      <span className="visually-hidden">Action</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {list.matches.map((match) => {
                  const status = matchStatus(match, role);
                  const { load, trip } = match;
                  const routeLabel = load
                    ? `${placeName(load.pickup)} to ${placeName(load.delivery)}`
                    : "load unavailable";
                  return (
                    <tr key={match.id}>
                      <td>
                        <span className={`pill pill--${status.tone}`}>
                          {status.label}
                        </span>
                      </td>
                      <td>
                        {load
                          ? `${placeName(load.pickup)} → ${placeName(load.delivery)}`
                          : "Unavailable"}
                      </td>
                      <td className="num">
                        {load ? formatKg(load.weightKg) : "—"}
                      </td>
                      <td>
                        {load
                          ? `${formatDateTime(load.pickupWindowStart)} – ${formatDateTime(load.pickupWindowEnd)}`
                          : "—"}
                      </td>
                      <td>
                        {trip
                          ? `${placeName(trip.origin)} → ${placeName(trip.destination)}`
                          : "Unavailable"}
                      </td>
                      <td>{trip ? formatDateTime(trip.departureAt) : "—"}</td>
                      {canConfirm && (
                        <td className="cell-action">
                          {status.tone === "action" &&
                            (pendingId === match.id ? (
                              <span className="confirm-ask">
                                <button
                                  className="button button--small"
                                  onClick={() =>
                                    void runAction(match.id, confirmMatch)
                                  }
                                  disabled={busy}
                                >
                                  {busy ? "Confirming…" : "Yes, confirm"}
                                </button>
                                <button
                                  className="button button--ghost button--small"
                                  onClick={() => {
                                    setPendingId(null);
                                    setRowError(null);
                                  }}
                                  disabled={busy}
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                className="button button--small"
                                onClick={() => {
                                  setPendingId(match.id);
                                  setRowError(null);
                                }}
                                disabled={busy}
                                aria-label={`Confirm match: ${routeLabel}`}
                              >
                                Confirm
                              </button>
                            ))}
                          {status.tone === "wait" && (
                            <button
                              className="button button--ghost button--small"
                              onClick={() =>
                                void runAction(
                                  match.id,
                                  withdrawMatchConfirmation,
                                )
                              }
                              disabled={busy}
                              aria-label={`Withdraw confirmation: ${routeLabel}`}
                            >
                              {busyId === match.id
                                ? "Withdrawing…"
                                : "Withdraw"}
                            </button>
                          )}
                          {rowError?.id === match.id && (
                            <p className="error error--inline" role="alert">
                              {rowError.message}
                            </p>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
