// Track definitions and centreline geometry for Chili Circuit Grand Prix.
// Each circuit is a closed Catmull-Rom spline through hand-placed control
// points. The spline is sampled once into evenly spaced points with tangents
// and normals; physics, AI, rendering and lap counting all read that table.

export const TRACKS = [
  {
    id: 'coast',
    name: 'Sambal Coast',
    blurb: 'Sunny seaside sweepers, chili-red hairpin.',
    width: 168,
    theme: {
      sky: '#8fd8f2', grass: '#57b95e', grassDark: '#4aa854', sand: '#f2dd9b',
      water: '#2aa7c9', waterLight: '#57c7e3', asphalt: '#4b4f57',
      asphaltEdge: '#3c4048', kerbA: '#e33f36', kerbB: '#f7f3e8',
      tree: '#2e7d43', treeDark: '#256b38', trunk: '#8a5a33',
      decor: 'beach',
    },
    points: [
      [0, 620], [520, 620], [980, 560], [1260, 300], [1240, -60],
      [980, -240], [1040, -620], [760, -920], [300, -860], [60, -560],
      [-260, -700], [-640, -560], [-700, -160], [-430, 60], [-560, 380],
      [-330, 620],
    ],
  },
  {
    id: 'volcano',
    name: 'Moonlit Volcano',
    blurb: 'Dusk switchbacks, glowing crater lake.',
    width: 158,
    theme: {
      sky: '#2c2a55', grass: '#3d4a63', grassDark: '#35425a', sand: '#6b5a6e',
      water: '#ff7a33', waterLight: '#ffb03a', asphalt: '#3a3d47',
      asphaltEdge: '#2e3038', kerbA: '#ffcf3f', kerbB: '#33304d',
      tree: '#4a3f6e', treeDark: '#3c335c', trunk: '#5a4632',
      decor: 'volcano',
    },
    points: [
      [0, 640], [460, 600], [700, 320], [560, 40], [820, -260],
      [760, -640], [380, -820], [40, -620], [-180, -900], [-620, -820],
      [-860, -460], [-600, -180], [-820, 140], [-640, 460], [-320, 640],
    ],
  },
];

const SAMPLES = 720;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(def) {
  const pts = def.points;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i];
    const p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const steps = Math.ceil(SAMPLES / n);
    for (let s = 0; s < steps; s++) raw.push(catmull(p0, p1, p2, p3, s / steps));
  }
  // Resample to exactly SAMPLES points, then derive tangents / normals.
  const samples = [];
  for (let i = 0; i < SAMPLES; i++) {
    const [x, y] = raw[Math.floor(i * raw.length / SAMPLES)];
    samples.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0, curve: 0 });
  }
  let length = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[(i - 1 + SAMPLES) % SAMPLES];
    const b = samples[(i + 1) % SAMPLES];
    const dx = b.x - a.x, dy = b.y - a.y;
    const m = Math.hypot(dx, dy) || 1;
    samples[i].tx = dx / m; samples[i].ty = dy / m;
    samples[i].nx = -dy / m; samples[i].ny = dx / m;
    const c = samples[i];
    length += Math.hypot(b.x - c.x, b.y - c.y) / 2;
  }
  // Curvature estimate (angle change over a window) for AI braking.
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[(i - 14 + SAMPLES) % SAMPLES];
    const b = samples[(i + 14) % SAMPLES];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    samples[i].curve = Math.atan2(cross, dot);
  }
  // Item-box rows and boost pads sit at fixed fractions of the lap.
  const itemRows = [0.14, 0.38, 0.62, 0.8].map(f => Math.floor(f * SAMPLES));
  const boostPads = [0.3, 0.56, 0.8].map(f => Math.floor(f * SAMPLES));
  return { def, samples, count: SAMPLES, length, half: def.width / 2, itemRows, boostPads };
}

export function sampleAt(track, index) {
  const n = track.count;
  return track.samples[((Math.round(index) % n) + n) % n];
}

// Nearest centreline sample near a hint index (karts move continuously, so a
// local window search is exact in practice and far cheaper than a full scan).
export function nearestIndex(track, x, y, hint) {
  const n = track.count;
  let best = hint, bestD = Infinity;
  for (let off = -40; off <= 40; off++) {
    const i = ((hint + off) % n + n) % n;
    const s = track.samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

export function lateralOffset(track, index, x, y) {
  const s = sampleAt(track, index);
  return (x - s.x) * s.nx + (y - s.y) * s.ny;
}

// Deterministic scenery placement: a seeded scatter kept off the asphalt.
export function scatterDecor(track, seed) {
  let state = seed >>> 0 || 1;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const decor = [];
  let guard = 0;
  while (decor.length < 240 && guard++ < 6000) {
    const x = -1250 + rand() * 2800;
    const y = -1250 + rand() * 2400;
    let minD = Infinity;
    for (let i = 0; i < track.count; i += 6) {
      const s = track.samples[i];
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < minD) minD = d;
    }
    if (Math.sqrt(minD) < track.half + 46) continue;
    const kind = rand();
    decor.push({
      x, y, r: 16 + rand() * 26,
      kind: kind < 0.62 ? 'tree' : kind < 0.8 ? 'rock' : kind < 0.92 ? 'flower' : 'tent',
      hue: rand(),
    });
  }
  return decor;
}
