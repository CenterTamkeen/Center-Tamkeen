import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.TAVILY_API_KEY;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiKey === undefined) {
    delete process.env.TAVILY_API_KEY;
  } else {
    process.env.TAVILY_API_KEY = originalApiKey;
  }
});

test("retries an empty curriculum search with a focused query", async () => {
  process.env.TAVILY_API_KEY = "test-key";
  const queries = [];
  globalThis.fetch = async (_url, options) => {
    queries.push(JSON.parse(options.body).query);
    const results =
      queries.length === 1
        ? []
        : [
            {
              title: "نتيجة بحث",
              url: "https://example.com/curriculum",
              content: "معلومة موثوقة من نتيجة البحث.",
            },
          ];

    return new Response(JSON.stringify({ results }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const { searchCurriculumWeb } = await import("./web-search.ts");
  const results = await searchCurriculumWeb("بحث شامل", "بحث مركز");

  assert.deepEqual(queries, ["بحث شامل", "بحث مركز"]);
  assert.equal(results.length, 1);
  assert.equal(results[0].content, "معلومة موثوقة من نتيجة البحث.");
});

test("does not retry when the initial curriculum search has results", async () => {
  process.env.TAVILY_API_KEY = "test-key";
  const queries = [];
  globalThis.fetch = async (_url, options) => {
    queries.push(JSON.parse(options.body).query);
    return new Response(
      JSON.stringify({
        results: [
          {
            title: "نتيجة بحث",
            url: "https://example.com/curriculum",
            content: "معلومة موثوقة من نتيجة البحث.",
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const { searchCurriculumWeb } = await import("./web-search.ts");
  await searchCurriculumWeb("بحث شامل", "بحث مركز");

  assert.deepEqual(queries, ["بحث شامل"]);
});

test("keeps the search provider's answer when it returns no result snippets", async () => {
  process.env.TAVILY_API_KEY = "test-key";
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        answer: "ملخص موثوق من نتائج البحث.",
        results: [],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  const { searchCurriculumWeb } = await import("./web-search.ts");
  const results = await searchCurriculumWeb("بحث شامل");

  assert.equal(results.length, 1);
  assert.equal(results[0].content, "ملخص موثوق من نتائج البحث.");
});
