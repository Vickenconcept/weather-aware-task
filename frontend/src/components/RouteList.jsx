import { RISK_COLORS, RISK_LABELS, RISK_LEVELS } from "../constants.js";
import { formatDuration, formatMiles, formatTime } from "../format.js";

const BAR_LEVELS = [...RISK_LEVELS, "unknown"];

export default function RouteList({ routes, recommendedId, selectedId, onSelect }) {
  const fastest = Math.min(...routes.map((r) => r.duration_minutes));

  return (
    <ul className="route-list">
      {routes.map((route, i) => {
        const s = route.summary;
        const selected = route.id === selectedId;
        const slower = Math.round(route.duration_minutes - fastest);
        const present = BAR_LEVELS.filter((level) => s[`${level}_miles`] > 0);
        return (
          <li key={route.id} className="enter" style={{ animationDelay: `${120 + i * 90}ms` }}>
            <button
              type="button"
              className={`route-card${selected ? " is-selected" : ""}`}
              onClick={() => onSelect(route.id)}
              aria-pressed={selected}
            >
              <span className="route-card__top">
                <span className="route-card__name">{route.label}</span>
                {route.id === recommendedId && <span className="badge badge--good">Recommended</span>}
                {!s.eligible && <span className="badge badge--bad">No travel</span>}
              </span>
              <span className="route-card__stats">
                <strong>{formatDuration(route.duration_minutes)}</strong>
                <span>{formatMiles(route.distance_miles)}</span>
                <span>Arrive {formatTime(route.arrival)}</span>
                {slower > 0 && <span className="muted">+{formatDuration(slower)}</span>}
              </span>
              <span className="risk-bar" aria-hidden="true">
                {present.map((level) => (
                  <span
                    key={level}
                    style={{
                      flexGrow: s[`${level}_miles`],
                      background: RISK_COLORS[level],
                    }}
                  />
                ))}
              </span>
              <span className="route-card__risk">
                {present.map((level) => (
                  <span key={level} className="risk-key">
                    <i style={{ background: RISK_COLORS[level] }} />
                    {RISK_LABELS[level]} {formatMiles(s[`${level}_miles`])}
                  </span>
                ))}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
