// Codex41 — challenge panel renderer.
// Owns everything inside #panelContent during a run: NPC header, the four
// challenge kinds, sparks, the death screen, the clear screen, and the
// Assassin Gate duel. Talks to progression for all state; renders DOM only.

import type { SectionId } from '../game/data/sections'
import { sections } from '../game/data/sections'
import { drawChallenges, getQuestionsForBiome, isAccepted, shuffledLines, tracks, type Challenge } from '../game/data/curriculum'
import { assassinNpc, npcs, type Npc } from '../game/data/npcs'
import { BIOME_IDS, type BiomeId, type NgLevel } from '../game/data/biomes'
import { progression } from '../game/state/progression'


interface PanelHost {
  content: HTMLElement
  close: () => void
}

const esc = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const pick = (lines: string[]): string => lines[Math.floor(Math.random() * lines.length)] ?? ''

const EXPLAIN_FALLBACK = 'Check the Codex for the rule behind this question.'
const explainText = (explain: string): string => explain.trim() || EXPLAIN_FALLBACK

function npcHeader(npc: Npc, accent: string, sub: string): string {
  return (
    `<div class="npc-head" style="--npc:${accent}">` +
    `<div class="npc-sigil">${npc.glyph}</div>` +
    `<div><div class="npc-name">${esc(npc.name)}</div><div class="npc-epithet">${esc(npc.epithet)} · ${esc(sub)}</div></div>` +
    `</div>`
  )
}

function sparksHtml(sparks: number, max: number): string {
  let out = '<div class="sparks" aria-label="Remaining sparks">'
  for (let i = 0; i < max; i++) out += `<span class="spark${i < sparks ? ' lit' : ''}">✦</span>`
  return out + '</div>'
}

function pipsHtml(index: number, total: number): string {
  let out = '<div class="pips" aria-hidden="true">'
  for (let i = 0; i < total; i++) out += `<span class="pip${i < index ? ' done' : i === index ? ' now' : ''}"></span>`
  return out + '</div>'
}

function codeBlock(code: string): string {
  return `<pre class="code">${esc(code)}</pre>`
}

// ─────────────────────────────────────────────────────────────────────────────

export class ChallengeFlow {
  private host: PanelHost;
  private section: SectionId;
  private npc: Npc;
  private accent: string;
  private drawn: Challenge[] = []; // random trial set for this run
  private locked = false; // debounce between answer and next render
  private fled = true; // set false on clear/fail so onClosed knows the difference

  constructor(host: PanelHost, section: SectionId) {
    this.host = host;
    this.section = section;
    this.npc = npcs[section];
    this.accent = sections[section].accent;
  }

  /** Panel was closed by the user mid-run: preserve progress so it can be resumed. */
  onClosed(): void {
    if (this.fled && progression.currentRun()) progression.fleeRun(this.drawn);
  }

  start(): void {
    const resumed = progression.resumeRun(this.section);
    if (resumed) {
      this.drawn = resumed.drawn;
      this.renderChallenge();
      return;
    }
    progression.startRun(this.section);
    const ng = this.section === "about" ? 0 : progression.ngLevelFor(this.section);
    this.drawn = drawChallenges(this.section, ng);
    this.renderIntro();
  }

  private renderIntro(): void {
    const track = tracks[this.section]!;
    const ng = this.section === "about" ? 0 : progression.ngLevelFor(this.section);
    this.host.content.innerHTML =
      npcHeader(this.npc, this.accent, track.title) +
      `<p class="npc-line">“${esc(pick(this.npc.intro))}”</p>` +
      `<div class="rules">` +
      `<span>${this.drawn.length} trials, drawn fresh from ${getQuestionsForBiome(this.section, ng).length}</span><span>·</span>` +
      `<span>${track.maxSparks} sparks</span><span>·</span>` +
      `<span>${track.emberPerCorrect} embers each · banked immediately</span>` +
      `</div>` +
      `<button class="btn-primary" id="chBegin" type="button">Begin the trial</button>`;
    this.byId("chBegin").addEventListener("click", () => this.renderChallenge());
  }

  private renderChallenge(): void {
    this.locked = false;
    const run = progression.currentRun();
    if (!run) return;
    const track = tracks[this.section]!;
    const challenge = this.drawn[run.index];
    if (!challenge) {
      this.renderClear();
      return;
    }

    let body = "";
    switch (challenge.kind) {
      case "mc":
        body = this.mcBody(challenge);
        break;
      case "cloze":
        body = this.clozeBody(challenge);
        break;
      case "typed":
        body = this.typedBody(challenge);
        break;
      case "parsons":
        body = this.parsonsBody(challenge);
        break;
    }

    this.host.content.innerHTML =
      npcHeader(this.npc, this.accent, `Trial ${run.index + 1} of ${this.drawn.length}`) +
      `<div class="run-bar">${pipsHtml(run.index, this.drawn.length)}${sparksHtml(run.sparks, track.maxSparks)}</div>` +
      `<div class="carried">Carried embers: <b>${run.carried}</b>` +
      `<button type="button" class="codex-chip" id="chCodex" aria-label="Open Codex Sheet">📖 Codex · <kbd>C</kbd></button>` +
      `</div>` +
      `<h3 class="ch-prompt">${esc(challenge.prompt)}</h3>` +
      ("code" in challenge && challenge.code ? codeBlock(challenge.code) : "") +
      body +
      `<div class="feedback" id="chFeedback" aria-live="polite"></div>`;

    const codexBtn = this.host.content.querySelector<HTMLButtonElement>("#chCodex");
    codexBtn?.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("codex41:toggle-codex"));
    });

    this.wire(challenge);
  }

  // ── challenge bodies ──────────────────────────────────────────────────────
  private mcBody(c: Extract<Challenge, { kind: "mc" }>): string {
    return (
      '<div class="opts">' +
      c.options
        .map(
          (o, i) =>
            `<button class="opt" type="button" data-i="${i}"><code>${esc(o)}</code></button>`,
        )
        .join("") +
      "</div>"
    );
  }

  private clozeBody(c: Extract<Challenge, { kind: "cloze" }>): string {
    // "schrijf de hele regel"-cloze (de blank ís het hele antwoord) → breed, multiline
    if (c.code.trim() === "___") {
      return (
        `<textarea class="typed" id="chInput" rows="2" autocomplete="off" spellcheck="false" placeholder="write the code…"></textarea>` +
        `<button class="btn-primary" id="chCheck" type="button">Cast the answer</button>`
      );
    }

    // echte inline-cloze (blank midden in een regel) → ongewijzigd
    const parts = c.code.split("___");
    const html = parts
      .map(
        (p, i) =>
          esc(p) +
          (i < parts.length - 1
            ? '<input class="cloze" id="chInput" autocomplete="off" spellcheck="false" />'
            : ""),
      )
      .join("");
    return `<pre class="code cloze-code">${html}</pre><button class="btn-primary" id="chCheck" type="button">Cast the answer</button>`;
  }

  private typedBody(_c: Extract<Challenge, { kind: "typed" }>): string {
    return (
      `<input class="typed" id="chInput" autocomplete="off" spellcheck="false" placeholder="write the code…" />` +
      `<button class="btn-primary" id="chCheck" type="button">Cast the answer</button>`
    );
  }

  private parsonsBody(c: Extract<Challenge, { kind: "parsons" }>): string {
    const shuffled = shuffledLines(c.lines);
    return (
      `<p class="parsons-help">Tap the lines in the correct order. Tap a placed line to send it back.</p>` +
      `<div class="parsons-target" id="chTarget" aria-label="Your answer"></div>` +
      `<div class="parsons-pool" id="chPool">` +
      shuffled
        .map(
          (l) =>
            `<button class="pline" type="button" data-line="${esc(l)}"><code>${esc(l)}</code></button>`,
        )
        .join("") +
      `</div>` +
      `<button class="btn-primary" id="chCheck" type="button" disabled>Seal the incantation</button>`
    );
  }

  // ── wiring & validation ───────────────────────────────────────────────────
  private wire(challenge: Challenge): void {
    if (challenge.kind === "mc") {
      this.host.content.querySelectorAll<HTMLButtonElement>(".opt").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (this.locked) return;
          const i = Number(btn.dataset.i);
          this.resolve(i === challenge.answer, challenge.explain, btn);
        });
      });
      return;
    }

    if (challenge.kind === "cloze" || challenge.kind === "typed") {
      const input = this.byId<HTMLInputElement>("chInput");
      const check = () => {
        if (this.locked) return;
        if (!input.value.trim()) return;
        this.resolve(isAccepted(input.value, challenge.accepted), challenge.explain);
      };
      this.byId("chCheck").addEventListener("click", check);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") check();
        e.stopPropagation(); // keep WASD/E out of the game while typing
      });
      input.focus();
      return;
    }

    // parsons
    const pool = this.byId("chPool");
    const target = this.byId("chTarget");
    const checkBtn = this.byId<HTMLButtonElement>("chCheck");

    const refresh = () => {
      checkBtn.disabled = pool.querySelectorAll(".pline").length > 0;
    };

    const move = (btn: HTMLButtonElement) => {
      if (this.locked) return;
      (btn.parentElement === pool ? target : pool).appendChild(btn);
      refresh();
    };

    this.host.content.querySelectorAll<HTMLButtonElement>(".pline").forEach((btn) => {
      btn.addEventListener("click", () => move(btn));
    });

    checkBtn.addEventListener("click", () => {
      if (this.locked) return;
      const placed = Array.from(target.querySelectorAll<HTMLButtonElement>(".pline")).map(
        (b) => b.dataset.line ?? "",
      );
      const ok =
        placed.length === challenge.lines.length &&
        placed.every((l, i) => l === challenge.lines[i]);
      this.resolve(ok, challenge.explain);
    });
  }

  private resolve(correct: boolean, explain: string, clickedBtn?: HTMLElement): void {
    this.locked = true;
    const feedback = this.byId("chFeedback");

    if (correct) {
      progression.recordCorrect();
      clickedBtn?.classList.add("right");
      feedback.className = "feedback ok";
      feedback.innerHTML =
        `<b>“${esc(pick(this.npc.correct))}”</b><span>${esc(explainText(explain))}</span>` +
        `<button class="btn-primary" id="chNext" type="button">Continue</button>`;
      this.byId("chNext").addEventListener("click", () => this.renderChallenge());
      this.byId("chNext").focus();
      return;
    }

    const run = progression.recordWrong();
    clickedBtn?.classList.add("wrongpick");

    if (run.sparks <= 0) {
      this.renderDeath();
      return;
    }

    feedback.className = "feedback bad";
    feedback.innerHTML =
      `<b>“${esc(pick(this.npc.wrong))}”</b><span>A spark gutters out. ${run.sparks} left.</span>` +
      `<button class="btn-primary" id="chRetry" type="button">Try again</button>`;
    this.byId("chRetry").addEventListener("click", () => this.renderChallenge());
    this.byId("chRetry").focus();
  }

  // ── endings ───────────────────────────────────────────────────────────────
  private renderDeath(): void {
    this.fled = false;
    progression.failRun();
    this.host.content.innerHTML =
      `<div class="death">` +
      `<div class="death-title">YOU FAILED</div>` +
      `<p class="npc-line">“${esc(this.npc.failed)}”</p>` +
      `<p class="drop-note">Sparks exhausted. Return to the Tavern to rest — your embers stay with you.</p>` +
      `<button class="btn-primary" id="chOut" type="button">Return to the plaza</button>` +
      `</div>`;
    this.byId("chOut").addEventListener("click", () => this.host.close());
  }

  private renderClear(): void {
    this.fled = false;
    const summary = progression.clearRun();
    const stats = progression.stats();
    const restored = BIOME_IDS.filter((id) => stats.cleared.includes(id)).length;
    const nextUnlocked = this.nextUnlockLine();

    this.host.content.innerHTML =
      `<div class="clear">` +
      `<div class="clear-title" style="--npc:${this.accent}">TRIAL CLEARED</div>` +
      `<p class="npc-line">“${esc(this.npc.cleared)}”</p>` +
      `<div class="clear-stats">` +
      `<div><span>Earned</span><b>+${summary.banked} 🔥</b></div>` +
      `<div><span>Core restored</span><b>${restored} / ${BIOME_IDS.length}</b></div>` +
      `</div>` +
      (nextUnlocked ? `<p class="unlock-note">${nextUnlocked}</p>` : "") +
      `<button class="btn-primary" id="chOut" type="button">Walk the town</button>` +
      `</div>`;
    this.byId("chOut").addEventListener("click", () => this.host.close());
  }

  private nextUnlockLine(): string {
    const order: SectionId[] = ["education", "skills", "ailab", "experience", "projects"];
    const idx = order.indexOf(this.section);
    const next = order[idx + 1];
    if (!next) return "🏆 The whole town stands open. The Innkeeper is writing your legend.";
    if (progression.statusOf(next) !== "locked") {
      return `🔓 ${sections[next].place} has opened its door to you.`;
    }
    return "";
  }

  private byId<T extends HTMLElement = HTMLElement>(id: string): T {
    const el = this.host.content.querySelector<T>(`#${id}`);
    if (!el) throw new Error(`Missing #${id} in challenge panel`);
    return el;
  }
}

// ── locked-door panel (not a run) ───────────────────────────────────────────
export function renderLocked(content: HTMLElement, section: SectionId): void {
  const npc = npcs[section]
  content.innerHTML =
    npcHeader(npc, '#6b6f7a', 'Locked') +
    `<p class="npc-line">“${esc(npc.locked)}”</p>` +
    `<p class="drop-note">${esc(progression.requirementFor(section))}</p>`
}

// ─────────────────────────────────────────────────────────────────────────────
// Assassin Gate Duel
// Intercepts the player just before an unlocked biome whose Codex is still
// locked. Best him in 3 correct answers in a row → Codex granted free.
// One wrong answer → duel fails. No embers are ever lost.
// ─────────────────────────────────────────────────────────────────────────────

const GATE_TOTAL = 3

export class AssassinGateFlow {
  private host: PanelHost
  private biome: BiomeId
  private ng: NgLevel
  private pool: Challenge[]
  private draw: Challenge[] = []
  private idx = 0
  private locked = false
  private accent = '#c03b3b'
  private firstEncounter: boolean
  private lossPenalty: number

  constructor(host: PanelHost, biome: BiomeId, ng: NgLevel, pool: Challenge[], firstEncounter = false) {
    this.host = host
    this.biome = biome
    this.ng = ng
    this.pool = pool
    this.firstEncounter = firstEncounter
    this.lossPenalty = firstEncounter ? 0 : 10
  }

  start(): void {
    // Draw GATE_TOTAL challenges from the biome's pool. Prefer non-cloze
    // so the duel doesn't degenerate into gap-fills only.
    const shuffled = shuffledLines(this.pool)
    const varied = shuffled.filter((c) => c.kind !== 'cloze')
    const clozes = shuffled.filter((c) => c.kind === 'cloze')
    this.draw = [...varied, ...clozes].slice(0, GATE_TOTAL)
    if (this.draw.length < GATE_TOTAL) this.draw = shuffled.slice(0, GATE_TOTAL)
    this.renderIntro()
  }


  private renderIntro(): void {
    const place = sections[this.biome].place
    this.host.content.innerHTML =
      npcHeader(assassinNpc, this.accent, 'Codex Gatekeeper') +
      `<p class="npc-line">“${esc(pick(assassinNpc.intro))}”</p>` +
      `<p class="drop-note">The blade blocks the road to <b>${esc(place)}</b>. Answer <b>${GATE_TOTAL}</b> in a row to earn its Codex — free. One mistake and the duel ends. ${this.lossPenalty > 0 ? `Losing costs <b>${this.lossPenalty} 🔥</b>.` : 'No embers at stake.'}</p>` +
      `<button class="btn-primary" id="gateBegin" type="button">Draw your blade</button>` +
      `<button class="btn-ghost" id="gateFlee" type="button">Step back</button>`
    this.byId('gateBegin').addEventListener('click', () => this.renderChallenge())
    this.byId('gateFlee').addEventListener('click', () => this.host.close())
  }

  private renderChallenge(): void {
    this.locked = false
    const challenge = this.draw[this.idx]
    if (!challenge) {
      this.renderWin()
      return
    }
    let body = ''
    switch (challenge.kind) {
      case 'mc':
        body =
          '<div class="opts">' +
          challenge.options.map((o, i) => `<button class="opt" type="button" data-i="${i}"><code>${esc(o)}</code></button>`).join('') +
          '</div>'
        break
      case 'cloze': {
        const parts = challenge.code.split('___')
        const html = parts
          .map((p, i) => esc(p) + (i < parts.length - 1 ? '<input class="cloze" id="chInput" autocomplete="off" spellcheck="false" />' : ''))
          .join('')
        body = `<pre class="code cloze-code">${html}</pre><button class="btn-primary" id="chCheck" type="button">Cast the answer</button>`
        break
      }
      case 'typed':
        body =
          `<input class="typed" id="chInput" autocomplete="off" spellcheck="false" placeholder="write the code…" />` +
          `<button class="btn-primary" id="chCheck" type="button">Cast the answer</button>`
        break
      case 'parsons': {
        const shuffled = shuffledLines(challenge.lines)
        body =
          `<p class="parsons-help">Tap the lines in the correct order. Tap a placed line to send it back.</p>` +
          `<div class="parsons-target" id="chTarget" aria-label="Your answer"></div>` +
          `<div class="parsons-pool" id="chPool">` +
          shuffled.map((l) => `<button class="pline" type="button" data-line="${esc(l)}"><code>${esc(l)}</code></button>`).join('') +
          `</div>` +
          `<button class="btn-primary" id="chCheck" type="button" disabled>Seal the incantation</button>`
        break
      }
    }

    this.host.content.innerHTML =
      npcHeader(assassinNpc, this.accent, `Blade ${this.idx + 1} of ${GATE_TOTAL}`) +
      `<div class="run-bar">${pipsHtml(this.idx, GATE_TOTAL)}</div>` +
      `<h3 class="ch-prompt">${esc(challenge.prompt)}</h3>` +
      ('code' in challenge && challenge.code ? codeBlock(challenge.code) : '') +
      body +
      `<div class="feedback" id="chFeedback" aria-live="polite"></div>`

    this.wire(challenge)
  }

  private wire(challenge: Challenge): void {
    if (challenge.kind === 'mc') {
      this.host.content.querySelectorAll<HTMLButtonElement>('.opt').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (this.locked) return
          this.resolve(Number(btn.dataset.i) === challenge.answer, challenge.explain, btn)
        })
      })
      return
    }
    if (challenge.kind === 'cloze' || challenge.kind === 'typed') {
      const input = this.byId<HTMLInputElement>('chInput')
      const check = () => {
        if (this.locked) return
        if (!input.value.trim()) return
        this.resolve(isAccepted(input.value, challenge.accepted), challenge.explain)
      }
      this.byId('chCheck').addEventListener('click', check)
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') check()
        e.stopPropagation()
      })
      input.focus()
      return
    }
    const pool = this.byId('chPool')
    const target = this.byId('chTarget')
    const checkBtn = this.byId<HTMLButtonElement>('chCheck')
    const refresh = () => { checkBtn.disabled = pool.querySelectorAll('.pline').length > 0 }
    const move = (btn: HTMLButtonElement) => {
      if (this.locked) return
      ;(btn.parentElement === pool ? target : pool).appendChild(btn)
      refresh()
    }
    this.host.content.querySelectorAll<HTMLButtonElement>('.pline').forEach((btn) => {
      btn.addEventListener('click', () => move(btn))
    })
    checkBtn.addEventListener('click', () => {
      if (this.locked) return
      const placed = Array.from(target.querySelectorAll<HTMLButtonElement>('.pline')).map((b) => b.dataset.line ?? '')
      const ok = placed.length === challenge.lines.length && placed.every((l, i) => l === challenge.lines[i])
      this.resolve(ok, challenge.explain)
    })
  }

  private resolve(correct: boolean, explain: string, clickedBtn?: HTMLElement): void {
    this.locked = true
    const feedback = this.byId('chFeedback')
    if (correct) {
      clickedBtn?.classList.add('right')
      feedback.className = 'feedback ok'
      feedback.innerHTML =
        `<b>“${esc(pick(assassinNpc.correct))}”</b><span>${esc(explainText(explain))}</span>` +
        `<button class="btn-primary" id="chNext" type="button">Next blade</button>`
      this.byId('chNext').addEventListener('click', () => {
        this.idx += 1
        this.renderChallenge()
      })
      this.byId('chNext').focus()
      return
    }
    clickedBtn?.classList.add('wrongpick')
    this.renderLoss(explain)
  }

  private renderWin(): void {
    progression.grantSheet(this.biome, this.ng)
    progression.recordAssassinWin()
    const place = sections[this.biome].place
    this.host.content.innerHTML =
      `<div class="clear">` +
      `<div class="clear-title" style="--npc:${this.accent}">GATE OPEN</div>` +
      `<p class="npc-line">“${esc(pick(assassinNpc.correct))}”</p>` +
      `<p class="drop-note">The blade withdraws. The <b>${esc(place)}</b> Codex is yours — open it any time with <kbd>C</kbd>.</p>` +
      `<button class="btn-primary" id="gateOut" type="button">Walk on</button>` +
      `</div>`
    this.byId('gateOut').addEventListener('click', () => this.host.close())
  }

  private renderLoss(explain: string): void {
    progression.recordAssassinLoss()
    const spent = this.lossPenalty > 0 ? progression.spendEmbers(this.lossPenalty) : 0
    const place = sections[this.biome].place
    const costLine = spent > 0
      ? `Lost <b>${spent} 🔥</b> to the blade. Earn the <b>${esc(place)}</b> Codex the slow way — gather embers and buy it at The Last Tavern.`
      : `No embers lost. Earn the <b>${esc(place)}</b> Codex the slow way — gather embers and buy it at The Last Tavern.`
    this.host.content.innerHTML =
      `<div class="death">` +
      `<div class="death-title">THE BLADE WITHDRAWS</div>` +
      `<p class="npc-line">“${esc(pick(assassinNpc.wrong))}”</p>` +
      `<p class="drop-note">${esc(explainText(explain))}</p>` +
      `<p class="drop-note">${costLine}</p>` +
      `<button class="btn-primary" id="gateOut" type="button">Walk on</button>` +
      `</div>`
    this.byId('gateOut').addEventListener('click', () => this.host.close())
  }


  private byId<T extends HTMLElement = HTMLElement>(id: string): T {
    const el = this.host.content.querySelector<T>(`#${id}`)
    if (!el) throw new Error(`Missing #${id} in gate panel`)
    return el
  }
}
