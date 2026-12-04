import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { afterEach, test } from "node:test";

const assistantDir = new URL("./", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/lib/assistant/")) {
      specifier = new URL(`${specifier.split("/").at(-1)}.ts`, assistantDir)
        .href;
    } else if (specifier === "./redaction") {
      specifier = new URL("./redaction.ts", assistantDir).href;
    }
    return nextResolve(specifier, context);
  },
});

const { answerCurriculum } = await import("./curriculum.ts");
const { searchCurriculumWeb } = await import("./web-search.ts");
const originalFetch = globalThis.fetch;
const config = [
  "TAVILY_API_KEY",
  "SERPER_API_KEY",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_TOKEN",
];
const originalConfig = config.map((key) => process.env[key]);

afterEach(() => {
  globalThis.fetch = originalFetch;
  config.forEach((key, index) => {
    if (originalConfig[index] === undefined) delete process.env[key];
    else process.env[key] = originalConfig[index];
  });
});

const result = (title, url, content) => ({ title, url, content });

test("open-web fallback reads the pages it finds and strips contact details from queries", async () => {
  process.env.TAVILY_API_KEY = "test-key";
  delete process.env.SERPER_API_KEY;
  const source = result(
    "مرجع جغرافي",
    "https://example.org/area",
    "المساحة ٢٢ مليون كم²",
  );
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.Authorization, "Bearer test-key");
    const payload = JSON.parse(options.body);
    assert.equal(payload.query, "مساحة الاتحاد السوفيتي");
    if (String(url).endsWith("/search")) {
      assert.equal(payload.language, "ar");
      assert.equal(payload.include_domains, undefined);
      assert.equal(payload.exclude_domains, undefined);
      return Response.json({
        results: [
          { ...source, url: "javascript:alert(1)" },
          source,
          { ...source, title: "نفس الرابط" },
        ],
      });
    }
    assert.equal(url, "https://api.tavily.com/extract");
    assert.deepEqual(payload.urls, [source.url]);
    return Response.json({
      results: [{ url: source.url, raw_content: source.content }],
    });
  };

  assert.deepEqual(
    await searchCurriculumWeb(
      "مساحة الاتحاد السوفيتي 01012345678 name@example.org",
    ),
    [source],
  );
});

test("Google searches the open web and only passes through sources whose pages were read", async () => {
  process.env.TAVILY_API_KEY = "extract-key";
  process.env.SERPER_API_KEY = "google-key";
  const firstUrl = "https://example.org/unavailable";
  const secondUrl = "https://www.reddit.com/r/example/";
  const query = "how does photosynthesis work";
  const content = "Content found by reading the page.";
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push(url);
    const payload = JSON.parse(options.body);
    if (url === "https://google.serper.dev/search") {
      assert.equal(options.headers["X-API-KEY"], "google-key");
      assert.equal(payload.q, query);
      return Response.json({
        organic: [
          {
            title: "Unavailable page",
            link: firstUrl,
            snippet: "Unverified summary",
          },
          { title: "Relevant page", link: secondUrl },
        ],
      });
    }
    assert.equal(url, "https://api.tavily.com/extract");
    assert.equal(options.headers.Authorization, "Bearer extract-key");
    assert.deepEqual(payload.urls, [firstUrl, secondUrl]);
    assert.equal(payload.query, query);
    return Response.json({
      failed_results: [{ url: firstUrl }],
      results: [
        {
          url: "https://example.org/unrequested",
          raw_content: "Unrequested page",
        },
        { url: secondUrl, raw_content: content },
      ],
    });
  };

  assert.deepEqual(await searchCurriculumWeb(query), [
    result("Relevant page", secondUrl, content),
  ]);
  assert.deepEqual(requests, [
    "https://google.serper.dev/search",
    "https://api.tavily.com/extract",
  ]);
});

for (const crossCheck of [false, true]) {
  const description = crossCheck
    ? "uses a second search for statistics before composing the reply"
    : "retries when first results do not answer the question";

  test(description, async () => {
    config
      .filter((key) => key !== "SERPER_API_KEY")
      .forEach((key) => {
        process.env[key] = "test-key";
      });
    delete process.env.SERPER_API_KEY;
    const statuses = [];
    const searches = [];
    const source = result(
      "Historical reference",
      "https://example.org/area",
      "Its total area was 22.4 million km².",
    );
    globalThis.fetch = async (url, options) => {
      const payload = JSON.parse(options.body);
      if (String(url).endsWith("/embeddings")) {
        return Response.json({
          data: [{ index: 0, embedding: Array(1024).fill(0) }],
        });
      }
      if (String(url).endsWith("api.tavily.com/search")) {
        searches.push([payload.query, payload.search_depth]);
        return Response.json({
          results:
            payload.query === "مساحة الاتحاد السوفيتي"
              ? [
                  result(
                    "Political geography",
                    "https://example.org/geography",
                    "The USSR dissolved in 1991.",
                  ),
                ]
              : [source],
        });
      }
      if (String(url).endsWith("api.tavily.com/extract")) {
        const [pageUrl] = payload.urls;
        return Response.json({
          results: [
            {
              url: pageUrl,
              raw_content:
                pageUrl === source.url
                  ? source.content
                  : "The USSR dissolved in 1991.",
            },
          ],
        });
      }
      const { sources } = JSON.parse(payload.messages[1].content);
      const evidence = sources.find(({ title }) => title === source.title);
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify(
                evidence
                  ? {
                      answered: true,
                      answer: "المساحة حوالي ٢٢٫٤ مليون كم².",
                      sources: [evidence.id, 999, evidence.id],
                    }
                  : {
                      answered: false,
                      answer: "المصادر مفيهاش المساحة.",
                      sources: [1],
                    },
              ),
            },
          },
        ],
      });
    };

    const reply = await answerCurriculum(
      { rpc: async () => ({ data: [], error: null }) },
      "student",
      { id: "course", title: "جغرافيا", subject: "جغرافيا" },
      ["كلمني عن مساحات الاتحادالسوفيتي قديما"],
      undefined,
      { fullName: "طالب" },
      {
        queries: ["مساحة الاتحاد السوفيتي", "Soviet Union total area"],
        crossCheck,
        deadline: Date.now() + 30000,
        onSearchStart: () => statuses.push("searching"),
        onSourcesReady: () => statuses.push("answering"),
      },
    );

    assert.deepEqual(searches, [
      ["مساحة الاتحاد السوفيتي", "basic"],
      ["Soviet Union total area", crossCheck ? "basic" : "advanced"],
    ]);
    assert.deepEqual(
      statuses,
      crossCheck
        ? ["searching", "answering"]
        : ["searching", "answering", "searching", "answering"],
    );
    assert.deepEqual(reply, {
      answer: "المساحة حوالي ٢٢٫٤ مليون كم².",
      links: [{ label: source.title, href: source.url, source: true }],
    });
  });
}

test("a QR lesson retrieves its own sources without searching the entire course", async () => {
  process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
  process.env.CLOUDFLARE_API_TOKEN = "test-key";
  delete process.env.TAVILY_API_KEY;
  delete process.env.SERPER_API_KEY;
  const calls = [];
  const lesson = {
    lesson_id: "activated-lesson",
    lesson_title: "التجوية",
    content: "التجوية هي تفتت الصخور وتحللها في مكانها.",
  };

  globalThis.fetch = async (url, options) => {
    if (String(url).endsWith("/embeddings")) {
      return Response.json({
        data: [{ index: 0, embedding: Array(1024).fill(0) }],
      });
    }
    const payload = JSON.parse(options.body);
    const { sources } = JSON.parse(payload.messages[1].content);
    assert.deepEqual(sources, [
      {
        id: 1,
        kind: "lesson",
        title: lesson.lesson_title,
        text: lesson.content,
      },
    ]);
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              answered: true,
              answer: lesson.content,
              sources: [1],
            }),
          },
        },
      ],
    });
  };

  const reply = await answerCurriculum(
    {
      rpc: async (name, args) => {
        calls.push([
          name,
          args.target_course_id,
          args.target_lesson_id,
          args.requesting_student_id,
        ]);
        return { data: [lesson], error: null };
      },
    },
    "student",
    { id: "course", title: "جغرافيا", subject: "جغرافيا" },
    ["اشرح معنى التجوية"],
    lesson.lesson_title,
    { fullName: "طالب" },
    { queries: [], qrLessonId: lesson.lesson_id, deadline: Date.now() + 30000 },
  );

  assert.deepEqual(calls, [
    ["assistant_search_lesson", "course", lesson.lesson_id, "student"],
  ]);
  assert.deepEqual(reply, { answer: lesson.content });
});
