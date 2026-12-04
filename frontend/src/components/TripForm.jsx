import { useState } from "react";
import { DEFAULT_LOAD_LBS, MAX_LOAD_LBS } from "../constants.js";
import { toLocalInputValue } from "../format.js";

function defaultDeparture() {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  date.setMinutes(0, 0, 0);
  return toLocalInputValue(date);
}

export default function TripForm({ onSubmit, loading }) {
  const [origin, setOrigin] = useState("Chicago, IL");
  const [destination, setDestination] = useState("Indianapolis, IN");
  const [departure, setDeparture] = useState(defaultDeparture);
  const [loadLbs, setLoadLbs] = useState(DEFAULT_LOAD_LBS);
  const [formError, setFormError] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    const weight = Number(loadLbs);
    if (!origin.trim() || !destination.trim()) {
      setFormError("Enter both an origin and a destination.");
      return;
    }
    if (!departure) {
      setFormError("Choose a departure date and time.");
      return;
    }
    if (!(weight > 0 && weight <= MAX_LOAD_LBS)) {
      setFormError(`Load weight must be between 1 and ${MAX_LOAD_LBS.toLocaleString()} lb.`);
      return;
    }
    setFormError("");
    onSubmit({ origin: origin.trim(), destination: destination.trim(), departure, loadLbs: weight });
  }

  return (
    <form className="trip-form" onSubmit={handleSubmit}>
      <label>
        Origin
        <input
          type="text"
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
          placeholder="City, address, or lat,lng"
          maxLength={200}
          required
        />
      </label>
      <label>
        Destination
        <input
          type="text"
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          placeholder="City, address, or lat,lng"
          maxLength={200}
          required
        />
      </label>
      <label>
        Departure date &amp; time
        <input
          type="datetime-local"
          value={departure}
          onChange={(e) => setDeparture(e.target.value)}
          required
        />
      </label>
      <label>
        Load weight (lb)
        <input
          type="number"
          min="1"
          max={MAX_LOAD_LBS}
          step="1"
          value={loadLbs}
          onChange={(e) => setLoadLbs(e.target.value)}
          required
        />
      </label>
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <button type="submit" className="primary" disabled={loading}>
        {loading ? "Planning routes…" : "Find safest route"}
      </button>
    </form>
  );
}
