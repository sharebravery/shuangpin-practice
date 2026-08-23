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

const mockFenQuestion: GeneratedQuestion = {
  kind: "character",
  character: "分",
  pinyin: "fen",
  answer: "ff",
  accepted: ["ff"],
  breakdown: {
    initial: "f",
    final: "en",
    initialKey: "f",
    finalKey: "f",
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
    expect(feedback.keyboardFeedback.positions).toEqual([]);
    expect(feedback.keyboardFeedback.guide).toBeNull();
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
    expect(feedback.keyboardFeedback.positions).toEqual([
      { position: 0, key: "r", status: "typed" },
    ]);
    expect(feedback.keyboardFeedback.guide).toBeNull();
    expect(feedback.keyboardFeedback.keycaps).toEqual({ r: "typed" });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { position: 0, key: "r", isError: false },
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
    expect(feedback.keyboardFeedback.positions).toEqual([
      { position: 0, key: "e", status: "error" },
    ]);
    expect(feedback.keyboardFeedback.guide).toEqual({ position: 0, key: "r" });
    expect(feedback.keyboardFeedback.keycaps).toEqual({ e: "error" });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { position: 0, key: "e", isError: true },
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
    expect(feedback.keyboardFeedback.positions).toEqual([
      { position: 0, key: "r", status: "typed" },
    ]);
    expect(feedback.keyboardFeedback.guide).toBeNull();
    expect(feedback.keyboardFeedback.keycaps).toEqual({ r: "typed" });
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
    expect(feedback.keyboardFeedback.positions).toEqual([
      { position: 0, key: "r", status: "typed" },
      { position: 1, key: "k", status: "error" },
    ]);
    expect(feedback.keyboardFeedback.guide).toEqual({ position: 1, key: "f" });
    expect(feedback.keyboardFeedback.keycaps).toEqual({ r: "typed", k: "error" });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { position: 0, key: "r", isError: false },
      { position: 1, key: "k", isError: true },
    ]);
    expect(feedback.keyboardFeedback.trace.hasError).toBe(true);
  });

  it("ff target with fk input: f is typed tone, k is error tone, and f has independent guide", () => {
    const feedback = createPracticeFeedback({
      status: "wrong",
      question: mockFenQuestion,
      phraseIndex: 0,
      input: "",
      lastAttempt: "fk",
      traceKeys: ["f", "k"],
    });

    expect(feedback.isWrongFeedback).toBe(true);
    expect(feedback.echoKeys).toEqual([
      { key: "f", position: 0, isError: false },
      { key: "k", position: 1, isError: true },
    ]);
    expect(feedback.currentCorrectKey).toBe("f");
    expect(feedback.breakdown).toBe("en→f");
    expect(feedback.keyboardFeedback.positions).toEqual([
      { position: 0, key: "f", status: "typed" },
      { position: 1, key: "k", status: "error" },
    ]);
    // Guide is on position 1 key 'f'
    expect(feedback.keyboardFeedback.guide).toEqual({ position: 1, key: "f" });
    // Keycap 'f' keeps typed tone, not overwritten by correct status
    expect(feedback.keyboardFeedback.keycaps).toEqual({ f: "typed", k: "error" });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { position: 0, key: "f", isError: false },
      { position: 1, key: "k", isError: true },
    ]);
  });

  it("repeated-key code in input: 'rr' for 'rf' sets tone error > typed for 'r'", () => {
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
    expect(feedback.keyboardFeedback.positions).toEqual([
      { position: 0, key: "r", status: "typed" },
      { position: 1, key: "r", status: "error" },
    ]);
    expect(feedback.keyboardFeedback.guide).toEqual({ position: 1, key: "f" });
    // Aggregation priority error > typed makes keycap 'r' error
    expect(feedback.keyboardFeedback.keycaps).toEqual({ r: "error" });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { position: 0, key: "r", isError: false },
      { position: 1, key: "r", isError: true },
    ]);
  });
});
