// Codex41 — Codex Sheet overlay.
// Opens over a running challenge with C / ? and closes with C / Esc.
// Reads from progression + codexSheets; never mutates run state.
// Single instance mounted at bootstrap → no duplicate listeners across runs.

import type { SectionId } from '../game/data/sections'
import { sections } from '../game/data/sections'
import type { BiomeId, NgLevel } from '../game/data/biomes'
import { isBiome } from '../game/data/biomes'
import { biomeLabel, getSheet, type CodexSection } from '../game/data/codexSheets'
import { progression } from '../game/state/progression'

const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function renderBody(body: CodexSection[]): string {
  return body
    .map((section) => {
      const head = `<h4>${esc(section.heading)}</h4>`
      if ('code' in section) return `${head}<pre class="codex-code">${esc(section.code)}</pre>`
      return `${head}<ul>${section.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
    })
    .join('')
}

function lockedHtml(biome: BiomeId, ngLevel: NgLevel): string {
  const cost = getSheet(biome, ngLevel)?.cost ?? 100
  return (
    `<div class="codex-lock">` +
    `<div class="codex-lock-title">No Codex Sheet unlocked</div>` +
    `<p>You have not unlocked the ${esc(biomeLabel(biome))} sheet for this tier yet.</p>` +
    `<p class="codex-lock-hint">Visit <b>The Last Tavern</b> and spend <b>${cost} 🔥</b> to unlock it.</p>` +
    `</div>`
  )
}

export interface CodexOverlayHandle {
  /** True when the overlay is currently visible. */
  isOpen: () => boolean
  /** Toggle for the current biome (SectionId 'about' = no-op). */
  toggleFor: (id: SectionId) => void
  /** Open directly for a biome, regardless of current open state. */
  openFor: (biome: BiomeId) => void
  /** Force close. */
  close: () => void
  /** Remove DOM + listeners. */
  destroy: () => void
}

export function mountCodexOverlay(parent: HTMLElement): CodexOverlayHandle {
  const overlay = document.createElement('section')
  overlay.id = 'codexOv'
  overlay.className = 'overlay codex-overlay hidden'
  overlay.setAttribute('aria-label', 'Codex sheet')
  overlay.innerHTML =
    `<article class="panel codex-sheet" role="dialog" aria-modal="true">` +
    `<button class="close" type="button" aria-label="Close Codex" data-role="close">×</button>` +
    `<div class="sec-label">// Codex Sheet</div>` +
    `<h2 data-role="title">Codex</h2>` +
    `<div class="codex-meta" data-role="meta"></div>` +
    `<div class="codex-body" data-role="body"></div>` +
    `<div class="codex-foot"><button class="btn-ghost" type="button" data-role="close2">Close · C</button></div>` +
    `</article>`
  parent.appendChild(overlay)

  const titleEl = overlay.querySelector<HTMLElement>('[data-role="title"]')!
  const metaEl = overlay.querySelector<HTMLElement>('[data-role="meta"]')!
  const bodyEl = overlay.querySelector<HTMLElement>('[data-role="body"]')!

  const doClose = () => overlay.classList.add('hidden')
  const isOpen = () => !overlay.classList.contains('hidden')

  overlay.querySelector('[data-role="close"]')!.addEventListener('click', doClose)
  overlay.querySelector('[data-role="close2"]')!.addEventListener('click', doClose)
  const onOverlayClick = (e: Event) => {
    if (e.target === overlay) doClose()
  }
  overlay.addEventListener('click', onOverlayClick)

  function openFor(biome: BiomeId): void {
    const ng = progression.ngLevelFor(biome)
    const sheet = getSheet(biome, ng)
    const accent = sections[biome].accent
    overlay.style.setProperty('--npc', accent)
    titleEl.textContent = sheet ? sheet.title : `${biomeLabel(biome)} Codex Sheet`
    const owned = sheet ? progression.ownsSheet(biome, ng) : false
    metaEl.innerHTML =
      `<span class="codex-tag">${esc(biomeLabel(biome))}</span>` +
      `<span class="codex-tag">${ng === 0 ? 'NG · Basic' : `NG+${ng}`}</span>` +
      (owned ? `<span class="codex-tag owned">Unlocked</span>` : `<span class="codex-tag locked">Locked</span>`)
    if (owned && sheet && sheet.body.length > 0) {
      bodyEl.innerHTML = renderBody(sheet.body)
    } else {
      bodyEl.innerHTML = lockedHtml(biome, ng)
    }
    overlay.classList.remove('hidden')
  }

  return {
    isOpen,
    close: doClose,
    openFor,
    toggleFor(id: SectionId) {
      if (isOpen()) {
        doClose()
        return
      }
      if (!isBiome(id)) return
      openFor(id)
    },
    destroy() {
      overlay.removeEventListener('click', onOverlayClick)
      overlay.remove()
    }
  }
}
