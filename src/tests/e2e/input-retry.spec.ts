import { expect, test, type Page } from "@playwright/test";

import { CHARACTERS } from "../../data/characters";
import { getScheme } from "../../data/schemes";
import { encodeSyllable, encodeSyllableDetailed } from "../../lib/shuangpin/encode";

const PRACTICE_KEYS = [
  "q", "w", "e", "r", "t", "y", "u", "i", "o", "p",
  "a", "s", "d", "f", "g", "h", "j", "k", "l", ";",
  "z", "x", "c", "v", "b", "n", "m",
];

async function currentCode(page: Page): Promise<string> {
  const pinyin = (await page.locator("[data-practice-pinyin]").textContent()) ?? "";
  const encoded = encodeSyllable(pinyin, getScheme("xiaohe")!);
  expect(encoded.ok).toBe(true);
  return encoded.ok ? encoded.code : "";
}

async function currentAnswer(page: Page) {
  const pinyin = (await page.locator("[data-practice-pinyin]").textContent()) ?? "";
  const encoded = encodeSyllableDetailed(pinyin, getScheme("xiaohe")!);
  expect(encoded.ok).toBe(true);
  if (!encoded.ok) throw new Error(encoded.reason);
  return encoded;
}

function guaranteedWrongKey(answer: string): string {
  return PRACTICE_KEYS.find((key) => !answer.includes(key)) ?? "q";
}

function wrongKeyAt(accepted: string[], index: number): string {
  const acceptedKeys = new Set(accepted.map((answer) => answer[index]).filter(Boolean));
  return PRACTICE_KEYS.find((key) => !acceptedKeys.has(key)) ?? "q";
}

async function loadCharacterAt(page: Page, index: number) {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  await page.evaluate(
    ({ selectedIndex, total }) => {
      Math.random = () => (selectedIndex + 0.5) / total;
    },
    { selectedIndex: index, total: CHARACTERS.length },
  );

  await page.getByLabel("练习模式").click();
  await page.getByRole("option", { name: "键位" }).click();
  await page.getByLabel("练习模式").click();
  await page.getByRole("option", { name: "单字" }).click();

  await expect(page.locator("[data-practice-pinyin]")).toHaveText(CHARACTERS[index]!.pinyin);
}

async function pressPhysicalWhileComposing(page: Page, key: string) {
  await page.locator("#practice-input").evaluate((input, value) => {
    const key = value as string;
    const code = key === ";" ? "Semicolon" : `Key${key.toUpperCase()}`;
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Process",
        code,
        bubbles: true,
        cancelable: true,
        isComposing: true,
      }),
    );
  }, key);
}

test("答错后输入立即归零，可直接重输当前字", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#practice-input");
  await input.waitFor({ state: "attached" });

  const answer = await currentCode(page);
  const wrongKey = guaranteedWrongKey(answer);
  await page.keyboard.type(wrongKey.repeat(2));

  await expect(page.getByText(/^正确\s/)).toBeVisible();
  await expect(input).toHaveValue("");

  await page.keyboard.press(answer[0]);
  await expect(input).toHaveValue(answer[0]);
  await page.keyboard.press(answer[1]);

  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(input).toHaveValue("");
});

test("第一键错 → retry 正确第一键，旧错误完全消失且不泄露第二键", async ({ page }) => {
  await loadCharacterAt(page, 0); // "人" (ren, xiaohe code: "rf")

  const answer = await currentAnswer(page);
  const wrongFirst = wrongKeyAt(answer.accepted, 0);
  await page.keyboard.press(wrongFirst);

  // 出错状态展示
  await expect(page.locator("[data-wrong-feedback]")).toBeVisible();
  await expect(page.locator(`button[data-keycap="${wrongFirst}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );
  await expect(page.locator("[data-correct-guide]")).toHaveCount(1);

  // retry 阶段键入正确第一键
  await page.keyboard.press(answer.code[0]);

  // 验证：旧错误展示退出，不泄露第二键
  await expect(page.locator("#practice-input")).toHaveValue(answer.code[0]);
  await expect(page.locator("[data-wrong-feedback]")).toHaveCount(0);
  await expect(page.locator(`button[data-keycap="${wrongFirst}"]`)).not.toHaveAttribute(
    "data-feedback",
    "error",
  );
  await expect(page.locator(`button[data-keycap="${answer.code[0]}"]`)).toHaveAttribute(
    "data-feedback",
    "typed",
  );
  await expect(page.locator("[data-correct-guide]")).toHaveCount(0);
});

test("retry 第二键再次错误，第一键保持 typed 且只提示第二键", async ({ page }) => {
  await loadCharacterAt(page, 0); // "人" ("rf")

  const answer = await currentAnswer(page);
  const wrongFirst = wrongKeyAt(answer.accepted, 0);
  const wrongSecond = wrongKeyAt(answer.accepted, 1);

  // 第一次：第一键错
  await page.keyboard.press(wrongFirst);
  await expect(page.locator("[data-wrong-feedback]")).toBeVisible();

  // retry：打对第一键，打错第二键
  await page.keyboard.press(answer.code[0]);
  await page.keyboard.press(wrongSecond);

  // 验证：第一键保持 typed，第二键 error，只提示第二键
  await expect(page.locator("[data-wrong-feedback]")).toContainText("en→f");
  await expect(page.locator("[data-wrong-feedback]")).not.toContainText("r→r");
  await expect(page.locator(`button[data-keycap="${answer.code[0]}"]`)).toHaveAttribute(
    "data-feedback",
    "typed",
  );
  await expect(page.locator(`button[data-keycap="${wrongSecond}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );
  await expect(page.locator("[data-correct-guide]")).toHaveCount(1);
  await expect(
    page.locator(`button[data-keycap="${answer.code[1]}"] [data-correct-guide]`),
  ).toBeVisible();
});

test("初次第一键正确、第二键错误与 retry 保持一致视觉语义", async ({ page }) => {
  await loadCharacterAt(page, 0); // "人" ("rf")

  const answer = await currentAnswer(page);
  const wrongSecond = wrongKeyAt(answer.accepted, 1);

  await page.keyboard.type(`${answer.code[0]}${wrongSecond}`);

  await expect(page.locator("[data-wrong-feedback]")).toContainText("en→f");
  await expect(page.locator(`button[data-keycap="${answer.code[0]}"]`)).toHaveAttribute(
    "data-feedback",
    "typed",
  );
  await expect(page.locator(`button[data-keycap="${wrongSecond}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );
  await expect(page.locator("[data-correct-guide]")).toHaveCount(1);
  await expect(
    page.locator(`button[data-keycap="${answer.code[1]}"] [data-correct-guide]`),
  ).toBeVisible();
});

test("repeated-key 输入不破坏位置反馈与轨迹", async ({ page }) => {
  await loadCharacterAt(page, 0); // "人" ("rf")

  const answer = await currentAnswer(page);
  expect(answer.code).toBe("rf");

  // 输入重复按键 "rr"
  await page.keyboard.type("rr");

  await expect(page.locator("[data-wrong-feedback]")).toContainText("en→f");
  await expect(page.locator(`button[data-keycap="f"] [data-correct-guide]`)).toBeVisible();
  await expect(page.locator("[data-input-trace] [data-trace-point]")).toHaveCount(2);
  await expect(
    page.locator("[data-input-trace] [data-trace-point]").nth(0),
  ).toHaveAttribute("data-trace-error", "false");
  await expect(
    page.locator("[data-input-trace] [data-trace-point]").nth(1),
  ).toHaveAttribute("data-trace-error", "true");
});

test("repeated-key 目标编码在第二键错误时 f 保持 typed 且显示 guide", async ({ page }) => {
  // 查找双键相同的汉字（如 "分" fen -> xiaohe "ff"）
  const fenIndex = CHARACTERS.findIndex((item) => item.pinyin === "fen");
  expect(fenIndex).toBeGreaterThanOrEqual(0);
  await loadCharacterAt(page, fenIndex);

  const answer = await currentAnswer(page);
  expect(answer.code).toBe("ff");

  const wrongSecond = wrongKeyAt(answer.accepted, 1);
  await page.keyboard.type(`f${wrongSecond}`);

  await expect(page.locator("[data-wrong-feedback]")).toContainText("en→f");
  // f 必须保持 data-feedback="typed"
  await expect(page.locator('button[data-keycap="f"]')).toHaveAttribute(
    "data-feedback",
    "typed",
  );
  // 同时 f 上显示 guide overlay
  await expect(page.locator('button[data-keycap="f"] [data-correct-guide]')).toBeVisible();
  // 错误的第二键为 error
  await expect(page.locator(`button[data-keycap="${wrongSecond}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );
});

test("词组多步重试完整状态流: wrong first → retry correct first → retry wrong second → correct", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  await page.getByLabel("练习模式").click();
  await page.getByRole("option", { name: "词组" }).click();

  const phrase = page.locator("[data-practice-phrase]");
  await expect(phrase).toHaveAttribute("data-phrase-index", "0");
  const text = (await phrase.textContent()) ?? "";
  test.skip([...text].length < 2, "当前词组不足两个字");

  const answer = await currentAnswer(page);
  const wrongFirst = wrongKeyAt(answer.accepted, 0);
  const wrongSecond = wrongKeyAt(answer.accepted, 1);

  // 1. wrong first
  await page.keyboard.press(wrongFirst);
  await expect(phrase).toHaveAttribute("data-phrase-index", "0");
  await expect(phrase.locator("span").nth(0)).toHaveClass(/text-\[var\(--error\)\]/);
  await expect(page.locator("[data-wrong-feedback]")).toBeVisible();
  await expect(page.locator(`button[data-keycap="${wrongFirst}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );
  await expect(
    page.locator(`button[data-keycap="${answer.code[0]}"] [data-correct-guide]`),
  ).toBeVisible();

  // 2. retry correct first
  await page.keyboard.press(answer.code[0]);
  await expect(phrase).toHaveAttribute("data-phrase-index", "0");
  await expect(phrase.locator("span").nth(0)).not.toHaveClass(/text-\[var\(--error\)\]/);
  await expect(phrase.locator("span").nth(0)).toHaveClass(/bg-\[var\(--brand-soft\)\]/);
  await expect(page.locator("[data-wrong-feedback]")).toHaveCount(0);
  await expect(page.locator("[data-correct-guide]")).toHaveCount(0);
  await expect(page.locator(`button[data-keycap="${answer.code[0]}"]`)).toHaveAttribute(
    "data-feedback",
    "typed",
  );
  await expect(page.locator(`button[data-keycap="${wrongFirst}"]`)).not.toHaveAttribute(
    "data-feedback",
    "error",
  );

  // 3. retry wrong second
  await page.keyboard.press(wrongSecond);
  await expect(phrase).toHaveAttribute("data-phrase-index", "0");
  await expect(phrase.locator("span").nth(0)).toHaveClass(/text-\[var\(--error\)\]/);
  await expect(page.locator("[data-wrong-feedback]")).toBeVisible();
  await expect(page.locator(`button[data-keycap="${answer.code[0]}"]`)).toHaveAttribute(
    "data-feedback",
    "typed",
  );
  await expect(page.locator(`button[data-keycap="${wrongSecond}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );
  await expect(
    page.locator(`button[data-keycap="${answer.code[1]}"] [data-correct-guide]`),
  ).toBeVisible();

  // 4. correct submission for char 0
  await page.keyboard.type(answer.code);
  await expect(phrase).toHaveAttribute("data-phrase-index", "1", { timeout: 2_000 });
  await expect(page.locator("[data-wrong-feedback]")).toHaveCount(0);
  await expect(page.locator("[data-correct-guide]")).toHaveCount(0);
  await expect(phrase.locator("span").nth(0)).toHaveClass(/text-muted-foreground/);
  await expect(phrase.locator("span").nth(1)).toHaveClass(/bg-\[var\(--brand-soft\)\]/);
});

test("输入法 composing 状态不会阻断错误后的实体按键重输", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#practice-input");
  await input.waitFor({ state: "attached" });

  const answer = await currentCode(page);
  const wrongKey = guaranteedWrongKey(answer);
  await page.keyboard.type(wrongKey.repeat(2));
  await expect(input).toHaveValue("");

  await pressPhysicalWhileComposing(page, answer[0]);
  await pressPhysicalWhileComposing(page, answer[1]);

  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(input).toHaveValue("");
});

test("答对后提交键位高亮与轨迹一起短暂保留", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#practice-input");
  await input.waitFor({ state: "attached" });

  const answer = await currentCode(page);
  await page.keyboard.type(answer);

  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(input).toHaveValue("");
  await expect(page.locator(`button[data-keycap="${answer[0]}"]`)).toHaveAttribute(
    "data-feedback",
    "typed",
  );
  await expect(page.locator("[data-input-trace]")).toBeVisible();
});

test("第二键误按到第一位时立即判错并清空，不占用第二位", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#practice-input");
  await input.waitFor({ state: "attached" });

  const answer = await currentCode(page);
  const misplacedSecond =
    answer[1] !== answer[0] ? answer[1] : guaranteedWrongKey(answer);

  await page.keyboard.press(misplacedSecond);

  await expect(page.getByText(/^正确\s/)).toBeVisible();
  await expect(input).toHaveValue("");
  await expect(page.locator(`button[data-keycap="${misplacedSecond}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );

  await page.keyboard.press(answer[0]);
  await expect(input).toHaveValue(answer[0]);
  await page.keyboard.press(answer[1]);

  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(input).toHaveValue("");
});

test("答错后纠正统计 streak 归零，仅累计已练题数", async ({ page }) => {
  await loadCharacterAt(page, 0);

  const answer = await currentAnswer(page);
  const wrongFirst = wrongKeyAt(answer.accepted, 0);

  // 答错
  await page.keyboard.press(wrongFirst);
  await expect(page.getByText(/已练\s*0/)).toBeVisible();
  await expect(page.getByText(/连击\s*0/)).toBeVisible();

  // 纠正答对
  await page.keyboard.type(answer.code);
  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(page.getByText(/连击\s*0/)).toBeVisible();
});
