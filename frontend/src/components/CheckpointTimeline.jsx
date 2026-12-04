import { RISK_COLORS, RISK_LABELS } from "../constants.js";
import { formatTime } from "../format.js";
import Icon from "./Icons.jsx";

export default function CheckpointTimeline({ route, activeIndex, onPick }) {
  return (
    <ol className="timeline" key={route.id}>
      {route.checkpoints.map((cp) => (
        <li key={cp.index} style={{ "--dot": RISK_COLORS[cp.risk] }}>
          <button
            type="button"
            className={activeIndex === cp.index ? "is-active" : ""}
            onClick={() => onPick(cp.index)}
          >
            <span className="timeline__head">
              <strong>Mile {Math.round(cp.mile)}</strong>
              <span className="muted">{formatTime(cp.eta)}</span>
              <span className="timeline__risk">{RISK_LABELS[cp.risk]}</span>
            </span>
            {cp.weather ? (
              <span className="timeline__weather">
                <span title="Wind">
                  <Icon name="wind" size={13} /> {cp.weather.wind_mph} mph
                </span>
                <span title="Rain">
                  <Icon name="rain" size={13} /> {cp.weather.rain_in_hr} in/h
                </span>
                <span title="Snow">
                  <Icon name="snow" size={13} /> {cp.weather.snow_in_hr} in/h
                </span>
              </span>
            ) : (
              <span className="timeline__weather">No forecast for this time</span>
            )}
          </button>
        </li>
      ))}
    </ol>
  );
}
