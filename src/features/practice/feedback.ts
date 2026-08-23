import { isAcceptedPrefix } from "@/lib/shuangpin/validate";
import type { GeneratedQuestion } from "@/lib/shuangpin/generate-question";

export type KeyTone = "typed" | "error";

export interface PositionFeedback {
  position: number;
  key: string;
  status: KeyTone;
}

export interface GuideFeedback {
  position: number;
  key: string;
}

export interface TraceFeedbackPoint {
  position: number;
  key: string;
  isError: boolean;
}

export interface TraceFeedback {
  points: TraceFeedbackPoint[];
  hasError: boolean;
}

export interface KeyboardFeedbackModel {
  /** 逐位按键状态列表 */
  positions: PositionFeedback[];
  /** 独立的引导定位，不与按键状态互斥 */
  guide: GuideFeedback | null;
  /** 聚合到物理按键上的视觉色调（优先级 error > typed） */
  keycaps: Record<string, KeyTone>;
  /** 逐位轨迹几何数据 */
  trace: TraceFeedback;
}

export interface PracticeEchoKey {
  key: string;
  isError: boolean;
  position: number;
}

export interface PracticeFeedbackState {
  /** 是否处于错题反馈展示态 */
  isWrongFeedback: boolean;
  /** 题干下方大字回显键位列表 */
  echoKeys: PracticeEchoKey[];
  /** 当前应提示的正确键位（单键），无提示时为空字符串 */
  currentCorrectKey: string;
  /** 声韵母拆解文本（如 "r→r" 或 "en→f"），无拆解时为空字符串 */
  breakdown: string;
  /** 传递给 KeyboardMap 的统一渲染模型 */
  keyboardFeedback: KeyboardFeedbackModel;
}

export interface CreateFeedbackOptions {
  status: string;
  question: GeneratedQuestion | null;
  phraseIndex: number;
  input: string;
  lastAttempt: string;
  traceKeys: string[];
}

function displayPart(value: string): string {
  return value.replaceAll("v", "ü");
}

/**
 * 聚合逐位按键状态到物理键帽上，优先级规则为 error > typed
 */
function aggregateKeycaps(positions: PositionFeedback[]): Record<string, KeyTone> {
  const result: Record<string, KeyTone> = {};
  for (const item of positions) {
    if (result[item.key] === "error") {
      continue;
    }
    result[item.key] = item.status;
  }
  return result;
}

export function createPracticeFeedback({
  status,
  question,
  phraseIndex,
  input,
  lastAttempt,
  traceKeys,
}: CreateFeedbackOptions): PracticeFeedbackState {
  const canonicalCode =
    question?.kind === "phrase"
      ? (question.charCodes[phraseIndex] ?? "")
      : (question?.answer ?? "");
  const canonicalChars = canonicalCode.split("");

  const acceptedAnswers =
    question?.kind === "phrase"
      ? (question.charAccepted[phraseIndex] ?? [])
      : (question?.accepted ?? []);

  // 1. 错题反馈展示态：已提交错误尝试，且用户尚未开始键入新的输入
  const isWrongFeedback = status === "wrong" && input === "" && lastAttempt !== "";

  if (isWrongFeedback) {
    const attemptChars = lastAttempt.split("").slice(0, 2);

    const isPos0Valid = isAcceptedPrefix(attemptChars[0] ?? "", acceptedAnswers);
    const isPos1Valid =
      isPos0Valid && isAcceptedPrefix(lastAttempt.slice(0, 2), acceptedAnswers);

    const posErrors = [!isPos0Valid, !isPos1Valid];
    const firstErrorIndex = !isPos0Valid ? 0 : 1;
    const currentCorrectKey = canonicalChars[firstErrorIndex] ?? "";

    const breakdown =
      question?.kind === "character" && firstErrorIndex >= 0
        ? firstErrorIndex === 0
          ? question.breakdown.initial
            ? `${displayPart(question.breakdown.initial)}→${question.breakdown.initialKey}`
            : ""
          : question.breakdown.final
            ? `${displayPart(question.breakdown.final)}→${question.breakdown.finalKey}`
            : ""
        : "";

    const echoKeys: PracticeEchoKey[] = attemptChars.map((key, position) => ({
      key,
      position,
      isError: Boolean(posErrors[position]),
    }));

    const positions: PositionFeedback[] = attemptChars.map((key, position) => ({
      position,
      key,
      status: posErrors[position] ? "error" : "typed",
    }));

    const guide: GuideFeedback | null = currentCorrectKey
      ? { position: firstErrorIndex, key: currentCorrectKey }
      : null;

    const tracePoints: TraceFeedbackPoint[] = attemptChars.map((key, position) => ({
      position,
      key,
      isError: Boolean(posErrors[position]),
    }));

    return {
      isWrongFeedback: true,
      echoKeys,
      currentCorrectKey,
      breakdown,
      keyboardFeedback: {
        positions,
        guide,
        keycaps: aggregateKeycaps(positions),
        trace: {
          points: tracePoints,
          hasError: true,
        },
      },
    };
  }

  // 2. 正常键入态（包括初次输入与 retry 过程中的输入）
  if (input !== "") {
    const inputChars = input.split("").slice(0, 2);
    const echoKeys: PracticeEchoKey[] = inputChars.map((key, position) => ({
      key,
      position,
      isError: false,
    }));

    const positions: PositionFeedback[] = inputChars.map((key, position) => ({
      position,
      key,
      status: "typed",
    }));

    const tracePoints: TraceFeedbackPoint[] = inputChars.map((key, position) => ({
      position,
      key,
      isError: false,
    }));

    return {
      isWrongFeedback: false,
      echoKeys,
      currentCorrectKey: "",
      breakdown: "",
      keyboardFeedback: {
        positions,
        guide: null,
        keycaps: aggregateKeycaps(positions),
        trace: {
          points: tracePoints,
          hasError: false,
        },
      },
    };
  }

  // 3. 提交成功的轨迹保留态（提交后保留 560ms 的 trace）
  if (traceKeys.length > 0) {
    const positions: PositionFeedback[] = traceKeys.slice(0, 2).map((key, position) => ({
      position,
      key,
      status: "typed",
    }));

    const tracePoints: TraceFeedbackPoint[] = traceKeys.slice(0, 2).map((key, position) => ({
      position,
      key,
      isError: false,
    }));

    return {
      isWrongFeedback: false,
      echoKeys: [],
      currentCorrectKey: "",
      breakdown: "",
      keyboardFeedback: {
        positions,
        guide: null,
        keycaps: aggregateKeycaps(positions),
        trace: {
          points: tracePoints,
          hasError: false,
        },
      },
    };
  }

  // 4. 空闲等待输入态
  return {
    isWrongFeedback: false,
    echoKeys: [],
    currentCorrectKey: "",
    breakdown: "",
    keyboardFeedback: {
      positions: [],
      guide: null,
      keycaps: {},
      trace: {
        points: [],
        hasError: false,
      },
    },
  };
}
