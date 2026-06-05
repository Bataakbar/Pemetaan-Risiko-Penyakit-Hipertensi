import "./style.css";
import { Map, View } from "ol";
import TileLayer from "ol/layer/Tile";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import GeoJSON from "ol/format/GeoJSON";
import { fromLonLat } from "ol/proj";
import { Style, Fill, Stroke, Icon, Text } from "ol/style";
import Overlay from "ol/Overlay";
import OSM from "ol/source/OSM";

/* ==================== WARNA KECAMATAN ==================== */
const kecamatanColors = {
  "Kecamatan Bukit Raya": "#ff9999",
  "Kecamatan Lima Puluh": "#ffb366",
  "Kecamatan Marpoyan Damai": "#ffe680",
  "Kecamatan Payung Sekaki": "#ccff99",
  "Kecamatan Pekanbaru Kota": "#99ffb3",
  "Kecamatan Rumbai": "#99ffe6",
  "Kecamatan Rumbai Pesisir": "#99ccff",
  "Kecamatan Sail": "#b399ff",
  "Kecamatan Senapelan": "#ff99e6",
  "Kecamatan Sukajadi": "#ff80b3",
  "Kecamatan Tampan": "#ff6666",
  "Kecamatan Tenayan Raya": "#ffd480",
  "Kecamatan Rumbai Timur": "#80ffdf",
  "Kecamatan Binawidya": "#ff80ff",
  "Kecamatan Rumbai Barat": "#80b3ff",
  "Kecamatan Tuah Madani": "#d5ff80",
  "Unknown": "#802d2dff",
};

/* ==================== HELPER FUNCTIONS ==================== */
function getKecamatan(feature) {
  return (
    feature.get("is_in:district") ||
    feature.get("district") ||
    feature.get("kecamatan") ||
    "Unknown"
  );
}

/* ==================== SOURCES ==================== */
// Define Sources FIRST before using them in functions or layers
const hipertensiSource = new VectorSource({
  url: "data/hipertensi.json",
  format: new GeoJSON(),
});

const riauSource = new VectorSource({
  url: "data/pekanbaru.geojson",
  format: new GeoJSON(),
});

/* ==================== AFFECTED DISTRICTS LOGIC ==================== */
const affectedDistricts = new Set();
const districtCounts = {}; // Menyimpan jumlah kasus per kecamatan

function updateAffectedDistricts() {
  const points = hipertensiSource.getFeatures();
  const polySource = riauSource; // Use source directly

  // Reset
  affectedDistricts.clear();
  for (const key in districtCounts) delete districtCounts[key];

  points.forEach((pt) => {
    const hip = (pt.get("apakah ada riwayat hipertensi keluarga?") || "").toLowerCase();
    if (hip === "ada") {
      const coord = pt.getGeometry().getCoordinates();
      // Cari polygon yg mengandung titik ini
      const polygons = polySource.getFeaturesAtCoordinate(coord);
      polygons.forEach((poly) => {
        const kec = getKecamatan(poly);
        affectedDistricts.add(kec);
        districtCounts[kec] = (districtCounts[kec] || 0) + 1;
      });
    }
  });

  // Force re-render if layers exist? 
  // We can trigger change on source to update styles if needed, 
  // or rely on the fact that styles read these vars.
}

// Bind to source loading to ensure we calculate when data is ready
hipertensiSource.once("change", updateAffectedDistricts);
riauSource.once("change", updateAffectedDistricts); // Also update when Polygons load

/* ==================== STYLES ==================== */

// Style Polygon
const riauStyle = (feature) => {
  const kec = getKecamatan(feature);
  let color = kecamatanColors[kec] || kecamatanColors["Unknown"];

  // Cek filter area 
  const areaFilter = document.querySelector("input[name='areaFilter']:checked")?.value || 'all';

  // Lazy calc/Updates happen via event listeners, but ensure we have data
  if (affectedDistricts.size === 0 && hipertensiSource.getFeatures().length > 0) {
    // Maybe triggered before data loaded completely?
    // updateAffectedDistricts(); // Avoid infinite recursion loop here, rely on events
  }

  if (areaFilter === 'terkena') {
    if (!affectedDistricts.has(kec)) {
      color = "rgba(200, 200, 200, 0.5)"; // Fade out
    }
  } else if (areaFilter === 'tidak_terkena') {
    if (affectedDistricts.has(kec)) {
      color = "rgba(200, 200, 200, 0.5)"; // Fade out
    }
  }

  return new Style({
    fill: new Fill({ color: color }),
    stroke: new Stroke({ color: "#333", width: 1 }),
  });
};

// Style Choropleth
const choroplethStyle = (feature) => {
  const kec = getKecamatan(feature);
  const count = districtCounts[kec] || 0;

  // Hijau (Aman): 0 - 2
  // Kuning (Waspada): 3 - 5
  // Merah (Bahaya): > 5
  let color = "#66ff66";
  if (count > 5) {
    color = "#ff3333";
  } else if (count > 2) {
    color = "#ffcc00";
  }

  return new Style({
    fill: new Fill({ color: color }),
    stroke: new Stroke({ color: "#fff", width: 1 }),
    text: new Text({
      text: `${count}`,
      font: "bold 14px sans-serif",
      fill: new Fill({ color: "#000" }),
      stroke: new Stroke({ color: "#fff", width: 3 }),
    }),
  });
};

// Style Hover
const hoverStyle = new Style({
  fill: new Fill({ color: "rgba(255,255,255,0.35)" }),
  stroke: new Stroke({ color: "#000", width: 2 }),
});

// Style Icon
const hipertensiIcon = new Style({
  image: new Icon({
    src: "images/g1.png",
    scale: 0.05,
    anchor: [0.5, 1],
  }),
});

/* ==================== LAYERS ==================== */
const riau = new VectorLayer({
  source: riauSource,
  style: riauStyle,
});

const choroplethLayer = new VectorLayer({
  source: riauSource, // Shares same source
  style: choroplethStyle,
  visible: false,
});

const hipertensi = new VectorLayer({
  source: hipertensiSource,
  style: hipertensiIcon,
});

/* ==================== MAP ==================== */
const map = new Map({
  target: "map",
  layers: [
    new TileLayer({ source: new OSM() }),
    riau,
    choroplethLayer,
    hipertensi,
  ],
  view: new View({
    center: fromLonLat([101.438309, 0.51044]),
    zoom: 11,
  }),
});

/* ==================== INTERACTIONS & EVENTS ==================== */

// Hover Effect
let lastPolygon = null;
map.on("pointermove", (evt) => {
  if (evt.dragging) return;

  const feature = map.forEachFeatureAtPixel(evt.pixel, (f) => {
    return f.getGeometry().getType() === "Polygon" ? f : null;
  });

  if (lastPolygon && lastPolygon !== feature) {
    // Revert style logic is tricky because we have 2 layer modes (Normal vs Choropleth).
    // If Choropleth is active, we should revert to choroplethStyle, otherwise riauStyle.
    // Simplifying: Just let the layer redraw handle it by setting undefined or refreshing

    // Better approach for OL: don't manually set style back and forth if using function styles.
    // Just force refresh? No, that's heavy.
    // Standard way: Set style on feature overrides layer style.

    // To revert: set style to null (inherits from layer)
    lastPolygon.setStyle(null);
    lastPolygon = null;
  }

  if (feature) {
    lastPolygon = feature;
    feature.setStyle(hoverStyle);
  }
});

// Popup
const overlay = new Overlay({
  element: document.getElementById("popup"),
  autoPan: true,
});
map.addOverlay(overlay);

map.on("singleclick", (evt) => {
  const feature = map.forEachFeatureAtPixel(evt.pixel, f => f);

  // Tutup popup jika klik di area kosong (bukan icon)
  if (!feature || !feature.get("Nama")) {
    overlay.setPosition(undefined);
    return;
  }

  const p = feature.getProperties();
  document.getElementById("popup-content").innerHTML = `
    <strong>${p.Nama || "-"}</strong><br>
    <hr style="margin: 8px 0; border: none; border-top: 1px solid #ddd;">
    <strong>Informasi Demografi:</strong><br>
    Usia: ${p["_Usia Anda saat ini:"] || "-"}<br>
    Jenis Kelamin: ${p["Jenis kelamin:"] || "-"}<br>
    Pekerjaan: ${p.Pekerjaan || "-"}<br>
    <hr style="margin: 8px 0; border: none; border-top: 1px solid #ddd;">
    <strong>Gaya Hidup:</strong><br>
    Aktivitas Fisik: ${p["tingkat aktivitas fisik harian (lapangan, berjalan, fisik berat)"] || "-"}<br>
    Konsumsi Garam: ${p["konsumsi garam dan makanan cepat saji"] || "-"}<br>
    <hr style="margin: 8px 0; border: none; border-top: 1px solid #ddd;">
    <strong>Riwayat Kesehatan:</strong><br>
    Hipertensi Keluarga: <span style="color: ${p["apakah ada riwayat hipertensi keluarga?"] === "ada" ? "#ff3333" : "#66ff66"}; font-weight: bold;">${p["apakah ada riwayat hipertensi keluarga?"] || "-"}</span>
  `;
  overlay.setPosition(evt.coordinate);
});

document.getElementById("popup-closer").onclick = () => {
  overlay.setPosition(undefined);
  return false;
};

/* ==================== CONTROLS LOGIC ==================== */

// Filter Hipertensi
const HIP_FIELD = "apakah ada riwayat hipertensi keluarga?";
function applyHipertensiFilter() {
  const selected = document.querySelector("input[name='hipFilter']:checked").value;
  hipertensi.setStyle((feature) => {
    const value = (feature.get(HIP_FIELD) || "").toLowerCase().trim();
    if (selected === "all") return hipertensiIcon;
    if (selected === "ya" && value === "ada") return hipertensiIcon;
    if (selected === "tidak" && value === "tidak ada") return hipertensiIcon;
    return null;
  });
}
document.querySelectorAll("input[name='hipFilter']").forEach((r) => r.addEventListener("change", applyHipertensiFilter));

// Filter Wilayah
function applyAreaFilter() {
  updateAffectedDistricts();
  riau.changed(); // Trigger redraw of polygons
}
document.querySelectorAll("input[name='areaFilter']").forEach((r) => r.addEventListener("change", applyAreaFilter));

// Layer Controls
document.getElementById("polygonLayer").addEventListener("change", (e) => {
  riau.setVisible(e.target.checked);
});

document.getElementById("hipertensiLayer").addEventListener("change", (e) => {
  hipertensi.setVisible(e.target.checked);
});

const choroplethCheck = document.getElementById("choroplethLayer");
if (choroplethCheck) {
  choroplethCheck.addEventListener("change", (e) => {
    choroplethLayer.setVisible(e.target.checked);
    if (e.target.checked) {
      document.getElementById("polygonLayer").checked = false;
      riau.setVisible(false);
    } else {
      document.getElementById("polygonLayer").checked = true;
      riau.setVisible(true);
    }
  });
}
