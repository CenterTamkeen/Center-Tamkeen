"use client";

import { useId, useState, type ReactNode } from "react";

import { StudentAssistantChat } from "@/components/student/student-assistant-chat";
import {
  assistantSections,
  type AssistantPageContext,
  type AssistantSection,
  type AssistantWelcome,
} from "@/lib/assistant/contracts";

const sectionLabels: Record<AssistantSection, string> = {
  support: "دعم فني",
  curriculum: "أسئلة عن المنهج",
};

export function StudentAssistantSections({
  initialSection = "support",
  welcome,
  courseId,
  lessonId,
  context,
  compact = false,
  supportActions,
}: {
  initialSection?: AssistantSection;
  welcome: AssistantWelcome;
  courseId?: string;
  lessonId?: string;
  context?: AssistantPageContext;
  compact?: boolean;
  supportActions?: ReactNode;
}) {
  const id = useId();
  const [section, setSection] = useState(initialSection);

  return (
    <div>
      <div
        role="group"
        aria-label="أقسام مساعد تمكين"
        className={compact ? "border-border border-b p-3" : "mb-4"}
      >
        <div className="border-border bg-background grid grid-cols-2 gap-1 rounded-2xl border p-1">
          {assistantSections.map((mode) => (
            <button
              key={mode}
              type="button"
              id={`${id}-${mode}-button`}
              aria-controls={`${id}-${mode}`}
              aria-pressed={section === mode}
              onClick={() => setSection(mode)}
              className="focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary-50 aria-pressed:text-primary-700 hover:bg-surface min-h-11 min-w-0 rounded-xl border border-transparent px-2 py-2 text-sm leading-snug font-bold focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {sectionLabels[mode]}
            </button>
          ))}
        </div>
      </div>

      {assistantSections.map((mode) => {
        const courses = welcome[mode];
        const hasPageCourse = courses.some(({ id }) => id === courseId);
        const initialCourse = hasPageCourse
          ? (courseId ?? "")
          : mode === "curriculum" && courses.length === 1
            ? courses[0].id
            : "";

        return (
          <section
            key={mode}
            id={`${id}-${mode}`}
            aria-labelledby={`${id}-${mode}-button`}
            hidden={section !== mode}
          >
            <StudentAssistantChat
              mode={mode}
              active={section === mode}
              welcome={welcome}
              initialCourse={initialCourse}
              initialLesson={hasPageCourse ? lessonId : undefined}
              context={hasPageCourse || !courseId ? context : undefined}
              compact={compact}
            />
            {mode === "support" && supportActions}
          </section>
        );
      })}
    </div>
  );
}
