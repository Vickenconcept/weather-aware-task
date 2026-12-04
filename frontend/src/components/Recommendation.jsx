import { RISK_LABELS } from "../constants.js";
import { formatDateTime, formatDuration } from "../format.js";
import useCountUp from "../useCountUp.js";
import Icon from "./Icons.jsx";

export default function Recommendation({ result }) {
  const route = result.routes.find((r) => r.id === result.recommended_id);

  if (!route) {
    return (
      <section className="hero hero--bad enter">
        <div className="hero__title">
          <Icon name="alert" size={26} />
          <div>
            <span className="eyebrow">Do not travel</span>
            <h2>No safe route at this time</h2>
          </div>
        </div>
        <p>{result.recommendation} Try a later departure or a lighter load.</p>
        <Warnings warnings={result.warnings} />
      </section>
    );
  }

  return <Recommended route={route} result={result} />;
}

function Recommended({ route, result }) {
  const s = route.summary;
  const minutes = useCountUp(route.duration_minutes);
  const miles = useCountUp(route.distance_miles);
  const risky = s.severe_miles + s.high_miles;
  const riskyShown = useCountUp(risky);
  const tone = s.severe_miles > 0 ? "severe" : s.high_miles > 0 ? "caution" : "good";

  return (
    <section className={`hero hero--${tone} enter`}>
      <div className="hero__title">
        <Icon name={tone === "good" ? "shield" : "alert"} size={26} />
        <div>
          <span className="eyebrow">Recommended route</span>
          <h2>{route.label}</h2>
        </div>
      </div>
      <dl className="hero__stats">
        <div>
          <dt>Drive time</dt>
          <dd>{formatDuration(minutes)}</dd>
        </div>
        <div>
          <dt>Distance</dt>
          <dd>{Math.round(miles)} mi</dd>
        </div>
        <div>
          <dt>High + severe</dt>
          <dd>{riskyShown.toFixed(1)} mi</dd>
        </div>
      </dl>
      <p>
        Arrives {formatDateTime(route.arrival)}. Average risk {s.average_risk_score.toFixed(2)} of 4, worst
        conditions: {RISK_LABELS[s.max_risk].toLowerCase()}.
      </p>
      <Warnings warnings={result.warnings} />
    </section>
  );
}

function Warnings({ warnings }) {
  if (!warnings.length) return null;
  return (
    <ul className="warnings">
      {warnings.map((warning) => (
        <li key={warning}>{warning}</li>
      ))}
    </ul>
  );
}
