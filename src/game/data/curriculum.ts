// Codex41 — curriculum data.
// Pure data + pure validation logic. No Phaser, no DOM.
// Challenge kinds:
//   mc      — multiple choice
//   cloze   — code with a single ___ gap, typed answer
//   typed   — write a full line/expression
//   parsons — put shuffled code lines in the correct order
// Typed/cloze answers are validated after normalization (see normalizeAnswer),
// with multiple accepted forms per question — never raw string equality.

import type { SectionId } from './sections'
import { getGeneratedQuestionsForBiome, type NgTier } from './questionBank'

export type Challenge =
  | { kind: 'mc'; id: string; prompt: string; code?: string; options: string[]; answer: number; explain: string }
  | { kind: 'cloze'; id: string; prompt: string; code: string; accepted: string[]; explain: string }
  | { kind: 'typed'; id: string; prompt: string; code?: string; accepted: string[]; explain: string }
  | { kind: 'parsons'; id: string; prompt: string; lines: string[]; explain: string }

export interface Track {
  id: SectionId
  title: string
  emberPerCorrect: number
  maxSparks: number // Dark Souls: mistakes you can survive per run
  perRun: number // trials drawn from the pool for one run
  pool: Challenge[]
}

/** Normalize a typed answer before comparison: whitespace, quotes, trailing ; */
export function normalizeAnswer(raw: string): string {
  return raw
    .replace(/[\u2018\u2019\u201C\u201D]/g, '"')
    .replace(/'/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(\s*;+)+$/g, '')
    .replace(/\s*([=:.,(){}<>+\-*/])\s*/g, '$1')
    .toLowerCase()
    .trim()
}

export function isAccepted(raw: string, accepted: string[]): boolean {
  const n = normalizeAnswer(raw)
  return accepted.some((a) => normalizeAnswer(a) === n)
}

/** Fisher-Yates shuffle; for parsons lines it never returns the solved order. */
export function shuffledLines<T>(lines: T[]): T[] {
  const copy = [...lines]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  if (copy.every((l, i) => l === lines[i]) && copy.length > 1) {
    ;[copy[0], copy[1]] = [copy[1], copy[0]]
  }
  return copy
}

// ─────────────────────────────────────────────────────────────────────────────
// TRACK 01 · THE ACADEMY — Kotlin basics
// ─────────────────────────────────────────────────────────────────────────────
const academy: Challenge[] = [
  {
    kind: 'mc',
    id: 'aca-1',
    prompt: 'You need a value that can never be reassigned. Which keyword?',
    options: ['var', 'val', 'let', 'const fun'],
    answer: 1,
    explain: '`val` declares a read-only reference. `var` is mutable — in this town, mutation is a sin you must justify.'
  },
  {
    kind: 'cloze',
    id: 'aca-2',
    prompt: 'Complete the string template so it prints: Hello, Freek!',
    code: 'val name = "Freek"\nprintln("Hello, ___!")',
    accepted: ['$name', '${name}'],
    explain: 'String templates use `$name`, or `${...}` for full expressions.'
  },
  {
    kind: 'mc',
    id: 'aca-3',
    prompt: 'What does this print?',
    code: 'val x: Int? = null\nprintln(x?.plus(1))',
    options: ['1', '0', 'null', 'It crashes with a NullPointerException'],
    answer: 2,
    explain: 'The safe-call `?.` short-circuits to null instead of throwing. That is the whole point of Kotlin null safety.'
  },
  {
    kind: 'typed',
    id: 'aca-4',
    prompt: 'Give `level` the value of nullable `input`, or 1 if input is null. Use the Elvis operator. Write the full line.',
    code: 'val input: Int? = readLine()?.toIntOrNull()',
    accepted: ['val level = input ?: 1', 'val level: Int = input ?: 1'],
    explain: '`?:` (Elvis) returns the left side unless it is null, then the right side. `val level = input ?: 1`.'
  },
  {
    kind: 'parsons',
    id: 'aca-5',
    prompt: 'Order the lines into a valid `when` expression that returns a rank for a score.',
    lines: ['val rank = when {', '    score >= 90 -> "Gold"', '    score >= 50 -> "Silver"', '    else -> "Lead"', '}'],
    explain: 'A subject-less `when` evaluates the first true branch. `else` is required when `when` is used as an expression.'
  },
  {
    kind: 'mc',
    id: 'aca-6',
    prompt: 'How many times does this loop print?',
    code: 'for (i in 1..3) println(i)',
    options: ['2', '3', '4', '0 — ranges are exclusive'],
    answer: 1,
    explain: '`1..3` is a closed range: 1, 2, 3. Use `until` (or `..<`) for an exclusive end.'
  }
]

// ─────────────────────────────────────────────────────────────────────────────
// TRACK 02 · THE FORGE — functions & collections (timed bonus)
// ─────────────────────────────────────────────────────────────────────────────
const forge: Challenge[] = [
  {
    kind: 'cloze',
    id: 'for-1',
    prompt: 'Complete the lambda so the list is doubled.',
    code: 'val doubled = listOf(1, 2, 3).map { ___ * 2 }',
    accepted: ['it'],
    explain: 'A single-parameter lambda gets the implicit name `it`.'
  },
  {
    kind: 'mc',
    id: 'for-2',
    prompt: 'Which call keeps only the even numbers?',
    code: 'val nums = listOf(1, 2, 3, 4)',
    options: ['nums.map { it % 2 == 0 }', 'nums.filter { it % 2 == 0 }', 'nums.forEach { it % 2 == 0 }', 'nums.first { it % 2 }'],
    answer: 1,
    explain: '`filter` keeps elements matching a predicate. `map` would give you a list of Booleans — a classic forge accident.'
  },
  {
    kind: 'typed',
    id: 'for-3',
    prompt: 'Write a function header: `greet` takes a String `name` with default value "traveler" and returns nothing. Header only, no body.',
    accepted: ['fun greet(name: String = "traveler")', 'fun greet(name: String = "traveler"): Unit'],
    explain: 'Default parameter values live in the signature: `fun greet(name: String = "traveler")`. Unit is implicit.'
  },
  {
    kind: 'parsons',
    id: 'for-4',
    prompt: 'Forge an extension function on String that shouts.',
    lines: ['fun String.shout(): String {', '    return this.uppercase() + "!"', '}'],
    explain: 'Extension functions add behavior to a type you do not own. Inside, `this` is the receiver String.'
  },
  {
    kind: 'mc',
    id: 'for-5',
    prompt: 'What does this evaluate to?',
    code: 'listOf("iron", "gold", "ash").first { it.length == 4 }',
    options: ['"iron"', '"gold"', '"ash"', 'It throws — two elements match'],
    answer: 0,
    explain: '`first` returns the first match in encounter order; "iron" matches before "gold". It only throws when nothing matches.'
  },
  {
    kind: 'cloze',
    id: 'for-6',
    prompt: 'Sum all values in one call. Complete the function name.',
    code: 'val total = listOf(10, 20, 12).___()',
    accepted: ['sum'],
    explain: '`sum()` exists on numeric collections. For other types, `sumOf { ... }` does the mapping and summing in one pass.'
  }
]

// ─────────────────────────────────────────────────────────────────────────────
// TRACK 03 · THE ALCHEMIST'S LAB — objects & patterns
// ─────────────────────────────────────────────────────────────────────────────
const lab: Challenge[] = [
  {
    kind: 'mc',
    id: 'lab-1',
    prompt: 'What does `data class` generate that a normal class does not?',
    options: [
      'A default constructor only',
      'equals, hashCode, toString and copy',
      'Automatic JSON serialization',
      'Thread safety'
    ],
    answer: 1,
    explain: 'Data classes exist for value-holding: structural equality, readable toString, destructuring and copy come free.'
  },
  {
    kind: 'cloze',
    id: 'lab-2',
    prompt: 'Complete the keyword so this hierarchy is closed: no subclasses outside this file.',
    code: '___ class Potion {\n    object Healing : Potion()\n    object Poison : Potion()\n}',
    accepted: ['sealed'],
    explain: 'A sealed class gives you an exhaustive `when` over its subtypes — the compiler tells you when a new potion is missing a branch.'
  },
  {
    kind: 'mc',
    id: 'lab-3',
    prompt: 'Where do you put a factory function that belongs to the class itself, not to instances?',
    options: ['In a top-level object', 'In an init block', 'In a companion object', 'In a secondary constructor'],
    answer: 2,
    explain: '`companion object { fun create(...) }` is the Kotlin home for named factories — the pattern used for rich entities with private constructors.'
  },
  {
    kind: 'parsons',
    id: 'lab-4',
    prompt: 'Brew a class that implements an interface.',
    lines: ['interface Brewable {', '    fun brew(): String', '}', 'class Elixir : Brewable {', '    override fun brew() = "Done"', '}'],
    explain: 'Implementations use `: InterfaceName` and must mark implementations with `override`.'
  },
  {
    kind: 'typed',
    id: 'lab-5',
    prompt: 'Declare a class `Vial` with one immutable constructor property: `volume` of type Int. One line.',
    accepted: ['class Vial(val volume: Int)'],
    explain: 'Primary-constructor properties are declared inline: `class Vial(val volume: Int)`.'
  },
  {
    kind: 'mc',
    id: 'lab-6',
    prompt: 'You need exactly one instance in the whole app. The Kotlin way?',
    options: ['class + a global var', 'object Registry { ... }', 'static class Registry', 'enum with one value, always'],
    answer: 1,
    explain: '`object` declarations are language-level singletons: lazy, thread-safe, no boilerplate. (The enum trick works, but `object` is idiomatic.)'
  }
]

// ─────────────────────────────────────────────────────────────────────────────
// TRACK 04 · THE CLOCKTOWER — coroutines & flow
// ─────────────────────────────────────────────────────────────────────────────
const clocktower: Challenge[] = [
  {
    kind: 'mc',
    id: 'clk-1',
    prompt: 'A function that may pause without blocking a thread is marked…',
    options: ['async', 'suspend', 'yield', 'defer'],
    answer: 1,
    explain: '`suspend` marks a function that can suspend its coroutine. It can only be called from another suspend function or a coroutine builder.'
  },
  {
    kind: 'cloze',
    id: 'clk-2',
    prompt: 'Start a coroutine in a ViewModel the idiomatic way. Complete the scope.',
    code: '___.launch {\n    repository.refresh()\n}',
    accepted: ['viewModelScope'],
    explain: '`viewModelScope` is cancelled automatically when the ViewModel is cleared — no leaked work when the screen dies.'
  },
  {
    kind: 'mc',
    id: 'clk-3',
    prompt: 'You need two network calls in parallel and both results. Which pair?',
    options: ['launch + join', 'async + await', 'suspend + resume', 'flow + collect'],
    answer: 1,
    explain: '`async` returns a Deferred value; `await` suspends until it is ready. `launch` is fire-and-forget — it returns no value.'
  },
  {
    kind: 'parsons',
    id: 'clk-4',
    prompt: 'Assemble a cold Flow that emits two values.',
    lines: ['val ticks = flow {', '    emit(1)', '    delay(1000)', '    emit(2)', '}'],
    explain: 'A `flow { }` builder is cold: the block runs per collector. `emit` sends values downstream; `delay` suspends without blocking.'
  },
  {
    kind: 'cloze',
    id: 'clk-5',
    prompt: 'Expose mutable state safely: the ViewModel keeps the mutable one private. Complete the exposed type.',
    code: 'private val _time = MutableStateFlow(0)\nval time: ___<Int> = _time.asStateFlow()',
    accepted: ['StateFlow'],
    explain: 'The private/public StateFlow pair: mutation stays inside, the UI gets a read-only `StateFlow` to collect.'
  },
  {
    kind: 'typed',
    id: 'clk-6',
    prompt: 'Suspend this coroutine for exactly one second. Write the single call.',
    accepted: ['delay(1000)', 'delay(1_000)', 'delay(1000l)'],
    explain: '`delay(1000)` suspends the coroutine — the thread is free to run other work, unlike `Thread.sleep`.'
  }
]

// ─────────────────────────────────────────────────────────────────────────────
// TRACK 05 · THE SENTINEL CORE — Compose trial (boss)
// ─────────────────────────────────────────────────────────────────────────────
const sentinel: Challenge[] = [
  {
    kind: 'mc',
    id: 'sen-1',
    prompt: 'Every UI-emitting function in Jetpack Compose carries which annotation?',
    options: ['@Composable', '@Compose', '@UiThread', '@Stable'],
    answer: 0,
    explain: '`@Composable` functions can only be called from other composables — the compiler enforces the tree.'
  },
  {
    kind: 'cloze',
    id: 'sen-2',
    prompt: 'Make this counter survive recomposition. Complete the missing call.',
    code: 'var count by ___ { mutableStateOf(0) }',
    accepted: ['remember'],
    explain: 'Without `remember`, the state is recreated on every recomposition and your count resets to 0 forever.'
  },
  {
    kind: 'mc',
    id: 'sen-3',
    prompt: 'State hoisting means…',
    code: '@Composable\nfun Counter(count: Int, onIncrement: () -> Unit)',
    options: [
      'Storing state in a global object',
      'The composable owns state and passes it down',
      'State lives in the caller; the composable gets value + event lambda',
      'Moving state into the Activity'
    ],
    answer: 2,
    explain: 'State flows down, events flow up. The stateless composable receives the value and emits intent via lambdas.'
  },
  {
    kind: 'mc',
    id: 'sen-4',
    prompt: 'You must run a suspend call when the screen first shows. Which tool?',
    options: ['init { } in the composable', 'LaunchedEffect(Unit) { ... }', 'remember { runBlocking { ... } }', 'DisposableEffect without keys'],
    answer: 1,
    explain: '`LaunchedEffect` starts a coroutine tied to the composition; it cancels and restarts when its keys change.'
  },
  {
    kind: 'parsons',
    id: 'sen-5',
    prompt: 'Build a column with correct modifier order: padding must apply inside the clickable area.',
    lines: ['Column(', '    modifier = Modifier', '        .clickable { onOpen() }', '        .padding(16.dp)', ') {', '    Text("Enter")', '}'],
    explain: 'Modifier order matters: `.clickable` before `.padding` makes the whole padded area tappable; reversed, the padding falls outside the hit area.'
  },
  {
    kind: 'typed',
    id: 'sen-6',
    prompt: 'In a composable, collect a StateFlow named `uiState` from the viewModel into a state value. Write the full line (by-delegation).',
    accepted: [
      'val state by viewModel.uiState.collectAsState()',
      'val state by viewmodel.uistate.collectasstate()'
    ],
    explain: '`collectAsState()` bridges Flow → Compose state; `by` unwraps the State object. (With lifecycle-runtime, `collectAsStateWithLifecycle()` is the production choice.)'
  }
]

export const tracks: Partial<Record<SectionId, Track>> = {
  education: { id: 'education', title: 'Kotlin Basics', emberPerCorrect: 10, maxSparks: 3, perRun: 7, pool: academy },
  skills: {
    id: 'skills',
    title: 'Functions & Collections',
    emberPerCorrect: 10,
    maxSparks: 3,
    perRun: 8,
    pool: forge
  },
  ailab: { id: 'ailab', title: 'Objects & Patterns', emberPerCorrect: 10, maxSparks: 3, perRun: 8, pool: lab },
  experience: { id: 'experience', title: 'Coroutines & Flow', emberPerCorrect: 10, maxSparks: 3, perRun: 8, pool: clocktower },
  projects: { id: 'projects', title: 'The Compose Trial', emberPerCorrect: 10, maxSparks: 2, perRun: 8, pool: sentinel }
}


/**
 * Return the question pool for a biome at a given NG level.
 * Generated questions come from the HTML-generated question bank and are filtered
 * strictly by biome + NG tier. Handcrafted questions are kept only as curated
 * NG0 bonus content. Dedupe is ID-based; prompt-dedupe is intentionally avoided.
 */
export function getQuestionsForBiome(section: SectionId, ngLevel: number = 0): Challenge[] {
  const tier = (Math.min(3, Math.max(0, Math.floor(ngLevel))) as NgTier)
  const generated = getGeneratedQuestionsForBiome(section, tier)
  if (tier !== 0) return generated

  const track = tracks[section]
  if (!track) return generated

  const seenIds = new Set(generated.map((c) => c.id))
  const curated = track.pool.filter((c) => !seenIds.has(c.id))
  return [...generated, ...curated]
}

// Per-(biome:ng) recent-seen memory. Prevents the selector from replaying the
// same questions run-after-run. Ring buffer sized to ~40% of a full 25-tier
// pool so a player always sees fresh variety while never fully starving the
// smaller NG0 handcrafted pools.
const recentSeen = new Map<string, string[]>()
const RECENT_RATIO = 0.4
const RECENT_MIN = 4

function recentKey(section: SectionId, ngLevel: number): string {
  return `${section}:${ngLevel}`
}

function rememberIds(key: string, ids: string[], poolSize: number): void {
  const cap = Math.max(RECENT_MIN, Math.floor(poolSize * RECENT_RATIO))
  const prev = recentSeen.get(key) ?? []
  const merged = [...ids, ...prev].slice(0, cap)
  recentSeen.set(key, merged)
}

/** Test/debug helper — clears recent-seen memory (all biomes or one). */
export function resetRecentSeen(section?: SectionId, ngLevel?: number): void {
  if (section === undefined) { recentSeen.clear(); return }
  if (ngLevel === undefined) {
    for (const k of Array.from(recentSeen.keys())) if (k.startsWith(`${section}:`)) recentSeen.delete(k)
    return
  }
  recentSeen.delete(recentKey(section, ngLevel))
}

/**
 * Draw a fresh random trial set for one run. Random-with-memory:
 *  1. filter to biome+ngLevel pool
 *  2. drop questions in the recent-seen ring (unless the pool would empty)
 *  3. shuffle and slice `perRun`
 *  4. guarantee variety (at least one non-cloze when the pool has any)
 *  5. remember the drawn ids so the next run avoids them
 */
export function drawChallenges(section: SectionId, ngLevel: number = 0): Challenge[] {
  const pool = getQuestionsForBiome(section, ngLevel)
  const track = tracks[section]
  if (!track || pool.length === 0) return []

  const key = recentKey(section, ngLevel)
  const recent = new Set(recentSeen.get(key) ?? [])
  const fresh = pool.filter((c) => !recent.has(c.id))
  const candidates = fresh.length >= track.perRun ? fresh : pool
  const shuffled = shuffledLines(candidates)
  const drawn = shuffled.slice(0, Math.min(track.perRun, shuffled.length))
  const hasVariety = drawn.some((c) => c.kind !== 'cloze')
  if (!hasVariety) {
    const alt = shuffled.slice(track.perRun).find((c) => c.kind !== 'cloze')
      ?? pool.find((c) => c.kind !== 'cloze' && !drawn.some((d) => d.id === c.id))
    if (alt) drawn[drawn.length - 1] = alt
  }
  rememberIds(key, drawn.map((c) => c.id), pool.length)
  return drawn
}

// The Assassin's ambush: one hard, timed question. Win doubles carried embers.
export const assassinChallenge: Challenge = {
  kind: 'mc',
  id: 'ass-1',
  prompt: 'The blade at your throat asks: which statement about `lazy` is TRUE?',
  code: 'val heavy by lazy { buildIndex() }',
  options: [
    'buildIndex() runs at declaration time',
    'buildIndex() runs on first access, and the result is cached',
    'buildIndex() runs on every access',
    '`lazy` only works on var properties'
  ],
  answer: 1,
  explain: '`lazy` computes once on first read, then returns the cached value. It requires `val` — the value never changes after initialization.'
}

export const ASSASSIN_TIME_MS = 20_000
