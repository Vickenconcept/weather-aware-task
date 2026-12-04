import { useEffect, useState } from "react";
import Icon from "./Icons.jsx";

// The API answers in a single request, so these stages are paced by typical timing.
// The last stage stays active until the response actually arrives.
const STAGES = [
  { at: 0, label: "Locating origin and destination" },
  { at: 3, label: "Generating route options" },
  { at: 8, label: "Sampling weather at each checkpoint" },
  { at: 14, label: "Scoring risk and ranking routes" },
];

export function LoadingPanel() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const active = STAGES.reduce((current, stage, i) => (seconds >= stage.at ? i : current), 0);

  return (
    <>
      <section className="panel enter" role="status" aria-live="polite">
        <div className="panel__head">
          <h2>Planning your trip</h2>
          <span className="muted small">{seconds}s</span>
        </div>
        <ol className="stages">
          {STAGES.map((stage, i) => (
            <li key={stage.label} className={i < active ? "is-done" : i === active ? "is-active" : ""}>
              <span className="stages__mark">{i < active && <Icon name="check" size={12} />}</span>
              {stage.label}
            </li>
          ))}
        </ol>
        <p className="muted small">
          {seconds > 30 ? "Still working. The free map services can be slow." : "This usually takes about 20 seconds."}
        </p>
      </section>
      {[0, 1, 2].map((i) => (
        <div key={i} className="panel skeleton" style={{ animationDelay: `${i * 120}ms` }} aria-hidden="true">
          <span className="skeleton__line skeleton__line--title" />
          <span className="skeleton__line" />
          <span className="skeleton__line skeleton__line--bar" />
        </div>
      ))}
    </>
  );
}

export function MapLoading() {
  return (
    <div className="map-loading" aria-hidden="true">
      <div className="road-scene">
        <div className="road-scene__truck">
          <Icon name="truck" size={44} />
        </div>
        <div className="road-scene__road" />
      </div>
      <strong>Reading the weather along your corridor…</strong>
    </div>
  );
}
