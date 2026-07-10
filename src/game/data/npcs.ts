// Codex41 — NPC personas per district.
// Pure data. Each district keeper speaks in short, Dark Souls-flavored lines.
// The characters map onto the Dark Atelier concept sheets:
//   Forge → The Flame-Bearer · Clocktower → The Lightning-Bearer
//   Lab → The Veiled Alchemist · plus The Assassin as ambush event.

import type { SectionId } from './sections'

export interface Npc {
  name: string
  epithet: string
  glyph: string // single character rendered as the portrait sigil
  intro: string[]
  correct: string[]
  wrong: string[]
  cleared: string
  failed: string
  locked: string
}

export const npcs: Record<SectionId, Npc> = {
  education: {
    name: 'The Archivist',
    epithet: 'Keeper of the First Tome',
    glyph: '✦',
    intro: [
      'Another seeker of the Codex. Very well — show me you can hold a value without dropping it.',
      'The first pages are the sharpest. Read carefully, answer once.'
    ],
    correct: ['So it is written.', 'The ink approves.', 'Correct. The tome turns its own page.'],
    wrong: ['The margin fills with your mistake.', 'No. Read again — the answer was already on the page.'],
    cleared: 'The first tome closes behind you. The Scorched Temple has heard of you already.',
    failed: 'The tome slams shut. Your embers scatter at my door — earn them back.',
    locked: ''
  },
  skills: {
    name: 'The Flame-Bearer',
    epithet: 'Keeper of the Scorched Temple',
    glyph: '🜂',
    intro: [
      'Steel does not forgive hesitation. Neither do I. The anvil is timed, seeker.',
      'Bring me functions, not excuses. Strike quickly — cold iron teaches nothing.'
    ],
    correct: ['A clean strike.', 'The metal sings.', 'Forged true.'],
    wrong: ['The blade cracks. Again.', 'You struck cold iron. A spark dies.'],
    cleared: 'Forged true in temple fire. The Alchemist in the Hollow expects sharper hands than yours. Prove them wrong.',
    failed: 'The forge devours careless work. Your embers glow in my ashes — return for them.',
    locked: 'The temple fires are cold for you. The Archive decides who is worth burning for.'
  },
  ailab: {
    name: 'The Veiled Alchemist',
    epithet: 'Keeper of the Hollow',
    glyph: '🜍',
    intro: [
      'Impure classes poison the whole cauldron. Show me sealed hierarchies and honest data.',
      'In my lab, an object is a promise. Break your promises and the glass breaks with them.'
    ],
    correct: ['The mixture holds.', 'Distilled. Pure.', 'Yes — no leaks in that vessel.'],
    wrong: ['The vial shatters. One spark less.', 'Contaminated. Start the reaction again.'],
    cleared: 'You brew cleaner than you look. The storm over the pyramid suspends more than time — go.',
    failed: 'The cauldron boils over. Your embers sink into the residue at my doorstep.',
    locked: 'The Hollow stays veiled. The Flame-Bearer has not vouched for you.'
  },
  experience: {
    name: 'The Lightning-Bearer',
    epithet: 'Keeper of the Thunder Pyramid',
    glyph: '🜁',
    intro: [
      'Threads are lightning: block one and the storm dies. Suspend, do not stop.',
      'I measure seekers in cancelled scopes and leaked jobs. Show me neither.'
    ],
    correct: ['The current flows.', 'Suspended, not stopped. Good.', 'The gears keep time with you.'],
    wrong: ['You blocked the storm. It remembers.', 'A leaked coroutine howls in the tower. Spark lost.'],
    cleared: 'Time bends for you now. Only the Core remains — it does not bend for anyone.',
    failed: 'The storm strikes your run down. Your embers arc into the sand outside.',
    locked: 'The pyramid counts those who left the Hollow standing. It has not counted you.'
  },
  projects: {
    name: 'The Sentinel',
    epithet: 'The Core Itself',
    glyph: '◈',
    intro: [
      'FOUR KEEPERS VOUCH FOR YOU. THEIR WORD MEANS NOTHING HERE. RECOMPOSE OR BE DISCARDED.',
      'STATE FLOWS DOWN. EVENTS FLOW UP. FAILURES FLOW OUT. BEGIN.'
    ],
    correct: ['ACCEPTED.', 'THE TREE RECOMPOSES AROUND YOU.', 'STABLE. CONTINUE.'],
    wrong: ['REJECTED. A SPARK IS GARBAGE-COLLECTED.', 'RECOMPOSITION FAILED.'],
    cleared: 'TRIAL COMPLETE. THE TOWN IS YOURS, COMPOSER. THE INNKEEPER KEEPS YOUR LEGEND.',
    failed: 'DISCARDED. YOUR EMBERS ORBIT THE CORE. RETURN WHEN YOU ARE STABLE.',
    locked: 'THE CORE ADMITS ONLY THOSE VOUCHED FOR BY ALL FOUR KEEPERS.'
  },
  about: {
    name: 'The Innkeeper',
    epithet: 'Keeper of the Ledger',
    glyph: '🍺',
    intro: [
      'Sit down, seeker. Every ember earned and every death died — it is all in my ledger.',
      'The keepers talk about you, you know. Want to see what the ledger says?'
    ],
    correct: [],
    wrong: [],
    cleared: '',
    failed: '',
    locked: ''
  }
}

export const assassinNpc: Npc = {
  name: 'The Assassin',
  epithet: 'Uninvited',
  glyph: '🗡',
  intro: [
    'Sssh. Those embers you carry — hand them over, or answer one question of mine. Fast. Wrong, and I take half.',
    'A blade in the fog. One question. Twenty seconds. Double or half — choose by answering.'
  ],
  correct: ['…Impressive. Keep them. Keep double.', 'Tch. The fog owes you now.'],
  wrong: ['Half is mine. The fog swallows the rest of your pride.', 'Too slow, too wrong. I take my cut.'],
  cleared: '',
  failed: '',
  locked: ''
}
