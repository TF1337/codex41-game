// Codex41 — biome + NG+ types.
// SectionId remains the source of truth for districts; the Tavern (`about`)
// is explicitly excluded from biome/shop logic because it never hosts a trial.

import type { SectionId } from './sections'

export type BiomeId = Exclude<SectionId, 'about'>
export type NgLevel = 0 | 1 | 2 | 3

export const BIOME_IDS: BiomeId[] = ['education', 'skills', 'ailab', 'experience', 'projects']

export const NG_LEVELS: NgLevel[] = [0, 1, 2, 3]

export function isBiome(id: SectionId): id is BiomeId {
  return id !== 'about'
}
