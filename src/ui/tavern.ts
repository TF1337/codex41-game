// Codex41 — the Tavern (Innkeeper ledger + Codex Forge shop) and Help panel.
// Read models from progression rendered as DOM. No game logic here.

import { sectionOrder, sections, type SectionId } from "../game/data/sections";
import { tracks } from "../game/data/curriculum";
import { npcs } from "../game/data/npcs";
import { progression } from "../game/state/progression";
import { BIOME_IDS, type BiomeId, type NgLevel } from "../game/data/biomes";
import { biomeLabel, sheetsForBiome } from "../game/data/codexSheets";

const esc = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function renderTavern(content: HTMLElement, onReset: () => void): void {
  const npc = npcs.about;
  const stats = progression.stats();
  const trackIds = sectionOrder.filter((id): id is SectionId => id !== "about");

  let ledger = "";
  for (const id of trackIds) {
    const meta = sections[id];
    const status = progression.statusOf(id);
    const runs = progression.bestRuns(id);
    const best = runs[0];
    ledger +=
      `<div class="ledger-row" style="--npc:${meta.accent}">` +
      `<div class="ledger-place"><b>${esc(meta.place)}</b><span>${esc(tracks[id]?.title ?? meta.label)}</span></div>` +
      `<div class="ledger-status ${status}">${status === "cleared" ? "✓ cleared" : status === "unlocked" ? "open" : "🔒 locked"}</div>` +
      `<div class="ledger-best">${
        best ? `${best.mistakes} mistake${best.mistakes === 1 ? "" : "s"}` : "—"
      }</div>` +
      `</div>`;
  }

  content.innerHTML =
    `<div class="npc-head" style="--npc:${sections.about.accent}">` +
    `<div class="npc-sigil">${npc.glyph}</div>` +
    `<div><div class="npc-name">${esc(npc.name)}</div><div class="npc-epithet">${esc(npc.epithet)}</div></div>` +
    `</div>` +
    `<p class="npc-line">“${esc(npc.intro[Math.floor(Math.random() * npc.intro.length)])}”</p>` +
    `<div class="clear-stats tavern-stats">` +
    `<div><span>Available embers</span><b>${stats.embersBanked} 🔥</b></div>` +
    `<div><span>Current tier</span><b>${tierLabel(stats.ngLevel)}</b></div>` +
    `<div><span>Trials cleared</span><b>${stats.cleared.length} / 5</b></div>` +
    `<div><span>Failed runs</span><b>${stats.deaths}</b></div>` +
    `<div><span>Assassin</span><b>${stats.assassinWins}W · ${stats.assassinLosses}L</b></div>` +
    `</div>` +
    renderNgAscension() +
    renderCodexForge() +
    `<div class="sec-label">// The ledger of deeds</div>` +
    `<div class="ledger">${ledger}</div>` +
    `<div class="tavern-foot">` +
    `<button class="chipbtn danger" id="tavernReset" type="button">Burn the ledger (reset)</button>` +
    `<span class="credits">CODEX41 · a Kotlin learning town · by Freek Wijn</span>` +
    `</div>`;

  wireNgAscension(content, () => renderTavern(content, onReset));
  wireCodexForge(content, () => renderTavern(content, onReset));
  progression.markTavernSeen();

  const resetBtn = content.querySelector<HTMLButtonElement>("#tavernReset");
  resetBtn?.addEventListener("click", () => {
    if (resetBtn.dataset.armed === "1") {
      progression.resetAll();
      onReset();
      return;
    }
    resetBtn.dataset.armed = "1";
    resetBtn.textContent = "Really burn everything? Click again.";
  });
}

export function renderHelp(content: HTMLElement): void {
  content.innerHTML =
    `<div class="sec-label">// How to play</div>` +
    `<h2>CODEX41</h2>` +
    `<p class="lead">A small town where the buildings teach you Kotlin, Jetpack Compose and the habits of Android Studio & IntelliJ. Each keeper runs a trial; each trial is real code.</p>` +
    `<div class="help-grid">` +
    `<div class="card"><h3>Walk & enter</h3><p>WASD / arrows to walk (drag on touch). Walk up to a keeper and press <b>E</b> or tap the prompt. Start at <b>The Ashen Archive</b> — the rest of the town is locked until you earn it.</p></div>` +
    `<div class="card"><h3>Sparks</h3><p>Every trial gives you a few sparks ✦. A wrong answer costs one. Lose them all and the run ends — but your embers stay with you.</p></div>` +
    `<div class="card"><h3>Embers</h3><p>Every correct answer adds 🔥 embers to your <b>available embers</b>. Spend them in the <b>Codex Forge</b> to unlock knowledge sheets per biome. Failing a trial never costs embers.</p></div>` +
    `<div class="card"><h3>The Assassin</h3><p>A Codex Gatekeeper. He intercepts you before a biome whose Codex you haven't studied — beat him in three questions and the Codex is yours. The <b>first</b> encounter at a freshly unlocked biome is free; every duel after that costs <b>10 🔥</b> from your available embers, win or lose. In his home turf (Darkwood) he keeps re-challenging you until every available Codex there is earned.</p></div>` +
    `<div class="card"><h3>The Innkeeper</h3><p>The Tavern keeps your ledger: available embers, best runs, deaths, and every Codex sheet you have earned or bought. You can re-read any owned Codex here at any time.</p></div>` +
    `<div class="card"><h3>The goal</h3><p>Clear all four keepers to unlock <b>The Sentinel Core</b>. Clear all five trials to reveal an NG+ ascension item in the Tavern. Ascending resets the ladder and moves every biome to the next difficulty tier.</p></div>` +
    `</div>` +
    `<p class="foot-note">Everything runs offline in your browser. Progress is saved locally on this device.</p>`;
}

// ── NG+ Ascension ─────────────────────────────────────────────────────────
function renderNgAscension(): string {
  if (!progression.hasNgAscensionOffer()) return "";
  const current = progression.currentNgLevel();
  const next = progression.nextNgLevel();
  if (next === null) return "";

  return (
    `<div class="sec-label">// New Game Plus</div>` +
    `<div class="codex-shop ng-ascension-shop">` +
    `<div class="codex-row available ng-ascension" style="--npc:${sections.about.accent}">` +
    `<div class="codex-row-main">` +
    `<div class="codex-row-title">Begin ${tierLabel(next)}</div>` +
    `<div class="codex-row-meta">All five trials cleared · current tier ${tierLabel(current)}</div>` +
    `<span class="codex-hint">Resets the trial ladder and moves every biome to the next question tier. Embers, best runs and unlocked Codex Sheets stay.</span>` +
    `</div>` +
    `<div class="codex-row-action"><button class="chipbtn ng-ascend" id="ngAscendBtn" type="button">Begin ${tierLabel(next)}</button></div>` +
    `</div>` +
    `</div>`
  );
}

function wireNgAscension(root: HTMLElement, rerender: () => void): void {
  const btn = root.querySelector<HTMLButtonElement>("#ngAscendBtn");
  btn?.addEventListener("click", () => {
    if (btn.dataset.armed === "1") {
      const result = progression.ascendNg();
      if (result.ok) {
        window.dispatchEvent(
          new CustomEvent("portfolio:focus-district", { detail: { id: "education" } }),
        );
        rerender();
      }
      return;
    }
    btn.dataset.armed = "1";
    btn.textContent = "Confirm ascension";
  });
}

// ── Codex Forge (shop) ────────────────────────────────────────────────────
function tierLabel(ng: NgLevel): string {
  return ng === 0 ? "NG · Basic" : `NG+${ng}`;
}

function renderCodexForge(): string {
  const banked = progression.stats().embersBanked;
  let rows = "";
  for (const biome of BIOME_IDS) {
    // Hide biomes the player hasn't unlocked yet.
    if (progression.statusOf(biome as SectionId) === "locked") continue;
    const accent = sections[biome as SectionId].accent;
    for (const sheet of sheetsForBiome(biome)) {
      // Only show the Codex for the player's current tier. Future/past tiers
      // stay out of the shop so the Tavern remains focused.
      const currentNg = progression.ngLevelFor(biome);
      if (sheet.ngLevel !== currentNg) continue;
      if (!sheet.available) continue;
      const ng = sheet.ngLevel;
      const owned = progression.ownsSheet(biome, ng);
      const cls = owned ? "owned" : "available";
      let action = "";
      if (owned) {
        action = `<button class="chipbtn codex-read" type="button" data-biome="${biome}">Read Codex</button>`;
      } else {
        const canAfford = banked >= sheet.cost;
        action =
          `<button class="chipbtn codex-buy" type="button" data-biome="${biome}" data-ng="${ng}"` +
          (canAfford ? "" : " disabled") +
          `>${canAfford ? `Purchase · ${sheet.cost} 🔥` : `Need ${sheet.cost - banked} more 🔥`}</button>`;
      }
      const hint = owned
        ? '<span class="codex-hint">✓ Purchased · also opens with <kbd>C</kbd> during the trial.</span>'
        : "";
      rows +=
        `<div class="codex-row ${cls}" style="--npc:${accent}">` +
        `<div class="codex-row-main">` +
        `<div class="codex-row-title">${esc(sheet.title)}</div>` +
        `<div class="codex-row-meta">${esc(biomeLabel(biome))} · ${tierLabel(ng)} · ${sheet.cost} 🔥</div>` +
        `${hint}` +
        `</div>` +
        `<div class="codex-row-action">${action}</div>` +
        `</div>`;
    }
  }
  if (!rows) {
    rows = `<div class="codex-empty">No Codex offers yet. Unlock a biome by clearing the trial before it — the Forge will light up here.</div>`;
  }
  return (
    `<div class="sec-label">// The Codex Forge</div>` +
    `<p class="codex-intro">Spend your embers to unlock compact knowledge cards — or best the Assassin at the gate and earn one free.</p>` +
    `<div class="codex-shop">${rows}</div>`
  );
}

function wireCodexForge(root: HTMLElement, rerender: () => void): void {
  root.querySelectorAll<HTMLButtonElement>(".codex-buy").forEach((btn) => {
    btn.addEventListener("click", () => {
      const biome = btn.dataset.biome as BiomeId | undefined;
      const ng = Number(btn.dataset.ng) as NgLevel;
      if (!biome) return;
      const result = progression.purchaseSheet(biome, ng);
      if (result.ok) rerender();
    });
  });
  root.querySelectorAll<HTMLButtonElement>(".codex-read").forEach((btn) => {
    btn.addEventListener("click", () => {
      const biome = btn.dataset.biome as BiomeId | undefined;
      if (!biome) return;
      window.dispatchEvent(new CustomEvent("codex41:open-codex", { detail: { biome } }));
    });
  });
}
