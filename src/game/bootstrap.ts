// Codex41 — DOM shell & game flow wiring, wrapped so the /play route can
// mount and tear it down cleanly. Behavior is identical to the original main.ts.

import * as Phaser from 'phaser'
import { HubScene } from './scenes/HubScene'
import { sectionOrder, sections, type PortfolioSection, type SectionId } from './data/sections'
import { progression } from './state/progression'
import { ChallengeFlow, AssassinGateFlow, renderLocked } from '../ui/challengePanel'
import { renderHelp, renderTavern } from '../ui/tavern'
import { mountCodexOverlay } from '../ui/codexOverlay'
import { BIOME_IDS, isBiome, type BiomeId, type NgLevel } from './data/biomes'
import { getQuestionsForBiome } from './data/curriculum'


type NearSectionDetail = { id: SectionId; section: PortfolioSection } | null
type OpenSectionDetail = { id: SectionId; section: PortfolioSection }

export function startCodex41(): () => void {
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'game-container',
    backgroundColor: '#07080c',
    width: window.innerWidth,
    height: window.innerHeight,
    scene: [HubScene],
    render: { pixelArt: true, antialias: false, roundPixels: true },
    scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 2 }
  }

  const game = new Phaser.Game(config)

  const $ = <T extends HTMLElement>(id: string): T => {
    const element = document.getElementById(id)
    if (!element) throw new Error(`Missing element #${id}`)
    return element as T
  }

  const enterBtn = $<HTMLButtonElement>('enterBtn')
  const enterTxt = $<HTMLSpanElement>('enterTxt')
  const menuOv = $<HTMLElement>('menuOv')
  const loadOv = $<HTMLElement>('loadOv')
  const panelOv = $<HTMLElement>('panelOv')
  const introOv = $<HTMLElement>('introOv')
  const panelContent = $<HTMLDivElement>('panelContent')
  const loadNum = $<HTMLDivElement>('loadNum')
  const loadName = $<HTMLHeadingElement>('loadName')
  const loadFlavor = $<HTMLParagraphElement>('loadFlavor')
  const loadFill = $<HTMLDivElement>('loadFill')
  const menuRows = $<HTMLDivElement>('menuRows')
  const hint = $<HTMLDivElement>('hint')
  const introControls = $<HTMLDivElement>('introControls')
  const emberHud = $<HTMLDivElement>('emberHud')
  const objectiveHud = $<HTMLDivElement>('objectiveHud')

  let loadTarget: SectionId | null = null
  let loadFrame = 0
  let activePanel = false
  let currentNear: SectionId | null = null
  let activeFlow: ChallengeFlow | null = null
  let activeBiome: SectionId | null = null

  // Listener registry for teardown.
  const disposers: Array<() => void> = []
  const onWin = <K extends string>(type: K, handler: EventListener) => {
    window.addEventListener(type, handler)
    disposers.push(() => window.removeEventListener(type, handler))
  }
  const onDoc = <K extends string>(type: K, handler: EventListener) => {
    document.addEventListener(type, handler)
    disposers.push(() => document.removeEventListener(type, handler))
  }
  const onEl = (el: Element, type: string, handler: EventListener) => {
    el.addEventListener(type, handler)
    disposers.push(() => el.removeEventListener(type, handler))
  }

  const app = document.getElementById('app') ?? document.body
  const codex = mountCodexOverlay(app)
  disposers.push(() => codex.destroy())

  const isTouch = window.matchMedia('(pointer: coarse)').matches
  if (isTouch) {
    introControls.textContent = 'Drag to move · tap the glowing prompt to enter'
    hint.textContent = 'DRAG — MOVE · TAP PROMPT — ENTER'
  }

  function setGamePaused(open: boolean): void {
    activePanel = open
    window.dispatchEvent(new CustomEvent('portfolio:game-paused', { detail: { open } }))
  }

  function endFlow(): void {
    if (activeFlow) {
      activeFlow.onClosed()
      activeFlow = null
    }
  }

  let gateOpen = false

  function closePanel(): void {
    endFlow()
    codex.close()
    activeBiome = null
    panelOv.classList.add('hidden')
    setGamePaused(false)
    if (gateOpen) {
      gateOpen = false
      window.dispatchEvent(new CustomEvent('portfolio:assassin-gate-done'))
    }
    refreshHud()
    buildMenu()
  }

  function openAssassinGate(biome: BiomeId, ng: NgLevel, firstEncounter: boolean): void {
    endFlow()
    codex.close()
    menuOv.classList.add('hidden')
    loadOv.classList.add('hidden')
    enterBtn.classList.remove('show')
    panelOv.classList.remove('hidden')
    setGamePaused(true)
    gateOpen = true
    activeBiome = null // don't let C open the codex mid-duel
    document.documentElement.style.setProperty('--accent', '#c03b3b')
    const panel = panelOv.querySelector<HTMLElement>('.panel')
    if (panel) panel.scrollTop = 0
    const pool = getQuestionsForBiome(biome, ng)
    const flow = new AssassinGateFlow({ content: panelContent, close: closePanel }, biome, ng, pool, firstEncounter)
    flow.start()
  }





  function closeTop(): void {
    if (codex.isOpen()) { codex.close(); return }
    if (!panelOv.classList.contains('hidden')) { closePanel(); return }
    if (!menuOv.classList.contains('hidden')) {
      menuOv.classList.add('hidden'); setGamePaused(false); return
    }
    if (!loadOv.classList.contains('hidden')) {
      loadOv.classList.add('hidden'); loadTarget = null; setGamePaused(false)
    }
  }

  function showMenu(): void {
    buildMenu()
    menuOv.classList.remove('hidden')
    setGamePaused(true)
  }

  function toggleMenu(): void {
    if (menuOv.classList.contains('hidden')) showMenu()
    else { menuOv.classList.add('hidden'); setGamePaused(false) }
  }

  function openPanel(id: SectionId): void {
    endFlow()
    codex.close()
    menuOv.classList.add('hidden')
    loadOv.classList.add('hidden')
    enterBtn.classList.remove('show')
    panelOv.classList.remove('hidden')
    setGamePaused(true)

    const panel = panelOv.querySelector<HTMLElement>('.panel')
    if (panel) panel.scrollTop = 0
    document.documentElement.style.setProperty('--accent', sections[id].accent)

    if (id === 'about') {
      activeBiome = null
      renderTavern(panelContent, () => {
        refreshHud(); buildMenu()
        renderTavern(panelContent, () => closePanel())
      })
      return
    }

    const status = progression.statusOf(id)
    if (status === 'locked') { activeBiome = null; renderLocked(panelContent, id); return }

    activeBiome = id
    activeFlow = new ChallengeFlow({ content: panelContent, close: closePanel }, id)
    activeFlow.start()
  }

  function openHelp(): void {
    endFlow()
    menuOv.classList.add('hidden')
    loadOv.classList.add('hidden')
    enterBtn.classList.remove('show')
    panelOv.classList.remove('hidden')
    setGamePaused(true)
    renderHelp(panelContent)
  }

  function openLoading(id: SectionId): void {
    if (activePanel) return
    const section = sections[id]
    loadTarget = id
    document.documentElement.style.setProperty('--accent', section.accent)
    loadNum.textContent = `// ${section.num}`
    loadNum.style.color = section.accent
    loadName.textContent = section.place
    loadFlavor.textContent = section.flavor[0]
    loadFill.style.width = '0%'
    loadFill.style.background = `linear-gradient(90deg, ${section.accent}, #fff2d8)`
    loadOv.classList.remove('hidden')
    enterBtn.classList.remove('show')
    setGamePaused(true)

    const start = performance.now()
    const duration = 950
    let swapped = false

    const step = (now: number) => {
      if (!loadTarget) return
      const progress = Math.min(1, (now - start) / duration)
      loadFill.style.width = `${(progress * 100).toFixed(1)}%`
      if (!swapped && progress > 0.5) {
        loadFlavor.textContent = section.flavor[1]; swapped = true
      }
      if (progress < 1) loadFrame = requestAnimationFrame(step)
      else finishLoading()
    }

    loadFrame = requestAnimationFrame(step)
  }

  function finishLoading(): void {
    const id = loadTarget
    if (!id) return
    loadTarget = null
    if (loadFrame) cancelAnimationFrame(loadFrame)
    loadOv.classList.add('hidden')
    openPanel(id)
  }

  function startGame(): void {
    introOv.classList.add('hidden')
    setGamePaused(false)
  }

  function focusAndOpen(id: SectionId): void {
    menuOv.classList.add('hidden')
    setGamePaused(false)
    window.dispatchEvent(new CustomEvent('portfolio:focus-district', { detail: { id } }))
    window.setTimeout(() => openLoading(id), 220)
  }

  function buildMenu(): void {
    menuRows.innerHTML = ''
    for (const id of sectionOrder) {
      const section = sections[id]
      const status = progression.statusOf(id)
      const btn = document.createElement('button')
      btn.className = `m-row ${status}`
      btn.type = 'button'
      const statusTag =
        status === 'cleared' ? '<span class="m-state cleared">✓</span>' : status === 'locked' ? '<span class="m-state">🔒</span>' : ''
      btn.innerHTML =
        `<span class="m-num${section.accent === '#54c8ff' ? ' blue' : ''}">${section.num}</span>` +
        `<span class="m-name">${section.label.charAt(0)}${section.label.slice(1).toLowerCase()}</span>` +
        `<span class="m-sub">${section.place}</span>${statusTag}`
      btn.addEventListener('click', () => focusAndOpen(id))
      menuRows.appendChild(btn)
    }
  }

  function refreshHud(): void {
    const stats = progression.stats()
    emberHud.innerHTML = `🔥 <b>${stats.embersBanked}</b><span class="hud-cleared">${stats.cleared.length}/5 ✓</span>`
    const restored = BIOME_IDS.filter((id) => stats.cleared.includes(id)).length
    const next = BIOME_IDS.find((id) => progression.statusOf(id) === 'unlocked' && !stats.cleared.includes(id))

    const label = document.createElement('span')
    label.textContent = 'Sentinel Core'
    const value = document.createElement('b')
    value.textContent = `${restored}/${BIOME_IDS.length} restored`
    const note = document.createElement('em')
    note.textContent = next
      ? `Next: ${sections[next].place}`
      : progression.hasNgAscensionOffer()
        ? `Ascension available at ${sections.about.place}`
        : 'All current trials restored'

    objectiveHud.replaceChildren(label, value, note)
  }

  buildMenu()
  refreshHud()

  onDoc('keydown', (event) => {
    const e = event as KeyboardEvent
    if (e.key === 'Escape') { closeTop(); return }
    if (e.key === 'Enter' && !introOv.classList.contains('hidden')) { startGame(); return }
  })

  // Codex hotkey — capture phase so it beats the cloze/typed input's
  // stopPropagation. Only fires while a biome trial panel is open and the
  // user is not typing an answer.
  const onCodexKey = (event: Event) => {
    const e = event as KeyboardEvent
    if (e.key !== 'c' && e.key !== 'C' && e.key !== '?') return
    const t = e.target as HTMLElement | null
    const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
    if (typing) return
    if (!activeBiome || panelOv.classList.contains('hidden')) return
    e.preventDefault()
    e.stopPropagation()
    codex.toggleFor(activeBiome)
  }
  window.addEventListener('keydown', onCodexKey, true)
  disposers.push(() => window.removeEventListener('keydown', onCodexKey, true))

  onWin('codex41:progress-changed', () => refreshHud())
  onWin('codex41:toggle-codex', () => {
    if (activeBiome) codex.toggleFor(activeBiome)
  })
  onWin('codex41:open-codex', (event) => {
    const detail = (event as CustomEvent<{ biome: SectionId }>).detail
    if (!detail || !isBiome(detail.biome)) return
    codex.openFor(detail.biome)
  })

  onWin('portfolio:near-section', (event) => {
    const detail = (event as CustomEvent<NearSectionDetail>).detail
    if (!detail || activePanel || !loadOv.classList.contains('hidden') || !menuOv.classList.contains('hidden')) {
      currentNear = null
      enterBtn.classList.remove('show')
      return
    }
    currentNear = detail.id
    const status = progression.statusOf(detail.id)
    document.documentElement.style.setProperty('--accent', status === 'locked' ? '#6b6f7a' : detail.section.accent)
    enterTxt.textContent = status === 'locked' ? `LOCKED — ${detail.section.place}` : `ENTER ${detail.section.place}`
    enterBtn.classList.add('show')
  })

  onWin('portfolio:request-open', (event) => {
    const detail = (event as CustomEvent<OpenSectionDetail>).detail
    openLoading(detail.id)
  })

  onWin('portfolio:assassin-gate', (event) => {
    const detail = (event as CustomEvent<{ biome: SectionId; ngLevel: NgLevel; firstEncounter?: boolean }>).detail
    if (!detail || !isBiome(detail.biome)) return
    if (activePanel) return
    openAssassinGate(detail.biome, detail.ngLevel, detail.firstEncounter === true)
  })



  onWin('portfolio:toggle-menu', toggleMenu as EventListener)
  onWin('portfolio:escape', closeTop as EventListener)

  onEl(enterBtn, 'click', () => { if (currentNear) openLoading(currentNear) })
  onEl(loadOv, 'click', finishLoading as EventListener)
  onEl(menuOv, 'click', (event) => {
    if (event.target === menuOv) { menuOv.classList.add('hidden'); setGamePaused(false) }
  })
  onEl(panelOv, 'click', (event) => { if (event.target === panelOv) closePanel() })

  onEl($('btnMenu'), 'click', toggleMenu as EventListener)
  onEl($('btnClassic'), 'click', openHelp as EventListener)
  onEl($('menuClassic'), 'click', openHelp as EventListener)
  onEl($('menuClose'), 'click', () => { menuOv.classList.add('hidden'); setGamePaused(false) })
  onEl($('panelClose'), 'click', closePanel as EventListener)
  onEl($('introEnter'), 'click', startGame as EventListener)
  onEl($('introClassic'), 'click', () => { startGame(); openHelp() })

  onWin('resize', () => {
    const canvas = document.querySelector<HTMLCanvasElement>('#game-container canvas')
    if (canvas) { canvas.style.width = '100%'; canvas.style.height = '100%' }
  })

  // Mobile: react to virtual keyboard / address bar changes.
  if (window.visualViewport) {
    const vv = window.visualViewport
    const onVvResize = () => {
      try { game.scale.refresh() } catch { /* Phaser scale can already be torn down during route changes. */ }
    }
    vv.addEventListener('resize', onVvResize)
    disposers.push(() => vv.removeEventListener('resize', onVvResize))
  }



  return () => {
    for (const d of disposers) { try { d() } catch { /* Teardown should continue even if one listener is already gone. */ } }
    if (loadFrame) cancelAnimationFrame(loadFrame)
    try { game.destroy(true, false) } catch { /* Phaser may already have destroyed itself during navigation. */ }
  }
}
