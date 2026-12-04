import { useState } from "react";
import { planTrip } from "./api.js";
import ForecastSlider from "./components/ForecastSlider.jsx";
import Legend from "./components/Legend.jsx";
import MapView from "./components/MapView.jsx";
import RouteList from "./components/RouteList.jsx";
import TripForm from "./components/TripForm.jsx";

export default function App() {
  const [result, setResult] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [forecastHour, setForecastHour] = useState(0);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handlePlan(trip) {
    setLoading(true);
    setError("");
    try {
      const data = await planTrip(trip);
      setResult(data);
      setSelectedId(data.recommended_id ?? data.routes[0]?.id ?? null);
      setForecastHour(0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const recommended = result?.routes.find((route) => route.id === result.recommended_id);

  return (
    <div className="app">
      <header className="app__header">
        <div>
          <h1>Weather-Aware Truck Routing</h1>
          <p className="muted">Compare three routes by weather risk, load limits and travel time.</p>
        </div>
      </header>

      <main className="layout">
        <aside className="sidebar">
          <section className="panel">
            <h2>Trip</h2>
            <TripForm onSubmit={handlePlan} loading={loading} />
          </section>

          {error && (
            <div className="alert alert--error" role="alert">
              {error}
            </div>
          )}

          {result && (
            <section className="panel">
              <h2>Recommendation</h2>
              {recommended ? (
                <p className="recommendation recommendation--good">{result.recommendation}</p>
              ) : (
                <p className="recommendation recommendation--bad">{result.recommendation}</p>
              )}
              {result.warnings.length > 0 && (
                <ul className="warnings">
                  {result.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {result && (
            <section className="panel">
              <h2>Routes</h2>
              <RouteList
                routes={result.routes}
                recommendedId={result.recommended_id}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
              <p className="muted small">
                Checkpoints are sampled every 10 mi (first 100 mi), 25 mi (to 300 mi) and 50 mi beyond.
                Weather is taken at the truck's estimated arrival time at each checkpoint.
              </p>
            </section>
          )}
        </aside>

        <section className="map-panel">
          <MapView
            result={result}
            selectedId={selectedId}
            onSelect={setSelectedId}
            forecastHour={forecastHour}
            showHeatmap={showHeatmap}
          />
          <div className="map-panel__controls">
            {result ? (
              <ForecastSlider
                value={forecastHour}
                base={result.forecast_base}
                onChange={setForecastHour}
                showHeatmap={showHeatmap}
                onToggleHeatmap={setShowHeatmap}
              />
            ) : (
              <p className="muted">Enter a trip to see routes, checkpoints and the weather heatmap.</p>
            )}
            <Legend />
          </div>
        </section>
      </main>
    </div>
  );
}
