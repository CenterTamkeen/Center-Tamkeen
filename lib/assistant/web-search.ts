import { z } from "zod";

export class AssistantWebSearchError extends Error {
  readonly reason: "not_configured" | "unavailable";

  constructor(reason: "not_configured" | "unavailable") {
    super(`Assistant web search is ${reason}.`);
    this.name = "AssistantWebSearchError";
    this.reason = reason;
  }
}

const searchResponseSchema = z.object({
  answer: z.string().trim().min(1).max(4000).nullish(),
  results: z.array(
    z.object({
      title: z.string().trim().min(1).max(300),
      url: z
        .string()
        .url()
        .refine(
          (value) =>
            value.startsWith("https://") || value.startsWith("http://"),
        ),
      content: z.string().trim().min(1).max(4000),
    }),
  ),
});

export type AssistantWebSource = {
  title: string;
  url: string;
  content: string;
};

async function requestSearch(query: string): Promise<AssistantWebSource[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new AssistantWebSearchError("not_configured");

  let response: Response;
  try {
    response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query: query.slice(0, 1200),
        search_depth: "basic",
        topic: "general",
        max_results: 5,
        chunks_per_source: 2,
        include_answer: true,
        include_raw_content: false,
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new AssistantWebSearchError("unavailable");
  }

  if (!response.ok) {
    throw new AssistantWebSearchError("unavailable");
  }

  const body = await response.json().catch(() => null);
  const parsed = searchResponseSchema.safeParse(body);
  if (!parsed.success) throw new AssistantWebSearchError("unavailable");
  const { answer, results } = parsed.data;
  return [
    ...(answer
      ? [
          {
            title: "ملخص نتائج البحث",
            url: results[0]?.url ?? "https://tavily.com",
            content: answer,
          },
        ]
      : []),
    ...results,
  ];
}

export async function searchCurriculumWeb(
  query: string,
  fallbackQuery?: string,
): Promise<AssistantWebSource[]> {
  const results = await requestSearch(query);
  if (results.length || !fallbackQuery || fallbackQuery === query) {
    return results;
  }

  return requestSearch(fallbackQuery);
}
