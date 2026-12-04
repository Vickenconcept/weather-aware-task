import { useEffect, useRef, useState } from "react";
import L from "./leafletSetup.js";

const DRIVE_MS = 16000;
const HUD_INTERVAL_MS = 100;

const TRUCK_HTML = `<div class="truck-marker"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/></svg></div>`;

// Conditions at a mile marker, based on the checkpoints around it.
function statusAt(route, mile) {
  const cps = route.checkpoints;
  let i = 0;
  while (i < cps.length - 2 && cps[i + 1].mile < mile) i += 1;
  const from = cps[i];
  const to = cps[i + 1] ?? from;
  const span = to.mile - from.mile || 1;
  const t = Math.min(Math.max((mile - from.mile) / span, 0), 1);
  const eta = new Date(from.eta).getTime() * (1 - t) + new Date(to.eta).getTime() * t;
  return {
    eta: new Date(eta).toISOString(),
    risk: route.segments[i]?.risk ?? from.risk,
    weather: (t < 0.5 ? from : to).weather,
  };
}

// Animates a truck along the route and reports live conditions for the on-map readout.
export default function useTruckDrive(mapRef, route, active, onEnd) {
  const [hud, setHud] = useState(null);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  useEffect(() => {
    const map = mapRef.current;
    if (!active || !map || !route) return undefined;

    const points = route.geometry.map(([lat, lng]) => L.latLng(lat, lng));
    const cum = [0];
    for (let i = 1; i < points.length; i += 1) cum.push(cum[i - 1] + map.distance(points[i - 1], points[i]));
    const total = cum[cum.length - 1];

    const marker = L.marker(points[0], {
      icon: L.divIcon({ html: TRUCK_HTML, className: "truck-icon", iconSize: [40, 40] }),
      interactive: false,
      zIndexOffset: 2000,
    }).addTo(map);

    let frame;
    let endTimer;
    let start = null;
    let lastHud = 0;
    let i = 0;

    const tick = (now) => {
      start ??= now;
      const progress = Math.min((now - start) / DRIVE_MS, 1);
      const target = progress * total;
      while (i < points.length - 2 && cum[i + 1] < target) i += 1;
      const span = cum[i + 1] - cum[i] || 1;
      const t = Math.min(Math.max((target - cum[i]) / span, 0), 1);
      const a = points[i];
      const b = points[i + 1];
      marker.setLatLng([a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t]);
      marker.getElement()?.classList.toggle("is-westbound", b.lng < a.lng);

      if (now - lastHud > HUD_INTERVAL_MS || progress === 1) {
        lastHud = now;
        const mile = progress * route.distance_miles;
        setHud({ progress, mile, ...statusAt(route, mile) });
      }
      if (progress < 1) frame = requestAnimationFrame(tick);
      else endTimer = setTimeout(() => onEndRef.current(), 1500);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(endTimer);
      marker.remove();
      setHud(null);
    };
  }, [mapRef, route, active]);

  return hud;
}
