import { z } from "zod";

const defaultChatModel = "@cf/google/gemma-4-26b-a4b-it";
const embeddingModel = "@cf/baai/bge-m3";
const embeddingDimensions = 1024;

export const assistantAnswerSchema = z.object({
  answer: z.string().trim().min(1).max(5000),
  sources: z.array(z.number().int().positive()).max(5),
});

async function callWorkersAI(path: string, body: object, timeout = 25000) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken) {
    throw new Error("Cloudflare Workers AI is not configured.");
  }

  const baseUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai`;
  const response = await fetch(`${baseUrl}/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
  });

  if (!response.ok) {
    throw new Error(`Workers AI returned HTTP ${response.status}.`);
  }

  return response.json() as Promise<unknown>;
}

export async function embedAssistantText(text: string[], timeout = 15000) {
  const response = await callWorkersAI(
    "v1/embeddings",
    {
      model: embeddingModel,
      input: text,
    },
    timeout,
  );
  const { data } = z
    .object({
      data: z.array(
        z.object({
          index: z.number().int().nonnegative(),
          embedding: z.array(z.number()).length(embeddingDimensions),
        }),
      ),
    })
    .parse(response);

  const embeddings = data.sort((first, second) => first.index - second.index);
  if (
    embeddings.length !== text.length ||
    embeddings.some((item, index) => item.index !== index)
  ) {
    throw new Error("Workers AI returned incomplete embeddings.");
  }
  return embeddings.map(({ embedding }) => JSON.stringify(embedding));
}

export async function generateAssistantJson(
  instructions: string,
  context: object,
  maxTokens: number,
  timeout = 25000,
) {
  const model = process.env.CLOUDFLARE_AI_CHAT_MODEL || defaultChatModel;
  const response = await callWorkersAI(
    "v1/chat/completions",
    {
      model,
      stream: false,
      temperature: 0.2,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      // Gemma can spend the entire completion budget on reasoning before emitting JSON.
      ...(model === defaultChatModel && {
        chat_template_kwargs: { enable_thinking: false },
      }),
      messages: [
        {
          role: "system",
          content: instructions,
        },
        { role: "user", content: JSON.stringify(context) },
      ],
    },
    timeout,
  );

  const { choices } = z
    .object({
      choices: z
        .array(z.object({ message: z.object({ content: z.string() }) }))
        .min(1),
    })
    .parse(response);

  return JSON.parse(choices[0].message.content.trim()) as unknown;
}

export async function generateAssistantAnswer(
  instructions: string,
  context: object,
) {
  return assistantAnswerSchema.parse(
    await generateAssistantJson(
      `${instructions}\nأرجع JSON فقط بالشكل {"answer":"نص الإجابة","sources":[1]}.`,
      context,
      750,
    ),
  );
}
