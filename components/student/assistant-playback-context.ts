import type { AssistantPlayback } from "@/lib/assistant/contracts";

const activities = new Map<string, AssistantPlayback>();
const listeners = new Set<() => void>();

export function readAssistantPlayback(lessonId?: string) {
  return lessonId ? activities.get(lessonId) : undefined;
}

export function subscribeToAssistantPlayback(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setAssistantPlayback(
  lessonId: string,
  activity?: AssistantPlayback,
) {
  if (activities.get(lessonId) === activity) return;
  if (activity) activities.set(lessonId, activity);
  else activities.delete(lessonId);
  for (const listener of listeners) listener();
}
