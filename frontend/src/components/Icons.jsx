// Small inline icon set (stroke style), so the app needs no icon library.

const PATHS = {
  truck: "M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  swap: "M8 4v16M8 4 4 8M8 4l4 4M16 20V4M16 20l-4-4M16 20l4-4",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  road: "M5 21 9 3M19 21 15 3M12 5v2M12 11v2M12 17v2",
  flag: "M5 21V4M5 4h12l-2 4 2 4H5",
  wind: "M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7",
  rain: "M7 15a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 8a3.5 3.5 0 0 1-1 7H7zM8 18l-1 3M12 18l-1 3M16 18l-1 3",
  snow: "M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9",
  play: "M7 4v16l13-8z",
  pause: "M8 4v16M16 4v16",
  stop: "M6 6h12v12H6z",
  check: "M5 12.5 10 17l9-10",
  alert: "M12 3 2 20h20zM12 10v4M12 17v.5",
  shield: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6zM8.5 12l2.5 2.5 4.5-5",
  retry: "M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4",
  layers: "M12 3 2 8l10 5 10-5zM2 13l10 5 10-5",
};

export default function Icon({ name, size = 18, className = "" }) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
