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
  /** 独立的引导定位，不与按键 status 互斥 */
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
  revision: number;
}

export interface WrongKeyFeedback {
  position: number;
  key: string;
  revision: number;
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
  question: GeneratedQuestion | null;
  phraseIndex: number;
  confirmedInput: string;
  wrongKeyFeedback: WrongKeyFeedback | null;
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
  question,
  phraseIndex,
  confirmedInput,
  wrongKeyFeedback,
  traceKeys,
}: CreateFeedbackOptions): PracticeFeedbackState {
  const canonicalCode =
    question?.kind === "phrase"
      ? (question.charCodes[phraseIndex] ?? "")
      : (question?.answer ?? "");
  const canonicalChars = canonicalCode.split("");

  // 1. 存在当前错误按键反馈
  if (wrongKeyFeedback !== null) {
    const errorPos = wrongKeyFeedback.position;
    const errorKey = wrongKeyFeedback.key;
    const revision = wrongKeyFeedback.revision;

    const confirmedChars = confirmedInput.slice(0, errorPos).split("");
    const confirmedPositions: PositionFeedback[] = confirmedChars.map((key, position) => ({
      position,
      key,
      status: "typed",
    }));
    const wrongPosition: PositionFeedback = {
      position: errorPos,
      key: errorKey,
      status: "error",
    };
    const positions = [...confirmedPositions, wrongPosition];

    const echoKeys: PracticeEchoKey[] = [
      ...confirmedChars.map((key, position) => ({
        key,
        position,
        isError: false,
        revision: 0,
      })),
      {
        key: errorKey,
        position: errorPos,
        isError: true,
        revision,
      },
    ];

    const currentCorrectKey = canonicalChars[errorPos] ?? "";
    const guide: GuideFeedback | null = currentCorrectKey
      ? { position: errorPos, key: currentCorrectKey }
      : null;

    const breakdown =
      question?.kind === "character" && errorPos >= 0
        ? errorPos === 0
          ? question.breakdown.initial
            ? `${displayPart(question.breakdown.initial)}→${question.breakdown.initialKey}`
            : ""
          : question.breakdown.final
            ? `${displayPart(question.breakdown.final)}→${question.breakdown.finalKey}`
            : ""
        : "";

    const tracePoints: TraceFeedbackPoint[] = positions.map((item) => ({
      position: item.position,
      key: item.key,
      isError: item.status === "error",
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

  // 2. 正常输入状态（confirmed valid prefix 非空）
  if (confirmedInput !== "") {
    const inputChars = confirmedInput.split("").slice(0, 2);
    const positions: PositionFeedback[] = inputChars.map((key, position) => ({
      position,
      key,
      status: "typed",
    }));

    const echoKeys: PracticeEchoKey[] = inputChars.map((key, position) => ({
      key,
      position,
      isError: false,
      revision: 0,
    }));

    const tracePoints: TraceFeedbackPoint[] = positions.map((item) => ({
      position: item.position,
      key: item.key,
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

    const tracePoints: TraceFeedbackPoint[] = positions.map((item) => ({
      position: item.position,
      key: item.key,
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
