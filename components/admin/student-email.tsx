"use client";

import { useActionState } from "react";

import { getAdminStudentEmailAction } from "@/lib/admin/student-email";

export function StudentEmail({ studentId }: { studentId: string }) {
  const [result, action, pending] = useActionState(
    getAdminStudentEmailAction.bind(null, studentId),
    null,
  );

  if (result && "email" in result) {
    return result.email ? <span dir="ltr">{result.email}</span> : "غير مسجل";
  }

  return (
    <form action={action}>
      <button
        type="submit"
        className="text-primary-700 underline"
        disabled={pending}
      >
        {pending ? "جاري التحميل..." : "عرض الإيميل"}
      </button>
      {result?.error ? (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {result.error}
        </p>
      ) : null}
    </form>
  );
}
