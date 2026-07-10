// Codex41 — world layout v0.3: the v0.2 biomes, pulled ~20% tighter around
// the plaza so travel is short and every zone is visible from the center.
// Zones (matching the Dark Atelier reference sheets):
//   N  · The Ashen Archive      — ruined scriptorium, pale ash stone (Archivist)
//   E  · The Scorched Temple    — pillar labyrinth, ember ground (Flame-Bearer)
//   S  · The Thunder Pyramid    — storm desert, pyramid + lightning (Lightning-Bearer)
//   NW · The Alchemist's Hollow — crooked cabin, cauldron, bottle glow (Veiled Alchemist)
//   W  · The Darkwood           — dead forest, abandoned wooden house (The Assassin, lore)
//   C  · Plaza with the Sentinel Core + The Last Tavern (Innkeeper)

import type { SectionId } from './sections'

export interface Vec2 {
  x: number
  y: number
}

export interface PathSegment {
  x1: number
  y1: number
  x2: number
  y2: number
}

export type Biome = 'grass' | 'path' | 'plaza' | 'ashen' | 'scorched' | 'sand' | 'darkwood' | 'hollow'

export interface ZoneConfig {
  biome: Exclude<Biome, 'grass' | 'path' | 'plaza'>
  cx: number
  cy: number
  r: number
}

export const worldSize = { w: 50, h: 48 }
export const plaza = { x: 25, y: 23, r: 5.2 }

export const zones: ZoneConfig[] = [
  { biome: 'ashen', cx: 25, cy: 8.6, r: 6.6 },
  { biome: 'scorched', cx: 39, cy: 18, r: 7.8 },
  { biome: 'sand', cx: 27.5, cy: 36.4, r: 9 },
  { biome: 'hollow', cx: 11.8, cy: 10.8, r: 6.6 },
  { biome: 'darkwood', cx: 9, cy: 29, r: 8.6 }
]

// Mage stand-points: these are the interaction hotspots (replaces building doors).
export const mages: Record<Exclude<SectionId, 'about' | 'projects'>, Vec2> = {
  education: { x: 25, y: 8.2 },
  skills: { x: 38.2, y: 18.6 },
  experience: { x: 27.5, y: 33.4 },
  ailab: { x: 12.2, y: 13.6 }
}

// The Assassin lurks by the abandoned house — lore presence, not a trial hotspot.
export const assassinSpot: Vec2 = { x: 8.6, y: 30.9 }

export const sentinelCore = {
  id: 'projects' as SectionId,
  x: 25,
  y: 23,
  radius: 2.8,
  door: { x: 25, y: 23 }
}

export const tavern = {
  id: 'about' as SectionId,
  x: 29.8,
  y: 25.2,
  w: 4.4,
  h: 3.4,
  door: { x: 32.0, y: 28.95 }
}

export const pathSegments: PathSegment[] = [
  { x1: 25, y1: 23, x2: 25, y2: 9.4 }, // north — archive
  { x1: 25, y1: 23, x2: 37.6, y2: 18.4 }, // east — temple
  { x1: 25, y1: 23, x2: 27.5, y2: 33.8 }, // south — pyramid
  { x1: 25, y1: 23, x2: 13, y2: 12.6 }, // northwest — hollow
  { x1: 25, y1: 23, x2: 9.4, y2: 28.6 }, // west — darkwood
  { x1: 30.2, y1: 25.8, x2: 32.0, y2: 28.7 } // tavern doorstep
]

// Trees: variant 0 = evergreen, 1 = autumn, 2 = dead (Darkwood)
export const trees: Array<[number, number, 0 | 1 | 2]> = [
  // sparse green/autumn between zones
  [19.5, 17.5, 0], [31.5, 20.5, 1], [20, 30, 1], [33.5, 30.5, 0], [40, 27.5, 1],
  [17, 22.5, 0], [33.5, 11, 0], [15.5, 5.5, 1], [42, 8.5, 0], [44.5, 25, 1],
  [20, 41, 0], [38, 40.5, 1], [5.5, 19.5, 0], [17.5, 35.5, 1],
  // darkwood — dense dead forest
  [4.5, 24.5, 2], [6.5, 23, 2], [9.5, 24, 2], [12, 25.5, 2], [13.5, 27.5, 2],
  [3.5, 28, 2], [5.5, 31, 2], [8, 33, 2], [11, 32, 2], [13.5, 31, 2],
  [4.5, 34.5, 2], [7, 35.5, 2], [10.5, 35.5, 2], [14, 34, 2], [2.5, 31.5, 2],
  [10, 26.5, 2], [12.5, 23, 2], [6, 27.5, 2], [14.5, 36.5, 2], [3.5, 22, 2]
]

// Dry bushes in the desert
export const dryBushes: Vec2[] = [
  { x: 21.5, y: 34.5 }, { x: 33, y: 33.5 }, { x: 24, y: 40 }, { x: 32, y: 40.5 }, { x: 20.5, y: 38 }, { x: 34.5, y: 37.5 }
]

// Torches light the plaza and path mouths
export const torches: Vec2[] = [
  { x: 22.6, y: 20.6 }, { x: 27.4, y: 20.6 }, { x: 22.6, y: 25.4 }, { x: 27.4, y: 25.4 },
  { x: 25, y: 13 }, { x: 34, y: 19.6 }, { x: 26.6, y: 30.5 }, { x: 16.5, y: 15.5 }, { x: 14, y: 27 }
]

// ── landmark configs ─────────────────────────────────────────────────────────

// Scorched Temple: two broken pillar arcs around the altar, opening to the west.
export interface PillarConfig extends Vec2 {
  h: number // shaft height in px
  broken: boolean
}

function pillarArc(cx: number, cy: number, r: number, count: number, gapFrom: number, gapTo: number, seed: number): PillarConfig[] {
  const out: PillarConfig[] = []
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count
    // leave the western approach open
    if (a > gapFrom && a < gapTo) continue
    const jitter = Math.sin(seed * 13.7 + i * 7.3)
    out.push({
      x: cx + Math.cos(a) * r,
      y: cy + Math.sin(a) * r * 0.86,
      h: 46 + Math.round(Math.abs(jitter) * 26),
      broken: jitter > 0.15
    })
  }
  return out
}

export const templeAltar: Vec2 = { x: 39.2, y: 17.6 }
export const templePillars: PillarConfig[] = [
  ...pillarArc(templeAltar.x, templeAltar.y, 3.0, 8, Math.PI * 0.82, Math.PI * 1.18, 1),
  ...pillarArc(templeAltar.x, templeAltar.y, 5.0, 12, Math.PI * 0.86, Math.PI * 1.14, 2)
]
export const templeBraziers: Vec2[] = [
  { x: 35.4, y: 17.8 }, { x: 36.8, y: 15.8 }, { x: 36.8, y: 19.8 }
]

// Thunder Pyramid
export const pyramid = { x: 27.5, y: 37.6, baseR: 3.2 }
export const obelisks: Vec2[] = [
  { x: 23.4, y: 34.4 }, { x: 31.6, y: 34.8 }, { x: 24.2, y: 40.0 }
]
export const crystals: Vec2[] = [{ x: 31.2, y: 39.6 }, { x: 22.2, y: 37.2 }]

// Darkwood: the abandoned house
export const abandonedHouse = { x: 6.4, y: 26.6, w: 3.6, h: 2.8 }
export const skullPiles: Vec2[] = [{ x: 9.8, y: 30.4 }, { x: 5.6, y: 30.8 }]

// Alchemist's Hollow
export const alchemistCabin = { x: 10.2, y: 8.8, w: 3.8, h: 3.0 }
export const cauldron: Vec2 = { x: 13.6, y: 12.6 }
export const bottleShelf: Vec2 = { x: 9.2, y: 12.4 }

// Ashen Archive
export const archiveArches: Vec2[] = [
  { x: 22.6, y: 6.4 }, { x: 25, y: 5.3 }, { x: 27.4, y: 6.4 }
]
export const lectern: Vec2 = { x: 25, y: 7.0 }
export const bookPiles: Vec2[] = [{ x: 22.9, y: 8.6 }, { x: 27.3, y: 8.8 }, { x: 23.9, y: 10.2 }]
export const archiveCandles: Vec2[] = [
  { x: 23.3, y: 7.5 }, { x: 26.7, y: 7.3 }, { x: 24.1, y: 9.5 }, { x: 26.2, y: 9.7 }
]
