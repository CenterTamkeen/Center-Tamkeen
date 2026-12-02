const contextDependentFollowUpPattern =
  /^(?:(?:طيب|طب)\s*)?(?:كمل(?:\s+(?:الشرح|بقى))?|كمّل|أكمل|اكمل|ليه|لماذا|ازاي|إزاي|كيف|وضح(?:\s+(?:أكتر|أكثر))?|اشرح(?:\s+(?:أكتر|أكثر))?|فهمني|مثال(?:\s+(?:تاني|آخر|اخر))?|والسبب|ماذا بعد|ثم ماذا)(?:\s+(?:ده|دي|دا|ذلك|هذا|هذه|كده))?[\s؟?!.،]*$/iu;

const contextualReferencePattern =
  /^(?:(?:طيب|طب)\s*)?(?:(?:هل\s+)?(?:ده|دي|دا|ذلك|هذا|هذه)|(?:وده|ودي|ودا|وذلك|وهذا|وهذه))(?:\s+(?:صحيح|صح|مظبوط|كده|كذا|معناه|المقصود))?[\s؟?!.،]*$/iu;

export function getCurriculumContextQuestions(questions: string[]) {
  const lastQuestion = questions.at(-1);
  if (!lastQuestion) return [];

  const normalizedQuestion = lastQuestion.trim();
  const isContextDependent =
    contextDependentFollowUpPattern.test(normalizedQuestion) ||
    contextualReferencePattern.test(normalizedQuestion);

  return isContextDependent && questions.length > 1
    ? questions.slice(-2)
    : [lastQuestion];
}
