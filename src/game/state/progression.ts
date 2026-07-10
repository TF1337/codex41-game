// Codex41 — progression & ember economy (v0.3: knowledge currency).
// Framework-free game state (no Phaser, no DOM rendering).
// Persists to localStorage; every mutation dispatches 'codex41:progress-changed'
// so the HUD and the HubScene lock visuals stay in sync.
//
// Economy rules (v0.3):
// - Embers earned during a run are BANKED IMMEDIATELY on every correct answer.
// - Failing a run costs sparks and the run itself — never embers.
// - `carried` is a per-run display counter for "embers earned this run".
// - Cleared tracks reset only when the player ascends to the next NG+ tier.

import type { SectionId } from "../data/sections";
import type { BiomeId, NgLevel } from "../data/biomes";
import { BIOME_IDS, isBiome } from "../data/biomes";
import { getSheet } from "../data/codexSheets";
import { tracks, type Challenge } from "../data/curriculum";

export type TrackStatus = "locked" | "unlocked" | "cleared";

export interface RunRecord {
  mistakes: number;
  embersBanked: number;
  at: number;
}

interface PausedRun {
  run: RunState;
  drawn: Challenge[];
}

interface SaveStateV2 {
  version: 2;
  cleared: SectionId[];
  embersBanked: number;
  bestRuns: Partial<Record<SectionId, RunRecord[]>>;
  deaths: number;
  assassinWins: number;
  assassinLosses: number;
  unlockedSheets: Partial<Record<BiomeId, NgLevel[]>>;
  ngLevel: Partial<Record<BiomeId, NgLevel>>;
  pausedRuns: Partial<Record<SectionId, PausedRun>>;
  // Assassin Gate encounters that have already fired (per biome + NG-level).
  // Win OR loss both mark it as "seen" — the gate never repeats within a tier.
  assassinGate: Partial<Record<BiomeId, NgLevel[]>>;
  // Biomes whose currently-available Codex offer the player has viewed in the
  // Tavern shop. When a new biome unlocks, a gold "!" hint appears on the
  // Innkeeper label until the player opens the Tavern once.
  seenTavernOffers: BiomeId[];
  // NG-tier ascension offer already viewed in the Tavern. The offer itself
  // remains available until the player ascends; this only controls the gold !.
  seenAscensionOfferFor: NgLevel[];
}

type SaveState = SaveStateV2;

export interface RunState {
  section: SectionId;
  index: number;
  sparks: number;
  carried: number;
  mistakes: number;
}

export type PurchaseResult =
  | { ok: true; embersBanked: number }
  | { ok: false; reason: "insufficient" | "owned" | "unavailable" | "not-biome" };

const SAVE_KEY = "codex41.save.v1";
const UNLOCK_ORDER: SectionId[] = ["education", "skills", "ailab", "experience"];
const BOSS: SectionId = "projects";
const TAVERN: SectionId = "about";

function emptySave(): SaveState {
  return {
    version: 2,
    cleared: [],
    embersBanked: 0,
    bestRuns: {},
    deaths: 0,
    assassinWins: 0,
    assassinLosses: 0,
    unlockedSheets: {},
    ngLevel: {},
    pausedRuns: {},
    assassinGate: {},
    seenTavernOffers: [],
    seenAscensionOfferFor: [],
  };
}

function loadSave(): SaveState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return emptySave();
    const parsed = JSON.parse(raw) as Partial<Omit<SaveStateV2, "version">> & { version?: number };
    const v = parsed.version;
    if (v !== 1 && v !== 2) return emptySave();
    return {
      ...emptySave(),
      ...parsed,
      version: 2,
      unlockedSheets: parsed.unlockedSheets ?? {},
      ngLevel: parsed.ngLevel ?? {},
      pausedRuns: parsed.pausedRuns ?? {},
      assassinGate: parsed.assassinGate ?? {},
      seenTavernOffers: parsed.seenTavernOffers ?? [],
      seenAscensionOfferFor: parsed.seenAscensionOfferFor ?? [],
    };
  } catch {
    return emptySave();
  }
}

class GameProgression {
  private save: SaveState = loadSave();
  private run: RunState | null = null;

  // ── status & unlock ladder ────────────────────────────────────────────────
  statusOf(id: SectionId): TrackStatus {
    if (id === TAVERN) return "unlocked";
    if (this.save.cleared.includes(id)) return "cleared";
    if (id === BOSS) {
      return UNLOCK_ORDER.every((t) => this.save.cleared.includes(t)) ? "unlocked" : "locked";
    }
    const idx = UNLOCK_ORDER.indexOf(id);
    if (idx <= 0) return "unlocked";
    return this.save.cleared.includes(UNLOCK_ORDER[idx - 1]) ? "unlocked" : "locked";
  }

  requirementFor(id: SectionId): string {
    if (id === BOSS) return "Clear all four keepers to face the Core.";
    const idx = UNLOCK_ORDER.indexOf(id);
    if (idx > 0) {
      const prev = UNLOCK_ORDER[idx - 1];
      return `Clear ${prev === "education" ? "the Ashen Archive" : prev === "skills" ? "the Scorched Temple" : prev === "ailab" ? "the Alchemist's Hollow" : "the Thunder Pyramid"} first.`;
    }
    return "";
  }

  // ── run lifecycle ─────────────────────────────────────────────────────────
  startRun(section: SectionId): RunState {
    const track = tracks[section];
    if (!track) throw new Error(`No track for ${section}`);
    this.run = { section, index: 0, sparks: track.maxSparks, carried: 0, mistakes: 0 };
    return this.run;
  }

  currentRun(): RunState | null {
    return this.run;
  }

  recordCorrect(): RunState {
    const run = this.mustRun();
    const track = tracks[run.section]!;
    // v0.3: bank embers immediately — knowledge currency, not risk currency.
    run.carried += track.emberPerCorrect;
    this.save.embersBanked += track.emberPerCorrect;
    run.index += 1;
    this.persist();
    return run;
  }

  recordWrong(): RunState {
    const run = this.mustRun();
    run.mistakes += 1;
    run.sparks -= 1;
    return run;
  }

  /** Sparks exhausted. Embers are already banked; no drop is created. */
  failRun(): number {
    const run = this.mustRun();
    this.save.deaths += 1;
    delete this.save.pausedRuns[run.section];
    this.run = null;
    this.persist();
    return 0;
  }

  fleeRun(drawn?: Challenge[]): void {
    const run = this.run;
    this.run = null;
    if (!run) return;
    if (drawn && drawn.length > 0) {
      this.save.pausedRuns[run.section] = { run: { ...run }, drawn };
      this.persist();
    }
  }

  resumeRun(section: SectionId): { run: RunState; drawn: Challenge[] } | null {
    const paused = this.save.pausedRuns[section];
    if (!paused) return null;
    delete this.save.pausedRuns[section];
    this.run = { ...paused.run };
    this.persist();
    return { run: this.run, drawn: paused.drawn };
  }

  hasPausedRun(section: SectionId): boolean {
    return !!this.save.pausedRuns[section];
  }

  /** Track cleared. Embers were already banked per correct answer. */
  clearRun(): { banked: number } {
    const run = this.mustRun();

    if (!this.save.cleared.includes(run.section)) this.save.cleared.push(run.section);

    const banked = run.carried;
    const record: RunRecord = { mistakes: run.mistakes, embersBanked: banked, at: Date.now() };
    const list = this.save.bestRuns[run.section] ?? [];
    list.push(record);
    list.sort((a, b) => a.mistakes - b.mistakes);
    this.save.bestRuns[run.section] = list.slice(0, 5);

    delete this.save.pausedRuns[run.section];
    this.run = null;
    this.persist();
    return { banked };
  }

  // ── Assassin Gate encounters ──────────────────────────────────────────────
  /** True when the biome is unlocked, its NG-tier Codex is still locked, and
   * the Gate encounter has not yet fired at this NG-level. */
  assassinGateNeeded(biome: BiomeId): boolean {
    if (this.statusOf(biome) === "locked") return false;
    const ng = this.ngLevelFor(biome);
    if (this.ownsSheet(biome, ng)) return false;
    return !(this.save.assassinGate[biome] ?? []).includes(ng);
  }

  markAssassinGate(biome: BiomeId, ngLevel: NgLevel): void {
    const list = this.save.assassinGate[biome] ?? [];
    if (!list.includes(ngLevel)) list.push(ngLevel);
    this.save.assassinGate[biome] = list;
    this.persist();
  }

  /** Award a Codex sheet without spending embers (Assassin Gate win). */
  grantSheet(biome: BiomeId, ngLevel: NgLevel): void {
    if (this.ownsSheet(biome, ngLevel)) return;
    const owned = this.save.unlockedSheets[biome] ?? [];
    owned.push(ngLevel);
    owned.sort((a, b) => a - b);
    this.save.unlockedSheets[biome] = owned;
    this.persist();
  }

  recordAssassinWin(): void {
    this.save.assassinWins += 1;
    this.persist();
  }

  recordAssassinLoss(): void {
    this.save.assassinLosses += 1;
    this.persist();
  }

  /** Deducts embers (never below zero). Returns the amount actually spent. */
  spendEmbers(amount: number): number {
    if (amount <= 0) return 0;
    const spent = Math.min(this.save.embersBanked, amount);
    this.save.embersBanked -= spent;
    this.persist();
    return spent;
  }

  // ── read models for UI & scene ────────────────────────────────────────────
  embersBanked(): number {
    return this.save.embersBanked;
  }

  bestRuns(id: SectionId): RunRecord[] {
    return this.save.bestRuns[id] ?? [];
  }

  stats() {
    return {
      embersBanked: this.save.embersBanked,
      cleared: [...this.save.cleared],
      deaths: this.save.deaths,
      assassinWins: this.save.assassinWins,
      assassinLosses: this.save.assassinLosses,
      ngLevel: this.currentNgLevel(),
    };
  }

  // ── Codex Sheets & NG+ ────────────────────────────────────────────────────
  currentNgLevel(): NgLevel {
    // NG+ is currently global: all biomes advance together. The save keeps a
    // per-biome map so future per-biome ascension remains possible.
    return this.save.ngLevel[BIOME_IDS[0]] ?? 0;
  }

  nextNgLevel(): NgLevel | null {
    const current = this.currentNgLevel();
    return current >= 3 ? null : ((current + 1) as NgLevel);
  }

  canAscendNg(): boolean {
    return this.nextNgLevel() !== null && BIOME_IDS.every((b) => this.save.cleared.includes(b));
  }

  hasNgAscensionOffer(): boolean {
    return this.canAscendNg();
  }

  hasNewNgAscensionOffer(): boolean {
    const current = this.currentNgLevel();
    return this.canAscendNg() && !this.save.seenAscensionOfferFor.includes(current);
  }

  ascendNg(): { ok: true; ngLevel: NgLevel } | { ok: false; reason: "not-ready" | "max" } {
    const next = this.nextNgLevel();
    if (next === null) return { ok: false, reason: "max" };
    if (!this.canAscendNg()) return { ok: false, reason: "not-ready" };

    // Reset the current ladder for the next tier. Best runs, embers, owned
    // Codex sheets and Assassin history stay as long-term progression.
    this.save.cleared = [];
    this.save.pausedRuns = {};
    this.save.seenTavernOffers = [];
    this.run = null;

    for (const biome of BIOME_IDS) {
      this.save.ngLevel[biome] = next;
    }

    this.persist();
    return { ok: true, ngLevel: next };
  }

  ngLevelFor(biome: BiomeId): NgLevel {
    return this.save.ngLevel[biome] ?? 0;
  }

  ownsSheet(biome: BiomeId, ngLevel: NgLevel): boolean {
    return (this.save.unlockedSheets[biome] ?? []).includes(ngLevel);
  }

  unlockedSheetsFor(biome: BiomeId): NgLevel[] {
    return [...(this.save.unlockedSheets[biome] ?? [])];
  }

  purchaseSheet(sectionId: SectionId, ngLevel: NgLevel): PurchaseResult {
    if (!isBiome(sectionId)) return { ok: false, reason: "not-biome" };
    const biome: BiomeId = sectionId;
    const sheet = getSheet(biome, ngLevel);
    if (!sheet || !sheet.available) return { ok: false, reason: "unavailable" };
    if (this.ownsSheet(biome, ngLevel)) return { ok: false, reason: "owned" };
    if (this.save.embersBanked < sheet.cost) return { ok: false, reason: "insufficient" };
    this.save.embersBanked -= sheet.cost;
    const owned = this.save.unlockedSheets[biome] ?? [];
    owned.push(ngLevel);
    owned.sort((a, b) => a - b);
    this.save.unlockedSheets[biome] = owned;
    this.persist();
    return { ok: true, embersBanked: this.save.embersBanked };
  }

  // ── Tavern "new offer" hint (gold ! on the Innkeeper label) ───────────────
  private biomesWithVisibleOffer(): BiomeId[] {
    const out: BiomeId[] = [];
    for (const biome of BIOME_IDS) {
      if (this.statusOf(biome) === "locked") continue;
      const has =
        (getSheet(biome, this.ngLevelFor(biome))?.available ?? false) &&
        !this.ownsSheet(biome, this.ngLevelFor(biome));
      if (has) out.push(biome);
    }
    return out;
  }

  hasNewTavernOffers(): boolean {
    const seen = this.save.seenTavernOffers;
    return (
      this.biomesWithVisibleOffer().some((b) => !seen.includes(b)) || this.hasNewNgAscensionOffer()
    );
  }

  markTavernSeen(): void {
    const visible = this.biomesWithVisibleOffer();
    const seen = this.save.seenTavernOffers;
    let changed = false;
    for (const b of visible) {
      if (!seen.includes(b)) {
        seen.push(b);
        changed = true;
      }
    }

    if (this.canAscendNg()) {
      const current = this.currentNgLevel();
      if (!this.save.seenAscensionOfferFor.includes(current)) {
        this.save.seenAscensionOfferFor.push(current);
        changed = true;
      }
    }

    if (changed) this.persist();
  }

  resetAll(): void {
    this.save = emptySave();
    this.run = null;
    this.persist();
  }

  // ── internals ─────────────────────────────────────────────────────────────
  private mustRun(): RunState {
    if (!this.run) throw new Error("No active run");
    return this.run;
  }

  private persist(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch {
      // Storage unavailable (private mode): session still plays, just won't persist.
    }
    window.dispatchEvent(new CustomEvent("codex41:progress-changed"));
  }
}

export const progression = new GameProgression();
