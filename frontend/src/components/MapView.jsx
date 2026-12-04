import { useEffect, useRef } from "react";
import L from "../leafletSetup.js";
import "leaflet.heat";
import { FORECAST_HOURS, RISK_COLORS, RISK_INTENSITY, RISK_LABELS } from "../constants.js";
import { formatDateTime, formatDuration, formatMiles, formatTime } from "../format.js";

const HEAT_GRADIENT = {
  0.35: RISK_COLORS.moderate,
  0.6: RISK_COLORS.high,
  0.85: RISK_COLORS.severe,
  1.0: RISK_COLORS.no_travel,
};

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
      const level = cp.hourly_risk[hour] ?? "unknown";
      const intensity = RISK_INTENSITY[level] ?? 0;
      if (intensity > 0) points.push([cp.lat, cp.lng, intensity]);
    }
  }
  return points;
}

export default function MapView({ result, selectedId, onSelect, forecastHour, showHeatmap }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const routeLayerRef = useRef(null);
  const heatRef = useRef(null);
  const fittedResultRef = useRef(null);
  // Keep the latest select callback without re-creating layers on every render.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Create the map once.
  useEffect(() => {
    const map = L.map(containerRef.current, { preferCanvas: true, worldCopyJump: true }).setView(
      [39.5, -98.35],
      4,
    );
    // The OpenStreetMap volunteer tile servers block hosted apps (403 "Access blocked"),
    // so use CARTO's basemaps, which are built from OpenStreetMap data.
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      subdomains: "abcd",
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      heatRef.current = null;
    };
  }, []);

  // Draw routes, risk-coloured segments, checkpoints and endpoints.
  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!result) return;

    const recommendedId = result.recommended_id;
    // Draw unselected routes first so the selected one sits on top.
    const ordered = [...result.routes].sort(
      (a, b) => Number(a.id === selectedId) - Number(b.id === selectedId),
    );

    for (const route of ordered) {
      const selected = route.id === selectedId;
      const weight = selected ? 7 : 4;
      const opacity = selected ? 1 : 0.6;

      // Dark halo under the whole route; this is the clickable target.
      const halo = L.polyline(route.geometry, {
        color: "#111827",
        weight: weight + 3,
        opacity: selected ? 0.35 : 0.18,
      });
      halo.on("click", () => onSelectRef.current(route.id));
      halo.bindPopup(routePopup(route, route.id === recommendedId));
      halo.addTo(layer);

      // Alternatives are dashed so they stay distinguishable where routes overlap.
      for (const segment of route.segments) {
        L.polyline(segment.coords, {
          color: RISK_COLORS[segment.risk] ?? RISK_COLORS.unknown,
          weight,
          opacity,
          dashArray: selected ? null : "8 6",
          interactive: false,
        }).addTo(layer);
      }

      for (const cp of route.checkpoints) {
        const marker = L.circleMarker([cp.lat, cp.lng], {
          radius: selected ? 6 : 4,
          color: "#ffffff",
          weight: 1.5,
          fillColor: RISK_COLORS[cp.risk] ?? RISK_COLORS.unknown,
          fillOpacity: 1,
          opacity: selected ? 1 : 0.8,
        });
        marker.bindPopup(checkpointPopup(route, cp));
        marker.addTo(layer);
      }
    }

    // Origin and destination.
    const endpoints = [
      [result.origin, "Origin"],
      [result.destination, "Destination"],
    ];
    for (const [point, label] of endpoints) {
      L.circleMarker([point.lat, point.lng], {
        radius: 9,
        color: "#ffffff",
        weight: 2,
        fillColor: "#111827",
        fillOpacity: 1,
      })
        .bindPopup(popupNode(label, [point.name]))
        .addTo(layer);
    }

    // Fit the map to the trip only when a new plan arrives, not on every selection.
    if (fittedResultRef.current !== result) {
      const bounds = L.latLngBounds(result.routes.flatMap((route) => route.geometry));
      map.fitBounds(bounds, { padding: [40, 40] });
      fittedResultRef.current = result;
    }
  }, [result, selectedId]);

  // Forecast heatmap along the corridor for the chosen hour.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!result || !showHeatmap) {
      if (heatRef.current) {
        map.removeLayer(heatRef.current);
        heatRef.current = null;
      }
      return;
    }
    const hour = Math.min(Math.max(forecastHour, 0), FORECAST_HOURS);
    const points = heatPoints(result, hour);
    if (heatRef.current) {
      heatRef.current.setLatLngs(points);
    } else {
      heatRef.current = L.heatLayer(points, {
        radius: 28,
        blur: 22,
        maxZoom: 11,
        max: 1,
        minOpacity: 0.35,
        gradient: HEAT_GRADIENT,
      }).addTo(map);
    }
  }, [result, forecastHour, showHeatmap]);

  return <div ref={containerRef} className="map" aria-label="Route map" role="region" />;
}
