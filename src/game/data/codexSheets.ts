// Codex41 — Codex Sheet catalogue.
// Sheets are compact knowledge cards, NOT answer keys. NG0 Basic sheets are
// hand-authored below; NG+ tiers use compact placeholder bodies until their
// detailed notes are written.

import type { BiomeId, NgLevel } from "./biomes";
import { BIOME_IDS, NG_LEVELS } from "./biomes";

export type CodexSection =
  { heading: string; bullets: string[] } | { heading: string; code: string };

export interface CodexSheet {
  biome: BiomeId;
  ngLevel: NgLevel;
  title: string;
  cost: number;
  available: boolean;
  body: CodexSection[];
}

const TIER_TITLES: Record<NgLevel, string> = {
  0: "Basic Codex Sheet",
  1: "Advanced Codex Sheet",
  2: "Expert Codex Sheet",
  3: "Master Codex Sheet",
};

const BIOME_TIER_COST: Record<NgLevel, number> = {
  0: 50,
  1: 150,
  2: 250,
  3: 350,
};

// ── hand-authored NG0 bodies ────────────────────────────────────────────────
const basicBodies: Record<BiomeId, CodexSection[]> = {
  education: [
    {
      heading: "Values & variables",
      bullets: [
        "val = read-only reference (preferred).",
        "var = mutable reference (justify every use).",
        "Types are inferred; annotate when it improves clarity.",
      ],
    },
    {
      heading: "Null safety",
      bullets: [
        "?. short-circuits to null instead of throwing.",
        "?: (Elvis) returns the left value unless it is null, else the right.",
        "!! turns a null into a crash — only when you truly own the invariant.",
      ],
    },
    {
      heading: "Control flow",
      bullets: [
        "`when` without a subject picks the first true branch.",
        "`when` used as an expression must be exhaustive.",
        "1..3 is inclusive; use 1 until 3 (or 1..<3) for exclusive.",
      ],
    },
    {
      heading: "String templates",
      code: 'val name = "Freek"\nprintln("Hello, $name!")\nprintln("Length: ${name.length}")',
    },
    {
      heading: "Common mistake",
      bullets: [
        "Reaching for var when val works — mutation is a smell.",
        "Forgetting `else` in a `when` expression.",
        "Confusing 1..3 with 1 until 3.",
      ],
    },
  ],
  skills: [
    {
      heading: "Decide which collection call to use",
      bullets: [
        "map — return a NEW list of transformed items.",
        "filter — keep items matching a predicate.",
        "forEach — perform an action; returns no list.",
        "first / firstOrNull — first match in order.",
        "sum / sumOf { } — aggregate to a single number.",
      ],
    },
    {
      heading: "Lambdas",
      bullets: [
        "Single-parameter lambdas expose the value as `it`.",
        "Trailing lambdas can move outside the parentheses.",
        "Return values are the last expression of the lambda.",
      ],
    },
    {
      heading: "Functions",
      code: 'fun greet(name: String = "traveler"): Unit {\n    println("Hello, $name")\n}',
    },
    {
      heading: "Extension functions",
      code: 'fun String.shout(): String = this.uppercase() + "!"',
    },
    {
      heading: "Common mistake",
      bullets: [
        "Using `map` when you only need side effects — reach for `forEach`.",
        "Using `forEach` when you actually need a new list — reach for `map`.",
        "`first { }` throws when nothing matches; use `firstOrNull { }` when zero results are legal.",
      ],
    },
  ],
  ailab: [
    {
      heading: "Class kinds",
      bullets: [
        "class — normal reference type.",
        "data class — value type: equals / hashCode / toString / copy for free.",
        "object — language-level singleton (lazy, thread-safe).",
        "sealed class — closed hierarchy: enables exhaustive `when`.",
      ],
    },
    {
      heading: "Primary constructor properties",
      code: "class Vial(val volume: Int)\n// `val` in the header makes it a property.",
    },
    {
      heading: "Companion object",
      bullets: [
        "Holds factories and constants that belong to the class, not the instance.",
        "Access as `Vial.create(...)` — no instance required.",
      ],
    },
    {
      heading: "Interfaces",
      code: 'interface Brewable { fun brew(): String }\nclass Elixir : Brewable {\n    override fun brew() = "Done"\n}',
    },
    {
      heading: "Common mistake",
      bullets: [
        "Using a normal class when equality-by-value matters — pick data class.",
        "Storing a singleton in a global var instead of `object`.",
        "Forgetting `override` when implementing an interface.",
      ],
    },
  ],
  experience: [
    {
      heading: "suspend, launch, async",
      bullets: [
        "`suspend` marks a function that may pause without blocking a thread.",
        "`launch` — fire-and-forget; returns a Job.",
        "`async` — returns a Deferred; pair with `await` for a value.",
      ],
    },
    {
      heading: "Scopes",
      bullets: [
        "viewModelScope — cancelled when the ViewModel clears.",
        "lifecycleScope — cancelled when the lifecycle owner dies.",
        "Never launch on GlobalScope in app code.",
      ],
    },
    {
      heading: "Flow",
      code: "val ticks = flow {\n    emit(1)\n    delay(1000)\n    emit(2)\n}",
    },
    {
      heading: "StateFlow pair",
      code: "private val _time = MutableStateFlow(0)\nval time: StateFlow<Int> = _time.asStateFlow()",
    },
    {
      heading: "Common mistake",
      bullets: [
        "Calling Thread.sleep in a coroutine — use `delay` so the thread stays free.",
        "Exposing MutableStateFlow to the UI — expose the read-only StateFlow.",
        "Using `launch` when you need a value back — use `async` / `await`.",
      ],
    },
  ],
  projects: [
    {
      heading: "Composable basics",
      bullets: [
        "@Composable functions build UI and can only be called from other composables.",
        "Recomposition re-runs the function; keep it side-effect free.",
        "State that must survive recomposition goes in `remember { ... }`.",
      ],
    },
    {
      heading: "State hoisting",
      bullets: [
        "State flows DOWN as parameters.",
        "Events flow UP as lambdas.",
        "Stateless composables are easier to preview and test.",
      ],
    },
    {
      heading: "Effects",
      bullets: [
        "LaunchedEffect(key) — coroutine tied to composition; restarts when key changes.",
        "DisposableEffect — for subscriptions that need cleanup.",
        "SideEffect — for pushing state to non-Compose systems on each recomposition.",
      ],
    },
    {
      heading: "Modifier order matters",
      code: 'Column(\n    modifier = Modifier\n        .clickable { onOpen() }\n        .padding(16.dp)\n) { Text("Enter") }\n// .clickable BEFORE .padding => whole padded area is tappable.',
    },
    {
      heading: "Flow → Compose",
      code: "val state by viewModel.uiState.collectAsState()\n// production: collectAsStateWithLifecycle()",
    },
    {
      heading: "Common mistake",
      bullets: [
        "Forgetting `remember` — state resets on every recomposition.",
        "Reversing modifier order so padding falls outside the hit area.",
        "Doing heavy work directly inside a composable body.",
      ],
    },
  ],
};

const BIOME_LABEL: Record<BiomeId, string> = {
  education: "Archive",
  skills: "Temple",
  ailab: "Alchemist's Hollow",
  experience: "Thunder Pyramid",
  projects: "Sentinel Core",
};

function fallbackBodyFor(ngLevel: NgLevel): CodexSection[] {
  const tier = TIER_TITLES[ngLevel];
  return [
    {
      heading: `${tier} notes`,
      bullets: [
        "This Codex tier is active for the current NG+ layer.",
        "Detailed notes are still being written, but the sheet is intentionally unlockable now.",
        "Use it as a marker that this biome has moved to the next question tier.",
      ],
    },
  ];
}

// ── build the catalogue ─────────────────────────────────────────────────────
export const codexSheets: CodexSheet[] = (() => {
  const out: CodexSheet[] = [];
  for (const biome of BIOME_IDS) {
    for (const ngLevel of NG_LEVELS) {
      out.push({
        biome,
        ngLevel,
        title: `${BIOME_LABEL[biome]} ${TIER_TITLES[ngLevel]}`,
        cost: BIOME_TIER_COST[ngLevel],
        available: true,
        body: ngLevel === 0 ? basicBodies[biome] : fallbackBodyFor(ngLevel),
      });
    }
  }
  return out;
})();

export function getSheet(biome: BiomeId, ngLevel: NgLevel): CodexSheet | undefined {
  return codexSheets.find((s) => s.biome === biome && s.ngLevel === ngLevel);
}

export function sheetsForBiome(biome: BiomeId): CodexSheet[] {
  return codexSheets.filter((s) => s.biome === biome);
}

export function biomeLabel(biome: BiomeId): string {
  return BIOME_LABEL[biome];
}
