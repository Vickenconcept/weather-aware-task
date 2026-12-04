import { RISK_COLORS, RISK_LABELS } from "../constants.js";
import { formatDuration, formatMiles, formatTime } from "../format.js";

export default function RouteList({ routes, recommendedId, selectedId, onSelect }) {
  return (
    <ul className="route-list">
      {routes.map((route) => {
        const s = route.summary;
        const selected = route.id === selectedId;
        const recommended = route.id === recommendedId;
        return (
          <li key={route.id}>
            <button
              type="button"
              className={`route-card${selected ? " is-selected" : ""}`}
              onClick={() => onSelect(route.id)}
              aria-pressed={selected}
            >
              <div className="route-card__top">
                <span className="route-card__name">{route.label}</span>
                {recommended && <span className="badge badge--good">Recommended</span>}
                {!s.eligible && <span className="badge badge--bad">No travel</span>}
              </div>
              <div className="route-card__stats">
                <span>{formatMiles(route.distance_miles)}</span>
                <span>{formatDuration(route.duration_minutes)}</span>
                <span>Arrive {formatTime(route.arrival)}</span>
              </div>
              <div className="route-card__risk">
                <RiskChip level="severe" miles={s.severe_miles} />
                <RiskChip level="high" miles={s.high_miles} />
                <RiskChip level="moderate" miles={s.moderate_miles} />
                <RiskChip level="low" miles={s.low_miles} />
              </div>
              <div className="muted small">
                Avg risk {s.average_risk_score.toFixed(2)} · worst: {RISK_LABELS[s.max_risk]}
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function RiskChip({ level, miles }) {
  return (
    <span className="risk-chip" style={{ "--chip": RISK_COLORS[level] }}>
      {RISK_LABELS[level]} {formatMiles(miles)}
    </span>
  );
}
