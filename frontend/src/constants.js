// Risk levels exactly as returned by the API (routing/risk.py).

export const RISK_LEVELS = ["low", "moderate", "high", "severe", "no_travel"];

export const RISK_LABELS = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
  severe: "Severe",
  no_travel: "No travel",
  unknown: "No forecast",
};

// Colours chosen to stay distinguishable for common colour-vision deficiencies
// (green -> yellow -> orange -> red -> purple), with grey for missing data.
export const RISK_COLORS = {
  low: "#2e9e5b",
  moderate: "#e7b416",
  high: "#f07f1d",
  severe: "#d6362e",
  no_travel: "#6a1b9a",
  unknown: "#9aa0a6",
};

// Heat intensity for the forecast heatmap (0..1). Low risk adds no heat so the
// map shows hot spots only where weather is moderate or worse.
export const RISK_INTENSITY = {
  low: 0,
  moderate: 0.35,
  high: 0.6,
  severe: 0.85,
  no_travel: 1,
  unknown: 0,
};

export const SAMPLE_TRIPS = [
  { label: "Chicago → Indianapolis", origin: "Chicago, IL", destination: "Indianapolis, IN" },
  { label: "Denver → Cheyenne", origin: "Denver, CO", destination: "Cheyenne, WY" },
  { label: "Buffalo → Syracuse", origin: "Buffalo, NY", destination: "Syracuse, NY" },
  { label: "Dallas → Houston", origin: "Dallas, TX", destination: "Houston, TX" },
];

export const FORECAST_HOURS = 48;
export const DEFAULT_LOAD_LBS = 40000;
export const MAX_LOAD_LBS = 150000;
