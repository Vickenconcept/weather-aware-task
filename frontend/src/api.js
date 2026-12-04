// Thin wrapper around the Django JSON API.

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function csrfToken() {
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

export async function planTrip({ origin, destination, departure, loadLbs }) {
  let response;
  try {
    response = await fetch("/api/plan/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken(),
      },
      credentials: "same-origin",
      body: JSON.stringify({
        origin,
        destination,
        // datetime-local has no zone; convert the driver's local time to UTC.
        departure: new Date(departure).toISOString(),
        load_lbs: Number(loadLbs),
      }),
    });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection and try again.", 0);
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    // Non-JSON error page; fall through with the generic message below.
  }
  if (!response.ok) {
    throw new ApiError(data.error || `Request failed (${response.status}).`, response.status);
  }
  return data;
}
