// Codex41 — district metadata (v0.2: zones instead of buildings).
// Internal SectionId values stay identical so state and routing keep working.

export type SectionId = 'projects' | 'skills' | 'ailab' | 'experience' | 'education' | 'about'

export interface PortfolioSection {
  id: SectionId
  num: string
  place: string
  label: string
  accent: string
  flavor: [string, string]
}

export const sections: Record<SectionId, PortfolioSection> = {
  education: {
    id: 'education',
    num: '01',
    place: 'THE ASHEN ARCHIVE',
    label: 'KOTLIN BASICS',
    accent: '#e8c06a',
    flavor: ['Lighting the reading candles…', 'Turning ash-gray pages…']
  },
  skills: {
    id: 'skills',
    num: '02',
    place: 'THE SCORCHED TEMPLE',
    label: 'FUNCTIONS & COLLECTIONS',
    accent: '#f0a03c',
    flavor: ['Walking the pillar maze…', 'Waking the temple fires…']
  },
  ailab: {
    id: 'ailab',
    num: '03',
    place: "THE ALCHEMIST'S HOLLOW",
    label: 'OBJECTS & PATTERNS',
    accent: '#e07a2e',
    flavor: ['Stirring the cauldron…', 'Distilling pure objects…']
  },
  experience: {
    id: 'experience',
    num: '04',
    place: 'THE THUNDER PYRAMID',
    label: 'COROUTINES & FLOW',
    accent: '#54c8ff',
    flavor: ['Storm gathering over the dunes…', 'Charging the obelisks…']
  },
  projects: {
    id: 'projects',
    num: '05',
    place: 'THE SENTINEL CORE',
    label: 'COMPOSE TRIAL',
    accent: '#54c8ff',
    flavor: ['Igniting the Sentinel core…', 'The final trial awakens…']
  },
  about: {
    id: 'about',
    num: '06',
    place: 'THE LAST TAVERN',
    label: 'THE INNKEEPER',
    accent: '#ffb35c',
    flavor: ['Pouring something warm…', 'Opening the ledger of deeds…']
  }
}

export const sectionOrder: SectionId[] = ['education', 'skills', 'ailab', 'experience', 'projects', 'about']
