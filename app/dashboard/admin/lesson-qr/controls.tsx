"use client";

import { useActionState } from "react";

import { deleteLessonQrAction, generateLessonQrAction } from "./actions";

export function GenerateLessonQrForm({ lessonId }: { lessonId: string }) {
  const [error, action, pending] = useActionState(generateLessonQrAction, "");

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="lesson" value={lessonId} />
      <label htmlFor="qr-count" className="block text-sm font-bold">
        عدد أكواد QR
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id="qr-count"
          name="count"
          type="number"
          min={1}
          max={200}
          defaultValue={10}
          required
          className="field w-28"
        />
        <button className="btn-primary" disabled={pending}>
          {pending ? "جاري التوليد..." : "ولّد الأكواد"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function DeleteLessonQrForm({
  batchId,
  position,
}: {
  batchId: string;
  position: number;
}) {
  const [error, action, pending] = useActionState(deleteLessonQrAction, "");
  const codeNumber = position.toLocaleString("ar-EG");

  return (
    <form
      action={action}
      className="space-y-1"
      onSubmit={(event) => {
        if (
          !window.confirm(
            `تحذف كود رقم ${codeNumber}؟ أي نسخة مطبوعة منه مش هتشتغل بعد الحذف.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="batch" value={batchId} />
      <input type="hidden" name="position" value={position} />
      <button
        aria-label={`احذف كود رقم ${codeNumber}`}
        className="btn-secondary text-danger px-3 py-1.5 text-sm"
        disabled={pending}
      >
        {pending ? "جاري الحذف..." : "احذف الكود"}
      </button>
      {error ? (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function PrintLessonQrButton() {
  return (
    <button
      type="button"
      className="btn-secondary"
      onClick={() => window.print()}
    >
      اطبع الأكواد المتاحة
    </button>
  );
}
