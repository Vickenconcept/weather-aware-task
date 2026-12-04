import { useEffect, useMemo, useState } from "react";
import { FORECAST_HOURS, RISK_COLORS, RISK_LABELS, RISK_LEVELS } from "../constants.js";
import { formatDateTime } from "../format.js";
import Icon from "./Icons.jsx";

const STEP_MS = 350;

// Worst risk anywhere on any route, for each forecast hour.
function worstByHour(routes) {
  return Array.from({ length: FORECAST_HOURS + 1 }, (_, hour) => {
    let worst = -1;
    for (const route of routes) {
      for (const cp of route.checkpoints) {
        worst = Math.max(worst, RISK_LEVELS.indexOf(cp.hourly_risk[hour]));
      }
    }
    return worst < 0 ? "unknown" : RISK_LEVELS[worst];
  });
}

// Slider for the 0-48 h forecast. Hour 0 is the forecast base (the current hour).
export default function ForecastSlider({ result, value, onChange, showHeatmap, onToggleHeatmap }) {
  const [playing, setPlaying] = useState(false);
  const hourly = useMemo(() => worstByHour(result.routes), [result]);

  const base = new Date(result.forecast_base).getTime();
  const when = formatDateTime(new Date(base + value * 3600 * 1000).toISOString());
  const label = value === 0 ? "Now" : `+${value} h`;

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => onChange((h) => Math.min(h + 1, FORECAST_HOURS)), STEP_MS);
    return () => clearInterval(timer);
  }, [playing, onChange]);

  useEffect(() => {
    if (value >= FORECAST_HOURS) setPlaying(false);
  }, [value]);

  function togglePlay() {
    if (!playing && value >= FORECAST_HOURS) onChange(0);
    setPlaying((p) => !p);
  }

  return (
    <div className="forecast">
      <button
        type="button"
        className="play-btn"
        onClick={togglePlay}
        aria-label={playing ? "Pause forecast animation" : "Play 48-hour forecast"}
      >
        <Icon name={playing ? "pause" : "play"} />
      </button>
      <div className="forecast__body">
        <div className="forecast__header">
          <label htmlFor="forecast-hour">
            <strong>{label}</strong>
            <span className="muted"> · {when}</span>
          </label>
          <span className="forecast__worst">
            <i style={{ background: RISK_COLORS[hourly[value]] }} />
            Worst: {RISK_LABELS[hourly[value]]}
          </span>
          <label className="switch" title="Shows moderate-and-above weather risk along the corridors">
            <input type="checkbox" checked={showHeatmap} onChange={(e) => onToggleHeatmap(e.target.checked)} />
            <span className="switch__track" />
            Heatmap
          </label>
        </div>
        <div className="forecast__strip" aria-hidden="true">
          {hourly.map((level, hour) => (
            <span
              key={hour}
              className={hour === value ? "is-current" : ""}
              style={{ background: RISK_COLORS[level] }}
              title={`+${hour} h: ${RISK_LABELS[level]}`}
              onClick={() => onChange(hour)}
            />
          ))}
        </div>
        <input
          id="forecast-hour"
          type="range"
          min={0}
          max={FORECAST_HOURS}
          step={1}
          value={value}
          onChange={(e) => {
            setPlaying(false);
            onChange(Number(e.target.value));
          }}
          style={{ "--fill": `${(value / FORECAST_HOURS) * 100}%` }}
          aria-valuetext={`${label}, ${when}`}
        />
        <div className="forecast__ticks" aria-hidden="true">
          <span>Now</span>
          <span>12 h</span>
          <span>24 h</span>
          <span>36 h</span>
          <span>48 h</span>
        </div>
      </div>
    </div>
  );
}
