// Compatibility shim: the HTML-generated questionBank is now the single runtime source.
// Keep this module so older imports do not recreate a second generated bank.

export {
  questionBank as ngPools,
  questionMeta,
  getGeneratedQuestionsForBiome,
  type Difficulty,
  type NgTier,
  type QuestionMeta
} from './questionBank'
