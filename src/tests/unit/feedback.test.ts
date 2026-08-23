import { describe, expect, it } from "vitest";

import { createPracticeFeedback } from "@/features/practice/feedback";
import type { GeneratedQuestion } from "@/lib/shuangpin/generate-question";

const mockCharacterQuestion: GeneratedQuestion = {
  kind: "character",
  character: "人",
  pinyin: "ren",
  answer: "rf",
  accepted: ["rf"],
  breakdown: {
    initial: "r",
    final: "en",
    initialKey: "r",
    finalKey: "f",
  },
};

const mockQuQuestion: GeneratedQuestion = {
  kind: "character",
  character: "去",
  pinyin: "qu",
  answer: "qv",
  accepted: ["qv", "qu"],
  breakdown: {
    initial: "q",
    final: "v",
    initialKey: "q",
    finalKey: "v",
  },
};

describe("createPracticeFeedback", () => {
  it("idle state: clean feedback", () => {
    const feedback = createPracticeFeedback({
      status: "answering",
      question: mockCharacterQuestion,
      phraseIndex: 0,
      input: "",
      lastAttempt: "",
      traceKeys: [],
    });

    expect(feedback.isWrongFeedback).toBe(false);
    expect(feedback.echoKeys).toEqual([]);
    expect(feedback.currentCorrectKey).toBe("");
    expect(feedback.breakdown).toBe("");
    expect(feedback.keyboardFeedback.keycaps).toEqual({});
    expect(feedback.keyboardFeedback.trace.points).toEqual([]);
    expect(feedback.keyboardFeedback.trace.hasError).toBe(false);
  });

  it("active typing: normal 1st key typed", () => {
    const feedback = createPracticeFeedback({
      status: "answering",
      question: mockCharacterQuestion,
      phraseIndex: 0,
      input: "r",
      lastAttempt: "",
      traceKeys: ["r"],
    });

    expect(feedback.isWrongFeedback).toBe(false);
    expect(feedback.echoKeys).toEqual([{ key: "r", position: 0, isError: false }]);
    expect(feedback.currentCorrectKey).toBe("");
    expect(feedback.breakdown).toBe("");
    expect(feedback.keyboardFeedback.keycaps).toEqual({
      r: { status: "typed" },
    });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { key: "r", position: 0, isError: false },
    ]);
    expect(feedback.keyboardFeedback.trace.hasError).toBe(false);
  });

  it("first key wrong: hints only 1st key and breakdown", () => {
    const feedback = createPracticeFeedback({
      status: "wrong",
      question: mockCharacterQuestion,
      phraseIndex: 0,
      input: "",
      lastAttempt: "e",
      traceKeys: ["e"],
    });

    expect(feedback.isWrongFeedback).toBe(true);
    expect(feedback.echoKeys).toEqual([{ key: "e", position: 0, isError: true }]);
    expect(feedback.currentCorrectKey).toBe("r");
    expect(feedback.breakdown).toBe("r→r");
    expect(feedback.keyboardFeedback.keycaps).toEqual({
      e: { status: "error" },
      r: { status: "correct", hasGuide: true },
    });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { key: "e", position: 0, isError: true },
    ]);
    expect(feedback.keyboardFeedback.trace.hasError).toBe(true);
  });

  it("retry typing 1st key: dismisses wrong feedback and does not leak 2nd key", () => {
    const feedback = createPracticeFeedback({
      status: "wrong", // store status is still wrong
      question: mockCharacterQuestion,
      phraseIndex: 0,
      input: "r", // user started retry
      lastAttempt: "",
      traceKeys: ["r"],
    });

    expect(feedback.isWrongFeedback).toBe(false);
    expect(feedback.echoKeys).toEqual([{ key: "r", position: 0, isError: false }]);
    expect(feedback.currentCorrectKey).toBe("");
    expect(feedback.breakdown).toBe("");
    expect(feedback.keyboardFeedback.keycaps).toEqual({
      r: { status: "typed" },
    });
    expect(feedback.keyboardFeedback.keycaps.f).toBeUndefined(); // 2nd key not revealed
    expect(feedback.keyboardFeedback.trace.hasError).toBe(false);
  });

  it("retry 2nd key wrong: 1st key typed, 2nd key error, hints 2nd canonical key", () => {
    const feedback = createPracticeFeedback({
      status: "wrong",
      question: mockCharacterQuestion,
      phraseIndex: 0,
      input: "",
      lastAttempt: "rk",
      traceKeys: ["r", "k"],
    });

    expect(feedback.isWrongFeedback).toBe(true);
    expect(feedback.echoKeys).toEqual([
      { key: "r", position: 0, isError: false },
      { key: "k", position: 1, isError: true },
    ]);
    expect(feedback.currentCorrectKey).toBe("f");
    expect(feedback.breakdown).toBe("en→f");
    expect(feedback.keyboardFeedback.keycaps).toEqual({
      r: { status: "typed" },
      k: { status: "error" },
      f: { status: "correct", hasGuide: true },
    });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { key: "r", position: 0, isError: false },
      { key: "k", position: 1, isError: true },
    ]);
    expect(feedback.keyboardFeedback.trace.hasError).toBe(true);
  });

  it("two keys entered and 1st key invalid: hints only 1st position", () => {
    const feedback = createPracticeFeedback({
      status: "wrong",
      question: mockCharacterQuestion,
      phraseIndex: 0,
      input: "",
      lastAttempt: "qk",
      traceKeys: ["q", "k"],
    });

    expect(feedback.isWrongFeedback).toBe(true);
    expect(feedback.echoKeys).toEqual([
      { key: "q", position: 0, isError: true },
      { key: "k", position: 1, isError: true },
    ]);
    expect(feedback.currentCorrectKey).toBe("r");
    expect(feedback.breakdown).toBe("r→r");
    expect(feedback.keyboardFeedback.keycaps).toEqual({
      q: { status: "error" },
      k: { status: "error" },
      r: { status: "correct", hasGuide: true },
    });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { key: "q", position: 0, isError: true },
      { key: "k", position: 1, isError: true },
    ]);
    expect(feedback.keyboardFeedback.trace.hasError).toBe(true);
  });

  it("compatibility prefix: 'qu' prefix 'q' is valid typing", () => {
    const feedback = createPracticeFeedback({
      status: "answering",
      question: mockQuQuestion,
      phraseIndex: 0,
      input: "q",
      lastAttempt: "",
      traceKeys: ["q"],
    });

    expect(feedback.isWrongFeedback).toBe(false);
    expect(feedback.echoKeys).toEqual([{ key: "q", position: 0, isError: false }]);
    expect(feedback.currentCorrectKey).toBe("");
  });

  it("repeated-key code in input: 'rr' for 'rf' correctly flags index 1 error", () => {
    const feedback = createPracticeFeedback({
      status: "wrong",
      question: mockCharacterQuestion,
      phraseIndex: 0,
      input: "",
      lastAttempt: "rr",
      traceKeys: ["r", "r"],
    });

    expect(feedback.isWrongFeedback).toBe(true);
    expect(feedback.echoKeys).toEqual([
      { key: "r", position: 0, isError: false },
      { key: "r", position: 1, isError: true },
    ]);
    expect(feedback.currentCorrectKey).toBe("f");
    expect(feedback.breakdown).toBe("en→f");
    expect(feedback.keyboardFeedback.keycaps.f).toEqual({
      status: "correct",
      hasGuide: true,
    });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { key: "r", position: 0, isError: false },
      { key: "r", position: 1, isError: true },
    ]);
  });
});
