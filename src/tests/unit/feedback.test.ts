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
      question: mockCharacterQuestion,
      phraseIndex: 0,
      confirmedInput: "",
      wrongKeyFeedback: null,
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
      question: mockCharacterQuestion,
      phraseIndex: 0,
      confirmedInput: "r",
      wrongKeyFeedback: null,
      traceKeys: ["r"],
    });

    expect(feedback.isWrongFeedback).toBe(false);
    expect(feedback.echoKeys).toEqual([{ key: "r", position: 0, isError: false, revision: 0 }]);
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
      question: mockCharacterQuestion,
      phraseIndex: 0,
      confirmedInput: "",
      wrongKeyFeedback: { position: 0, key: "e", revision: 1 },
      traceKeys: ["e"],
    });

    expect(feedback.isWrongFeedback).toBe(true);
    expect(feedback.echoKeys).toEqual([{ key: "e", position: 0, isError: true, revision: 1 }]);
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
      question: mockCharacterQuestion,
      phraseIndex: 0,
      confirmedInput: "r",
      wrongKeyFeedback: null,
      traceKeys: ["r"],
    });

    expect(feedback.isWrongFeedback).toBe(false);
    expect(feedback.echoKeys).toEqual([{ key: "r", position: 0, isError: false, revision: 0 }]);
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
      question: mockCharacterQuestion,
      phraseIndex: 0,
      confirmedInput: "r",
      wrongKeyFeedback: { position: 1, key: "k", revision: 1 },
      traceKeys: ["r", "k"],
    });

    expect(feedback.isWrongFeedback).toBe(true);
    expect(feedback.echoKeys).toEqual([
      { key: "r", position: 0, isError: false, revision: 0 },
      { key: "k", position: 1, isError: true, revision: 1 },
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
      question: mockFenQuestion,
      phraseIndex: 0,
      confirmedInput: "f",
      wrongKeyFeedback: { position: 1, key: "k", revision: 1 },
      traceKeys: ["f", "k"],
    });

    expect(feedback.isWrongFeedback).toBe(true);
    expect(feedback.echoKeys).toEqual([
      { key: "f", position: 0, isError: false, revision: 0 },
      { key: "k", position: 1, isError: true, revision: 1 },
    ]);
    expect(feedback.currentCorrectKey).toBe("f");
    expect(feedback.breakdown).toBe("en→f");
    expect(feedback.keyboardFeedback.positions).toEqual([
      { position: 0, key: "f", status: "typed" },
      { position: 1, key: "k", status: "error" },
    ]);
    expect(feedback.keyboardFeedback.guide).toEqual({ position: 1, key: "f" });
    expect(feedback.keyboardFeedback.keycaps).toEqual({ f: "typed", k: "error" });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { position: 0, key: "f", isError: false },
      { position: 1, key: "k", isError: true },
    ]);
  });

  it("repeated-key code in input: 'rr' for 'rf' sets tone error > typed for 'r'", () => {
    const feedback = createPracticeFeedback({
      question: mockCharacterQuestion,
      phraseIndex: 0,
      confirmedInput: "r",
      wrongKeyFeedback: { position: 1, key: "r", revision: 1 },
      traceKeys: ["r", "r"],
    });

    expect(feedback.isWrongFeedback).toBe(true);
    expect(feedback.echoKeys).toEqual([
      { key: "r", position: 0, isError: false, revision: 0 },
      { key: "r", position: 1, isError: true, revision: 1 },
    ]);
    expect(feedback.currentCorrectKey).toBe("f");
    expect(feedback.breakdown).toBe("en→f");
    expect(feedback.keyboardFeedback.positions).toEqual([
      { position: 0, key: "r", status: "typed" },
      { position: 1, key: "r", status: "error" },
    ]);
    expect(feedback.keyboardFeedback.guide).toEqual({ position: 1, key: "f" });
    expect(feedback.keyboardFeedback.keycaps).toEqual({ r: "error" });
    expect(feedback.keyboardFeedback.trace.points).toEqual([
      { position: 0, key: "r", isError: false },
      { position: 1, key: "r", isError: true },
    ]);
  });
});
