// Codex41 — HubScene v0.2: themed biomes with living keepers.
// The scene renders world + progression state; it never decides game rules.
// Art direction: the wider, gold-warm overview of the original Fable version,
// with each keeper's zone drawn after their Dark Atelier reference sheet.

import * as Phaser from 'phaser'
import {
  abandonedHouse, alchemistCabin, archiveArches, archiveCandles, assassinSpot, bookPiles, bottleShelf,
  cauldron, crystals, dryBushes, lectern, mages, obelisks, pathSegments, plaza, pyramid, sentinelCore,
  skullPiles, tavern, templeAltar, templeBraziers, templePillars, torches, trees, worldSize, zones,
  type Biome, type PathSegment, type PillarConfig, type Vec2
} from '../data/world'
import { sections, type SectionId } from '../data/sections'
import { isBiome, type BiomeId } from '../data/biomes'
import { progression } from '../state/progression'


const HALF_W = 32
const HALF_H = 16
const OFFSET_X = 1600
const OFFSET_Y = 150
const PLAYER_SPEED = 5.4
const NEAR_DISTANCE = 2.6
const WORLD_DEPTH_BASE = 1000

type Particle = {
  wx: number
  wy: number
  z: number
  dx: number
  dz: number
  life: number
  color: number
  size: number
  smoke?: boolean
}

type BlockedCircle = { x: number; y: number; r: number }
type BlockedRect = { x: number; y: number; w: number; h: number }

export class HubScene extends Phaser.Scene {
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys
  private keys?: Record<'w' | 'a' | 's' | 'd' | 'e' | 'm', Phaser.Input.Keyboard.Key>
  private ground!: Phaser.GameObjects.Graphics
  private props!: Phaser.GameObjects.Graphics
  private lightG!: Phaser.GameObjects.Graphics
  private fogG!: Phaser.GameObjects.Graphics
  private particlesG!: Phaser.GameObjects.Graphics
  private magesG: Partial<Record<SectionId | 'assassin' | 'innkeeper', Phaser.GameObjects.Graphics>> = {}
  private player!: Phaser.GameObjects.Container
  private playerG!: Phaser.GameObjects.Graphics
  private labels: Phaser.GameObjects.Text[] = []
  private particles: Particle[] = []
  private playerWorld: Vec2 = { x: 25, y: 27.2 }
  private pointerTarget: Vec2 | undefined
  private nearest: SectionId | undefined
  private opened = false
  private timeSeconds = 0
  private nextBolt = 3
  private boltAt = -10
  private boltSeed = 0
  private ravenStart = -100
  private ravenFrom: Vec2 = { x: 0, y: 0 }
  private ravenTo: Vec2 = { x: 0, y: 0 }
  private nextRaven = 8

  private blockedCircles: BlockedCircle[] = []
  private blockedRects: BlockedRect[] = []

  // Assassin Gate encounter state.
  private gateG?: Phaser.GameObjects.Graphics
  private gateBiome: BiomeId | null = null
  private gateAt: Vec2 = { x: 0, y: 0 }
  private gateStartedAt = 0
  private gateClosing = false
  private gateEndedAt = -100
  private homeTurfPrimed = true



  constructor() {
    super('HubScene')
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x07080c)
    this.cameras.main.setZoom(this.pickZoom())
    this.cameras.main.setRoundPixels(true)

    this.scale.on('resize', () => {
      this.cameras.main.setZoom(this.pickZoom())
      this.syncPlayerScreen()
    })


    this.ground = this.add.graphics().setDepth(0)
    this.lightG = this.add.graphics().setDepth(500)
    this.props = this.add.graphics().setDepth(900)
    this.fogG = this.add.graphics().setDepth(80_000)
    this.particlesG = this.add.graphics().setDepth(100_000)

    this.buildBlocked()
    this.drawGround()
    this.drawLandmarks()
    this.createMages()
    this.drawLabels()
    this.createPlayer()

    this.cursors = this.input.keyboard?.createCursorKeys()
    if (this.input.keyboard) {
      this.keys = {
        w: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        a: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        s: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        d: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        e: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
        m: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.M)
      }
    }

    this.input.keyboard?.on('keydown-E', () => this.tryOpenNearest())
    this.input.keyboard?.on('keydown-SPACE', () => this.tryOpenNearest())
    this.input.keyboard?.on('keydown-M', () => window.dispatchEvent(new CustomEvent('portfolio:toggle-menu')))
    this.input.keyboard?.on('keydown-ESC', () => window.dispatchEvent(new CustomEvent('portfolio:escape')))

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.opened) return
      this.pointerTarget = this.screenToWorld(pointer.worldX, pointer.worldY)
    })
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown || this.opened) return
      this.pointerTarget = this.screenToWorld(pointer.worldX, pointer.worldY)
    })
    this.input.on('pointerup', () => {
      this.pointerTarget = undefined
    })

    window.addEventListener('portfolio:game-paused', this.handleGamePaused)
    window.addEventListener('portfolio:focus-district', this.handleFocusDistrict as EventListener)
    window.addEventListener('portfolio:assassin-gate-done', this.handleGateDone)

    // Dedicated graphics layer for the Codex Gatekeeper cinematic.
    this.gateG = this.add.graphics().setDepth(120_000)

    const p = this.iso(this.playerWorld.x, this.playerWorld.y)
    this.cameras.main.centerOn(p.x, p.y)
  }

  update(_: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)
    this.timeSeconds += dt
    this.updatePlayer(dt)
    this.updateNearState()
    this.updateLabels()
    this.drawDynamicLayers(this.timeSeconds, dt)
    this.drawMages(this.timeSeconds)
    this.drawGateAssassin(this.timeSeconds)
  }

  destroy(): void {
    window.removeEventListener('portfolio:game-paused', this.handleGamePaused)
    window.removeEventListener('portfolio:focus-district', this.handleFocusDistrict as EventListener)
    window.removeEventListener('portfolio:assassin-gate-done', this.handleGateDone)
  }

  private handleGamePaused = (event: Event): void => {
    const detail = (event as CustomEvent<{ open: boolean }>).detail
    this.opened = detail.open
  }

  private handleGateDone = (): void => {
    // Fade-out: keep gateBiome set for ~400ms so drawGateAssassin can animate
    // the outward V-shadow, then clear.
    if (!this.gateBiome) return
    this.gateClosing = true
    this.gateStartedAt = this.timeSeconds
    window.setTimeout(() => {
      this.gateBiome = null
      this.gateClosing = false
      this.gateG?.clear()
      this.gateEndedAt = this.timeSeconds
    }, 450)
  }




  private handleFocusDistrict = (event: CustomEvent<{ id: SectionId }>): void => {
    const hotspot = this.hotspotFor(event.detail.id)
    this.playerWorld.x = hotspot.x
    this.playerWorld.y = hotspot.y + 1.4
    this.syncPlayerScreen()
    this.cameras.main.pan(this.player.x, this.player.y, 350, 'Sine.easeInOut')
  }

  private pickZoom(): number {
    // v0.2 of the game deliberately returns to the wider Fable-style overview.
    const minSide = Math.min(window.innerWidth, window.innerHeight)
    if (minSide < 520) return 0.78
    if (minSide < 760) return 0.92
    if (window.innerWidth > 1500) return 1.2
    if (window.innerWidth > 1180) return 1.1
    return 1.0
  }

  // ── movement ────────────────────────────────────────────────────────────
  private updatePlayer(dt: number): void {
    if (this.opened) return
    const vector = this.getMovementVector()
    const moving = Math.hypot(vector.x, vector.y) > 0.001

    if (moving) {
      const nx = this.playerWorld.x + vector.x * PLAYER_SPEED * dt
      const ny = this.playerWorld.y + vector.y * PLAYER_SPEED * dt
      if (!this.solid(nx, this.playerWorld.y)) this.playerWorld.x = nx
      if (!this.solid(this.playerWorld.x, ny)) this.playerWorld.y = ny

      if (Math.abs(vector.x) > 0.05) this.player.setData('face', vector.x > 0 ? 1 : -1)
      this.player.setData('walkPhase', (this.player.getData('walkPhase') ?? 0) + dt * 12)
      this.pointerTarget =
        this.pointerTarget &&
        Phaser.Math.Distance.Between(this.pointerTarget.x, this.pointerTarget.y, this.playerWorld.x, this.playerWorld.y) > 0.28
          ? this.pointerTarget
          : undefined
    }
    this.syncPlayerScreen(moving)
  }

  private getMovementVector(): Vec2 {
    let ix = 0
    let iy = 0
    if (this.keys?.a?.isDown || this.cursors?.left?.isDown) ix -= 1
    if (this.keys?.d?.isDown || this.cursors?.right?.isDown) ix += 1
    if (this.keys?.w?.isDown || this.cursors?.up?.isDown) iy -= 1
    if (this.keys?.s?.isDown || this.cursors?.down?.isDown) iy += 1
    if (ix !== 0 || iy !== 0) {
      return this.normalized({ x: ix / HALF_W + iy / HALF_H, y: iy / HALF_H - ix / HALF_W })
    }
    if (this.pointerTarget) {
      const dx = this.pointerTarget.x - this.playerWorld.x
      const dy = this.pointerTarget.y - this.playerWorld.y
      if (Math.hypot(dx, dy) > 0.28) return this.normalized({ x: dx, y: dy })
    }
    return { x: 0, y: 0 }
  }

  private normalized(v: Vec2): Vec2 {
    const len = Math.hypot(v.x, v.y)
    return len > 0.0001 ? { x: v.x / len, y: v.y / len } : { x: 0, y: 0 }
  }

  private syncPlayerScreen(moving = false): void {
    const p = this.iso(this.playerWorld.x, this.playerWorld.y)
    const phase = this.player.getData('walkPhase') ?? 0
    this.player.setPosition(p.x, p.y)
    this.player.setDepth(WORLD_DEPTH_BASE + p.y + 38)
    this.playerG.y = moving ? Math.round(Math.sin(phase) * 1.5) : 0
    this.drawPlayerSprite()
    this.cameras.main.centerOn(p.x, p.y - 14)
  }

  // ── hotspots & collision ────────────────────────────────────────────────
  private hotspotPoints(): Array<{ id: SectionId; p: Vec2 }> {
    return [
      { id: sentinelCore.id, p: sentinelCore.door },
      { id: tavern.id, p: tavern.door },
      { id: 'education', p: mages.education },
      { id: 'skills', p: mages.skills },
      { id: 'experience', p: mages.experience },
      { id: 'ailab', p: mages.ailab }
    ]
  }

  private updateNearState(): void {
    const nearest = this.findNearestSection()
    if (nearest !== this.nearest) {
      this.nearest = nearest
      window.dispatchEvent(
        new CustomEvent('portfolio:near-section', { detail: nearest ? { id: nearest, section: sections[nearest] } : null })
      )
    }
    this.checkAssassinGate()
  }

  /** Outer-ring detection (2.6..6 tiles) for the Codex Gatekeeper. */
  private checkAssassinGate(): void {
    if (this.opened || this.gateBiome) return
    for (const spot of this.hotspotPoints()) {
      if (!isBiome(spot.id)) continue
      if (progression.statusOf(spot.id) === 'locked') continue
      const d = Phaser.Math.Distance.Between(this.playerWorld.x, this.playerWorld.y, spot.p.x, spot.p.y)
      if (d < 2.6 || d > 6) continue
      if (!progression.assassinGateNeeded(spot.id)) continue
      const ng = progression.ngLevelFor(spot.id)
      // Mark immediately so we don't fire twice during the fade-in.
      progression.markAssassinGate(spot.id, ng)
      // Position the assassin ~3 tiles from the hotspot along the line to the player.
      const dx = this.playerWorld.x - spot.p.x
      const dy = this.playerWorld.y - spot.p.y
      const len = Math.hypot(dx, dy) || 1
      this.gateAt = { x: spot.p.x + (dx / len) * 3.0, y: spot.p.y + (dy / len) * 3.0 }
      this.gateBiome = spot.id
      this.gateClosing = false
      this.gateStartedAt = this.timeSeconds
      this.pointerTarget = undefined
      // Delay the panel so the assassin fade-in + V-blade sweep is visible first.
      const biome = spot.id
      window.setTimeout(() => {
        if (this.gateBiome !== biome || this.gateClosing) return
        window.dispatchEvent(
          new CustomEvent('portfolio:assassin-gate', { detail: { biome, ngLevel: ng, firstEncounter: true } })
        )
      }, 900)

      return
    }
    this.checkAssassinHomeTurf()
  }

  /** Darkwood is the Assassin's home turf: while roaming near his abandoned
   *  house, he'll keep re-challenging the player for any Codex sheet the
   *  player hasn't earned yet. Repeatable, with a short cooldown so the
   *  player can walk away between duels. */
  private checkAssassinHomeTurf(): void {
    const d = Phaser.Math.Distance.Between(
      this.playerWorld.x, this.playerWorld.y, assassinSpot.x, assassinSpot.y
    )
    // Re-arm once the player has stepped clear of his territory.
    if (d > 6.5) { this.homeTurfPrimed = true; return }
    if (d > 3.2 || !this.homeTurfPrimed) return
    if (this.timeSeconds - this.gateEndedAt < 4) return

    // Pick the first biome whose current NG-tier Codex is still un-earned.
    let target: BiomeId | null = null
    for (const spot of this.hotspotPoints()) {
      if (!isBiome(spot.id)) continue
      if (progression.statusOf(spot.id) === 'locked') continue
      const ng = progression.ngLevelFor(spot.id)
      if (progression.ownsSheet(spot.id, ng)) continue
      target = spot.id
      break
    }
    if (!target) return

    const ng = progression.ngLevelFor(target)
    this.homeTurfPrimed = false
    const dx = this.playerWorld.x - assassinSpot.x
    const dy = this.playerWorld.y - assassinSpot.y
    const len = Math.hypot(dx, dy) || 1
    this.gateAt = { x: assassinSpot.x + (dx / len) * 1.4, y: assassinSpot.y + (dy / len) * 1.4 }
    this.gateBiome = target
    this.gateClosing = false
    this.gateStartedAt = this.timeSeconds
    this.pointerTarget = undefined
    const biome = target
    window.setTimeout(() => {
      if (this.gateBiome !== biome || this.gateClosing) return
      window.dispatchEvent(
        new CustomEvent('portfolio:assassin-gate', { detail: { biome, ngLevel: ng, firstEncounter: false } })
      )
    }, 900)
  }


  /** Fade-in from shadow + V-shaped shadow motion toward player.
   * Fade-out mirrors the intro when this.gateClosing is true. */
  private drawGateAssassin(time: number): void {
    if (!this.gateG) return
    const g = this.gateG
    g.clear()
    if (!this.gateBiome) return

    const p = this.iso(this.gateAt.x, this.gateAt.y)
    const playerP = this.iso(this.playerWorld.x, this.playerWorld.y)
    g.setDepth(WORLD_DEPTH_BASE + p.y + 60)

    const age = Math.max(0, time - this.gateStartedAt)
    const DURATION = 0.45
    const t = Math.min(1, age / DURATION)
    const alpha = this.gateClosing ? 1 - t : t

    // V-shaped shadow blades from the assassin toward the player.
    const dx = playerP.x - p.x
    const dy = playerP.y - p.y
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    // Perpendicular (screen-space) for the V spread.
    const px = -uy
    const py = ux
    const reach = 90 * (this.gateClosing ? 1 - t * 0.6 : 0.35 + t * 0.65)
    const spread = 28 * (this.gateClosing ? 1 - t : Math.min(1, 0.4 + t))
    for (const side of [-1, 1]) {
      const tipX = p.x + ux * reach + px * spread * side
      const tipY = p.y + uy * reach + py * spread * side
      const baseAX = p.x + px * 6 * side
      const baseAY = p.y + py * 6 * side
      const baseBX = p.x - px * 4 * side
      const baseBY = p.y - py * 4 * side
      g.fillStyle(0x07080c, 0.55 * alpha)
      g.fillPoints(
        [
          new Phaser.Math.Vector2(baseAX, baseAY),
          new Phaser.Math.Vector2(tipX, tipY),
          new Phaser.Math.Vector2(baseBX, baseBY)
        ],
        true
      )
    }

    // Ground shadow puddle beneath.
    g.fillStyle(0x000000, 0.55 * alpha).fillEllipse(p.x, p.y + 4, 44, 16)

    // Assassin sprite (matches drawAssassin's ambient look, saturated red).
    const bob = Math.round(Math.sin(time * 1.8) * 1)
    const a = alpha
    // Cloak / body
    this.rect(g, p.x - 11, p.y - 17 + bob, 22, 14, 0x0c0a0e, a)
    for (let i = 0; i < 5; i++) this.rect(g, p.x - 11 + i * 5, p.y - 4 + bob, 3, 5 + (i % 2) * 3, 0x0c0a0e, a)
    // Red mantle underlay
    this.rect(g, p.x - 9, p.y - 30 + bob, 18, 14, 0x4a0f0f, a)
    this.fillPoly(g, [p.x - 15, p.y - 32 + bob, p.x - 8, p.y - 28 + bob, p.x - 13, p.y - 18 + bob], 0x18070a, a)
    this.fillPoly(g, [p.x + 8, p.y - 28 + bob, p.x + 15, p.y - 32 + bob, p.x + 13, p.y - 18 + bob], 0x18070a, a)
    this.rect(g, p.x - 11, p.y - 32 + bob, 22, 5, 0x1a0808, a)
    // Hood
    this.rect(g, p.x - 6, p.y - 44 + bob, 12, 13, 0x0e0b10, a)
    this.rect(g, p.x - 8, p.y - 46 + bob, 16, 4, 0x16121a, a)
    this.fillPoly(g, [p.x - 7, p.y - 46 + bob, p.x + 7, p.y - 46 + bob, p.x, p.y - 53 + bob], 0x201924, a)
    // Skull-glow eyes
    const eye = (0.75 + Math.sin(time * 5) * 0.25) * a
    this.rect(g, p.x - 3, p.y - 40 + bob, 2, 2, 0xff2a2a, eye)
    this.rect(g, p.x + 1, p.y - 40 + bob, 2, 2, 0xff2a2a, eye)
    // Plasma rapier (angled)
    this.rect(g, p.x + 10, p.y - 22 + bob, 2, 12, 0x2a1010, a)
    g.lineStyle(3, 0xff3355, 0.9 * a)
    g.lineBetween(p.x + 11, p.y - 10 + bob, p.x + 30, p.y - 4 + bob)
    g.lineBetween(p.x + 11, p.y - 12 + bob, p.x + 34, p.y - 22 + bob)
    g.lineStyle(1, 0xffb3c0, 0.9 * a)
    g.lineBetween(p.x + 11, p.y - 10 + bob, p.x + 30, p.y - 4 + bob)
    g.lineBetween(p.x + 11, p.y - 12 + bob, p.x + 34, p.y - 22 + bob)
    g.fillStyle(0xff3355, 0.14 * a).fillEllipse(p.x + 24, p.y - 11 + bob, 54, 20)
  }



  private tryOpenNearest(): void {
    if (!this.nearest || this.opened) return
    window.dispatchEvent(new CustomEvent('portfolio:request-open', { detail: { id: this.nearest, section: sections[this.nearest] } }))
  }

  private findNearestSection(): SectionId | undefined {
    let best: { id: SectionId; d: number } | undefined
    for (const item of this.hotspotPoints()) {
      const d = Phaser.Math.Distance.Between(this.playerWorld.x, this.playerWorld.y, item.p.x, item.p.y)
      if (!best || d < best.d) best = { id: item.id, d }
    }
    return best && best.d < NEAR_DISTANCE ? best.id : undefined
  }

  private hotspotFor(id: SectionId): Vec2 {
    const hit = this.hotspotPoints().find((h) => h.id === id)
    return hit ? hit.p : sentinelCore.door
  }

  private restoredCoreCount(): number {
    return progression.stats().cleared.filter((id): id is BiomeId => isBiome(id)).length
  }

  private buildBlocked(): void {
    this.blockedCircles = [
      { x: sentinelCore.x, y: sentinelCore.y, r: 1.45 },
      { x: pyramid.x, y: pyramid.y, r: pyramid.baseR },
      ...templePillars.map((p) => ({ x: p.x, y: p.y, r: 0.42 })),
      ...obelisks.map((o) => ({ x: o.x, y: o.y, r: 0.4 })),
      { x: cauldron.x, y: cauldron.y, r: 0.5 },
      { x: templeAltar.x, y: templeAltar.y, r: 0.7 }
    ]
    this.blockedRects = [
      { x: tavern.x - 0.3, y: tavern.y - 0.3, w: tavern.w + 0.6, h: tavern.h + 0.6 },
      { x: abandonedHouse.x - 0.3, y: abandonedHouse.y - 0.3, w: abandonedHouse.w + 0.6, h: abandonedHouse.h + 0.6 },
      { x: alchemistCabin.x - 0.3, y: alchemistCabin.y - 0.3, w: alchemistCabin.w + 0.6, h: alchemistCabin.h + 0.6 }
    ]
  }

  private solid(x: number, y: number): boolean {
    if (x < 2 || y < 2 || x > worldSize.w - 2 || y > worldSize.h - 2) return true
    for (const c of this.blockedCircles) {
      if (Phaser.Math.Distance.Between(x, y, c.x, c.y) < c.r) return true
    }
    return this.blockedRects.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h)
  }

  // ── projection ──────────────────────────────────────────────────────────
  private iso(x: number, y: number): Vec2 {
    return { x: (x - y) * HALF_W + OFFSET_X, y: (x + y) * HALF_H + OFFSET_Y }
  }

  private screenToWorld(px: number, py: number): Vec2 {
    const sx = px - OFFSET_X
    const sy = py - OFFSET_Y
    return { x: (sx / HALF_W + sy / HALF_H) / 2, y: (sy / HALF_H - sx / HALF_W) / 2 }
  }

  // ── ground / biomes ─────────────────────────────────────────────────────
  private biomeAt(x: number, y: number): Biome {
    const cx = x + 0.5
    const cy = y + 0.5
    if (Phaser.Math.Distance.Between(cx, cy, plaza.x, plaza.y) < plaza.r) return 'plaza'
    for (const path of pathSegments) {
      if (this.distanceToSegment(cx, cy, path) < 1.05) return 'path'
    }
    for (const z of zones) {
      if (Phaser.Math.Distance.Between(cx, cy, z.cx, z.cy) < z.r) return z.biome
    }
    return 'grass'
  }

  private drawGround(): void {
    this.ground.clear()
    for (let x = 0; x < worldSize.w; x++) {
      for (let y = 0; y < worldSize.h; y++) {
        const biome = this.biomeAt(x, y)
        const n = this.hash(x, y)
        const p = this.iso(x, y)
        let color = 0x0d1713
        let edge = 0x10251d

        switch (biome) {
          case 'grass':
            color = n > 0.84 ? 0x0a1612 : n > 0.46 ? 0x0f1b16 : 0x0d1713
            break
          case 'path':
            color = n > 0.55 ? 0x342b22 : 0x2c241c
            edge = 0x17110d
            break
          case 'plaza':
            color = n > 0.7 ? 0x392f25 : n > 0.38 ? 0x33291f : 0x2b231b
            edge = 0x17110d
            break
          case 'ashen':
            color = n > 0.72 ? 0x34322d : n > 0.4 ? 0x2c2a26 : 0x262420
            edge = 0x1a1916
            break
          case 'scorched':
            color = n > 0.75 ? 0x221a14 : n > 0.4 ? 0x1a1410 : 0x14100c
            edge = 0x0d0a08
            break
          case 'sand':
            color = n > 0.72 ? 0x55462e : n > 0.4 ? 0x4a3d28 : 0x3f3423
            edge = 0x2a2317
            break
          case 'darkwood':
            color = n > 0.85 ? 0x0c130e : n > 0.45 ? 0x0a100b : 0x080d09
            edge = 0x050a06
            break
          case 'hollow':
            color = n > 0.75 ? 0x152016 : n > 0.4 ? 0x121b13 : 0x0f1710
            edge = 0x0a120b
            break
        }

        this.fillDiamond(this.ground, p.x, p.y, HALF_W, HALF_H, color, edge)

        // biome garnish
        if (biome === 'path' || biome === 'plaza') {
          this.ground.lineStyle(1, 0x17110d, 0.74)
          this.ground.lineBetween(p.x, p.y, p.x + HALF_W, p.y + HALF_H)
          this.ground.lineBetween(p.x, p.y, p.x - HALF_W, p.y + HALF_H)
          if (n > 0.92) this.rect(this.ground, p.x - 4, p.y + HALF_H - 1, 8, 1, 0x4c4033, 0.65)
          if (biome === 'plaza' && Phaser.Math.Distance.Between(x, y, sentinelCore.x, sentinelCore.y) < 4.8) {
            const shine = n > 0.5 ? 0x28516a : 0x5b4528
            this.rect(this.ground, p.x - 15 + Math.floor(n * 9), p.y + HALF_H - 5, 22, 1, shine, 0.28)
            if (n > 0.82) this.rect(this.ground, p.x - 5, p.y + HALF_H - 8, 10, 1, 0x8fd8ff, 0.22)
          }
        } else if (biome === 'scorched' && n > 0.86) {
          // ember veins in the cracked stone
          this.rect(this.ground, p.x - 6 + Math.floor(n * 9), p.y + HALF_H - 3, 5, 1, 0xff5a1f, 0.55)
          this.rect(this.ground, p.x - 2 + Math.floor(n * 5), p.y + HALF_H - 2, 2, 2, 0xff8a2e, 0.4)
          this.ground.lineStyle(1, 0x6a2415, 0.45)
          this.ground.lineBetween(p.x - 13, p.y + HALF_H - 7, p.x - 3, p.y + HALF_H - 3)
          this.ground.lineBetween(p.x + 2, p.y + HALF_H - 2, p.x + 12, p.y + HALF_H - 8)
        } else if (biome === 'sand' && n > 0.62 && n < 0.72) {
          // wind ripples
          this.ground.lineStyle(1, 0x2f2718, 0.5)
          this.ground.lineBetween(p.x - HALF_W * 0.5, p.y + 4, p.x + HALF_W * 0.4, p.y + 7)
          if (n > 0.68) this.rect(this.ground, p.x - 2, p.y + HALF_H - 4, 4, 1, 0x54c8ff, 0.18)
        } else if (biome === 'darkwood' && n > 0.9) {
          // fallen red leaves
          this.rect(this.ground, p.x - 3 + Math.floor(n * 6), p.y + HALF_H - 2, 2, 1, 0x6e2a20, 0.8)
          this.ground.lineStyle(1, 0x17100c, 0.82)
          this.ground.lineBetween(p.x - 16, p.y + HALF_H - 8, p.x - 4, p.y + HALF_H - 3)
          this.ground.lineBetween(p.x + 4, p.y + HALF_H - 4, p.x + 18, p.y + HALF_H - 10)
        } else if (biome === 'ashen' && n > 0.93) {
          // bone-pale flecks
          this.rect(this.ground, p.x - 2, p.y + HALF_H - 2, 2, 1, 0x8f887a, 0.55)
          this.rect(this.ground, p.x + 7, p.y + HALF_H - 5, 5, 1, 0xcfc3a6, 0.18)
        } else if (biome === 'hollow' && n > 0.9) {
          this.rect(this.ground, p.x - 3, p.y + HALF_H - 3, 2, 1, 0x7ad66b, 0.32)
          this.rect(this.ground, p.x + 4, p.y + HALF_H - 5, 3, 1, 0xff8a2e, 0.26)
        } else if (biome === 'grass' && n > 0.955) {
          this.rect(this.ground, p.x - 1, p.y + HALF_H - 1, 2, 1, 0x24452f, 1)
        }
      }
    }
  }

  // ── landmarks (static, depth-sorted) ────────────────────────────────────
  private landmarkG(x: number, y: number, bias = 0): Phaser.GameObjects.Graphics {
    return this.add.graphics().setDepth(WORLD_DEPTH_BASE + this.iso(x, y).y + bias)
  }

  private drawLandmarks(): void {
    this.drawSentinelCore()
    this.drawTavern()
    this.drawArchive()
    this.drawTemple()
    this.drawPyramid()
    this.drawHollow()
    this.drawDarkwoodHouse()
  }

  private drawSentinelCore(): void {
    const g = this.landmarkG(sentinelCore.x, sentinelCore.y, 10)
    const s = this.iso(sentinelCore.x, sentinelCore.y)
    g.fillStyle(0x07080c, 0.42).fillEllipse(s.x, s.y + 4, 150, 72)
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 6
      const px = s.x + Math.cos(a) * 74
      const py = s.y + Math.sin(a) * 34 - 5
      const h = 58 + (i % 2) * 18
      g.fillStyle(0x000000, 0.3).fillEllipse(px, py + 3, 26, 10)
      this.fillPoly(g, [px - 7, py, px + 7, py, px + 5, py - h, px, py - h - 16, px - 5, py - h], 0x0a0d12)
      this.fillPoly(g, [px + 1, py - 4, px + 7, py, px + 5, py - h, px + 1, py - h - 11], 0x161c22, 0.9)
      this.rect(g, px - 2, py - h + 18, 4, 8, 0xe2b45e, 0.55)
      this.rect(g, px - 1, py - h + 31, 2, 12, 0x54c8ff, 0.32)
    }
    g.fillStyle(0x15110d, 1).fillEllipse(s.x, s.y + 2, 106, 52)
    g.fillStyle(0x2b241d, 1).fillEllipse(s.x, s.y - 4, 92, 42)
    g.fillStyle(0x3d3329, 1).fillEllipse(s.x, s.y - 15, 68, 30)
    g.lineStyle(2, 0x4f4336, 0.92).strokeEllipse(s.x, s.y - 15, 68, 30)
    g.lineStyle(2, 0x54c8ff, 0.32).strokeEllipse(s.x, s.y - 2, 122, 58)
    g.lineStyle(1, 0xa8e4ff, 0.18).strokeEllipse(s.x, s.y - 2, 150, 72)
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2
      const px = s.x + Math.cos(a) * 42
      const py = s.y + Math.sin(a) * 20 - 14
      this.rect(g, px - 3, py - 24, 6, 24, 0x2a2118, 1)
      this.rect(g, px - 4, py - 27, 8, 4, 0xe2b45e, 0.9)
      this.rect(g, px - 2, py - 21, 4, 12, 0x54c8ff, 0.35)
    }
    this.rect(g, s.x - 19, s.y - 104, 38, 90, 0x54c8ff, 0.22)
    this.rect(g, s.x - 12, s.y - 98, 24, 80, 0xa8e4ff, 0.55)
    this.rect(g, s.x - 21, s.y - 108, 42, 7, 0x3a3128, 1)
    this.rect(g, s.x - 16, s.y - 118, 32, 9, 0x4a3f32, 1)
    g.lineStyle(2, 0xe2b45e, 1).strokeEllipse(s.x, s.y - 104, 38, 12).strokeEllipse(s.x, s.y - 17, 40, 14)
    g.lineStyle(1, 0x8fd8ff, 0.45).lineBetween(s.x - 18, s.y - 101, s.x - 18, s.y - 20)
    g.lineStyle(1, 0x8fd8ff, 0.45).lineBetween(s.x + 18, s.y - 101, s.x + 18, s.y - 20)
    for (let i = 0; i < 5; i++) {
      const y = s.y - 91 + i * 16
      this.rect(g, s.x - 11, y, 22, 1, 0xe3f6ff, 0.18)
    }
    g.fillStyle(0xe3f6ff, 0.88).fillCircle(s.x, s.y - 134, 11)
    g.fillStyle(0x8fd8ff, 0.18).fillCircle(s.x, s.y - 134, 34)
    g.lineStyle(1, 0x54c8ff, 0.34).strokeEllipse(s.x, s.y - 134, 58, 18)
    g.lineStyle(1, 0xe2b45e, 0.25).strokeEllipse(s.x, s.y - 134, 80, 26)
  }

  private drawTavern(): void {
    const t = tavern
    const g = this.landmarkG(t.x + t.w, t.y + t.h)
    const c = this.iso(t.x + t.w / 2, t.y + t.h / 2)
    const wallH = 58

    // footprint shadow
    g.fillStyle(0x000000, 0.35).fillEllipse(c.x, c.y + 14, 190, 70)
    // stone base + timber upper (front-left and front-right faces)
    const a = this.iso(t.x, t.y + t.h)
    const b = this.iso(t.x + t.w, t.y + t.h)
    const d = this.iso(t.x + t.w, t.y)
    this.fillPoly(g, [a.x, a.y, b.x, b.y, b.x, b.y - wallH, a.x, a.y - wallH], 0x3a2f24)
    this.fillPoly(g, [b.x, b.y, d.x, d.y, d.x, d.y - wallH, b.x, b.y - wallH], 0x2c231a)
    // timber beams
    g.lineStyle(3, 0x1d1610, 0.9)
    g.lineBetween(a.x, a.y - wallH * 0.55, b.x, b.y - wallH * 0.55)
    g.lineBetween(b.x, b.y - wallH * 0.55, d.x, d.y - wallH * 0.55)
    g.lineBetween((a.x + b.x) / 2, a.y - 2, (a.x + b.x) / 2, a.y - wallH)
    // roof (two warm slabs meeting at a ridge)
    const topL = this.iso(t.x, t.y)
    const ridgeA = { x: (a.x + topL.x) / 2, y: (a.y + topL.y) / 2 - wallH - 26 }
    const ridgeB = { x: (b.x + d.x) / 2, y: (b.y + d.y) / 2 - wallH - 26 }
    this.fillPoly(g, [a.x, a.y - wallH, b.x, b.y - wallH, ridgeB.x, ridgeB.y, ridgeA.x, ridgeA.y], 0x4a3016)
    this.fillPoly(g, [b.x, b.y - wallH, d.x, d.y - wallH, ridgeB.x, ridgeB.y], 0x33200e)
    g.lineStyle(2, 0xe2b45e, 0.35).lineBetween(ridgeA.x, ridgeA.y, ridgeB.x, ridgeB.y)
    // chimney
    this.rect(g, ridgeB.x - 5, ridgeB.y - 18, 10, 20, 0x2a2118, 1)
    // warm windows on the front-left face
    const w1 = this.lerpPoint({ x: a.x, y: a.y }, { x: b.x, y: b.y }, 0.3)
    const w2 = this.lerpPoint({ x: a.x, y: a.y }, { x: b.x, y: b.y }, 0.72)
    for (const w of [w1, w2]) {
      this.rect(g, w.x - 5, w.y - wallH * 0.72, 10, 12, 0xffb35c, 0.95)
      this.rect(g, w.x - 5, w.y - wallH * 0.72 + 5, 10, 1, 0x33200e, 1)
    }
    // door on front-right face + mug sign
    const doorP = this.lerpPoint({ x: b.x, y: b.y }, { x: d.x, y: d.y }, 0.42)
    this.rect(g, doorP.x - 7, doorP.y - 26, 14, 26, 0x17100a, 1)
    this.rect(g, doorP.x - 7, doorP.y - 28, 14, 3, 0xe2b45e, 0.7)
    // hanging sign: mug
    this.rect(g, doorP.x + 14, doorP.y - 44, 2, 16, 0x2b211a, 1)
    this.rect(g, doorP.x + 8, doorP.y - 46, 14, 3, 0x2b211a, 1)
    this.rect(g, doorP.x + 10, doorP.y - 42, 9, 9, 0xc9a85e, 1)
    this.rect(g, doorP.x + 19, doorP.y - 40, 3, 5, 0xc9a85e, 1)
  }

  private drawArchive(): void {
    const g = this.landmarkG(lectern.x, lectern.y + 2)
    // broken arches
    for (const arch of archiveArches) {
      const p = this.iso(arch.x, arch.y)
      g.fillStyle(0x000000, 0.28).fillEllipse(p.x, p.y, 56, 18)
      this.rect(g, p.x - 22, p.y - 58, 9, 58, 0x3a362e, 1)
      this.rect(g, p.x + 13, p.y - 46, 9, 46, 0x332f28, 1)
      this.rect(g, p.x - 24, p.y - 62, 13, 5, 0x4a453a, 1)
      // partial lintel — the arch is broken
      this.rect(g, p.x - 15, p.y - 64, 16, 6, 0x443f34, 1)
      this.rect(g, p.x - 22, p.y - 30, 9, 2, 0x8f887a, 0.4)
      this.rect(g, p.x + 13, p.y - 22, 9, 2, 0x8f887a, 0.35)
    }
    // lectern with open tome
    const l = this.iso(lectern.x, lectern.y)
    this.rect(g, l.x - 3, l.y - 22, 6, 22, 0x2e2a22, 1)
    this.rect(g, l.x - 12, l.y - 28, 24, 8, 0x3a352b, 1)
    this.fillPoly(g, [l.x - 11, l.y - 28, l.x, l.y - 33, l.x, l.y - 27, l.x - 11, l.y - 22], 0xd8cdb2)
    this.fillPoly(g, [l.x + 11, l.y - 28, l.x, l.y - 33, l.x, l.y - 27, l.x + 11, l.y - 22], 0xcfc3a6)
    // book piles
    for (const pile of bookPiles) {
      const p = this.iso(pile.x, pile.y)
      this.rect(g, p.x - 10, p.y - 6, 20, 5, 0x4a3320, 1)
      this.rect(g, p.x - 8, p.y - 11, 17, 5, 0x33251a, 1)
      this.rect(g, p.x - 9, p.y - 15, 14, 4, 0x5a4326, 1)
    }
  }

  private drawTemple(): void {
    // pillars: individually depth-sorted so the player weaves between them
    for (const pillar of templePillars) this.drawPillar(pillar)
    // altar base (fire is animated in the dynamic layer)
    const g = this.landmarkG(templeAltar.x, templeAltar.y, 4)
    const a = this.iso(templeAltar.x, templeAltar.y)
    g.fillStyle(0x000000, 0.35).fillEllipse(a.x, a.y + 2, 90, 34)
    g.lineStyle(2, 0x7a2b16, 0.42).strokeEllipse(a.x, a.y - 4, 116, 46)
    g.lineStyle(1, 0xc9a24a, 0.3).strokeEllipse(a.x, a.y - 6, 92, 34)
    for (let i = 0; i < 10; i++) {
      const r = i / 10
      const px = a.x - 54 + r * 108
      const py = a.y - 5 + Math.sin(i * 1.7) * 18
      this.rect(g, px - 2, py - 2, 4, 4, i % 2 ? 0xc9a24a : 0xff5a1f, 0.35)
    }
    g.fillStyle(0x241c15, 1).fillEllipse(a.x, a.y - 2, 74, 28)
    g.fillStyle(0x332820, 1).fillEllipse(a.x, a.y - 8, 58, 22)
    g.lineStyle(2, 0xe2b45e, 0.5).strokeEllipse(a.x, a.y - 8, 58, 22)
    this.rect(g, a.x - 22, a.y - 6, 44, 3, 0x1a100a, 0.72)
    this.rect(g, a.x - 17, a.y - 13, 34, 2, 0xc9a24a, 0.38)
    this.rect(g, a.x - 12, a.y - 22, 24, 12, 0x2b211a, 1)
    g.fillStyle(0x3a2d21, 1).fillEllipse(a.x, a.y - 22, 26, 10)
    this.rect(g, a.x - 2, a.y - 32, 4, 18, 0xc9a24a, 0.82)
    this.rect(g, a.x - 9, a.y - 32, 18, 3, 0xc9a24a, 0.75)
    // braziers (bases only; flames animate)
    for (const b of templeBraziers) {
      const p = this.iso(b.x, b.y)
      const bg = this.landmarkG(b.x, b.y)
      bg.fillStyle(0x000000, 0.3).fillEllipse(p.x, p.y, 30, 12)
      this.rect(bg, p.x - 2, p.y - 26, 4, 26, 0x2b211a, 1)
      bg.fillStyle(0x3a2d21, 1).fillEllipse(p.x, p.y - 26, 20, 8)
      bg.lineStyle(1, 0xc9a24a, 0.45).strokeEllipse(p.x, p.y - 26, 22, 9)
    }
  }

  private drawPillar(pillar: PillarConfig): void {
    const g = this.landmarkG(pillar.x, pillar.y)
    const p = this.iso(pillar.x, pillar.y)
    const h = pillar.h
    g.fillStyle(0x000000, 0.32).fillEllipse(p.x, p.y, 30, 11)
    // base
    this.rect(g, p.x - 10, p.y - 8, 20, 8, 0x2a2119, 1)
    // shaft with light/dark faces
    this.rect(g, p.x - 8, p.y - h, 9, h - 6, 0x3b3226, 1)
    this.rect(g, p.x + 1, p.y - h, 7, h - 6, 0x2a2318, 1)
    // carved rings
    for (let ry = p.y - 16; ry > p.y - h + 6; ry -= 14) {
      this.rect(g, p.x - 8, ry, 16, 2, 0x1d1710, 0.8)
      this.rect(g, p.x - 5, ry - 5, 2, 3, 0xc9a24a, 0.26)
      this.rect(g, p.x + 4, ry - 8, 2, 4, 0x7a2b16, 0.35)
    }
    if (pillar.broken) {
      // jagged broken top
      this.fillPoly(g, [p.x - 8, p.y - h, p.x - 3, p.y - h - 7, p.x + 2, p.y - h - 2, p.x + 6, p.y - h - 9, p.x + 8, p.y - h], 0x342b1f)
    } else {
      // intact capital with gold trim
      this.rect(g, p.x - 11, p.y - h - 6, 22, 6, 0x443729, 1)
      this.rect(g, p.x - 11, p.y - h - 8, 22, 2, 0xc9a24a, 0.8)
    }
    // ember stains at the foot
    this.rect(g, p.x - 5, p.y - 3, 3, 2, 0xff5a1f, 0.4)
  }

  private drawPyramid(): void {
    const g = this.landmarkG(pyramid.x, pyramid.y, 6)
    const p = this.iso(pyramid.x, pyramid.y)
    const height = 165
    const baseW = 170
    // shadow
    g.fillStyle(0x000000, 0.4).fillEllipse(p.x, p.y + 8, baseW * 1.15, 66)
    g.fillStyle(0x05070a, 0.26).fillEllipse(p.x, p.y - 54, baseW * 1.4, 150)
    // two visible faces: lit (left) and shadow (right)
    this.fillPoly(g, [p.x - baseW / 2, p.y, p.x, p.y - height, p.x, p.y + 26], 0x5a4a30)
    this.fillPoly(g, [p.x + baseW / 2, p.y, p.x, p.y - height, p.x, p.y + 26], 0x3d3220)
    // stone courses on both faces
    for (let i = 1; i < 8; i++) {
      const t = i / 8
      const yv = p.y + 26 - (26 + height) * t
      const wv = (baseW / 2) * (1 - t)
      g.lineStyle(1, 0x2a2214, 0.5)
      g.lineBetween(p.x - wv, yv + wv * 0.28, p.x, yv)
      g.lineBetween(p.x, yv, p.x + wv, yv + wv * 0.28)
    }
    // faint lightning-charged seams in the stone.
    g.lineStyle(1, 0x54c8ff, 0.32)
    g.lineBetween(p.x - 18, p.y - 132, p.x - 9, p.y - 112)
    g.lineBetween(p.x - 9, p.y - 112, p.x - 20, p.y - 91)
    g.lineBetween(p.x + 16, p.y - 117, p.x + 5, p.y - 95)
    g.lineBetween(p.x + 5, p.y - 95, p.x + 15, p.y - 72)
    this.rect(g, p.x - 2, p.y - 120, 4, 4, 0x8fd8ff, 0.28)
    // dark entrance
    this.fillPoly(g, [p.x - 10, p.y + 18, p.x + 10, p.y + 18, p.x + 6, p.y - 6, p.x - 6, p.y - 6], 0x0a0806)
    g.lineStyle(2, 0xe2b45e, 0.45).strokeRect(p.x - 7, p.y - 7, 14, 2)
    // storm-charged capstone
    this.fillPoly(g, [p.x - 9, p.y - height + 16, p.x + 9, p.y - height + 16, p.x, p.y - height - 2], 0x54c8ff)
    g.fillStyle(0xa8e4ff, 0.25).fillCircle(p.x, p.y - height + 6, 16)

    // obelisks
    for (const o of obelisks) {
      const q = this.iso(o.x, o.y)
      const og = this.landmarkG(o.x, o.y)
      og.fillStyle(0x000000, 0.3).fillEllipse(q.x, q.y, 26, 10)
      this.fillPoly(og, [q.x - 6, q.y, q.x + 6, q.y, q.x + 4, q.y - 44, q.x - 4, q.y - 44], 0x4a3d28)
      this.fillPoly(og, [q.x - 4, q.y - 44, q.x + 4, q.y - 44, q.x, q.y - 52], 0x5a4a30)
      // glyph dashes
      for (let i = 0; i < 4; i++) this.rect(og, q.x - 2, q.y - 12 - i * 8, 4, 2, 0x2a2214, 0.9)
      this.rect(og, q.x - 1, q.y - 50, 2, 4, 0x54c8ff, 0.6)
      og.lineStyle(1, 0x8fd8ff, 0.28).lineBetween(q.x - 6, q.y - 34, q.x + 5, q.y - 22)
      og.lineStyle(1, 0xc9a24a, 0.25).strokeEllipse(q.x, q.y - 10, 18, 8)
    }
    const statueSpots: Vec2[] = [{ x: pyramid.x - 3.8, y: pyramid.y - 1.8 }, { x: pyramid.x + 3.7, y: pyramid.y - 1.8 }]
    for (const st of statueSpots) {
      const q = this.iso(st.x, st.y)
      const sg = this.landmarkG(st.x, st.y, 2)
      sg.fillStyle(0x000000, 0.28).fillEllipse(q.x, q.y, 18, 7)
      this.rect(sg, q.x - 4, q.y - 28, 8, 28, 0x3d3220, 1)
      this.rect(sg, q.x - 5, q.y - 33, 10, 7, 0x4a3d28, 1)
      this.rect(sg, q.x - 2, q.y - 39, 4, 6, 0x2a2214, 1)
      this.rect(sg, q.x - 3, q.y - 24, 6, 2, 0xc9a24a, 0.35)
    }
    // crystal formations
    for (const c of crystals) {
      const q = this.iso(c.x, c.y)
      const cg = this.landmarkG(c.x, c.y)
      cg.fillStyle(0x000000, 0.25).fillEllipse(q.x, q.y, 26, 9)
      this.fillPoly(cg, [q.x - 8, q.y, q.x - 2, q.y, q.x - 6, q.y - 18], 0x3a8fd8)
      this.fillPoly(cg, [q.x - 2, q.y, q.x + 6, q.y, q.x + 1, q.y - 26], 0x54c8ff)
      this.fillPoly(cg, [q.x + 3, q.y, q.x + 9, q.y, q.x + 7, q.y - 14], 0x2f6faa)
      cg.fillStyle(0xa8e4ff, 0.16).fillEllipse(q.x, q.y - 10, 34, 26)
    }
  }

  private drawHollow(): void {
    const c = alchemistCabin
    const g = this.landmarkG(c.x + c.w, c.y + c.h)
    const a = this.iso(c.x, c.y + c.h)
    const b = this.iso(c.x + c.w, c.y + c.h)
    const d = this.iso(c.x + c.w, c.y)
    const wallH = 50
    const lean = 6 // the cabin leans — nothing in the Hollow stands straight

    g.fillStyle(0x000000, 0.35).fillEllipse((a.x + d.x) / 2, (a.y + d.y) / 2 + 10, 170, 62)
    this.fillPoly(g, [a.x, a.y, b.x, b.y, b.x + lean, b.y - wallH, a.x + lean, a.y - wallH], 0x241d15)
    this.fillPoly(g, [b.x, b.y, d.x, d.y, d.x + lean, d.y - wallH, b.x + lean, b.y - wallH], 0x1b150f)
    g.lineStyle(2, 0x120d09, 0.9)
    g.lineBetween(a.x + lean * 0.5, a.y - wallH * 0.5, b.x + lean * 0.5, b.y - wallH * 0.5)
    // crooked roof
    const ridgeA = { x: (a.x + this.iso(c.x, c.y).x) / 2 + lean + 4, y: (a.y + this.iso(c.x, c.y).y) / 2 - wallH - 22 }
    const ridgeB = { x: (b.x + d.x) / 2 + lean + 4, y: (b.y + d.y) / 2 - wallH - 26 }
    this.fillPoly(g, [a.x + lean, a.y - wallH, b.x + lean, b.y - wallH, ridgeB.x, ridgeB.y, ridgeA.x, ridgeA.y], 0x2e2417)
    this.fillPoly(g, [b.x + lean, b.y - wallH, d.x + lean, d.y - wallH, ridgeB.x, ridgeB.y], 0x201810)
    g.lineStyle(2, 0x3c2a18, 0.78)
    for (let i = 0; i < 4; i++) {
      const t = 0.18 + i * 0.2
      const rr = this.lerpPoint({ x: ridgeA.x, y: ridgeA.y }, { x: ridgeB.x, y: ridgeB.y }, t)
      g.lineBetween(rr.x, rr.y, rr.x - 18 + i * 5, rr.y + 34)
    }
    // chimney with a kink
    this.rect(g, ridgeB.x - 4, ridgeB.y - 14, 8, 16, 0x241c14, 1)
    this.rect(g, ridgeB.x - 2, ridgeB.y - 20, 8, 7, 0x2a2118, 1)
    // hanging lanterns and chains in the workshop eaves.
    for (let i = 0; i < 3; i++) {
      const hang = this.lerpPoint({ x: ridgeA.x, y: ridgeA.y }, { x: ridgeB.x, y: ridgeB.y }, 0.25 + i * 0.23)
      g.lineStyle(1, 0x4a3a24, 0.8).lineBetween(hang.x, hang.y + 3, hang.x + 1, hang.y + 18 + i * 3)
      this.rect(g, hang.x - 3, hang.y + 18 + i * 3, 7, 9, i === 1 ? 0x7ad66b : 0xff8a2e, 0.76)
      g.fillStyle(i === 1 ? 0x7ad66b : 0xff8a2e, 0.12).fillEllipse(hang.x, hang.y + 22 + i * 3, 30, 18)
    }
    // orange bottle-glow windows
    const w1 = this.lerpPoint({ x: a.x, y: a.y }, { x: b.x, y: b.y }, 0.34)
    const w2 = this.lerpPoint({ x: b.x, y: b.y }, { x: d.x, y: d.y }, 0.5)
    this.rect(g, w1.x - 5 + lean * 0.5, w1.y - wallH * 0.68, 10, 11, 0xff8a2e, 0.95)
    this.rect(g, w2.x - 6 + lean * 0.5, w2.y - wallH * 0.6, 12, 14, 0xe07a2e, 0.9)
    this.rect(g, w2.x - 6 + lean * 0.5, w2.y - wallH * 0.6 + 6, 12, 1, 0x120d09, 1)

    // cauldron base (bubbles animate)
    const q = this.iso(cauldron.x, cauldron.y)
    const cg = this.landmarkG(cauldron.x, cauldron.y)
    cg.fillStyle(0x000000, 0.3).fillEllipse(q.x, q.y, 34, 13)
    this.rect(cg, q.x - 12, q.y - 6, 4, 6, 0x17110c, 1)
    this.rect(cg, q.x + 8, q.y - 6, 4, 6, 0x17110c, 1)
    cg.fillStyle(0x1d1a1a, 1).fillEllipse(q.x, q.y - 12, 30, 18)
    cg.fillStyle(0x11100f, 1).fillEllipse(q.x, q.y - 18, 26, 9)
    cg.fillStyle(0xff8a2e, 0.85).fillEllipse(q.x, q.y - 18, 20, 6)

    // bottle shelf
    const s = this.iso(bottleShelf.x, bottleShelf.y)
    const sg = this.landmarkG(bottleShelf.x, bottleShelf.y)
    this.rect(sg, s.x - 18, s.y - 26, 3, 26, 0x241c14, 1)
    this.rect(sg, s.x + 15, s.y - 26, 3, 26, 0x241c14, 1)
    this.rect(sg, s.x - 18, s.y - 24, 36, 3, 0x33281c, 1)
    this.rect(sg, s.x - 18, s.y - 12, 36, 3, 0x33281c, 1)
    this.rect(sg, s.x - 18, s.y - 1, 36, 3, 0x2a2118, 1)
    const bottleColors = [0xff8a2e, 0xe07a2e, 0x7ad66b, 0xffb35c, 0x54c8ff, 0xd8642a, 0xb34a2d]
    for (let i = 0; i < 5; i++) {
      const bx = s.x - 14 + i * 7
      const by = i % 2 === 0 ? s.y - 24 : s.y - 12
      this.rect(sg, bx, by - 7, 4, 7, bottleColors[i], 0.9)
      this.rect(sg, bx + 1, by - 9, 2, 2, 0x2a2118, 1)
    }
    for (let i = 0; i < 4; i++) {
      const bx = s.x - 13 + i * 9
      this.rect(sg, bx, s.y - 8, 3, 7, bottleColors[i + 3], 0.74)
      this.rect(sg, bx + 1, s.y - 11, 1, 3, 0x2a2118, 1)
    }
    sg.fillStyle(0x7ad66b, 0.12).fillEllipse(s.x, s.y - 17, 72, 34)
  }

  private drawDarkwoodHouse(): void {
    const h = abandonedHouse
    const g = this.landmarkG(h.x + h.w, h.y + h.h)
    const a = this.iso(h.x, h.y + h.h)
    const b = this.iso(h.x + h.w, h.y + h.h)
    const d = this.iso(h.x + h.w, h.y)
    const wallH = 46

    g.fillStyle(0x000000, 0.4).fillEllipse((a.x + d.x) / 2, (a.y + d.y) / 2 + 8, 160, 58)
    // rotten timber walls
    this.fillPoly(g, [a.x, a.y, b.x, b.y, b.x, b.y - wallH, a.x, a.y - wallH + 6], 0x171009)
    this.fillPoly(g, [b.x, b.y, d.x, d.y, d.x, d.y - wallH + 8, b.x, b.y - wallH], 0x100b06)
    // plank lines
    g.lineStyle(1, 0x0a0704, 0.9)
    for (let i = 1; i < 4; i++) {
      const t = i / 4
      g.lineBetween(this.lerpPoint(a, b, 0).x, a.y - wallH * t + 4, this.lerpPoint(a, b, 1).x, b.y - wallH * t)
    }
    // collapsed roof: two slabs with a hole between them
    const ridge = { x: (b.x + d.x) / 2, y: (b.y + d.y) / 2 - wallH - 20 }
    this.fillPoly(g, [a.x, a.y - wallH + 6, this.lerpPoint(a, b, 0.55).x, this.lerpPoint(a, b, 0.55).y - wallH, ridge.x - 14, ridge.y + 6, a.x + 14, a.y - wallH - 12], 0x1d150c)
    this.fillPoly(g, [this.lerpPoint(b, d, 0.35).x, this.lerpPoint(b, d, 0.35).y - wallH + 2, d.x, d.y - wallH + 8, ridge.x + 8, ridge.y + 2], 0x120d07)
    // exposed rafters in the roof hole
    g.lineStyle(2, 0x241a10, 1)
    g.lineBetween(ridge.x - 12, ridge.y + 8, this.lerpPoint(a, b, 0.7).x, this.lerpPoint(a, b, 0.7).y - wallH + 2)
    g.lineBetween(ridge.x - 2, ridge.y + 6, this.lerpPoint(a, b, 0.85).x, this.lerpPoint(a, b, 0.85).y - wallH + 4)
    // black doorway, hanging door plank
    const doorP = this.lerpPoint(b, d, 0.5)
    this.rect(g, doorP.x - 7, doorP.y - 24, 14, 24, 0x030202, 1)
    this.fillPoly(g, [doorP.x + 3, doorP.y - 22, doorP.x + 9, doorP.y - 20, doorP.x + 8, doorP.y - 2, doorP.x + 2, doorP.y - 4], 0x1a120a)
    // hanging rags
    for (let i = 0; i < 3; i++) {
      const rx = this.lerpPoint(a, b, 0.25 + i * 0.22)
      this.fillPoly(g, [rx.x, rx.y - wallH + 4, rx.x + 5, rx.y - wallH + 4, rx.x + 3, rx.y - wallH + 18 + i * 3, rx.x + 1, rx.y - wallH + 14], 0x2a241c)
    }
    // blood-dark ritual slash and scattered rotten stakes.
    g.lineStyle(2, 0x5f1515, 0.62)
    g.lineBetween(doorP.x - 22, doorP.y - 8, doorP.x + 20, doorP.y - 18)
    g.lineBetween(doorP.x - 10, doorP.y - 20, doorP.x + 12, doorP.y - 6)
    const stakeSpots: Vec2[] = [
      { x: h.x - 0.6, y: h.y + 2.4 },
      { x: h.x + h.w + 0.8, y: h.y + 2.1 },
      { x: assassinSpot.x - 1.2, y: assassinSpot.y + 0.4 },
      { x: assassinSpot.x + 1.1, y: assassinSpot.y - 0.7 }
    ]
    for (const stake of stakeSpots) {
      const q = this.iso(stake.x, stake.y)
      const sg = this.landmarkG(stake.x, stake.y, 1)
      sg.fillStyle(0x000000, 0.24).fillEllipse(q.x, q.y, 14, 5)
      this.fillPoly(sg, [q.x - 3, q.y, q.x + 3, q.y, q.x + 2, q.y - 27, q.x, q.y - 34, q.x - 2, q.y - 27], 0x120d09)
      this.rect(sg, q.x - 1, q.y - 22, 2, 6, 0x6e2a20, 0.42)
    }
    // skull piles nearby
    for (const pile of skullPiles) {
      const p = this.iso(pile.x, pile.y)
      const pg = this.landmarkG(pile.x, pile.y)
      pg.fillStyle(0x000000, 0.25).fillEllipse(p.x, p.y, 22, 8)
      pg.fillStyle(0x8f887a, 1).fillCircle(p.x - 4, p.y - 4, 4)
      pg.fillStyle(0x7d766a, 1).fillCircle(p.x + 4, p.y - 3, 3.4)
      pg.fillStyle(0x0a0704, 1).fillCircle(p.x - 5, p.y - 5, 1.1).fillCircle(p.x - 2.6, p.y - 5, 1.1)
      this.rect(pg, p.x - 1, p.y - 1, 8, 2, 0x6e675c, 1)
    }
  }

  // ── the keepers (animated sprites) ──────────────────────────────────────
  private createMages(): void {
    const spots: Array<[SectionId | 'assassin' | 'innkeeper', Vec2, number]> = [
      ['education', mages.education, 38],
      ['skills', mages.skills, 38],
      ['experience', mages.experience, 38],
      ['ailab', mages.ailab, 38],
      ['assassin', assassinSpot, 38],
      ['innkeeper', { x: tavern.door.x + 0.7, y: tavern.door.y + 0.3 }, 38]
    ]
    for (const [key, at, bias] of spots) {
      const p = this.iso(at.x, at.y)
      this.magesG[key] = this.add.graphics({ x: p.x, y: p.y }).setDepth(WORLD_DEPTH_BASE + p.y + bias)
    }
  }

  private drawMages(time: number): void {
    this.drawArchivist(this.magesG.education!, time)
    this.drawFlameBearer(this.magesG.skills!, time)
    this.drawLightningBearer(this.magesG.experience!, time)
    this.drawAlchemist(this.magesG.ailab!, time)
    this.drawAssassin(this.magesG.assassin!, time)
    this.drawInnkeeper(this.magesG.innkeeper!, time)
  }

  private keeperAlpha(id: SectionId): number {
    return progression.statusOf(id) === 'locked' ? 0.45 : 1
  }

  /** Shared robe silhouette: shadow, skirt, torso, hood. Returns bob offset. */
  private robeBase(g: Phaser.GameObjects.Graphics, time: number, phase: number, robe: number, trim: number): number {
    const bob = Math.round(Math.sin(time * 1.6 + phase) * 1.5)
    g.fillStyle(0x000000, 0.44).fillEllipse(0, 0, 34, 12)
    // skirt (wide) → torso (narrow)
    this.rect(g, -10, -16 + bob, 20, 16, robe, 1)
    for (let i = 0; i < 5; i++) this.rect(g, -10 + i * 5, -3 + bob, 3, 4 + (i % 2) * 3, this.shade(robe, -5), 0.9)
    this.rect(g, -8, -30 + bob, 16, 15, this.shade(robe, 8), 1)
    // shoulder mantle
    this.rect(g, -11, -32 + bob, 22, 5, this.shade(robe, 14), 1)
    this.rect(g, -13, -31 + bob, 4, 4, trim, 0.6)
    this.rect(g, 9, -31 + bob, 4, 4, trim, 0.6)
    // hood
    this.rect(g, -6, -42 + bob, 12, 12, this.shade(robe, 4), 1)
    this.rect(g, -7, -44 + bob, 14, 4, this.shade(robe, 12), 1)
    // trim lines
    this.rect(g, -10, -16 + bob, 20, 2, trim, 0.85)
    this.rect(g, -8, -30 + bob, 16, 1, trim, 0.6)
    this.rect(g, -1, -29 + bob, 2, 26, trim, 0.42)
    return bob
  }

  private drawArchivist(g: Phaser.GameObjects.Graphics, time: number): void {
    g.clear()
    g.setAlpha(this.keeperAlpha('education'))
    const bob = this.robeBase(g, time, 0, 0x37312a, 0xe8c06a)
    // hood shadow-void with faint gold eyes
    this.rect(g, -4, -40 + bob, 8, 7, 0x0a0906, 1)
    this.rect(g, -2, -38 + bob, 1, 1, 0xe8c06a, 0.9)
    this.rect(g, 1, -38 + bob, 1, 1, 0xe8c06a, 0.9)
    // floating open tome in front, bobbing on its own rhythm
    const tb = Math.round(Math.sin(time * 2.3) * 2)
    this.fillPoly(g, [-16, -26 + tb, -9, -29 + tb, -9, -23 + tb, -16, -20 + tb], 0xd8cdb2)
    this.fillPoly(g, [-9, -29 + tb, -2, -26 + tb, -2, -20 + tb, -9, -23 + tb], 0xcfc3a6)
    g.lineStyle(1, 0x8f7a4a, 0.8).lineBetween(-9, -29 + tb, -9, -23 + tb)
    // candle flame beside the tome
    const flick = Math.sin(time * 11) > 0 ? 1 : 0
    this.rect(g, 12, -30 + bob, 2, 8, 0xd8cdb2, 1)
    this.rect(g, 11, -34 - flick + bob, 4, 5, 0xffd98a, 0.95)
  }

  private drawFlameBearer(g: Phaser.GameObjects.Graphics, time: number): void {
    g.clear()
    g.setAlpha(this.keeperAlpha('skills'))
    const bob = this.robeBase(g, time, 1.3, 0x1c1510, 0xc9a24a)
    this.fillPoly(g, [-15, -34 + bob, -8, -31 + bob, -15, -25 + bob], 0x6a4a22, 0.88)
    this.fillPoly(g, [8, -31 + bob, 15, -34 + bob, 15, -25 + bob], 0x6a4a22, 0.88)
    this.rect(g, -6, -29 + bob, 12, 2, 0xe2b45e, 0.75)
    // gold belt sash
    this.rect(g, -8, -22 + bob, 16, 3, 0xc9a24a, 0.9)
    // the face is FIRE (per the identity sheet)
    const flick = Math.sin(time * 12 + 1) > 0 ? 1 : 0
    const flick2 = Math.sin(time * 9 + 2) > 0.3 ? 1 : 0
    this.rect(g, -4, -41 + bob, 8, 9, 0xff5a1f, 0.95)
    this.rect(g, -3, -44 - flick + bob, 6, 6, 0xffa03d, 0.95)
    this.rect(g, -1, -47 - flick2 + bob, 3, 4, 0xffd98a, 0.95)
    g.fillStyle(0xff5a1f, 0.16).fillEllipse(0, -39 + bob, 26, 24)
    // trident staff (right hand)
    this.rect(g, 11, -46 + bob, 2, 46, 0x4a3a24, 1)
    this.rect(g, 8, -50 + bob, 8, 2, 0xc9a24a, 1)
    this.rect(g, 8, -56 + bob, 2, 7, 0xc9a24a, 1)
    this.rect(g, 11, -58 + bob, 2, 9, 0xc9a24a, 1)
    this.rect(g, 14, -56 + bob, 2, 7, 0xc9a24a, 1)
    // flame in the open left palm
    this.rect(g, -15, -26 - flick + bob, 5, 6, 0xff8a2e, 0.9)
    this.rect(g, -14, -29 - flick + bob, 3, 4, 0xffd98a, 0.9)
    g.fillStyle(0xff5a1f, 0.14).fillEllipse(-13, -25 + bob, 28, 20)
    if (Math.random() < 0.12) this.spawnParticle(mages.skills.x, mages.skills.y, 0xffb45c, { z: 44, dz: 22, size: 2 })
  }

  private drawLightningBearer(g: Phaser.GameObjects.Graphics, time: number): void {
    g.clear()
    g.setAlpha(this.keeperAlpha('experience'))
    const bob = this.robeBase(g, time, 2.6, 0x2b4a7a, 0xc9a24a)
    // spiked gold pauldrons
    this.fillPoly(g, [-13, -32 + bob, -8, -32 + bob, -12, -38 + bob], 0xc9a24a)
    this.fillPoly(g, [8, -32 + bob, 13, -32 + bob, 12, -38 + bob], 0xc9a24a)
    this.rect(g, -7, -29 + bob, 14, 1, 0x8fd8ff, 0.65)
    this.rect(g, -6, -12 + bob, 12, 1, 0x54c8ff, 0.35)
    // rope belt
    this.rect(g, -8, -21 + bob, 16, 2, 0x8a6a3a, 0.9)
    // void face
    this.rect(g, -4, -40 + bob, 8, 7, 0x060a12, 1)
    // storm staff with crackling blue trident
    this.rect(g, 11, -50 + bob, 2, 50, 0x4a3a24, 1)
    this.rect(g, 8, -54 + bob, 8, 2, 0x54c8ff, 0.9)
    this.rect(g, 8, -60 + bob, 2, 7, 0x54c8ff, 0.9)
    this.rect(g, 11, -62 + bob, 2, 9, 0x8fd8ff, 0.95)
    this.rect(g, 14, -60 + bob, 2, 7, 0x54c8ff, 0.9)
    // micro-crackle around the prongs
    if (Math.sin(time * 7) > 0.55) {
      g.lineStyle(1, 0xa8e4ff, 0.9)
      g.lineBetween(12, -62 + bob, 17, -66 + bob)
      g.lineBetween(9, -58 + bob, 5, -63 + bob)
      g.lineBetween(1, -29 + bob, 8, -20 + bob)
      g.lineBetween(-3, -17 + bob, 5, -8 + bob)
    }
    g.fillStyle(0x54c8ff, 0.12).fillEllipse(12, -56 + bob, 30, 26)
    if (Math.random() < 0.08) this.spawnParticle(mages.experience.x, mages.experience.y, 0x8fd8ff, { z: 54, dz: 18, size: 2 })
  }

  private drawAlchemist(g: Phaser.GameObjects.Graphics, time: number): void {
    g.clear()
    g.setAlpha(this.keeperAlpha('ailab'))
    const bob = this.robeBase(g, time, 3.9, 0x14110f, 0x8a5a2e)
    // bronze lamellar chest bands
    for (let i = 0; i < 3; i++) this.rect(g, -6, -29 + i * 4 + bob, 12, 2, 0x8a5a2e, 0.95)
    // two sword hilts over the shoulders
    this.rect(g, -10, -50 + bob, 2, 12, 0x5a4a34, 1)
    this.rect(g, -12, -50 + bob, 6, 2, 0x8f887a, 1)
    this.rect(g, 8, -52 + bob, 2, 14, 0x5a4a34, 1)
    this.rect(g, 6, -52 + bob, 6, 2, 0x8f887a, 1)
    // veiled void face
    this.rect(g, -4, -40 + bob, 8, 7, 0x080606, 1)
    // potion vial in hand — red glow pulsing
    const pulse = 0.7 + Math.sin(time * 3.2) * 0.25
    this.rect(g, -15, -24 + bob, 5, 6, 0xff4a3a, pulse)
    this.rect(g, -14, -26 + bob, 3, 2, 0x2a2118, 1)
    g.fillStyle(0xff4a3a, 0.12 * pulse).fillEllipse(-12, -21 + bob, 22, 14)
    this.rect(g, 12, -25 + bob, 5, 7, 0x7ad66b, 0.78)
    this.rect(g, 13, -28 + bob, 3, 3, 0x2a2118, 1)
    g.fillStyle(0x7ad66b, 0.1 + pulse * 0.04).fillEllipse(14, -22 + bob, 24, 16)
  }

  private drawAssassin(g: Phaser.GameObjects.Graphics, time: number): void {
    g.clear()
    // the Assassin flickers at the edge of sight
    const lurk = 0.5 + Math.sin(time * 0.7) * 0.2
    g.setAlpha(lurk)
    const bob = Math.round(Math.sin(time * 1.1 + 5) * 1)
    g.fillStyle(0x000000, 0.4).fillEllipse(0, 0, 28, 10)
    // tattered cloak: jagged hem
    this.rect(g, -9, -15 + bob, 18, 12, 0x0c0a0e, 1)
    for (let i = 0; i < 5; i++) this.rect(g, -10 + i * 5, -4 + bob, 3, 4 + (i % 2) * 4, 0x0c0a0e, 1)
    this.rect(g, -7, -28 + bob, 14, 14, 0x110e13, 1)
    this.fillPoly(g, [-14, -30 + bob, -7, -28 + bob, -12, -21 + bob], 0x17121a)
    this.fillPoly(g, [7, -28 + bob, 14, -30 + bob, 12, -21 + bob], 0x17121a)
    this.rect(g, -9, -30 + bob, 18, 4, 0x16121a, 1)
    // hood
    this.rect(g, -5, -39 + bob, 10, 11, 0x0e0b10, 1)
    this.rect(g, -6, -41 + bob, 12, 4, 0x16121a, 1)
    this.fillPoly(g, [-6, -41 + bob, 6, -41 + bob, 0, -47 + bob], 0x1c1720)
    // burning red eyes
    const eye = 0.7 + Math.sin(time * 4.4) * 0.3
    this.rect(g, -3, -36 + bob, 2, 2, 0xff2a2a, eye)
    this.rect(g, 1, -36 + bob, 2, 2, 0xff2a2a, eye)
    // red-energy dagger held low
    this.rect(g, 9, -18 + bob, 2, 9, 0x2a2430, 1)
    this.rect(g, 10, -24 + bob, 1, 7, 0xff3a3a, 0.95)
    g.lineStyle(2, 0xff3355, 0.8).lineBetween(10, -24 + bob, 23, -30 + bob)
    g.lineStyle(1, 0xffc0cc, 0.72).lineBetween(10, -24 + bob, 23, -30 + bob)
    g.fillStyle(0xff3a3a, 0.1 + eye * 0.06).fillEllipse(13, -23 + bob, 30, 16)
  }

  private drawInnkeeper(g: Phaser.GameObjects.Graphics, time: number): void {
    g.clear()
    const bob = Math.round(Math.sin(time * 1.8 + 2) * 1)
    g.fillStyle(0x000000, 0.38).fillEllipse(0, 0, 26, 9)
    // stout body + apron
    this.rect(g, -8, -20 + bob, 16, 18, 0x4a3320, 1)
    this.rect(g, -5, -16 + bob, 10, 13, 0xc9b89a, 1)
    // head + warm face
    this.rect(g, -5, -30 + bob, 10, 10, 0xd8a878, 1)
    this.rect(g, -6, -32 + bob, 12, 4, 0x33251a, 1)
    // beard
    this.rect(g, -4, -22 + bob, 8, 3, 0x8f7a5a, 1)
    // raised mug, sloshing
    const slosh = Math.sin(time * 2.4) > 0.6 ? 1 : 0
    this.rect(g, 9, -26 - slosh + bob, 6, 6, 0xc9a85e, 1)
    this.rect(g, 15, -25 - slosh + bob, 2, 3, 0xc9a85e, 1)
    this.rect(g, 10, -27 - slosh + bob, 4, 1, 0xf1eadc, 0.9)
  }

  private createPlayer(): void {
    this.player = this.add.container(0, 0).setDepth(100_000)
    this.playerG = this.add.graphics()
    this.player.add(this.playerG)
    this.player.setData('face', 1)
    this.player.setData('walkPhase', 0)
    this.syncPlayerScreen()
  }

  private drawPlayerSprite(): void {
    const g = this.playerG
    g.clear()
    const face = this.player.getData('face') ?? 1
    g.fillStyle(0x000000, 0.42).fillEllipse(0, 0, 24, 10)
    this.rect(g, -5, -17, 10, 16, 0x18202d, 1)
    this.rect(g, -9, -29, 18, 17, 0x20283a, 1)
    this.rect(g, -8, -31, 16, 6, 0x29324a, 1)
    this.rect(g, -5, -27, 10, 8, 0x05060a, 1)
    this.rect(g, face > 0 ? 2 : -3, -25, 2, 2, 0xff9e3d, 1)
    this.rect(g, -3, -14, 6, 2, 0xe2b45e, 1)
    this.rect(g, -5, -1, 4, 5, 0x101219, 1)
    this.rect(g, 1, -1, 4, 5, 0x101219, 1)
  }

  // ── dynamic layers ──────────────────────────────────────────────────────
  private drawDynamicLayers(time: number, dt: number): void {
    this.props.clear()
    for (const tree of trees) this.drawTree(this.props, tree, time)
    for (const bush of dryBushes) this.drawDryBush(this.props, bush)
    for (const torch of torches) this.drawTorch(this.props, torch, time)
    this.drawAltarFire(this.props, time)
    this.drawCauldronBubbles(this.props, time)
    this.drawArchiveCandleFlames(this.props, time)
    this.drawHouseWindowFlicker(this.props, time)

    this.lightG.clear()
    this.fogG.clear()
    this.particlesG.clear()

    // torch pools
    for (const torch of torches) {
      const p = this.iso(torch.x, torch.y)
      this.lightG.fillStyle(0xffab52, 0.11 + Math.sin(time * 5 + torch.x) * 0.026).fillEllipse(p.x, p.y, 118, 56)
      if (Math.random() < 0.12) this.spawnParticle(torch.x, torch.y, 0xffb45c, { z: 32, dz: 28, size: 2 })
    }

    // keeper zone lighting — dimmed cold when locked, gold when cleared
    const zoneGlow: Array<{ id: SectionId; at: Vec2; color: number; w: number }> = [
      { id: 'education', at: mages.education, color: 0xe8c06a, w: 110 },
      { id: 'skills', at: templeAltar, color: 0xff8a2e, w: 150 },
      { id: 'experience', at: { x: pyramid.x, y: pyramid.y - 2 }, color: 0x54c8ff, w: 170 },
      { id: 'ailab', at: cauldron, color: 0xe07a2e, w: 120 }
    ]
    for (const z of zoneGlow) {
      const status = progression.statusOf(z.id)
      const color = status === 'locked' ? 0x3a3f4a : status === 'cleared' ? 0xe2b45e : z.color
      const alpha = status === 'locked' ? 0.05 : 0.11 + Math.sin(time * 2.4 + z.at.x) * 0.02
      const p = this.iso(z.at.x, z.at.y)
      this.lightG.fillStyle(color, alpha).fillEllipse(p.x, p.y, z.w, z.w * 0.46)

    }

    // tavern warmth + core aura
    const tv = this.iso(tavern.door.x, tavern.door.y)
    this.lightG.fillStyle(0xffb35c, 0.1).fillEllipse(tv.x, tv.y - 8, 100, 46)
    const core = this.iso(sentinelCore.x, sentinelCore.y)
    const restored = this.restoredCoreCount()
    const restoreRatio = restored / 5
    this.lightG.fillStyle(0x54c8ff, 0.1 + restoreRatio * 0.08 + Math.sin(time * 2.2) * 0.04).fillEllipse(core.x, core.y, 210, 98)
    this.lightG.fillStyle(0xa8e4ff, 0.035 + restoreRatio * 0.04).fillEllipse(core.x, core.y - 88, 98, 170)
    const corePulse = 0.5 + Math.sin(time * 2.8) * 0.5
    this.lightG.lineStyle(2, 0x54c8ff, 0.12 + restoreRatio * 0.14 + corePulse * 0.14).strokeEllipse(core.x, core.y - 4, 172 + corePulse * 18, 80 + corePulse * 8)
    this.lightG.lineStyle(1, 0xe2b45e, 0.1 + restoreRatio * 0.1).strokeEllipse(core.x, core.y - 104, 72 + corePulse * 8, 22 + corePulse * 3)
    for (let i = 0; i < 3; i++) {
      const x = core.x - 10 + i * 10 + Math.sin(time * 1.8 + i) * 2
      this.lightG.lineStyle(1, 0xe3f6ff, 0.3 + corePulse * 0.16).lineBetween(x, core.y - 116, x + Math.sin(time + i) * 5, core.y - 18)
    }
    if (Math.random() < 0.3) {
      this.spawnParticle(sentinelCore.x + (Math.random() - 0.5) * 2.2, sentinelCore.y + (Math.random() - 0.5) * 2.2, 0x8fd8ff, { z: 60, dz: 24, size: 2 })
    }

    // temple embers
    if (Math.random() < 0.25) this.spawnParticle(templeAltar.x + (Math.random() - 0.5), templeAltar.y + (Math.random() - 0.5), 0xff8a2e, { z: 26, dz: 30, size: 2 })
    const altar = this.iso(templeAltar.x, templeAltar.y)
    this.lightG.fillStyle(0xff5a1f, 0.08 + Math.sin(time * 3.4) * 0.025).fillEllipse(altar.x, altar.y - 18, 210, 82)
    this.lightG.lineStyle(1, 0xc9a24a, 0.22).strokeEllipse(altar.x, altar.y - 6, 126, 48)
    // hollow chimney smoke
    if (Math.random() < 0.07) this.spawnParticle(alchemistCabin.x + 3.4, alchemistCabin.y + 0.6, 0x67616a, { z: 84, dz: 15, size: 5, smoke: true })
    const lab = this.iso(cauldron.x, cauldron.y)
    this.lightG.fillStyle(0x7ad66b, 0.055 + Math.sin(time * 2.1) * 0.018).fillEllipse(lab.x, lab.y - 16, 96, 42)
    this.lightG.fillStyle(0xff8a2e, 0.06).fillEllipse(lab.x - 20, lab.y - 28, 150, 66)
    // desert dust drifting sideways
    const sandZone = zones.find((z) => z.biome === 'sand')!
    if (Math.random() < 0.1) {
      this.particles.push({ wx: sandZone.cx - 4 + Math.random() * 10, wy: sandZone.cy - 2 + Math.random() * 6, z: 4 + Math.random() * 8, dx: 0.9, dz: 1.5, life: 1, color: 0x8a734a, size: 2, smoke: true })
    }
    // darkwood: cold breath of the forest + red leaves spiralling down
    if (Math.random() < 0.05) this.spawnParticle(assassinSpot.x + (Math.random() - 0.5) * 3, assassinSpot.y + (Math.random() - 0.5) * 3, 0x3a4a52, { z: 10, dz: 8, size: 3, smoke: true })
    const assassinAura = this.iso(assassinSpot.x, assassinSpot.y)
    this.lightG.fillStyle(0xff2a2a, 0.035 + Math.sin(time * 2.8) * 0.012).fillEllipse(assassinAura.x, assassinAura.y - 16, 118, 44)
    const darkwoodZone = zones.find((z) => z.biome === 'darkwood')!
    if (Math.random() < 0.14) {
      const a = Math.random() * Math.PI * 2
      const rr = Math.random() * (darkwoodZone.r - 2)
      this.particles.push({ wx: darkwoodZone.cx + Math.cos(a) * rr, wy: darkwoodZone.cy + Math.sin(a) * rr, z: 40 + Math.random() * 16, dx: 0.5 + Math.random() * 0.4, dz: -13, life: 1, color: 0x8a3226, size: 2 })
    }
    // fireflies drift in the grass ring around the plaza
    if (Math.random() < 0.07) {
      const a = Math.random() * Math.PI * 2
      const rr = plaza.r + 2 + Math.random() * 4
      this.particles.push({ wx: plaza.x + Math.cos(a) * rr, wy: plaza.y + Math.sin(a) * rr, z: 6 + Math.random() * 10, dx: (Math.random() - 0.5) * 0.8, dz: 3 + Math.random() * 4, life: 1, color: 0xd8f08a, size: 2, smoke: true })
    }
    // five restoration sockets around the Sentinel Core
    for (let i = 0; i < 5; i++) {
      const active = i < restored
      const a = -Math.PI / 2 + time * 0.12 + (i * Math.PI * 2) / 5
      const rp = this.iso(sentinelCore.x + Math.cos(a) * 2.65, sentinelCore.y + Math.sin(a) * 2.65)
      const bob = Math.sin(time * 1.8 + i) * 4
      const color = active ? 0x8fd8ff : 0x344758
      const alpha = active ? 0.42 + Math.sin(time * 3 + i) * 0.1 : 0.16
      this.rect(this.lightG, rp.x - 3, rp.y - 31 - bob, 6, 6, color, alpha)
      if (active) this.lightG.fillStyle(0x8fd8ff, 0.09).fillEllipse(rp.x, rp.y - 28 - bob, 34, 20)
    }

    this.updateRaven(time)
    this.updateLightning(time)
    this.drawFog(time)
    this.updateParticles(dt)
    this.drawParticles()
  }

  private updateRaven(time: number): void {
    const FLIGHT = 7
    if (time > this.nextRaven && time - this.ravenStart > FLIGHT) {
      // a raven leaves the Darkwood and crosses toward the Archive
      const dw = zones.find((z) => z.biome === 'darkwood')!
      this.ravenStart = time
      this.ravenFrom = { x: dw.cx + (Math.random() - 0.5) * 4, y: dw.cy + (Math.random() - 0.5) * 4 }
      this.ravenTo = { x: lectern.x + (Math.random() - 0.5) * 6, y: lectern.y + Math.random() * 3 }
      this.nextRaven = time + 14 + Math.random() * 12
    }
    const t = (time - this.ravenStart) / FLIGHT
    if (t < 0 || t > 1) return
    const wx = Phaser.Math.Linear(this.ravenFrom.x, this.ravenTo.x, t)
    const wy = Phaser.Math.Linear(this.ravenFrom.y, this.ravenTo.y, t)
    const p = this.iso(wx, wy)
    const alt = 150 + Math.sin(t * Math.PI) * 40 // arcs up mid-flight
    const flap = Math.sin(time * 13) > 0
    const y = p.y - alt
    this.particlesG.fillStyle(0x0a0a0e, 0.9)
    this.particlesG.fillRect(p.x - 2, y, 5, 2) // body
    if (flap) {
      this.particlesG.fillRect(p.x - 6, y - 3, 5, 2).fillRect(p.x + 2, y - 3, 5, 2) // wings up
    } else {
      this.particlesG.fillRect(p.x - 6, y + 2, 5, 2).fillRect(p.x + 2, y + 2, 5, 2) // wings down
    }
  }

  private updateLightning(time: number): void {
    if (time > this.nextBolt) {
      this.boltAt = time
      this.boltSeed = Math.random() * 1000
      this.nextBolt = time + 4 + Math.random() * 5
      if (!this.opened) this.cameras.main.shake(140, 0.0009)
    }
    const age = time - this.boltAt
    if (age > 0.22) return
    const p = this.iso(pyramid.x, pyramid.y)
    const tipY = p.y - 165
    // sky flash over the desert
    this.lightG.fillStyle(0xd7ecff, 0.16 * (1 - age / 0.22)).fillEllipse(p.x, tipY - 60, 560, 320)
    // jagged bolt from the clouds into the capstone
    const seg = 6
    this.particlesG.lineStyle(2, 0xe3f6ff, 0.95 * (1 - age / 0.22))
    let lx = p.x + Math.sin(this.boltSeed) * 40
    let ly = tipY - 230
    for (let i = 1; i <= seg; i++) {
      const nx = p.x + Math.sin(this.boltSeed + i * 3.7) * (30 * (1 - i / seg))
      const ny = tipY - 230 + ((230 - 6) * i) / seg
      this.particlesG.lineBetween(lx, ly, nx, ny)
      if (i === 3) this.particlesG.lineBetween(nx, ny, nx + 26, ny + 18) // branch
      if (i === 4) this.particlesG.lineBetween(nx, ny, nx - 34, ny + 12)
      lx = nx
      ly = ny
    }
    this.particlesG.lineStyle(1, 0x8fd8ff, 0.55 * (1 - age / 0.22))
    this.particlesG.lineBetween(p.x - 26, tipY + 22, p.x - 5, tipY + 4)
    this.particlesG.lineBetween(p.x + 28, tipY + 18, p.x + 7, tipY + 2)
    this.lightG.fillStyle(0xa8e4ff, 0.4 * (1 - age / 0.22)).fillCircle(p.x, tipY + 6, 22)
  }

  private drawFog(time: number): void {
    // global thin haze around the plaza
    for (let i = 0; i < 6; i++) {
      const x = plaza.x - 8 + i * 3.4 + Math.sin(time * 0.16 + i) * 1.2
      const y = plaza.y - 6 + (i % 3) * 5.2 + Math.cos(time * 0.13 + i * 0.7) * 0.8
      const p = this.iso(x, y)
      this.fogG.fillStyle(i % 2 ? 0x9fb0c8 : 0xd6d0bf, 0.024)
      this.fogG.fillEllipse(p.x, p.y - 12, 230 + i * 12, 48 + (i % 3) * 10)
    }
    // Darkwood breathes a heavier, colder fog
    const dw = zones.find((z) => z.biome === 'darkwood')!
    for (let i = 0; i < 5; i++) {
      const x = dw.cx - 4 + i * 2.2 + Math.sin(time * 0.2 + i * 1.3) * 1.4
      const y = dw.cy - 2 + (i % 3) * 3.4 + Math.cos(time * 0.17 + i) * 1.0
      const p = this.iso(x, y)
      this.fogG.fillStyle(0x6d7f92, 0.05)
      this.fogG.fillEllipse(p.x, p.y - 10, 200, 52)
    }
    for (let i = 0; i < 3; i++) {
      const p = this.iso(dw.cx - 6 + i * 4.5 + Math.sin(time * 0.12 + i) * 2, dw.cy + 2 + i * 0.8)
      this.fogG.fillStyle(0x1a2228, 0.09)
      this.fogG.fillEllipse(p.x, p.y - 18, 260, 70)
    }
    // desert heat-dust shimmer
    const sd = zones.find((z) => z.biome === 'sand')!
    for (let i = 0; i < 3; i++) {
      const x = sd.cx - 3 + i * 3.2 + Math.sin(time * 0.3 + i * 2) * 2
      const p = this.iso(x, sd.cy + 3 + (i % 2) * 2.4)
      this.fogG.fillStyle(0xb09a6a, 0.03)
      this.fogG.fillEllipse(p.x, p.y - 8, 220, 40)
    }
    const hollow = zones.find((z) => z.biome === 'hollow')!
    for (let i = 0; i < 3; i++) {
      const p = this.iso(hollow.cx - 2 + i * 2.8 + Math.sin(time * 0.18 + i) * 1.5, hollow.cy + 1.5 + (i % 2) * 2)
      this.fogG.fillStyle(i === 1 ? 0x7ad66b : 0xe07a2e, 0.026)
      this.fogG.fillEllipse(p.x, p.y - 24, 160, 48)
    }
  }

  // ── animated prop bits ──────────────────────────────────────────────────
  private drawAltarFire(g: Phaser.GameObjects.Graphics, time: number): void {
    const a = this.iso(templeAltar.x, templeAltar.y)
    const f = Math.sin(time * 10) > 0 ? 1 : 0
    this.rect(g, a.x - 7, a.y - 38 - f * 2, 14, 16, 0xff5a1f, 0.95)
    this.rect(g, a.x - 4, a.y - 45 - f * 2, 8, 12, 0xffa03d, 0.95)
    this.rect(g, a.x - 2, a.y - 51 - (f ? 2 : 0), 4, 8, 0xffd98a, 0.95)
    for (const b of templeBraziers) {
      const p = this.iso(b.x, b.y)
      const fb = Math.sin(time * 9 + b.x) > 0 ? 1 : 0
      this.rect(g, p.x - 5, p.y - 38 - fb * 2, 10, 11, 0xff7a2b, 0.9)
      this.rect(g, p.x - 3, p.y - 44 - fb * 2, 6, 8, 0xffd98a, 0.85)
    }
  }

  private drawCauldronBubbles(g: Phaser.GameObjects.Graphics, time: number): void {
    const q = this.iso(cauldron.x, cauldron.y)
    for (let i = 0; i < 3; i++) {
      const t = (time * 0.7 + i * 0.37) % 1
      this.rect(g, q.x - 8 + i * 7, q.y - 20 - t * 14, 2, 2, 0xffb35c, (1 - t) * 0.8)
    }
  }

  private drawArchiveCandleFlames(g: Phaser.GameObjects.Graphics, time: number): void {
    for (const cnd of archiveCandles) {
      const p = this.iso(cnd.x, cnd.y)
      const bobble = Math.sin(time * 1.4 + cnd.x * 3) * 3
      // floating candles — no stands, they simply hang in the ash-light
      this.rect(g, p.x - 1, p.y - 34 + bobble, 3, 7, 0xd8cdb2, 0.95)
      const f = Math.sin(time * 12 + cnd.y * 5) > 0 ? 1 : 0
      this.rect(g, p.x - 2, p.y - 39 - f + bobble, 5, 5, 0xffd98a, 0.92)
    }
  }

  private drawHouseWindowFlicker(g: Phaser.GameObjects.Graphics, time: number): void {
    // one window in the abandoned house glows faintly… sometimes
    if (Math.sin(time * 0.6) < 0.2) return
    const h = abandonedHouse
    const b = this.iso(h.x + h.w, h.y + h.h)
    const d = this.iso(h.x + h.w, h.y)
    const w = this.lerpPoint({ x: b.x, y: b.y }, { x: d.x, y: d.y }, 0.78)
    const a = 0.28 + Math.sin(time * 7.3) * 0.14
    this.rect(g, w.x - 4, w.y - 34, 8, 9, 0xffab4d, Math.max(0.1, a))
  }

  private drawTree(g: Phaser.GameObjects.Graphics, tree: [number, number, 0 | 1 | 2], time: number): void {
    const p = this.iso(tree[0], tree[1])
    const sway = Math.sin(time * 0.9 + tree[0] * 2) * 2
    if (tree[2] === 2) {
      // dead tree: bare trunk + clawed branches
      g.fillStyle(0x000000, 0.3).fillEllipse(p.x, p.y, 26, 9)
      this.rect(g, p.x - 3, p.y - 40, 6, 40, 0x140f0a, 1)
      g.lineStyle(3, 0x140f0a, 1)
      g.lineBetween(p.x, p.y - 30, p.x - 13 + sway * 0.4, p.y - 44)
      g.lineBetween(p.x, p.y - 36, p.x + 12 + sway * 0.6, p.y - 50)
      g.lineBetween(p.x, p.y - 24, p.x + 9, p.y - 32)
      g.lineStyle(2, 0x0e0a06, 1)
      g.lineBetween(p.x - 13 + sway * 0.4, p.y - 44, p.x - 18 + sway * 0.4, p.y - 54)
      g.lineBetween(p.x + 12 + sway * 0.6, p.y - 50, p.x + 17 + sway * 0.6, p.y - 60)
      g.lineBetween(p.x - 2, p.y - 38, p.x - 25 + sway * 0.3, p.y - 35)
      g.lineBetween(p.x + 3, p.y - 31, p.x + 23 + sway * 0.5, p.y - 40)
      this.rect(g, p.x - 2, p.y - 37, 2, 6, 0x31100d, 0.7)
      return
    }
    g.fillStyle(0x000000, 0.34).fillEllipse(p.x, p.y, 32, 12)
    this.rect(g, p.x - 4, p.y - 33, 8, 33, 0x241a12, 1)
    const a = tree[2] === 0 ? 0x17332c : 0x33200f
    const b = tree[2] === 0 ? 0x1d403a : 0x48290f
    this.fillDiamond(g, p.x, p.y - 38, 30, 20, 0x102319, 0x07120c)
    this.fillDiamond(g, p.x + sway * 0.5, p.y - 55, 24, 16, a, 0x07120c)
    this.fillDiamond(g, p.x + sway, p.y - 70, 18, 13, b, 0x07120c)
  }

  private drawDryBush(g: Phaser.GameObjects.Graphics, bush: Vec2): void {
    const p = this.iso(bush.x, bush.y)
    g.lineStyle(1, 0x4a3a22, 1)
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.5
      g.lineBetween(p.x, p.y, p.x + Math.cos(a) * 10, p.y + Math.sin(a) * 10)
    }
  }

  private drawTorch(g: Phaser.GameObjects.Graphics, torch: Vec2, time: number): void {
    const p = this.iso(torch.x, torch.y)
    this.rect(g, p.x - 2, p.y - 42, 4, 42, 0x2b211a, 1)
    const flick = Math.sin(time * 12 + torch.x * 5)
    this.rect(g, p.x - 4, p.y - 50, 8, 11, 0xff5a1f, 0.95)
    this.rect(g, p.x - 3, p.y - 56 + (flick > 0 ? -2 : 0), 6, 9, 0xffa03d, 0.95)
    this.rect(g, p.x - 1, p.y - 61 + (flick > 0.3 ? -2 : 0), 3, 6, 0xffd98a, 0.95)
  }

  // ── labels ──────────────────────────────────────────────────────────────
  private drawLabels(): void {
    const labelData: Array<{ id: SectionId; x: number; y: number; dy: number }> = [
      { id: 'projects', x: sentinelCore.x, y: sentinelCore.y, dy: -152 },
      { id: 'about', x: tavern.door.x, y: tavern.door.y, dy: -96 },
      { id: 'education', x: mages.education.x, y: mages.education.y, dy: -70 },
      { id: 'skills', x: mages.skills.x, y: mages.skills.y, dy: -84 },
      { id: 'experience', x: mages.experience.x, y: mages.experience.y, dy: -70 },
      { id: 'ailab', x: mages.ailab.x, y: mages.ailab.y, dy: -70 }
    ]
    for (const item of labelData) {
      const section = sections[item.id]
      const p = this.iso(item.x, item.y)
      const text = this.add
        .text(p.x, p.y + item.dy, `${section.label}\n${section.place.replace('THE ', '')}`, {
          fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
          fontSize: '15px',
          fontStyle: '700',
          align: 'center',
          color: '#f1eadc',
          backgroundColor: '#07080c',
          padding: { left: 12, right: 12, top: 7, bottom: 7 },
          lineSpacing: 4
        })
        .setOrigin(0.5)
        .setDepth(100_000)
      text.setData('id', item.id)
      text.setStroke('#000000', 3)
      this.labels.push(text)
    }
  }

  private updateLabels(): void {
    for (const label of this.labels) {
      const id = label.getData('id') as SectionId
      const section = sections[id]
      const active = id === this.nearest
      const status = progression.statusOf(id)
      const bang = id === 'about' && progression.hasNewTavernOffers() ? ' !' : ''
      const key = `${status}|${bang}`

      if (label.getData('statusKey') !== key) {
        label.setData('statusKey', key)
        const suffix = status === 'locked' ? '\n· LOCKED ·' : status === 'cleared' ? '\n· CLEARED ✓ ·' : ''
        label.setText(`${section.label}${bang}\n${section.place.replace('THE ', '')}${suffix}`)
      }

      if (status === 'locked') {
        label.setColor(active ? '#a9adb6' : '#7c808a')
        label.setScale(active ? 1.15 : 1.0)
        label.setAlpha(active ? 1 : 0.7)
        continue
      }
      if (bang) {
        // Gold pulse for a new Tavern offer.
        label.setColor('#ffd35a')
        label.setScale(active ? 1.3 : 1.1)
        label.setAlpha(1)
        continue
      }
      label.setColor(active ? section.accent : status === 'cleared' ? '#e8c988' : '#f1eadc')
      label.setScale(active ? 1.25 : 1.05)
      label.setAlpha(active ? 1 : 0.85)
    }
  }

  // ── particles & primitives ──────────────────────────────────────────────
  private spawnParticle(wx: number, wy: number, color: number, options: Partial<Particle>): void {
    if (this.particles.length > 220) return
    this.particles.push({
      wx,
      wy,
      z: options.z ?? 0,
      dx: (Math.random() - 0.5) * 0.5,
      dz: options.dz ?? 16,
      life: 1,
      color,
      size: options.size ?? 2,
      smoke: options.smoke
    })
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.z += p.dz * dt
      p.wx += p.dx * dt
      p.life -= dt * (p.smoke ? 0.35 : 0.75)
      if (p.life <= 0 || p.z < 0) this.particles.splice(i, 1)
    }
  }

  private drawParticles(): void {
    for (const p of this.particles) {
      const s = this.iso(p.wx, p.wy)
      this.rect(this.particlesG, s.x, s.y - p.z, p.size, p.size, p.color, Math.max(0, p.life) * (p.smoke ? 0.18 : 0.85))
    }
  }

  private distanceToSegment(px: number, py: number, s: PathSegment): number {
    const dx = s.x2 - s.x1
    const dy = s.y2 - s.y1
    const len2 = dx * dx + dy * dy
    const t = Math.max(0, Math.min(1, len2 === 0 ? 0 : ((px - s.x1) * dx + (py - s.y1) * dy) / len2))
    return Phaser.Math.Distance.Between(px, py, s.x1 + dx * t, s.y1 + dy * t)
  }

  private hash(x: number, y: number): number {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
    return s - Math.floor(s)
  }

  private fillDiamond(g: Phaser.GameObjects.Graphics, x: number, y: number, hw: number, hh: number, fill: number, line: number): void {
    this.fillPoly(g, [x, y - hh, x + hw, y, x, y + hh, x - hw, y], fill)
    g.lineStyle(1, line, 0.55).strokePoints(
      [new Phaser.Math.Vector2(x, y - hh), new Phaser.Math.Vector2(x + hw, y), new Phaser.Math.Vector2(x, y + hh), new Phaser.Math.Vector2(x - hw, y)],
      true
    )
  }

  private fillPoly(g: Phaser.GameObjects.Graphics, points: number[], fill: number, alpha = 1): void {
    const vectors = []
    for (let i = 0; i < points.length; i += 2) vectors.push(new Phaser.Math.Vector2(points[i], points[i + 1]))
    g.fillStyle(fill, alpha).fillPoints(vectors, true)
  }

  private rect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, color: number, alpha: number): void {
    g.fillStyle(color, alpha).fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }

  private lerpPoint(a: Vec2, b: Vec2, t: number): Vec2 {
    return { x: Phaser.Math.Linear(a.x, b.x, t), y: Phaser.Math.Linear(a.y, b.y, t) }
  }

  private shade(color: number, amount: number): number {
    const r = Phaser.Math.Clamp(((color >> 16) & 255) + amount, 0, 255)
    const g = Phaser.Math.Clamp(((color >> 8) & 255) + amount, 0, 255)
    const b = Phaser.Math.Clamp((color & 255) + amount, 0, 255)
    return (r << 16) | (g << 8) | b
  }
}
