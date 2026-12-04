import { FORECAST_HOURS } from "../constants.js";
import { formatDateTime } from "../format.js";

// Slider for the 0-48 h forecast. Hour 0 is the forecast base (the current hour).
export default function ForecastSlider({ value, base, onChange, showHeatmap, onToggleHeatmap }) {
  const baseTime = base ? new Date(base) : null;
  const label = value === 0 ? "Now" : `+${value} h`;
  const when =
    baseTime && formatDateTime(new Date(baseTime.getTime() + value * 3600 * 1000).toISOString());

  return (
    <div className="forecast-slider">
      <div className="forecast-slider__header">
        <label htmlFor="forecast-hour">
          Weather forecast: <strong>{label}</strong>
          {when && <span className="muted"> · {when}</span>}
        </label>
        <label className="toggle" title="Shows moderate-and-above weather risk along the corridors">
          <input type="checkbox" checked={showHeatmap} onChange={(e) => onToggleHeatmap(e.target.checked)} />
          Risk heatmap
        </label>
      </div>
      <input
        id="forecast-hour"
        type="range"
        min={0}
        max={FORECAST_HOURS}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={`${label}${when ? `, ${when}` : ""}`}
        disabled={!base}
      />
      <div className="forecast-slider__ticks" aria-hidden="true">
        <span>0 h</span>
        <span>12 h</span>
        <span>24 h</span>
        <span>36 h</span>
        <span>48 h</span>
      </div>
    </div>
  );
}
