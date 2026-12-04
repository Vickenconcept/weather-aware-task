// leaflet.heat is a classic script that expects a global `L`. Expose the bundled
// Leaflet on window before the plugin is imported (MapView imports this module first).
import L from "leaflet";

window.L = L;

export default L;
