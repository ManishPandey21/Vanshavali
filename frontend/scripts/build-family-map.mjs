#!/usr/bin/env node
/**
 * Rebuilds src/lib/geoOutline.data.json, the outline under the family map (ADR-0047).
 *
 * Not part of `npm run build`: the result is checked in. Run it by hand when a source changes:
 *
 *   cd frontend && node scripts/build-family-map.mjs [cache-dir]
 *
 * Downloads the pinned sources into the cache directory, simplifies them with mapshaper (fetched by
 * npx, not a dependency of the app) and refuses to write an outline that leaves out any point in
 * MUST_CONTAIN, so India's external boundary stays the one the Survey of India depicts.
 *
 * States and external boundary: DataMeet India community, CC BY 4.0
 * Coast, land and rivers: Natural Earth, public domain
 * Simplified for orientation only; not for legal use.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MAPSHAPER = "mapshaper@0.8.28";
const DATAMEET = "https://raw.githubusercontent.com/datameet/maps/b3fbbde595310b397a55d718e0958ce249a4fa1f/States";
const NATURAL_EARTH = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson";
const FILES = {
  "Admin2.shp": DATAMEET,
  "Admin2.dbf": DATAMEET,
  "Admin2.shx": DATAMEET,
  "Admin2.prj": DATAMEET,
  "ne_50m_land.geojson": NATURAL_EARTH,
  "ne_10m_rivers_lake_centerlines.geojson": NATURAL_EARTH,
};

/** ISO 3166-2:IN codes; the app translates them (`familyMap.state.*`). */
const CODES = {
  "Andaman & Nicobar": "AN", "Andhra Pradesh": "AP", "Arunachal Pradesh": "AR", Assam: "AS", Bihar: "BR",
  Chandigarh: "CH", Chhattisgarh: "CG", "Dadra and Nagar Haveli and Daman and Diu": "DH", Delhi: "DL", Goa: "GA",
  Gujarat: "GJ", Haryana: "HR", "Himachal Pradesh": "HP", "Jammu & Kashmir": "JK", Jharkhand: "JH", Karnataka: "KA",
  Kerala: "KL", Ladakh: "LA", Lakshadweep: "LD", "Madhya Pradesh": "MP", Maharashtra: "MH", Manipur: "MN",
  Meghalaya: "ML", Mizoram: "MZ", Nagaland: "NL", Odisha: "OD", Puducherry: "PY", Punjab: "PB", Rajasthan: "RJ",
  Sikkim: "SK", "Tamil Nadu": "TN", Telangana: "TS", Tripura: "TR", "Uttar Pradesh": "UP", Uttarakhand: "UK",
  "West Bengal": "WB",
};

/** Natural Earth's name → our key (`familyMap.river.*`). Local names of one river share a key. */
const RIVERS = {
  Ganges: "ganga", Yamuna: "yamuna", Brahmaputra: "brahmaputra", Dihang: "brahmaputra", Indus: "sindhu",
  Sutlej: "satluj", Chenab: "chenab", Jhelum: "jhelum", Ravi: "ravi", Beas: "beas", Chambal: "chambal",
  "Ghäghara": "ghaghara", Gandak: "gandak", Sapt: "kosi", Son: "son", Betwa: "betwa", Narmada: "narmada", Tapi: "tapi",
  Mahi: "mahi", "Mahäna Nadï": "mahanadi", "Godävari": "godavari", Krishna: "krishna", Bhima: "bhima",
  Tungabhadra: "tungabhadra", Cauvery: "kaveri", Penner: "penner", Brahmani: "brahmani",
};

/** [longitude, latitude] of places the Survey of India shows inside India. */
export const MUST_CONTAIN = {
  Srinagar: ["JK", 74.8, 34.09], Muzaffarabad: ["JK", 73.47, 34.37], Mirpur: ["JK", 73.75, 33.15],
  Gilgit: ["LA", 74.31, 35.92], Skardu: ["LA", 75.63, 35.3], "Shaksgam valley": ["LA", 76.6, 36.05],
  "Siachen glacier": ["LA", 77.1, 35.4], "Aksai Chin": ["LA", 79.3, 35.1], Leh: ["LA", 77.58, 34.15],
  Tawang: ["AR", 91.86, 27.59], Itanagar: ["AR", 93.61, 27.08], Walong: ["AR", 97.02, 28.13],
};

function inside(rings, x, y) {
  let hit = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  return hit;
}
const ringsOf = (g) => (g.type === "Polygon" ? g.coordinates : g.coordinates.flat());

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../src/lib/geoOutline.data.json");
const cache = resolve(process.argv[2] ?? mkdtempSync(join(tmpdir(), "family-map-")));
mkdirSync(cache, { recursive: true });
for (const [name, base] of Object.entries(FILES)) {
  const path = join(cache, name);
  if (existsSync(path)) continue;
  console.log(`downloading ${name}`);
  execFileSync("curl", ["-fsSL", "-o", path, `${base}/${name}`], { stdio: "inherit" });
}
const run = (...args) => execFileSync("npx", ["--yes", MAPSHAPER, ...args], { cwd: cache, stdio: ["ignore", "inherit", "inherit"] });
const read = (name) => JSON.parse(readFileSync(join(cache, name), "utf8"));

// 1. states: small coastal islands (the Sundarbans) are noise at this scale, but Lakshadweep, whose
// largest island is 5 km², and Diu are kept
run("Admin2.shp", "-each", `code=(${JSON.stringify(CODES)})[ST_NM]`, "-filter-fields", "code",
  "-clean",
  "-filter", 'code=="LD" || code=="DH"', "+", "name=small", "-filter-islands", "min-area=1km2",
  "-target", "Admin2", "-filter", 'code!="LD" && code!="DH"', "-filter-islands", "min-area=80km2",
  "-target", "Admin2,small", "-merge-layers", "name=states", "-simplify", "weighted", "interval=1400", "keep-shapes",
  "-o", "states.geojson", "precision=0.001", "force");
const states = read("states.geojson");
const missing = Object.values(CODES).filter((c) => !states.features.some((f) => f.properties.code === c));
if (missing.length || states.features.length !== 36) throw new Error(`states missing or unknown: ${missing}`);
for (const [place, [code, x, y]] of Object.entries(MUST_CONTAIN)) {
  const home = states.features.find((f) => inside(ringsOf(f.geometry), x, y));
  if (home?.properties.code !== code) throw new Error(`${place} is not inside ${code}: the outline is not the Survey of India's`);
}

// 2. one topology for states, borders, outline; world land and rivers
run("states.geojson", "-rename-layers", "states",
  "-innerlines", "+", "name=borders", "-target", "states", "-dissolve", "+", "name=outline", "-lines", "target=outline",
  "-target", "states", "-points", "inner", "+", "name=labels",
  "-target", "states,borders,outline,labels", "-o", "india.json", "format=topojson", "quantization=20000", "force");
// the Arctic islands and Antarctica would take a third of the file
run("ne_50m_land.geojson", "-filter-fields", "-clip", "bbox=-180,-56,180,70", "-filter-islands", "min-area=400km2", "remove-empty", "-simplify", "weighted", "interval=9000", "keep-shapes",
  "-rename-layers", "land", "-o", "land.json", "format=topojson", "quantization=8000", "force");
run("ne_10m_rivers_lake_centerlines.geojson", "-each", `river=(${JSON.stringify(RIVERS)})[name]`, "-filter", "!!river",
  "-filter-fields", "river", "-clip", "bbox=66,6,98.5,38", "-dissolve", "river", "-simplify", "weighted", "interval=3000",
  "-rename-layers", "rivers", "-o", "rivers.json", "format=topojson", "quantization=8000", "force");

const strip = ({ arcs, transform, objects }) => ({ transform, objects, arcs });
const data = {
  credit: "States: DataMeet India community, CC BY 4.0. Coast and rivers: Natural Earth, public domain. Simplified; not for legal use.",
  india: strip(read("india.json")), land: strip(read("land.json")), rivers: strip(read("rivers.json")),
};
const text = JSON.stringify(data);
writeFileSync(out, `${text}\n`);
console.log(`${out}: ${(text.length / 1000).toFixed(0)} kB`);
