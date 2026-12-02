import { z } from "zod";

import { redactAssistantQuestion } from "./redaction";

export class AssistantWebSearchError extends Error {
  readonly reason: "not_configured" | "unavailable";

  constructor(reason: "not_configured" | "unavailable") {
    super(`Assistant web search is ${reason}.`);
    this.name = "AssistantWebSearchError";
    this.reason = reason;
  }
}

const sourceTitle = z.string().trim().min(1);
const sourceUrl = z
  .url({ protocol: /^https?$/, normalize: true })
  .refine((value) => {
    const { username, password } = new URL(value);
    return !username && !password;
  });

const tavilyResultsSchema = z.object({ results: z.array(z.unknown()) });
const tavilyListingSchema = z.object({ title: sourceTitle, url: sourceUrl });
const googleResultsSchema = z.object({
  organic: z.array(z.unknown()).default([]),
});
const googleListingSchema = z.object({ title: sourceTitle, link: sourceUrl });
const extractedPageSchema = z.object({
  url: sourceUrl,
  raw_content: z.string().trim().min(1),
});

const maxWebPages = 5;

type WebSource = { title: string; url: string; content: string };

export function normalizeWebQuery(query: string) {
  return redactAssistantQuestion(query)
    .replaceAll("[رقم مخفي]", " ")
    .replaceAll("[بريد مخفي]", " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
}

async function postSearchRequest(
  url: string,
  headers: Record<string, string>,
  payload: object,
  signal: AbortSignal,
): Promise<unknown> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      redirect: "error",
      signal,
    });
    if (!response.ok) throw new AssistantWebSearchError("unavailable");
    return await response.json();
  } catch {
    throw new AssistantWebSearchError("unavailable");
  }
}

export async function searchCurriculumWeb(
  query: string,
  depth: "basic" | "advanced" = "basic",
  timeout = 10000,
): Promise<WebSource[]> {
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  if (!tavilyKey) throw new AssistantWebSearchError("not_configured");

  query = normalizeWebQuery(query);
  if (!/[\p{L}\p{N}]/u.test(query)) return [];

  const deadline = Date.now() + timeout;
  const signal = AbortSignal.timeout(timeout);
  const language = /\p{Script=Arabic}/u.test(query) ? "ar" : "en";
  const tavilyHeaders = { Authorization: `Bearer ${tavilyKey}` };
  const serperKey = process.env.SERPER_API_KEY?.trim();
  const listings = new Map<string, string>();

  if (serperKey) {
    const payload = await postSearchRequest(
      "https://google.serper.dev/search",
      { "X-API-KEY": serperKey },
      { q: query, gl: "eg", hl: language, num: maxWebPages },
      signal,
    );
    const parsed = googleResultsSchema.safeParse(payload);
    if (!parsed.success) throw new AssistantWebSearchError("unavailable");
    for (const match of parsed.data.organic) {
      const listing = googleListingSchema.safeParse(match);
      if (listing.success && !listings.has(listing.data.link)) {
        listings.set(listing.data.link, listing.data.title);
      }
    }
  } else {
    const payload = await postSearchRequest(
      "https://api.tavily.com/search",
      tavilyHeaders,
      {
        query,
        search_depth: depth,
        topic: "general",
        language,
        max_results: maxWebPages,
        safe_search: true,
      },
      signal,
    );
    const parsed = tavilyResultsSchema.safeParse(payload);
    if (!parsed.success) throw new AssistantWebSearchError("unavailable");
    for (const match of parsed.data.results) {
      const listing = tavilyListingSchema.safeParse(match);
      if (listing.success && !listings.has(listing.data.url)) {
        listings.set(listing.data.url, listing.data.title);
      }
    }
  }

  const urls = [...listings.keys()].slice(0, maxWebPages);
  if (!urls.length) return [];

  const extracted = await postSearchRequest(
    "https://api.tavily.com/extract",
    tavilyHeaders,
    {
      urls,
      query,
      extract_depth: depth,
      chunks_per_source: 2,
      format: "text",
      timeout: Math.min(60, Math.max(1, (deadline - Date.now() - 750) / 1000)),
    },
    signal,
  );
  const parsed = tavilyResultsSchema.safeParse(extracted);
  if (!parsed.success) throw new AssistantWebSearchError("unavailable");

  const pageContents = new Map<string, string>();
  for (const match of parsed.data.results) {
    const page = extractedPageSchema.safeParse(match);
    if (page.success) pageContents.set(page.data.url, page.data.raw_content);
  }

  return urls.flatMap((url) => {
    const content = pageContents.get(url);
    const title = listings.get(url);
    return title && content
      ? [{ title: title.slice(0, 300), url, content: content.slice(0, 2500) }]
      : [];
  });
}
