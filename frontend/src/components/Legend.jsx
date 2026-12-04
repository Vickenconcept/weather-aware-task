import { RISK_COLORS, RISK_LABELS, RISK_LEVELS } from "../constants.js";

export default function Legend() {
  return (
    <div className="legend" aria-label="Risk legend">
      {RISK_LEVELS.map((level) => (
        <span key={level} className="legend__item">
          <span className="legend__swatch" style={{ background: RISK_COLORS[level] }} />
          {RISK_LABELS[level]}
        </span>
      ))}
    </div>
  );
}
