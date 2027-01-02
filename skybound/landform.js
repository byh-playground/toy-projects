import { valleyHeight } from './valley.js';
// Elevations in metres. The drainage basin at the trailhead extends into a
// continuous world of folded mountains, lower coastal ranges and open water.
const mix = (a, b, t) => a + t * (b - a);
const ease = (t) => t * t * (3 - 2 * t);
const ramp = (a, b, x) => ease(Math.min(1, Math.max(0, (x - a) / (b - a))));

// A small table keeps the multi-scale field cheap to sample. Rotating the axes
// at different wavelengths prevents the octaves from sharing a repeat distance.
const lattice = new Float32Array(512 * 512);
let seed = 0x7a42bc19;
for (let i = 0; i < lattice.length; i++) {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  lattice[i] = seed / 2147483648;
}

function field(x, z) {
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const a = ix & 511,
    b = (ix + 1) & 511,
    c = (iz & 511) << 9,
    d = ((iz + 1) & 511) << 9;
  const u = ease(x - ix),
    v = ease(z - iz);
  return mix(mix(lattice[a + c], lattice[b + c], u), mix(lattice[a + d], lattice[b + d], u), v);
}

// Each massif has a summit and a tilted spine. Its flanks converge towards
// the watershed at unequal angles, leaving long spurs and short cliff faces.
function massif(x, z, peak, across, along, tilt, lean) {
  const u = x + tilt * z;
  const a = u * across,
    b = z * along;
  return peak - Math.sqrt(a * a + b * b) - lean * u;
}

function inlet(x, z, u, v, folds) {
  const channel = 235 * Math.sin(v * 0.0031 + 0.64) + 101 * Math.sin(v * 0.0052 - 2.8);
  const bank = Math.abs(u - channel);
  const shelf = bank - 295 + 76 * Math.sin(v * 0.006 + 1.2);
  const floor = -112 + 0.29 * Math.max(-150, shelf + 200) + 0.16 * Math.max(0, shelf) + folds * 53;
  const spurs = Math.max(
    massif(u + 715, v + 930, 702, 1.29, 0.88, 0.28, 0.27),
    massif(u - 1110, v + 1650, 884, 1.38, 0.96, -0.32, -0.27),
    massif(u - 705, v + 1375, 457, 1.37, 0.83, 0.59, -0.14),
    massif(u + 1310, v + 2460, 1360, 0.98, 0.78, -0.41, 0.23),
    massif(u + 680, v + 2210, 882, 1.65, 1.28, 0.32, 0.36),
    massif(u - 1510, v + 3210, 1270, 1.05, 0.65, 0.44, -0.16),
    massif(u - 415, v + 3820, 924, 1.1, 0.72, -0.44, -0.15),
    massif(u + 480, v + 4890, 1430, 0.86, 1.23, 0.17, -0.17),
  );
  // Tributaries cut into the steep flanks. The valley floor itself needs
  // only a little relief so the last stream remains connected to the lake.
  const crest = spurs + folds * 124;
  const skerry =
    33 -
    0.69 * Math.sqrt((x + 155 + 0.27 * (z + 885) + 18 * folds) ** 2 + (0.45 * (z + 885)) ** 2) +
    folds * 25 +
    0.09 * (z + 885);
  const valley = Math.max(floor, skerry, crest - 175 * (1 - ramp(70, 500, bank)));
  const cliff = z + 0.31 * x + 42 * field(x / 127 + 16, z / 183);
  const shoulder =
    476 -
    0.28 * Math.abs(u + 0.53 * v) -
    0.13 * Math.abs(v - 105) -
    238 * (1 - ramp(-172, 5, cliff)) -
    216 * (1 - ramp(-528, -123, cliff));
  const land = Math.max(valley, shoulder);
  const lip = z + 0.09 * x;
  const meadow = 420 + 0.19 * lip - 0.003 * x * x - 85 * (1 - ramp(-47, -8, lip));
  return mix(meadow, land, ramp(12, 97, Math.sqrt(x * x + z * z)));
}

function naturalHeight(x, z) {
  const p = x * 0.81 + z * 0.586,
    q = z * 0.81 - x * 0.586;
  const bends = field(p / 487 + 21, q / 487 + 9);
  const strata = field((x - 0.39 * z) / 132, (z + 0.39 * x) / 132 + 53);
  const u = x + 103 * bends + 17 * strata;
  const v = z + 111 * field(q / 640 - 8, p / 640 + 15) + 20 * strata;
  const fracture = field((u + 0.67 * v) / 294, (v - 0.67 * u) / 173 + 28);
  const folds = 0.51 - Math.abs(fracture) + 0.43 * bends + 0.33 * strata;
  const r = Math.sqrt((x * 1.21) ** 2 + (z + 2020) ** 2);
  const blend = ramp(2190, 3400, r);
  let land = 0;
  if (blend < 1) land = inlet(x, z, u, v, folds);
  if (blend > 0) {
    const coast = field(p / 3170, q / 3170 + 11);
    const uplift = ramp(-0.42, 0.67, field(v / 2710 + 38, u / 2230 + 18));
    const ridge = 1 - Math.abs(field(u / 1160 - 113, v / 851));
    const valley = field((u + v * 0.3) / 841, (v - u * 0.3) / 914 + 62);
    const hills = 99 + 376 * coast + 114 * valley + 51 * folds;
    const range = hills + uplift * (915 * ridge * ridge + 150 * folds + 139 * valley);
    land = mix(land, range, blend);
  }
  const gravel = field(p / 39 + 35, q / 48 - 79);
  const ravines = field((u - 0.52 * v) / 75, (v + 0.52 * u) / 147 + 43);
  // Fractured ridges at several wavelengths interrupt the smooth moraine.
  const seam = Math.abs(field((p + q * 0.18) / 56, q / 113));
  const spur = 0.6 - Math.abs(field((q + 17 * seam) / 31, p / 57));
  const scree = field(p / 15, q / 13) + 0.45 * field(p / 5, q / 6);
  const broken = ramp(47, 430, land) * (42 * (0.31 - seam) + 23 * (spur - 0.27) + 5.7 * scree);
  const relief = 0.14 + 0.86 * ramp(12, 426, land);
  return (
    land +
    ramp(5, 94, Math.abs(x) + Math.abs(z)) *
      relief *
      (broken + 11 * gravel + 72 * (0.41 - Math.abs(ravines)) + 0.71 * field(x / 8, z / 10))
  );
}

export function height(x, z) {
  return valleyHeight(x, z, naturalHeight(x, z));
}
