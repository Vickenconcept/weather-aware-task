import { useEffect, useMemo, useRef } from "react";
import L from "../leafletSetup.js";
import "leaflet.heat";
import { FORECAST_HOURS, RISK_COLORS, RISK_INTENSITY, RISK_LABELS } from "../constants.js";
import { formatDateTime, formatDuration, formatMiles, formatTime } from "../format.js";
import useTruckDrive from "../useTruckDrive.js";
import Icon from "./Icons.jsx";

const HEAT_GRADIENT = {
  0.35: RISK_COLORS.moderate,
  0.6: RISK_COLORS.high,
  0.85: RISK_COLORS.severe,
  1.0: RISK_COLORS.no_travel,
};

const REVEAL_MS = 900; // time taken to "draw" a new route from origin to destination

// Popups are built with DOM text nodes (not HTML strings) so place names from
// the geocoder can never inject markup.
function popupNode(title, rows) {
  const box = document.createElement("div");
  box.className = "popup";
  const heading = document.createElement("strong");
  heading.textContent = title;
  box.appendChild(heading);
  for (const row of rows) {
    const line = document.createElement("div");
    line.textContent = row;
    box.appendChild(line);
  }
  return box;
}

function checkpointPopup(route, cp) {
  const weather = cp.weather
    ? `Wind ${cp.weather.wind_mph} mph · Rain ${cp.weather.rain_in_hr} in/h · Snow ${cp.weather.snow_in_hr} in/h`
    : "No forecast available for this time";
  return popupNode(`${route.label}: mile ${cp.mile} · ${RISK_LABELS[cp.risk]}`, [
    `ETA ${formatDateTime(cp.eta)} (+${formatDuration(cp.eta_minutes)})`,
    weather,
    `Wind ${RISK_LABELS[cp.wind_risk]} · Rain ${RISK_LABELS[cp.rain_risk]} · Snow ${RISK_LABELS[cp.snow_risk]}`,
  ]);
}

function routePopup(route, recommended) {
  const s = route.summary;
  return popupNode(`${route.label}${recommended ? " · Recommended" : ""}`, [
    `${formatMiles(route.distance_miles)} · ${formatDuration(route.duration_minutes)} · arrive ${formatTime(route.arrival)}`,
    `Severe ${formatMiles(s.severe_miles)} · High ${formatMiles(s.high_miles)} · Moderate ${formatMiles(s.moderate_miles)}`,
    `Average risk ${s.average_risk_score.toFixed(2)} · Worst: ${RISK_LABELS[s.max_risk]}`,
    s.eligible ? "Drivable under the load rules" : `No travel on ${formatMiles(s.no_travel_miles)}`,
  ]);
}

function heatPoints(result, hour) {
  const points = [];
  for (const route of result.routes) {
    for (const cp of route.checkpoints) {
      const intensity = RISK_INTENSITY[cp.hourly_risk[hour] ?? "unknown"] ?? 0;
      if (intensity > 0) points.push([cp.lat, cp.lng, intensity]);
    }
  }
  return points;
}

function endpointIcon(kind) {
  return L.divIcon({
    className: "endpoint-icon",
    html: `<div class="endpoint endpoint--${kind}"><span>${kind === "origin" ? "A" : "B"}</span></div>`,
    iconSize: [30, 30],
  });
}

// Fades a path in after a delay, which makes a new route appear to draw itself.
function reveal(layer, delay) {
  const element = layer.getElement();
  if (!element) return;
  element.style.animationDelay = `${Math.round(delay)}ms`;
  element.classList.add("reveal");
}

function fitPadding(map) {
  // Leave room for the floating forecast panel on large screens.
  if (window.innerWidth <= 900) return { padding: [30, 30] };
  const bottom = Math.min(190, Math.round(map.getSize().y * 0.35));
  return { paddingTopLeft: [50, 40], paddingBottomRight: [50, bottom] };
}

export default function MapView({
  result,
  selectedId,
  onSelect,
  forecastHour,
  showHeatmap,
  focus,
  driving,
  onDriveToggle,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const routeLayerRef = useRef(null);
  const markersRef = useRef(new Map());
  const heatRef = useRef(null);
  const drawnResultRef = useRef(null);
  // Keep the latest select callback without re-creating layers on every render.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const selectedRoute = result?.routes.find((r) => r.id === selectedId) ?? null;
  const hour = Math.min(Math.max(forecastHour, 0), FORECAST_HOURS);
  const points = useMemo(() => (result ? heatPoints(result, hour) : []), [result, hour]);

  // Create the map once.
  useEffect(() => {
    const map = L.map(containerRef.current, { worldCopyJump: true, zoomControl: false }).setView(
      [39.5, -96],
      5,
    );
    L.control.zoom({ position: "topright" }).addTo(map);
    // The OpenStreetMap volunteer tile servers block hosted apps (403 "Access blocked"),
    // and CARTO now requires an API key. Esri's street map serves public tiles without one.
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19,
      attribution:
        'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Source: Esri, HERE, Garmin, OpenStreetMap contributors',
    }).addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      heatRef.current = null;
      drawnResultRef.current = null;
    };
  }, []);

  // Draw routes, risk-coloured segments, checkpoints and endpoints.
  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    markersRef.current.clear();
    if (!result) return;

    const isNew = drawnResultRef.current !== result;
    if (isNew) {
      map.fitBounds(L.latLngBounds(result.routes.flatMap((route) => route.geometry)), fitPadding(map));
      drawnResultRef.current = result;
    }

    // Draw unselected routes first so the selected one sits on top.
    const ordered = [...result.routes].sort(
      (a, b) => Number(a.id === selectedId) - Number(b.id === selectedId),
    );

    for (const route of ordered) {
      const selected = route.id === selectedId;
      const weight = selected ? 7 : 4;

      // Casing under the whole route; this is the clickable target.
      const casing = L.polyline(route.geometry, {
        color: selected ? "#0f172a" : "#475569",
        weight: weight + 5,
        opacity: selected ? 0.75 : 0.3,
      });
      casing.on("click", () => onSelectRef.current(route.id));
      casing.bindPopup(routePopup(route, route.id === result.recommended_id));
      casing.addTo(layer);
      if (isNew) reveal(casing, 0);

      // Alternatives are dashed so they stay distinguishable where routes overlap.
      route.segments.forEach((segment, i) => {
        const line = L.polyline(segment.coords, {
          color: RISK_COLORS[segment.risk] ?? RISK_COLORS.unknown,
          weight,
          opacity: selected ? 1 : 0.75,
          dashArray: selected ? null : "8 8",
          interactive: false,
        }).addTo(layer);
        if (isNew) reveal(line, 200 + (i / route.segments.length) * REVEAL_MS);
      });

      if (selected) {
        // Moving dashes show the direction of travel.
        L.polyline(route.geometry, {
          color: "#ffffff",
          weight: 2.5,
          opacity: 0.9,
          dashArray: "2 16",
          className: "flow-line",
          interactive: false,
        }).addTo(layer);
      }

      route.checkpoints.forEach((cp, i) => {
        const marker = L.circleMarker([cp.lat, cp.lng], {
          radius: selected ? 6.5 : 4,
          color: "#ffffff",
          weight: selected ? 2 : 1.5,
          fillColor: RISK_COLORS[cp.risk] ?? RISK_COLORS.unknown,
          fillOpacity: 1,
          className: "checkpoint",
        });
        marker.bindPopup(checkpointPopup(route, cp));
        marker.addTo(layer);
        markersRef.current.set(`${route.id}:${cp.index}`, marker);
        if (isNew) reveal(marker, 300 + (i / route.checkpoints.length) * REVEAL_MS);
      });
    }

    L.marker([result.origin.lat, result.origin.lng], { icon: endpointIcon("origin") })
      .bindPopup(popupNode("Origin", [result.origin.name]))
      .addTo(layer);
    L.marker([result.destination.lat, result.destination.lng], { icon: endpointIcon("destination") })
      .bindPopup(popupNode("Destination", [result.destination.name]))
      .addTo(layer);
  }, [result, selectedId]);

  // Fly to a checkpoint picked in the timeline.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return undefined;
    const marker = markersRef.current.get(`${focus.routeId}:${focus.index}`);
    if (!marker) return undefined;
    map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 9), { duration: 0.8 });
    const timer = setTimeout(() => marker.openPopup(), 850);
    return () => clearTimeout(timer);
  }, [focus]);

  // Refit when a drive preview starts so the whole trip is visible.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !driving || !selectedRoute) return;
    map.closePopup();
    map.fitBounds(L.latLngBounds(selectedRoute.geometry), fitPadding(map));
  }, [driving, selectedRoute]);

  const hud = useTruckDrive(mapRef, selectedRoute, driving, onDriveToggle);

  // Forecast heatmap along the corridor for the chosen hour.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!result || !showHeatmap) {
      heatRef.current?.remove();
      heatRef.current = null;
      return;
    }
    if (heatRef.current) {
      heatRef.current.setLatLngs(points);
    } else {
      heatRef.current = L.heatLayer(points, {
        radius: 36,
        blur: 28,
        maxZoom: 9,
        max: 1,
        minOpacity: 0.35,
        gradient: HEAT_GRADIENT,
      }).addTo(map);
      // Keep the heat canvas under the route lines so they stay readable.
      const overlay = map.getPanes().overlayPane;
      overlay.insertBefore(heatRef.current._canvas, overlay.firstChild);
    }
  }, [result, points, showHeatmap]);

  return (
    <>
      <div ref={containerRef} className="map" aria-label="Route map" role="region" />

      {selectedRoute && (
        <button type="button" className={`drive-btn${driving ? " is-on" : ""}`} onClick={onDriveToggle}>
          <Icon name={driving ? "stop" : "truck"} />
          {driving ? "Stop preview" : "Preview drive"}
        </button>
      )}

      {hud && (
        <div className="hud" style={{ "--risk": RISK_COLORS[hud.risk] }}>
          <div className="hud__row">
            <strong>Mile {Math.round(hud.mile)}</strong>
            <span>{formatDateTime(hud.eta)}</span>
            <span className="hud__risk">{RISK_LABELS[hud.risk]}</span>
          </div>
          {hud.weather && (
            <div className="hud__row muted">
              <span>Wind {hud.weather.wind_mph} mph</span>
              <span>Rain {hud.weather.rain_in_hr} in/h</span>
              <span>Snow {hud.weather.snow_in_hr} in/h</span>
            </div>
          )}
          <div className="hud__progress">
            <span style={{ width: `${hud.progress * 100}%` }} />
          </div>
        </div>
      )}

      {result && showHeatmap && !driving && points.length === 0 && (
        <div className="map-note">
          <Icon name="check" size={15} />
          No moderate or higher risk on any route {hour === 0 ? "right now" : `at +${hour} h`}
        </div>
      )}
    </>
  );
}
