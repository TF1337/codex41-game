import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const sourcePath = path.join(root, 'content', 'kotlin_trials_questions.html')
const targetPath = path.join(root, 'src', 'game', 'data', 'questionBank.ts')

const BIOMES = ['education', 'skills', 'ailab', 'experience', 'projects']
const DIFFICULTY = ['basic', 'intermediate', 'expert', 'master']

function readDataFromHtml(filePath) {
  const html = fs.readFileSync(filePath, 'utf8')
  const start = html.indexOf('const DATA = ')
  if (start < 0) throw new Error('Could not find `const DATA =` in source HTML')
  const arrayStart = html.indexOf('[', start)
  const arrayEnd = findMatching(html, arrayStart, '[', ']')
  return JSON.parse(html.slice(arrayStart, arrayEnd + 1))
}

function findMatching(text, start, open, close) {
  let depth = 0
  let quote = null
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      if (escaped) { escaped = false; continue }
      if (ch === '\\') { escaped = true; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if (ch === open) depth++
    if (ch === close) {
      depth--
      if (depth === 0) return i
    }
  }
  throw new Error(`Could not find matching ${close}`)
}

function extractExistingQuestionBank(filePath) {
  if (!fs.existsSync(filePath)) return {}
  const src = fs.readFileSync(filePath, 'utf8')
  const marker = 'export const questionBank'
  const start = src.indexOf(marker)
  if (start < 0) return {}
  const objectStart = src.indexOf('{', start)
  const objectEnd = findMatching(src, objectStart, '{', '}')
  try {
    return JSON.parse(src.slice(objectStart, objectEnd + 1))
  } catch {
    return {}
  }
}

function flattenById(bank) {
  const byId = new Map()
  for (const biome of Object.keys(bank ?? {})) {
    for (const tier of Object.keys(bank[biome] ?? {})) {
      for (const q of bank[biome][tier] ?? []) byId.set(q.id, q)
    }
  }
  return byId
}

function splitAnswers(value) {
  const text = String(value ?? '').trim()
  if (!text || text === '—') return []
  return text.split(/\s+\/\s+/).map((p) => p.trim()).filter(Boolean)
}

function normalize(value) {
  return String(value ?? '')
    .replace(/`/g, '')
    .replace(/"/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function makeChallenge(source, rich) {
  const base = {
    kind: source.kind,
    id: source.id,
    prompt: source.prompt
  }

  if (source.kind === 'mc') {
    const options = source.options ?? rich?.options ?? [source.answer, 'Not this one', 'Not this one either', 'Also incorrect']
    const expected = normalize(source.answer)
    const foundIndex = options.findIndex((option) => {
      const actual = normalize(option)
      return actual === expected || actual.includes(expected) || expected.includes(actual)
    })
    if (source.code ?? rich?.code) base.code = source.code ?? rich.code
    base.options = options
    base.answer = foundIndex >= 0 ? foundIndex : (typeof rich?.answer === 'number' ? rich.answer : 0)
  } else if (source.kind === 'cloze' || source.kind === 'typed') {
    base.code = source.code ?? rich?.code ?? `// ${source.prompt}\n___`
    base.accepted = [...new Set([...splitAnswers(source.answer), ...(rich?.accepted ?? [])])]
  } else if (source.kind === 'parsons') {
    // Parsons deliberately carries no `code`: the Challenge type forbids it on
    // this variant and the UI renders only the shuffled `lines`. See the guard
    // in buildBank() that enforces this at generation time.
    base.lines = String(source.answer ?? '').split('→').map((line) => line.trim()).filter(Boolean)
  } else {
    throw new Error(`Unsupported question kind ${source.kind} for ${source.id}`)
  }

  // Source HTML intentionally does not carry explanations yet.
  base.explain = ''
  return base
}

function buildBank(data, existingById) {
  const bank = Object.fromEntries(BIOMES.map((biome) => [biome, { 0: [], 1: [], 2: [], 3: [] }]))
  const meta = {}
  const seen = new Set()
  const errors = []

  for (const biomeBlock of data) {
    const biome = biomeBlock.biome
    if (!BIOMES.includes(biome)) errors.push(`Unknown biome: ${biome}`)
    for (const tier of biomeBlock.tiers ?? []) {
      const ngLevel = Number(tier.ng)
      if (![0, 1, 2, 3].includes(ngLevel)) errors.push(`Invalid NG level for ${biome}: ${tier.ng}`)
      for (const source of tier.questions ?? []) {
        if (!source.id) errors.push(`Question without id in ${biome}/NG${ngLevel}`)
        if (seen.has(source.id)) errors.push(`Duplicate question id: ${source.id}`)
        seen.add(source.id)
        const rich = existingById.get(source.id)
        bank[biome][ngLevel].push(makeChallenge(source, rich))
        meta[source.id] = {
          biome,
          ngLevel,
          difficulty: DIFFICULTY[ngLevel],
          questionType: source.kind
        }
      }
    }
  }

  // Guard: parsons must never carry `code` — the Challenge union forbids it on
  // that variant, so a stray code key would produce a type-breaking bank.
  for (const biome of Object.keys(bank)) {
    for (const tier of Object.keys(bank[biome])) {
      for (const q of bank[biome][tier]) {
        if (q.kind === 'parsons' && 'code' in q) {
          errors.push(`Parsons question ${q.id} must not carry a 'code' property`)
        }
      }
    }
  }

  if (errors.length) throw new Error(errors.join('\n'))
  return { bank, meta }
}

function serialize(bank, meta) {
  const fullBank = { ...bank, about: { 0: [], 1: [], 2: [], 3: [] } }
  return `// Auto-generated from kotlin_trials_questions.html. Do not hand-edit generated entries.\n` +
    `// HTML is the canonical source for question IDs, biome split, NG tier, prompt, and answer.\n` +
    `// Runtime-only details (code/options/lines) are hydrated from existing bank data when available.\n` +
    `// Explanations are intentionally empty for generated HTML questions; UI provides a fallback.\n\n` +
    `import type { Challenge } from './curriculum'\n` +
    `import type { SectionId } from './sections'\n\n` +
    `export type NgTier = 0 | 1 | 2 | 3\n` +
    `export type Difficulty = 'basic' | 'intermediate' | 'expert' | 'master'\n\n` +
    `export interface QuestionMeta {\n  biome: SectionId\n  ngLevel: NgTier\n  difficulty: Difficulty\n  questionType: 'mc' | 'cloze' | 'parsons' | 'typed'\n}\n\n` +
    `export type BiomePools = Record<NgTier, Challenge[]>\n\n` +
    `export const questionMeta: Record<string, QuestionMeta> = ${JSON.stringify(meta, null, 2)}\n\n` +
    `export const questionBank: Record<SectionId, BiomePools> = ${JSON.stringify(fullBank, null, 2)}\n\n` +
    `export const ngPools = questionBank\n\n` +
    `export function getGeneratedQuestionsForBiome(section: SectionId, ngLevel: number = 0): Challenge[] {\n` +
    `  const tier = Math.min(3, Math.max(0, Math.floor(ngLevel))) as NgTier\n` +
    `  return questionBank[section]?.[tier] ?? []\n` +
    `}\n\n` +
    `// Backwards-compatible NG0 exports. Prefer getGeneratedQuestionsForBiome().\n` +
    BIOMES.map((biome) => `export const bank_${biome}: Challenge[] = questionBank.${biome}[0]`).join('\n') +
    `\n`
}

const data = readDataFromHtml(sourcePath)
const existing = extractExistingQuestionBank(targetPath)
const { bank, meta } = buildBank(data, flattenById(existing))
fs.writeFileSync(targetPath, serialize(bank, meta), 'utf8')

console.log('Generated questionBank.ts from content/kotlin_trials_questions.html')
for (const biome of BIOMES) {
  console.log(`${biome}:`, [0, 1, 2, 3].map((ng) => `NG${ng}=${bank[biome][ng].length}`).join(', '))
}
console.log(`Total generated questions: ${Object.keys(meta).length}`)
