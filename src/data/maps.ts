/** Fictional theatres. Layout is deterministic per (map, wave). */
export type TargetKind =
  | "building" | "tower" | "bridge" | "powerplant" | "pylon"
  | "radar" | "sam" | "shorad" | "aaa" | "bunker" | "fuel" | "ammo" | "hq" | "hangar";

export interface Zone {
  x: number;
  z: number;
  rx: number;
  rz: number;
  y: number;
  blend: number;
}

export interface MapTheme {
  sunDir: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  skyTop: number;
  skyHorizon: number;
  ground: number;
  hemi: number;
  fog: number;
  fogDensity: number;
  exposure: number;
  low: number;
  mid: number;
  rock: number;
  peak: number;
  water: number;
  tree: number;
  treeDensity: number;
  dust: number;
  night: number;
  /** Farm plots around the city; off for salt, snow and lava. */
  fields?: boolean;
}

export interface BaseDef {
  x: number;
  z: number;
  size: number;
}

export interface MapDef {
  id: string;
  nameFa: string;
  nameEn: string;
  briefFa: string;
  briefEn: string;
  /** Difficulty offset added to the wave number. */
  tier: number;
  /** Win by destroying every structure of these kinds instead of a total percentage. */
  objective?: { kinds: TargetKind[]; fa: string; en: string };
  seed: number;
  ridgeZ: number;
  ridgeH: number;
  passes: number[];
  river: { z: number; amp: number; phase: number };
  city: { x: number; z: number; cols: number; rows: number; cell: number };
  bases: BaseDef[];
  theme: MapTheme;
}

export const PLAYER_ZONE = { x: 0, z: 235, rx: 330, rz: 100 };
export const WAVES = 5;

export const MAPS: MapDef[] = [
  {
    id: "saffron", nameFa: "دشت زعفران", nameEn: "Saffron Plain",
    briefFa: "غروب کویر، پدافند سبک، گذرگاه باز", briefEn: "Desert sunset, light defenses, an open pass",
    tier: 0, seed: 11, ridgeZ: 40, ridgeH: 46, passes: [20, -260],
    river: { z: -78, amp: 16, phase: 0.6 },
    city: { x: 20, z: -205, cols: 7, rows: 4, cell: 36 },
    bases: [{ x: -285, z: -215, size: 62 }, { x: 290, z: -250, size: 62 }, { x: -60, z: -385, size: 46 }],
    theme: {
      sunDir: [-0.74, 0.44, 0.46], sunColor: 0xffd6a6, sunIntensity: 3.7, skyTop: 0x47698c, skyHorizon: 0xf0b98a, ground: 0x7a5d43,
      hemi: 1.25, fog: 0xdcae88, fogDensity: 0.00085, exposure: 1.05, low: 0xb69a72, mid: 0xa5855f, rock: 0x7e654e, peak: 0xc6a07a,
      water: 0x2f5a60, tree: 0x7b7d45, treeDensity: 0.35, dust: 0xc49a6c, night: 0.25,
    },
  },
  {
    id: "alborz", nameFa: "کوهستان مه", nameEn: "Mist Highlands",
    briefFa: "صبح کوهستان، رشته‌کوه بلند، رادارهای بیشتر", briefEn: "Highland morning, a tall ridge, more radars",
    tier: 1, seed: 47, ridgeZ: 36, ridgeH: 92, passes: [-60, 230],
    river: { z: -80, amp: 20, phase: 2.4 },
    city: { x: -60, z: -210, cols: 6, rows: 4, cell: 36 },
    bases: [{ x: 235, z: -205, size: 64 }, { x: -310, z: -235, size: 56 }, { x: 80, z: -385, size: 50 }],
    theme: {
      sunDir: [0.55, 0.62, 0.38], sunColor: 0xfff1d8, sunIntensity: 3.3, skyTop: 0x3f77b5, skyHorizon: 0xcfdde4, ground: 0x59664c,
      hemi: 1.7, fog: 0xc3d2d8, fogDensity: 0.00105, exposure: 0.88, low: 0x6f8248, mid: 0x5c6f3f, rock: 0x74736b, peak: 0xeef1f2,
      water: 0x2c6478, tree: 0x47693c, treeDensity: 1, dust: 0x9a8b70, night: 0,
    },
  },
  {
    id: "nightport", nameFa: "بندر شب", nameEn: "Night Harbor",
    briefFa: "عملیات شبانه، پدافند سنگین، شهر روشن", briefEn: "Night operation, heavy defenses, a lit city",
    tier: 2, seed: 83, ridgeZ: 44, ridgeH: 58, passes: [40, -190, 270],
    river: { z: -84, amp: 14, phase: 4.1 },
    city: { x: 40, z: -210, cols: 8, rows: 4, cell: 36 },
    bases: [{ x: -270, z: -210, size: 64 }, { x: 325, z: -260, size: 52 }, { x: -90, z: -388, size: 48 }],
    theme: {
      sunDir: [0.5, 0.6, 0.42], sunColor: 0xa9c1f0, sunIntensity: 2.7, skyTop: 0x0d1830, skyHorizon: 0x35496a, ground: 0x1c2430,
      hemi: 1.5, fog: 0x1f2c42, fogDensity: 0.001, exposure: 1.4, low: 0x59624e, mid: 0x4d5647, rock: 0x555a60, peak: 0x8b95a3,
      water: 0x122a3e, tree: 0x22352a, treeDensity: 0.7, dust: 0x77746a, night: 1,
    },
  },
  {
    id: "salt", nameFa: "کویر نمک", nameEn: "Salt Flat",
    briefFa: "ظهر سوزان، دید باز؛ رادارها را خاموش کنید", briefEn: "Blazing noon and open ground; blind the radars",
    objective: { kinds: ["radar"], fa: "نابودی همهٔ رادارها", en: "Destroy every radar" },
    tier: 1, seed: 129, ridgeZ: 42, ridgeH: 34, passes: [-30, 200],
    river: { z: -80, amp: 12, phase: 1.4 },
    city: { x: -20, z: -206, cols: 6, rows: 3, cell: 36 },
    bases: [{ x: -270, z: -240, size: 60 }, { x: 255, z: -225, size: 62 }, { x: 40, z: -385, size: 48 }],
    theme: {
      sunDir: [0.3, 0.86, 0.36], sunColor: 0xfff6e4, sunIntensity: 3.5, skyTop: 0x3f86c4, skyHorizon: 0xdbe6e6, ground: 0x9a927f,
      hemi: 1.3, fog: 0xd9dfda, fogDensity: 0.0008, exposure: 0.82, low: 0xd8d2c2, mid: 0xc4b99f, rock: 0x8c7b66, peak: 0xe6dfd0,
      water: 0x4b8f97, tree: 0x7f8455, treeDensity: 0.12, dust: 0xd9d1bd, night: 0, fields: false,
    },
  },
  {
    id: "cedar", nameFa: "درهٔ سرو", nameEn: "Cedar Valley",
    briefFa: "جنگل انبوه؛ انبارهای مهمات و سوخت را منفجر کنید", briefEn: "Dense forest; blow up the ammo and fuel depots",
    objective: { kinds: ["ammo", "fuel"], fa: "نابودی انبارهای مهمات و سوخت", en: "Destroy all ammo and fuel depots" },
    tier: 1, seed: 211, ridgeZ: 34, ridgeH: 74, passes: [70, -210],
    river: { z: -82, amp: 22, phase: 3.1 },
    city: { x: 0, z: -212, cols: 6, rows: 4, cell: 36 },
    bases: [{ x: -280, z: -220, size: 62 }, { x: 280, z: -250, size: 60 }, { x: -120, z: -388, size: 46 }],
    theme: {
      sunDir: [-0.5, 0.58, 0.5], sunColor: 0xffecc8, sunIntensity: 3.2, skyTop: 0x4a83b4, skyHorizon: 0xd6dfcf, ground: 0x4c5b3a,
      hemi: 1.6, fog: 0xbfcdb9, fogDensity: 0.0011, exposure: 0.92, low: 0x64803f, mid: 0x4f6b35, rock: 0x6d6a58, peak: 0xa9ad97,
      water: 0x2f6a66, tree: 0x3c6638, treeDensity: 1.5, dust: 0x8f8262, night: 0,
    },
  },
  {
    id: "copper", nameFa: "معدن مس", nameEn: "Copper Canyon",
    briefFa: "صخره‌های سرخ؛ سنگرها و آشیانه‌ها را بکوبید", briefEn: "Red cliffs; crack the bunkers and hangars",
    objective: { kinds: ["bunker", "hangar"], fa: "نابودی سنگرها و آشیانه‌ها", en: "Destroy all bunkers and hangars" },
    tier: 2, seed: 307, ridgeZ: 40, ridgeH: 96, passes: [-90, 120],
    river: { z: -80, amp: 14, phase: 5 },
    city: { x: -40, z: -206, cols: 6, rows: 4, cell: 36 },
    bases: [{ x: 255, z: -215, size: 64 }, { x: -300, z: -230, size: 58 }, { x: 110, z: -385, size: 48 }],
    theme: {
      sunDir: [0.66, 0.5, 0.42], sunColor: 0xffe0b8, sunIntensity: 3.6, skyTop: 0x3d74a8, skyHorizon: 0xe9cfae, ground: 0x7c4a33,
      hemi: 1.2, fog: 0xdcb795, fogDensity: 0.0009, exposure: 0.95, low: 0xb8714c, mid: 0x9d5637, rock: 0x7a3f2b, peak: 0xd29a72,
      water: 0x3a7a72, tree: 0x74793f, treeDensity: 0.3, dust: 0xbf7f59, night: 0, fields: false,
    },
  },
  {
    id: "delta", nameFa: "دلتای نیلوفر", nameEn: "Lotus Delta",
    briefFa: "سپیده‌دم کنار رود؛ برق و پل را قطع کنید", briefEn: "Dawn by the river; cut the power and the bridge",
    objective: { kinds: ["powerplant", "bridge", "radar"], fa: "نابودی نیروگاه، پل و رادارها", en: "Destroy the power plant, bridge and radars" },
    tier: 2, seed: 401, ridgeZ: 46, ridgeH: 30, passes: [0, -240, 240],
    river: { z: -76, amp: 24, phase: 2.2 },
    city: { x: 10, z: -212, cols: 8, rows: 4, cell: 36 },
    bases: [{ x: -280, z: -215, size: 60 }, { x: 315, z: -275, size: 54 }, { x: -70, z: -388, size: 46 }],
    theme: {
      sunDir: [0.78, 0.3, 0.4], sunColor: 0xffcfa8, sunIntensity: 3.3, skyTop: 0x5f82ad, skyHorizon: 0xf2c9b4, ground: 0x5f6448,
      hemi: 1.5, fog: 0xe0c3b4, fogDensity: 0.0012, exposure: 0.98, low: 0x85904f, mid: 0x6c7a43, rock: 0x7b7462, peak: 0xb9b49c,
      water: 0x3c7f8c, tree: 0x55753d, treeDensity: 0.9, dust: 0xa39474, night: 0.15,
    },
  },
  {
    id: "frost", nameFa: "گردنهٔ یخ", nameEn: "Frost Pass",
    briefFa: "برف و کوه بلند؛ چتر پدافندی را از کار بیندازید", briefEn: "Snow and high peaks; take down the air-defense umbrella",
    objective: { kinds: ["sam", "radar"], fa: "نابودی رادارها و سامانه‌های پدافند", en: "Destroy every radar and SAM battery" },
    tier: 3, seed: 503, ridgeZ: 38, ridgeH: 104, passes: [60, -170],
    river: { z: -80, amp: 16, phase: 0.9 },
    city: { x: -10, z: -208, cols: 6, rows: 3, cell: 36 },
    bases: [{ x: -265, z: -235, size: 62 }, { x: 265, z: -230, size: 62 }, { x: 30, z: -386, size: 48 }],
    theme: {
      sunDir: [-0.6, 0.46, 0.5], sunColor: 0xfff0dc, sunIntensity: 2.9, skyTop: 0x5a8fbf, skyHorizon: 0xdfe8ee, ground: 0x8e9aa3,
      hemi: 1.4, fog: 0xd3dfe7, fogDensity: 0.00125, exposure: 0.8, low: 0xe4eaee, mid: 0xcfd9e0, rock: 0x6c727a, peak: 0xf6f9fb,
      water: 0x3f6d86, tree: 0x4a6a5c, treeDensity: 0.9, dust: 0xdde4e8, night: 0, fields: false,
    },
  },
  {
    id: "moon", nameFa: "مهتاب کویر", nameEn: "Desert Moonlight",
    briefFa: "عملیات شبانه؛ مرکز فرماندهی را پیدا و نابود کنید", briefEn: "Night raid; find and destroy the command center",
    objective: { kinds: ["hq", "hangar", "ammo"], fa: "نابودی فرماندهی، آشیانه و انبار مهمات", en: "Destroy the HQ, hangar and ammo depots" },
    tier: 3, seed: 607, ridgeZ: 44, ridgeH: 54, passes: [-40, 210],
    river: { z: -82, amp: 15, phase: 3.9 },
    city: { x: 30, z: -206, cols: 7, rows: 3, cell: 36 },
    bases: [{ x: -275, z: -225, size: 64 }, { x: 295, z: -245, size: 58 }, { x: -40, z: -385, size: 48 }],
    theme: {
      sunDir: [-0.5, 0.62, 0.42], sunColor: 0xb9c8ee, sunIntensity: 2.8, skyTop: 0x101a38, skyHorizon: 0x4a4a6c, ground: 0x2c2934,
      hemi: 1.5, fog: 0x35364f, fogDensity: 0.0009, exposure: 1.35, low: 0x8f7d66, mid: 0x7b6a56, rock: 0x5f544c, peak: 0xa39789,
      water: 0x1b3550, tree: 0x4c5238, treeDensity: 0.25, dust: 0x9c8a72, night: 1, fields: false,
    },
  },
  {
    id: "storm", nameFa: "توفان شن", nameEn: "Sandstorm",
    briefFa: "گردوغبار غلیظ و پدافند فشرده؛ تخریب گسترده", briefEn: "Thick dust and dense defenses; widespread destruction",
    tier: 4, seed: 701, ridgeZ: 40, ridgeH: 62, passes: [90, -120],
    river: { z: -80, amp: 18, phase: 1.9 },
    city: { x: -30, z: -210, cols: 7, rows: 4, cell: 36 },
    bases: [{ x: 275, z: -220, size: 62 }, { x: -310, z: -235, size: 56 }, { x: 60, z: -387, size: 48 }],
    theme: {
      sunDir: [-0.4, 0.56, 0.5], sunColor: 0xffcf8f, sunIntensity: 2.6, skyTop: 0xa8763f, skyHorizon: 0xd69c58, ground: 0x8a6238,
      hemi: 1.5, fog: 0xcf9a5b, fogDensity: 0.0021, exposure: 0.95, low: 0xb98f57, mid: 0xa67b48, rock: 0x7d5a38, peak: 0xc79f6a,
      water: 0x6a6a48, tree: 0x7d7440, treeDensity: 0.25, dust: 0xd0a263, night: 0.2, fields: false,
    },
  },
  {
    id: "ash", nameFa: "خاکستر سرخ", nameEn: "Red Ash",
    briefFa: "دشت آتشفشانی؛ سوخت، مهمات و سنگرها را نابود کنید", briefEn: "Volcanic plain; destroy fuel, ammo and bunkers",
    objective: { kinds: ["fuel", "ammo", "bunker"], fa: "نابودی سوخت، مهمات و سنگرها", en: "Destroy all fuel, ammo and bunkers" },
    tier: 5, seed: 809, ridgeZ: 42, ridgeH: 88, passes: [-70, 170],
    river: { z: -80, amp: 17, phase: 4.6 },
    city: { x: -10, z: -208, cols: 6, rows: 4, cell: 36 },
    bases: [{ x: -280, z: -220, size: 62 }, { x: 270, z: -235, size: 62 }, { x: 70, z: -386, size: 48 }],
    theme: {
      sunDir: [0.7, 0.34, 0.44], sunColor: 0xff9f6e, sunIntensity: 3.4, skyTop: 0x3a2f3c, skyHorizon: 0xb0583c, ground: 0x3a2f2c,
      hemi: 1.6, fog: 0x7d4a3a, fogDensity: 0.0011, exposure: 1.15, low: 0x5f5450, mid: 0x4d4441, rock: 0x3d3432, peak: 0x8a5444,
      water: 0x5a2f28, tree: 0x4b4a38, treeDensity: 0.3, dust: 0x6f625b, night: 0.6, fields: false,
    },
  },
  {
    id: "citadel", nameFa: "دژ آخر", nameEn: "Last Citadel",
    briefFa: "نبرد پایانی؛ فرماندهی، سنگر، نیروگاه و رادارها", briefEn: "The final battle: HQ, bunkers, power and radars",
    objective: { kinds: ["hq", "bunker", "powerplant", "radar"], fa: "نابودی فرماندهی، سنگرها، نیروگاه و رادارها", en: "Destroy the HQ, bunkers, power plant and radars" },
    tier: 6, seed: 907, ridgeZ: 38, ridgeH: 84, passes: [30, -230],
    river: { z: -82, amp: 18, phase: 5.7 },
    city: { x: 0, z: -212, cols: 8, rows: 4, cell: 36 },
    bases: [{ x: -290, z: -218, size: 64 }, { x: 320, z: -272, size: 56 }, { x: -60, z: -388, size: 48 }],
    theme: {
      sunDir: [-0.74, 0.36, 0.42], sunColor: 0xffb7a0, sunIntensity: 3.2, skyTop: 0x3a4270, skyHorizon: 0xdc9a9c, ground: 0x4d4650,
      hemi: 1.6, fog: 0xa98391, fogDensity: 0.001, exposure: 1.05, low: 0x837a62, mid: 0x6f6853, rock: 0x625a5c, peak: 0xcdb9b8,
      water: 0x3b4f73, tree: 0x4d5f42, treeDensity: 0.7, dust: 0xa08c80, night: 0.55,
    },
  },
];

export const mapById = (id: string): MapDef => MAPS.find((m) => m.id === id) ?? MAPS[0];
export const riverZ = (m: MapDef, x: number) => m.river.z + Math.sin(x * 0.009 + m.river.phase) * m.river.amp;

export interface Placement {
  kind: TargetKind;
  x: number;
  z: number;
  rot: number;
  /** Seeded 0..1 used for variation. */
  v: number;
}

export interface MissionSpec {
  budget: number;
  timeLimit: number;
  goal: number;
  reward: number;
  retaliation: number;
}

export function missionSpec(map: MapDef, wave: number): MissionSpec {
  const d = map.tier + wave - 1;
  return {
    budget: 4200 + d * 900,
    timeLimit: 420 + wave * 30,
    goal: map.objective ? 1 : 0.32 + wave * 0.07,
    reward: 1400 + d * 700,
    /** Seconds between counter-strikes; 0 disables them. */
    retaliation: d < 1 ? 0 : Math.max(22, 62 - d * 6),
  };
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildLayout(map: MapDef, wave: number): Placement[] {
  const rnd = mulberry32(map.seed * 101 + wave * 17);
  const out: Placement[] = [];
  const add = (kind: TargetKind, x: number, z: number, rot = 0) => out.push({ kind, x, z, rot, v: rnd() });
  const threat = map.tier + wave;

  // City grid: towers downtown, lower blocks outside, one lot for the power plant.
  const { x: cx, z: cz, cols, rows, cell } = map.city;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = cx + (i - (cols - 1) / 2) * cell;
      const z = cz + (j - (rows - 1) / 2) * cell;
      if (i === cols - 1 && j === 0) {
        add("powerplant", x, z);
        continue;
      }
      if (rnd() < 0.08) continue;
      const central = 1 - Math.hypot((i - (cols - 1) / 2) / cols, (j - (rows - 1) / 2) / rows) * 1.6;
      add(rnd() < central * 0.75 ? "tower" : "building", x, z);
    }
  }
  const px = cx + ((cols - 1) / 2) * cell;
  for (let k = 1; k <= 3; k++) add("pylon", px + k * 30, cz - ((rows - 1) / 2) * cell - 4 - k * 6);
  add("bridge", map.passes[0], riverZ(map, map.passes[0]));

  // Bases: air defense outside, high-value depots inside.
  map.bases.forEach((b, i) => {
    const s = b.size;
    const at = (kind: TargetKind, u: number, v: number, rot = 0) => add(kind, b.x + u * s, b.z + v * s, rot);
    at("radar", 0.05, -0.55);
    at("sam", -0.62, 0.45);
    at("fuel", 0.58, -0.25);
    if (i === 0) {
      at("hq", -0.1, 0.12);
      at("ammo", 0.6, 0.45);
      if (threat > 2) at("shorad", -0.68, -0.4);
    } else if (i === 1) {
      at("bunker", -0.1, 0.05);
      at("hangar", 0.15, 0.62);
      at("ammo", -0.62, -0.3);
      if (threat > 3) at("sam", 0.66, 0.5);
    } else {
      at("ammo", -0.35, 0.05);
      at("bunker", 0.2, 0.35);
    }
    if (threat > 4) at("aaa", -0.35, 0.78);
  });
  add("aaa", cx - (cols / 2) * cell - 14, cz + 40);
  if (threat > 1) add("aaa", cx + (cols / 2) * cell + 14, cz + 48);
  if (threat > 3) add("shorad", cx - (cols / 2) * cell - 16, cz - 40);
  if (threat > 5) add("shorad", cx + (cols / 2) * cell + 18, cz + 14);
  return out;
}
