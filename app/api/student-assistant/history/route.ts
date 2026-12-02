import { NextResponse } from "next/server";
import { z } from "zod";

import type { AssistantReply } from "@/lib/assistant/contracts";
import { assistantsEnabled } from "@/lib/assistant/config";
import {
  fallbackConversationTitle,
  generateConversationTitle,
  newConversationTitle,
} from "@/lib/assistant/conversation-title";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

const historyModes = ["support", "curriculum"] as const;
const createSchema = z.object({
  action: z.literal("create"),
  mode: z.enum(historyModes),
});
const appendSchema = z.object({
  action: z.literal("append"),
  mode: z.enum(historyModes),
  conversationId: z.uuid(),
  question: z.string().trim().min(1).max(1200),
  reply: z.object({ answer: z.string().min(1).max(5000) }).passthrough(),
});

function fail(error: string, status = 400) {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

async function getStudentClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return { error: fail("سجّل الدخول بحساب طالب عشان تفتح محادثاتك.", 401) };
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (profile?.role !== "student")
    return { error: fail("المحادثات محفوظة لحسابات الطلاب فقط.", 403) };
  return { supabase, profileId: user.id };
}

export async function GET(request: Request) {
  if (!assistantsEnabled()) return fail("مساعد تمكين غير متاح حاليًا.", 503);
  const mode = z
    .enum(historyModes)
    .safeParse(new URL(request.url).searchParams.get("mode"));
  if (!mode.success) return fail("اختار قسم المحادثات.");
  try {
    const student = await getStudentClient();
    if (student.error) return student.error;
    const { data: conversations, error } = await student.supabase
      .from("assistant_conversations")
      .select("id, title, mode, created_at, updated_at")
      .eq("profile_id", student.profileId)
      .eq("mode", mode.data)
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    const ids = (conversations ?? []).map(({ id }) => id);
    const { data: messages, error: messagesError } = ids.length
      ? await student.supabase
          .from("assistant_conversation_messages")
          .select("id, conversation_id, question, reply, created_at")
          .in("conversation_id", ids)
          .order("created_at", { ascending: true })
      : { data: [], error: null };
    if (messagesError) throw messagesError;
    const grouped = new Map<string, typeof messages>();
    for (const message of messages ?? []) {
      const current = grouped.get(message.conversation_id) ?? [];
      current.push(message);
      grouped.set(message.conversation_id, current);
    }
    const history = await Promise.all(
      (conversations ?? []).map(async (conversation) => {
        const entries = grouped.get(conversation.id);
        if (!entries?.length) return null;

        let title = conversation.title;
        if (title === newConversationTitle) {
          title = fallbackConversationTitle(entries[0].question);
          await student.supabase
            .from("assistant_conversations")
            .update({ title })
            .eq("id", conversation.id)
            .eq("profile_id", student.profileId)
            .eq("title", newConversationTitle);
        }

        return {
          ...conversation,
          title,
          exchanges: entries.map(({ question, reply }) => ({
            question,
            reply: reply as unknown as AssistantReply,
          })),
        };
      }),
    );
    return NextResponse.json(
      {
        conversations: history.filter((conversation) => conversation !== null),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return fail("تعذّر تحميل محادثاتك دلوقتي. جرّب تاني.", 503);
  }
}

export async function POST(request: Request) {
  if (!assistantsEnabled()) return fail("مساعد تمكين غير متاح حاليًا.", 503);
  const body: unknown = await request.json().catch(() => null);
  const create = createSchema.safeParse(body);
  const append = appendSchema.safeParse(body);
  if (!create.success && !append.success)
    return fail("بيانات المحادثة مش سليمة.");
  try {
    const student = await getStudentClient();
    if (student.error) return student.error;
    if (create.success) {
      const { data, error } = await student.supabase
        .from("assistant_conversations")
        .insert({ profile_id: student.profileId, mode: create.data.mode })
        .select("id")
        .single();
      if (error) throw error;
      return NextResponse.json({ id: data.id }, { status: 201 });
    }

    const input = appendSchema.parse(body);
    const { data: conversation, error: lookupError } = await student.supabase
      .from("assistant_conversations")
      .select("id, title, mode")
      .eq("id", input.conversationId)
      .eq("profile_id", student.profileId)
      .eq("mode", input.mode)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!conversation) return fail("المحادثة دي مش موجودة في حسابك.", 404);
    const title =
      conversation.title === newConversationTitle
        ? await generateConversationTitle(input.question)
        : conversation.title;
    const { error: insertError } = await student.supabase
      .from("assistant_conversation_messages")
      .insert({
        conversation_id: conversation.id,
        question: input.question,
        reply: input.reply as unknown as Json,
      });
    if (insertError) throw insertError;
    const updatedAt = new Date().toISOString();
    if (title !== conversation.title) {
      const named = await student.supabase
        .from("assistant_conversations")
        .update({ title, updated_at: updatedAt })
        .eq("id", conversation.id)
        .eq("profile_id", student.profileId)
        .eq("title", newConversationTitle)
        .select("title")
        .maybeSingle();
      if (named.error) throw named.error;
      if (named.data) return NextResponse.json({ ok: true, ...named.data });
    }
    const updated = await student.supabase
      .from("assistant_conversations")
      .update({ updated_at: updatedAt })
      .eq("id", conversation.id)
      .eq("profile_id", student.profileId)
      .select("title")
      .single();
    if (updated.error) throw updated.error;
    return NextResponse.json({ ok: true, ...updated.data });
  } catch {
    return fail("تعذّر حفظ المحادثة دلوقتي. جرّب تاني.", 503);
  }
}
