import assert from "node:assert/strict";
import test from "node:test";

import { getCurriculumContextQuestions } from "./curriculum-context.ts";

test("classifies a complete latest question without unrelated chat history", () => {
  const questions = [
    "ما الفرق بين التجوية والتعرية؟",
    "مقياس الرسم 1:250000 والمسافة على الخريطة 4 سم",
    "ما قصة فيلم تيتانيك؟",
  ];

  assert.deepEqual(getCurriculumContextQuestions(questions), [
    "ما قصة فيلم تيتانيك؟",
  ]);
});

test("keeps the previous question for a context-dependent follow-up", () => {
  const questions = ["ما الفرق بين التجوية والتعرية؟", "ليه؟"];

  assert.deepEqual(getCurriculumContextQuestions(questions), questions);
});

test("does not use history for a complete short curriculum question", () => {
  const questions = ["مقياس الرسم 1:250000 والمسافة 4 سم", "عرّف التجوية"];

  assert.deepEqual(getCurriculumContextQuestions(questions), ["عرّف التجوية"]);
});
