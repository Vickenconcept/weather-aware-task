import { useRef, useState } from "react";
import { planTrip } from "./api.js";
import CheckpointTimeline from "./components/CheckpointTimeline.jsx";
import ForecastSlider from "./components/ForecastSlider.jsx";
import Icon from "./components/Icons.jsx";
import Legend from "./components/Legend.jsx";
import { LoadingPanel, MapLoading } from "./components/LoadingState.jsx";
import MapView from "./components/MapView.jsx";
import Recommendation from "./components/Recommendation.jsx";
import RouteList from "./components/RouteList.jsx";
import TripForm from "./components/TripForm.jsx";

const HOW_IT_WORKS = [
  { icon: "road", title: "Three routes", text: "Compare real road options between your two points." },
  { icon: "wind", title: "Weather at your ETA", text: "Each checkpoint is checked for the hour you'll be there." },
  { icon: "shield", title: "Load-aware advice", text: "Heavier loads get stricter wind limits." },
];

export default function App() {
  const [result, setResult] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [forecastHour, setForecastHour] = useState(0);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [focus, setFocus] = useState(null);
  const [driving, setDriving] = useState(false);
  const lastTripRef = useRef(null);
  const resultsRef = useRef(null);

  async function handlePlan(trip) {
    lastTripRef.current = trip;
    setLoading(true);
    setError("");
    setDriving(false);
    // Results sit below the form, so bring the progress panel (then the results) into view.
    setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    try {
      const data = await planTrip(trip);
      setResult(data);
      setSelectedId(data.recommended_id ?? data.routes[0]?.id ?? null);
      setForecastHour(0);
      setFocus(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function selectRoute(id) {
    if (id !== selectedId) {
      setDriving(false);
      setFocus(null);
    }
    setSelectedId(id);
  }

  const selected = result?.routes.find((route) => route.id === selectedId);

  return (
    <div className="app">
      <header className="app__header">
        <span className="logo">
          <Icon name="truck" size={22} />
        </span>
        <div>
          <h1>Weather-Aware Truck Routing</h1>
          <p>Safer routes, planned around the forecast</p>
        </div>
        {result && !loading && (
          <div className="trip-pill enter" key={result.departure}>
            <span>{result.origin.name.split(",")[0]}</span>
            <b>→</b>
            <span>{result.destination.name.split(",")[0]}</span>
            <em>{result.load_lbs.toLocaleString()} lb</em>
          </div>
        )}
      </header>

      <main className="layout">
        <aside className="sidebar">
          <section className="panel">
            <TripForm onSubmit={handlePlan} loading={loading} />
          </section>

          <div className="results" ref={resultsRef}>
            {error && !loading && (
              <div className="alert enter" role="alert">
                <Icon name="alert" size={22} />
                <div>
                  <strong>We couldn't plan that trip</strong>
                  <p>{error}</p>
                  <button type="button" className="ghost-btn" onClick={() => handlePlan(lastTripRef.current)}>
                    <Icon name="retry" size={14} /> Try again
                  </button>
                </div>
              </div>
            )}

            {loading && <LoadingPanel />}

            {!loading && !result && !error && (
              <ul className="how">
                {HOW_IT_WORKS.map((item, i) => (
                  <li key={item.title} className="enter" style={{ animationDelay: `${i * 110}ms` }}>
                    <span>
                      <Icon name={item.icon} size={20} />
                    </span>
                    <div>
                      <strong>{item.title}</strong>
                      <p>{item.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {!loading && result && (
              <>
                <Recommendation key={`${result.departure}-${result.load_lbs}`} result={result} />

                <section>
                  <h3 className="section-title">Compare routes</h3>
                  <RouteList
                    routes={result.routes}
                    recommendedId={result.recommended_id}
                    selectedId={selectedId}
                    onSelect={selectRoute}
                  />
                </section>

                {selected && (
                  <section className="panel enter">
                    <div className="panel__head">
                      <h2>Checkpoints</h2>
                      <span className="muted small">{selected.label}</span>
                    </div>
                    <CheckpointTimeline
                      route={selected}
                      activeIndex={focus?.index}
                      onPick={(index) => {
                        setDriving(false);
                        setFocus({ routeId: selected.id, index });
                        if (window.innerWidth <= 900) {
                          document.querySelector(".map-panel")?.scrollIntoView({ behavior: "smooth" });
                        }
                      }}
                    />
                    <p className="muted small">
                      Sampled every 10 mi (first 100 mi), 25 mi (to 300 mi), then 50 mi. Weather is for your
                      estimated arrival time.
                    </p>
                  </section>
                )}
              </>
            )}
          </div>
        </aside>

        <section className="map-panel">
          <MapView
            result={result}
            selectedId={selectedId}
            onSelect={selectRoute}
            forecastHour={forecastHour}
            showHeatmap={showHeatmap}
            focus={focus}
            driving={driving}
            onDriveToggle={() => setDriving((d) => !d)}
          />
          {loading && <MapLoading />}
          <div className={`dock${result ? "" : " dock--compact"}`}>
            {result && (
              <ForecastSlider
                key={`${result.forecast_base}-${result.departure}`}
                result={result}
                value={forecastHour}
                onChange={setForecastHour}
                showHeatmap={showHeatmap}
                onToggleHeatmap={setShowHeatmap}
              />
            )}
            <Legend />
          </div>
        </section>
      </main>
    </div>
  );
}
