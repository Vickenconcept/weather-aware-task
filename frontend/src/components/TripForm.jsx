import { useState } from "react";
import { DEFAULT_LOAD_LBS, MAX_LOAD_LBS, SAMPLE_TRIPS } from "../constants.js";
import { toLocalInputValue } from "../format.js";
import Icon from "./Icons.jsx";

const SLIDER_MAX_LBS = 80000;

function hoursFromNow(hours) {
  const date = new Date(Date.now() + hours * 60 * 60 * 1000);
  date.setMinutes(0, 0, 0);
  return toLocalInputValue(date);
}

function tomorrowAt(hour) {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(hour, 0, 0, 0);
  return toLocalInputValue(date);
}

const DEPARTURE_PRESETS = [
  { label: "In 1 hour", value: () => hoursFromNow(1) },
  { label: "In 6 hours", value: () => hoursFromNow(6) },
  { label: "Tomorrow 6 AM", value: () => tomorrowAt(6) },
];

function loadHint(weight) {
  if (weight > 40000) return { tone: "warn", text: "Heavy load: 35–44 mph wind is Severe, 45+ mph is No travel." };
  if (weight > 30000) return { tone: "info", text: "Over 30,000 lb: 45+ mph wind is No travel." };
  return { tone: "ok", text: "Light load: only 55+ mph wind stops travel." };
}

export default function TripForm({ onSubmit, loading }) {
  const [origin, setOrigin] = useState("Chicago, IL");
  const [destination, setDestination] = useState("Indianapolis, IN");
  const [departure, setDeparture] = useState(() => hoursFromNow(1));
  const [loadLbs, setLoadLbs] = useState(DEFAULT_LOAD_LBS);
  const [formError, setFormError] = useState("");
  const [swaps, setSwaps] = useState(0);

  const weight = Number(loadLbs);
  const hint = loadHint(weight);
  const sliderValue = Math.min(Math.max(weight || 0, 0), SLIDER_MAX_LBS);

  function swap() {
    setOrigin(destination);
    setDestination(origin);
    setSwaps((n) => n + 1);
  }

  function handleSubmit(event) {
    event.preventDefault();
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
    <form className="trip-form" onSubmit={handleSubmit} noValidate>
      <div className="od">
        <div className="od__rail" aria-hidden="true">
          <span className="od__dot" />
          <span className="od__line" />
          <span className="od__dot od__dot--end" />
        </div>
        <div className="od__fields">
          <label className="field">
            <span>Origin</span>
            <input
              type="text"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="City, address, or lat,lng"
              maxLength={200}
            />
          </label>
          <label className="field">
            <span>Destination</span>
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="City, address, or lat,lng"
              maxLength={200}
            />
          </label>
        </div>
        <button type="button" className="icon-btn od__swap" onClick={swap} aria-label="Swap origin and destination">
          <span style={{ transform: `rotate(${swaps * 180}deg)` }}>
            <Icon name="swap" size={16} />
          </span>
        </button>
      </div>

      <div className="chips" aria-label="Sample trips">
        {SAMPLE_TRIPS.map((trip) => (
          <button
            type="button"
            key={trip.label}
            className={`chip${trip.origin === origin && trip.destination === destination ? " is-active" : ""}`}
            onClick={() => {
              setOrigin(trip.origin);
              setDestination(trip.destination);
            }}
          >
            {trip.label}
          </button>
        ))}
      </div>

      <label className="field">
        <span>Departure</span>
        <input type="datetime-local" value={departure} onChange={(e) => setDeparture(e.target.value)} />
      </label>
      <div className="chips">
        {DEPARTURE_PRESETS.map((preset) => (
          <button
            type="button"
            key={preset.label}
            className={`chip${preset.value() === departure ? " is-active" : ""}`}
            onClick={() => setDeparture(preset.value())}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="field">
        <span id="load-label">Load weight</span>
        <div className="load">
          <input
            type="range"
            min={0}
            max={SLIDER_MAX_LBS}
            step={1000}
            value={sliderValue}
            onChange={(e) => setLoadLbs(Math.max(Number(e.target.value), 1000))}
            style={{ "--fill": `${(sliderValue / SLIDER_MAX_LBS) * 100}%` }}
            aria-labelledby="load-label"
          />
          <div className="load__number">
            <input
              type="number"
              min="1"
              max={MAX_LOAD_LBS}
              value={loadLbs}
              onChange={(e) => setLoadLbs(e.target.value)}
              aria-labelledby="load-label"
            />
            <em>lb</em>
          </div>
        </div>
        <p className={`hint hint--${hint.tone}`}>{hint.text}</p>
      </div>

      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}
      <button type="submit" className="primary" disabled={loading}>
        {loading ? <span className="spinner" aria-hidden="true" /> : <Icon name="search" />}
        {loading ? "Planning routes…" : "Find safest route"}
      </button>
    </form>
  );
}
