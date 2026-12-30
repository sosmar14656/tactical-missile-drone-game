/**
 * Data-driven arsenal. Every number here is an abstract game-balance value in
 * map units (the playable map is 1000 units wide); none are real-world specs.
 */
export type WeaponCategory = "missile" | "drone";
export type FlightClass = "ballistic" | "marv" | "glide" | "cruise" | "loiter" | "jet";
export type GuidanceType = "inertial" | "satellite" | "optical" | "maneuvering" | "terrain" | "command";
export type PayloadType = "he" | "penetrator" | "cluster" | "fragmentation" | "thermobaric";
export type SoundProfile = "heavy" | "medium" | "cruise" | "prop" | "jet";

export interface CameraProfile {
  back: number;
  up: number;
  side: number;
  fov: number;
}

export interface MissileShape {
  kind: "missile";
  len: number;
  dia: number;
  color: number;
  accent: number;
  nose: "ogive" | "cone" | "biconic" | "wedge" | "blunt" | "triconic";
  noseLen: number;
  /** Fraction of the length that is the droppable first stage (0 = single body). */
  booster: number;
  /** Upper body diameter relative to the first stage. */
  taper: number;
  fins: { n: number; span: number; chord: number; sweep: number };
  canards?: { n: number; span: number; at: number };
  bands: number;
}

export interface CruiseShape {
  kind: "cruise";
  len: number;
  dia: number;
  color: number;
  accent: number;
  span: number;
  sweep: number;
  intake: "belly" | "pod" | "flush";
  boosterLen: number;
}

export interface DroneShape {
  kind: "drone";
  layout: "delta" | "cropped" | "boom" | "tube" | "jetwing" | "vtail" | "stealth" | "male";
  len: number;
  span: number;
  dia: number;
  color: number;
  accent: number;
  engine: "prop" | "jet";
}

export type WeaponShape = MissileShape | CruiseShape | DroneShape;

export interface WeaponSpec {
  id: string;
  nameFa: string;
  nameEn: string;
  category: WeaponCategory;
  flight: FlightClass;
  cost: number;
  /** Research price; 0 = available from the start. */
  unlockCost: number;
  speed: number;
  range: number;
  blastRadius: number;
  damage: number;
  hp: number;
  /** 0..1 – how hard it is for an interceptor to hit. */
  maneuverability: number;
  /** Relative radar signature; lower is detected later. */
  rcs: number;
  guidanceType: GuidanceType;
  reloadTime: number;
  payloadType: PayloadType;
  /** Apex multiplier for ballistic arcs, height above ground for low flyers. */
  altitude: number;
  cameraProfile: CameraProfile;
  trail: { color: number; width: number; flame: number };
  sound: { profile: SoundProfile; pitch: number };
  shape: WeaponShape;
}

const cam = (back: number, up: number, side: number, fov: number): CameraProfile => ({ back, up, side, fov });

const missile = (
  len: number,
  dia: number,
  color: number,
  accent: number,
  nose: MissileShape["nose"],
  noseLen: number,
  o: Partial<MissileShape> = {},
): MissileShape => ({
  kind: "missile",
  len,
  dia,
  color,
  accent,
  nose,
  noseLen,
  booster: 0,
  taper: 1,
  fins: { n: 4, span: 0.9, chord: 1.6, sweep: 0.6 },
  bands: 1,
  ...o,
});

export const MISSILES: WeaponSpec[] = [
  {
    id: "fattah", nameFa: "فتاح", nameEn: "Fattah", category: "missile", flight: "marv",
    cost: 1500, unlockCost: 5200, speed: 215, range: 1150, blastRadius: 30, damage: 330, hp: 60,
    maneuverability: 0.82, rcs: 0.35, guidanceType: "maneuvering", reloadTime: 11, payloadType: "penetrator", altitude: 0.62,
    cameraProfile: cam(26, 6, 9, 66), trail: { color: 0xe9e4da, width: 3.4, flame: 0xffb066 }, sound: { profile: "heavy", pitch: 1.05 },
    shape: missile(13, 1.15, 0xd9d5c8, 0x2b2f2c, "triconic", 4.6, { booster: 0.6, taper: 0.8, fins: { n: 4, span: 0.7, chord: 1.3, sweep: 0.5 }, canards: { n: 4, span: 0.45, at: 0.24 }, bands: 2 }),
  },
  {
    id: "fattah-2", nameFa: "فتاح ۲", nameEn: "Fattah-2", category: "missile", flight: "glide",
    cost: 2100, unlockCost: 8200, speed: 235, range: 1300, blastRadius: 32, damage: 370, hp: 65,
    maneuverability: 0.95, rcs: 0.22, guidanceType: "maneuvering", reloadTime: 14, payloadType: "penetrator", altitude: 0.42,
    cameraProfile: cam(24, 5, 11, 70), trail: { color: 0xf2efe8, width: 3.2, flame: 0xffd2a0 }, sound: { profile: "heavy", pitch: 1.15 },
    shape: missile(13.6, 1.2, 0x383c3a, 0xb9482c, "wedge", 4.8, { booster: 0.6, taper: 0.9, fins: { n: 4, span: 0.6, chord: 1.4, sweep: 0.7 } }),
  },
  {
    id: "fateh-110", nameFa: "فاتح ۱۱۰", nameEn: "Fateh-110", category: "missile", flight: "ballistic",
    cost: 420, unlockCost: 0, speed: 130, range: 620, blastRadius: 22, damage: 190, hp: 40,
    maneuverability: 0.3, rcs: 0.7, guidanceType: "satellite", reloadTime: 6, payloadType: "he", altitude: 0.4,
    cameraProfile: cam(22, 6, 7, 60), trail: { color: 0xd8d2c5, width: 2.8, flame: 0xffa04d }, sound: { profile: "medium", pitch: 1 },
    shape: missile(9.4, 0.95, 0x8a8a62, 0x4c4b35, "ogive", 2.9, { fins: { n: 4, span: 0.85, chord: 1.5, sweep: 0.8 }, canards: { n: 4, span: 0.5, at: 0.27 } }),
  },
  {
    id: "fateh-313", nameFa: "فاتح ۳۱۳", nameEn: "Fateh-313", category: "missile", flight: "ballistic",
    cost: 560, unlockCost: 900, speed: 142, range: 720, blastRadius: 22, damage: 205, hp: 40,
    maneuverability: 0.36, rcs: 0.6, guidanceType: "satellite", reloadTime: 6, payloadType: "fragmentation", altitude: 0.42,
    cameraProfile: cam(22, 6, 8, 61), trail: { color: 0xdcd8cc, width: 2.8, flame: 0xffa65a }, sound: { profile: "medium", pitch: 1.04 },
    shape: missile(9.4, 0.92, 0xb7a77b, 0x5d4d31, "ogive", 3.5, { fins: { n: 4, span: 0.7, chord: 1.7, sweep: 0.9 }, canards: { n: 4, span: 0.42, at: 0.31 }, bands: 2 }),
  },
  {
    id: "zolfaghar", nameFa: "ذوالفقار", nameEn: "Zolfaghar", category: "missile", flight: "ballistic",
    cost: 720, unlockCost: 1500, speed: 152, range: 840, blastRadius: 25, damage: 240, hp: 45,
    maneuverability: 0.42, rcs: 0.58, guidanceType: "satellite", reloadTime: 7, payloadType: "cluster", altitude: 0.46,
    cameraProfile: cam(24, 6, 8, 62), trail: { color: 0xd9d3c4, width: 3, flame: 0xff9d48 }, sound: { profile: "medium", pitch: 0.95 },
    shape: missile(10.8, 1, 0x6e7551, 0xc9bd92, "biconic", 3.3, { booster: 0.62, fins: { n: 4, span: 0.8, chord: 1.5, sweep: 0.7 } }),
  },
  {
    id: "dezful", nameFa: "دزفول", nameEn: "Dezful", category: "missile", flight: "ballistic",
    cost: 860, unlockCost: 2100, speed: 160, range: 930, blastRadius: 26, damage: 260, hp: 46,
    maneuverability: 0.46, rcs: 0.52, guidanceType: "satellite", reloadTime: 7.5, payloadType: "he", altitude: 0.5,
    cameraProfile: cam(24, 7, 8, 62), trail: { color: 0xe2dccd, width: 3, flame: 0xffa552 }, sound: { profile: "medium", pitch: 0.92 },
    shape: missile(11.2, 1, 0xa79c77, 0x7b2f22, "triconic", 3.6, { booster: 0.6, fins: { n: 4, span: 0.75, chord: 1.4, sweep: 0.6 }, bands: 3 }),
  },
  {
    id: "haj-qasem", nameFa: "حاج قاسم", nameEn: "Haj Qasem", category: "missile", flight: "marv",
    cost: 1150, unlockCost: 3400, speed: 182, range: 1050, blastRadius: 28, damage: 295, hp: 52,
    maneuverability: 0.62, rcs: 0.45, guidanceType: "maneuvering", reloadTime: 9, payloadType: "he", altitude: 0.54,
    cameraProfile: cam(25, 7, 9, 63), trail: { color: 0xe6e1d5, width: 3.2, flame: 0xffab5e }, sound: { profile: "heavy", pitch: 1.08 },
    shape: missile(12, 1.1, 0xc9c4b1, 0x3f5a3a, "triconic", 3.9, { booster: 0.62, taper: 0.88, fins: { n: 4, span: 0.8, chord: 1.6, sweep: 0.6 }, bands: 2 }),
  },
  {
    id: "kheibar-shekan", nameFa: "خیبرشکن", nameEn: "Kheibar Shekan", category: "missile", flight: "marv",
    cost: 1350, unlockCost: 4400, speed: 198, range: 1120, blastRadius: 29, damage: 320, hp: 56,
    maneuverability: 0.75, rcs: 0.4, guidanceType: "maneuvering", reloadTime: 10, payloadType: "penetrator", altitude: 0.56,
    cameraProfile: cam(26, 6, 10, 65), trail: { color: 0xece7dc, width: 3.3, flame: 0xffb268 }, sound: { profile: "heavy", pitch: 1.02 },
    shape: missile(12.2, 1.15, 0xe1ddd0, 0x91402c, "triconic", 4.3, { booster: 0.6, taper: 0.86, fins: { n: 4, span: 0.55, chord: 1.2, sweep: 0.4 }, canards: { n: 4, span: 0.6, at: 0.3 } }),
  },
  {
    id: "khorramshahr-4", nameFa: "خرمشهر ۴ (خیبر)", nameEn: "Khorramshahr-4 (Kheibar)", category: "missile", flight: "ballistic",
    cost: 2300, unlockCost: 7600, speed: 188, range: 1400, blastRadius: 46, damage: 560, hp: 80,
    maneuverability: 0.5, rcs: 0.85, guidanceType: "inertial", reloadTime: 16, payloadType: "cluster", altitude: 0.74,
    cameraProfile: cam(32, 9, 11, 64), trail: { color: 0xc8c0b2, width: 4.4, flame: 0xff8a3a }, sound: { profile: "heavy", pitch: 0.78 },
    shape: missile(14, 1.65, 0x5e6b52, 0xd8d0b4, "cone", 4.4, { booster: 0.64, taper: 0.92, fins: { n: 0, span: 0, chord: 0, sweep: 0 }, bands: 2 }),
  },
  {
    id: "sejjil", nameFa: "سجیل", nameEn: "Sejjil", category: "missile", flight: "ballistic",
    cost: 1900, unlockCost: 6200, speed: 205, range: 1380, blastRadius: 36, damage: 430, hp: 70,
    maneuverability: 0.48, rcs: 0.75, guidanceType: "inertial", reloadTime: 14, payloadType: "he", altitude: 0.78,
    cameraProfile: cam(33, 9, 12, 64), trail: { color: 0xf0ece2, width: 4.2, flame: 0xffc07a }, sound: { profile: "heavy", pitch: 0.84 },
    shape: missile(17, 1.4, 0xd2cdbf, 0x31473a, "biconic", 3.8, { booster: 0.42, taper: 0.98, fins: { n: 4, span: 1.1, chord: 2, sweep: 0.8 }, bands: 4 }),
  },
  {
    id: "emad", nameFa: "عماد", nameEn: "Emad", category: "missile", flight: "marv",
    cost: 1450, unlockCost: 4000, speed: 172, range: 1250, blastRadius: 33, damage: 370, hp: 60,
    maneuverability: 0.58, rcs: 0.72, guidanceType: "maneuvering", reloadTime: 12, payloadType: "he", altitude: 0.7,
    cameraProfile: cam(30, 8, 10, 62), trail: { color: 0xbfb6a6, width: 3.9, flame: 0xff8f42 }, sound: { profile: "heavy", pitch: 0.9 },
    shape: missile(15.6, 1.35, 0x8b9169, 0xe0d9c2, "triconic", 4.4, { booster: 0.7, taper: 0.72, fins: { n: 4, span: 0.9, chord: 1.7, sweep: 0.6 }, canards: { n: 4, span: 0.42, at: 0.2 } }),
  },
  {
    id: "ghadr-110", nameFa: "قدر ۱۱۰", nameEn: "Ghadr-110", category: "missile", flight: "ballistic",
    cost: 1250, unlockCost: 3000, speed: 168, range: 1220, blastRadius: 32, damage: 345, hp: 58,
    maneuverability: 0.34, rcs: 0.78, guidanceType: "inertial", reloadTime: 11, payloadType: "he", altitude: 0.7,
    cameraProfile: cam(30, 8, 10, 62), trail: { color: 0xb8ae9c, width: 3.8, flame: 0xff873a }, sound: { profile: "heavy", pitch: 0.88 },
    shape: missile(15.4, 1.35, 0xcfc8b3, 0x5b5138, "biconic", 4.8, { booster: 0.7, taper: 0.62, fins: { n: 4, span: 1.05, chord: 1.9, sweep: 0.8 } }),
  },
  {
    id: "rezvan", nameFa: "رضوان", nameEn: "Rezvan", category: "missile", flight: "ballistic",
    cost: 980, unlockCost: 2500, speed: 165, range: 1080, blastRadius: 28, damage: 290, hp: 50,
    maneuverability: 0.44, rcs: 0.62, guidanceType: "inertial", reloadTime: 9, payloadType: "fragmentation", altitude: 0.64,
    cameraProfile: cam(26, 7, 9, 62), trail: { color: 0xc4bba9, width: 3.4, flame: 0xff9244 }, sound: { profile: "heavy", pitch: 0.96 },
    shape: missile(12.8, 1.1, 0x747a6e, 0xbf8f36, "cone", 3.1, { booster: 0.68, taper: 0.84, fins: { n: 4, span: 0.95, chord: 1.3, sweep: 0.3 }, bands: 3 }),
  },
  {
    id: "raad-500", nameFa: "رعد ۵۰۰", nameEn: "Ra'ad-500", category: "missile", flight: "ballistic",
    cost: 640, unlockCost: 1200, speed: 158, range: 760, blastRadius: 22, damage: 215, hp: 38,
    maneuverability: 0.5, rcs: 0.4, guidanceType: "satellite", reloadTime: 5, payloadType: "he", altitude: 0.42,
    cameraProfile: cam(20, 5, 8, 64), trail: { color: 0xe8e4da, width: 2.6, flame: 0xffbd78 }, sound: { profile: "medium", pitch: 1.12 },
    shape: missile(8.8, 0.85, 0x33383a, 0xd3cdbd, "triconic", 3, { booster: 0.6, taper: 0.9, fins: { n: 4, span: 0.6, chord: 1.1, sweep: 0.5 } }),
  },
  {
    id: "paveh", nameFa: "پاوه", nameEn: "Paveh", category: "missile", flight: "cruise",
    cost: 780, unlockCost: 1800, speed: 88, range: 1200, blastRadius: 24, damage: 250, hp: 38,
    maneuverability: 0.4, rcs: 0.16, guidanceType: "terrain", reloadTime: 7, payloadType: "he", altitude: 13,
    cameraProfile: cam(17, 4.5, 5, 68), trail: { color: 0xcfcfca, width: 1.1, flame: 0xffa050 }, sound: { profile: "cruise", pitch: 1 },
    shape: { kind: "cruise", len: 8.6, dia: 0.8, color: 0x7f8b8f, accent: 0xb9482c, span: 6.4, sweep: 0.12, intake: "pod", boosterLen: 1.7 },
  },
  {
    id: "soumar", nameFa: "سومار / هویزه", nameEn: "Soumar / Hoveyzeh", category: "missile", flight: "cruise",
    cost: 940, unlockCost: 2600, speed: 82, range: 1380, blastRadius: 27, damage: 290, hp: 44,
    maneuverability: 0.34, rcs: 0.2, guidanceType: "terrain", reloadTime: 8, payloadType: "penetrator", altitude: 15,
    cameraProfile: cam(18, 5, 5, 68), trail: { color: 0xc6c6c1, width: 1.3, flame: 0xff9a48 }, sound: { profile: "cruise", pitch: 0.88 },
    shape: { kind: "cruise", len: 9.8, dia: 0.95, color: 0xb9b08a, accent: 0x3f4a3a, span: 5.6, sweep: 0.5, intake: "belly", boosterLen: 2.3 },
  },
];

const drone = (
  layout: DroneShape["layout"], len: number, span: number, dia: number, color: number, accent: number, engine: DroneShape["engine"],
): DroneShape => ({ kind: "drone", layout, len, span, dia, color, accent, engine });

export const DRONES: WeaponSpec[] = [
  {
    id: "shahed-136", nameFa: "شاهد ۱۳۶", nameEn: "Shahed-136", category: "drone", flight: "loiter",
    cost: 140, unlockCost: 0, speed: 46, range: 1100, blastRadius: 16, damage: 120, hp: 26,
    maneuverability: 0.16, rcs: 0.14, guidanceType: "satellite", reloadTime: 5, payloadType: "he", altitude: 20,
    cameraProfile: cam(15, 4.5, 4, 62), trail: { color: 0x8c8c88, width: 0.5, flame: 0 }, sound: { profile: "prop", pitch: 1 },
    shape: drone("delta", 6.4, 5, 0.72, 0xd5d3c9, 0x4a4f50, "prop"),
  },
  {
    id: "shahed-131", nameFa: "شاهد ۱۳۱", nameEn: "Shahed-131", category: "drone", flight: "loiter",
    cost: 90, unlockCost: 0, speed: 50, range: 820, blastRadius: 13, damage: 80, hp: 18,
    maneuverability: 0.2, rcs: 0.1, guidanceType: "satellite", reloadTime: 4, payloadType: "he", altitude: 18,
    cameraProfile: cam(13, 4, 4, 62), trail: { color: 0x8c8c88, width: 0.45, flame: 0 }, sound: { profile: "prop", pitch: 1.2 },
    shape: drone("delta", 5, 4.2, 0.6, 0x5a6052, 0x2e322c, "prop"),
  },
  {
    id: "shahed-238", nameFa: "شاهد ۲۳۸", nameEn: "Shahed-238", category: "drone", flight: "jet",
    cost: 380, unlockCost: 2200, speed: 98, range: 1150, blastRadius: 18, damage: 150, hp: 28,
    maneuverability: 0.38, rcs: 0.12, guidanceType: "optical", reloadTime: 6, payloadType: "fragmentation", altitude: 26,
    cameraProfile: cam(16, 4.5, 5, 68), trail: { color: 0xa5a5a0, width: 0.7, flame: 0xffa562 }, sound: { profile: "jet", pitch: 1.05 },
    shape: drone("delta", 6.8, 5, 0.78, 0x23272a, 0x8d9294, "jet"),
  },
  {
    id: "arash-1", nameFa: "آرش ۱", nameEn: "Arash-1", category: "drone", flight: "loiter",
    cost: 190, unlockCost: 700, speed: 52, range: 1200, blastRadius: 18, damage: 140, hp: 30,
    maneuverability: 0.18, rcs: 0.2, guidanceType: "inertial", reloadTime: 6, payloadType: "he", altitude: 22,
    cameraProfile: cam(15, 5, 4, 62), trail: { color: 0x949088, width: 0.55, flame: 0 }, sound: { profile: "prop", pitch: 0.9 },
    shape: drone("cropped", 7, 5.4, 0.7, 0x7e8a72, 0xc2b78e, "prop"),
  },
  {
    id: "arash-2", nameFa: "آرش ۲", nameEn: "Arash-2", category: "drone", flight: "loiter",
    cost: 280, unlockCost: 1500, speed: 56, range: 1350, blastRadius: 23, damage: 200, hp: 38,
    maneuverability: 0.2, rcs: 0.22, guidanceType: "optical", reloadTime: 7, payloadType: "thermobaric", altitude: 22,
    cameraProfile: cam(17, 5, 5, 62), trail: { color: 0x949088, width: 0.65, flame: 0 }, sound: { profile: "prop", pitch: 0.8 },
    shape: drone("cropped", 8.4, 6, 0.86, 0xc4b88e, 0x5b4a30, "prop"),
  },
  {
    id: "ababil-5", nameFa: "ابابیل ۵", nameEn: "Ababil-5", category: "drone", flight: "loiter",
    cost: 210, unlockCost: 800, speed: 58, range: 900, blastRadius: 15, damage: 115, hp: 30,
    maneuverability: 0.34, rcs: 0.18, guidanceType: "command", reloadTime: 5, payloadType: "fragmentation", altitude: 26,
    cameraProfile: cam(16, 5, 5, 62), trail: { color: 0x9a9a95, width: 0.45, flame: 0 }, sound: { profile: "prop", pitch: 1.1 },
    shape: drone("boom", 6.2, 8.4, 0.75, 0xb8bcb8, 0xa3402a, "prop"),
  },
  {
    id: "mohajer-6", nameFa: "مهاجر ۶", nameEn: "Mohajer-6", category: "drone", flight: "loiter",
    cost: 340, unlockCost: 1700, speed: 54, range: 1050, blastRadius: 19, damage: 170, hp: 52,
    maneuverability: 0.3, rcs: 0.3, guidanceType: "optical", reloadTime: 7, payloadType: "penetrator", altitude: 32,
    cameraProfile: cam(18, 5.5, 5, 60), trail: { color: 0x9a9a95, width: 0.5, flame: 0 }, sound: { profile: "prop", pitch: 0.86 },
    shape: drone("boom", 7.4, 11, 1, 0x8f9a86, 0x3b4238, "prop"),
  },
  {
    id: "karrar", nameFa: "کرار", nameEn: "Karrar", category: "drone", flight: "jet",
    cost: 460, unlockCost: 2400, speed: 108, range: 980, blastRadius: 22, damage: 190, hp: 44,
    maneuverability: 0.42, rcs: 0.32, guidanceType: "inertial", reloadTime: 7, payloadType: "he", altitude: 34,
    cameraProfile: cam(17, 5, 5, 70), trail: { color: 0xb0aea6, width: 0.9, flame: 0xff9c52 }, sound: { profile: "jet", pitch: 0.9 },
    shape: drone("jetwing", 7.4, 5, 0.95, 0xb5532c, 0x26292a, "jet"),
  },
  {
    id: "meraj-532", nameFa: "معراج ۵۳۲", nameEn: "Meraj-532", category: "drone", flight: "loiter",
    cost: 160, unlockCost: 600, speed: 48, range: 880, blastRadius: 16, damage: 125, hp: 24,
    maneuverability: 0.24, rcs: 0.11, guidanceType: "optical", reloadTime: 4.5, payloadType: "he", altitude: 16,
    cameraProfile: cam(14, 4, 4, 62), trail: { color: 0x8e8e8a, width: 0.45, flame: 0 }, sound: { profile: "prop", pitch: 1.28 },
    shape: drone("tube", 5.8, 6.6, 0.6, 0x6f7f8a, 0xd9d4c4, "prop"),
  },
  {
    id: "sina", nameFa: "سینا", nameEn: "Sina", category: "drone", flight: "loiter",
    cost: 110, unlockCost: 400, speed: 60, range: 760, blastRadius: 11, damage: 75, hp: 16,
    maneuverability: 0.46, rcs: 0.07, guidanceType: "command", reloadTime: 3, payloadType: "fragmentation", altitude: 15,
    cameraProfile: cam(12, 3.5, 3, 64), trail: { color: 0x9a9a95, width: 0.35, flame: 0 }, sound: { profile: "prop", pitch: 1.5 },
    shape: drone("vtail", 4.6, 6, 0.52, 0xdedacd, 0x3f5a6a, "prop"),
  },
  {
    id: "hadid-110", nameFa: "حدید ۱۱۰", nameEn: "Hadid-110 (Fateh Drone)", category: "drone", flight: "jet",
    cost: 520, unlockCost: 3200, speed: 118, range: 920, blastRadius: 19, damage: 175, hp: 28,
    maneuverability: 0.56, rcs: 0.04, guidanceType: "optical", reloadTime: 7, payloadType: "penetrator", altitude: 14,
    cameraProfile: cam(15, 4, 5, 72), trail: { color: 0xb8b8b4, width: 0.6, flame: 0xffb070 }, sound: { profile: "jet", pitch: 1.2 },
    shape: drone("stealth", 6, 4.4, 0.7, 0x2c3032, 0x596064, "jet"),
  },
  {
    id: "kaman-22", nameFa: "کمان ۲۲", nameEn: "Kaman-22", category: "drone", flight: "loiter",
    cost: 620, unlockCost: 3600, speed: 62, range: 1400, blastRadius: 25, damage: 260, hp: 80,
    maneuverability: 0.28, rcs: 0.45, guidanceType: "command", reloadTime: 10, payloadType: "cluster", altitude: 42,
    cameraProfile: cam(22, 7, 7, 60), trail: { color: 0xa0a09a, width: 0.6, flame: 0 }, sound: { profile: "prop", pitch: 0.68 },
    shape: drone("male", 9, 14, 1.15, 0xc9ccc9, 0x4b5558, "prop"),
  },
];

export const ARSENAL: WeaponSpec[] = [...MISSILES, ...DRONES];
export const WEAPON_BY_ID: ReadonlyMap<string, WeaponSpec> = new Map(ARSENAL.map((w) => [w.id, w]));
export const STARTER_WEAPONS = ARSENAL.filter((w) => w.unlockCost === 0).map((w) => w.id);

export function weapon(id: string): WeaponSpec {
  const w = WEAPON_BY_ID.get(id);
  if (!w) throw new Error(`Unknown weapon: ${id}`);
  return w;
}
