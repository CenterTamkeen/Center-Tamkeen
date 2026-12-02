const egyptianMobilePattern =
  /(?<![\p{Nd}])(?:\+?20[ -]?1[0125]|0020[ -]?1[0125]|01[0125])(?:[ -]?\p{Nd}){8}(?![\p{Nd}])/gu;

export function redactAssistantQuestion(question: string) {
  return question
    .replace(egyptianMobilePattern, "[رقم مخفي]")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[بريد مخفي]");
}
