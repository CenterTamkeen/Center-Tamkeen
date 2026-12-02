import assert from "node:assert/strict";
import test from "node:test";

import { redactAssistantQuestion } from "./redaction.ts";

test("preserves long numbers used in curriculum questions", () => {
  assert.equal(
    redactAssistantQuestion("مقياس الرسم 1:250000 والمسافة 4 سم"),
    "مقياس الرسم 1:250000 والمسافة 4 سم",
  );
});

test("redacts Egyptian mobile numbers in local and international formats", () => {
  assert.equal(
    redactAssistantQuestion("اتصل على 01149273700 أو +201149273700"),
    "اتصل على [رقم مخفي] أو [رقم مخفي]",
  );
});

test("still redacts email addresses", () => {
  assert.equal(
    redactAssistantQuestion("بريدي student@example.com"),
    "بريدي [بريد مخفي]",
  );
});
