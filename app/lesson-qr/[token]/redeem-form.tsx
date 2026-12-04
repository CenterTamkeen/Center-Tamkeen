"use client";

import { useActionState } from "react";

import { redeemLessonQrAction } from "@/lib/storefront/lesson-qr-actions";

export function RedeemLessonQrForm({ token }: { token: string }) {
  const [error, action, pending] = useActionState(redeemLessonQrAction, "");

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? "جاري التفعيل..." : "فعّل الحصة"}
      </button>
      {error ? (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      ) : null}
    </form>
  );
}
