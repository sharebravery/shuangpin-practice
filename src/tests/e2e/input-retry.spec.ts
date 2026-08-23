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

function wrongKeyAt(accepted: string[], index: number, exclude?: string): string {
  const acceptedKeys = new Set(accepted.map((answer) => answer[index]).filter(Boolean));
  if (exclude) acceptedKeys.add(exclude);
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

test("A. position 0 连续错误两次: 重复提示且输入正确后错误退出", async ({ page }) => {
  await loadCharacterAt(page, 0); // "人" (ren -> xiaohe "rf")

  const answer = await currentAnswer(page);
  const wrongFirst = wrongKeyAt(answer.accepted, 0);

  // 第一次按错
  await page.keyboard.press(wrongFirst);
  await expect(page.locator("[data-wrong-feedback]")).toContainText("r→r");
  await expect(page.locator(`button[data-keycap="${wrongFirst}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );
  await expect(page.locator('button[data-keycap="r"] [data-correct-guide]')).toBeVisible();

  // 第二次按错同一个键
  await page.keyboard.press(wrongFirst);
  await expect(page.locator("[data-wrong-feedback]")).toContainText("r→r");
  await expect(page.locator(`button[data-keycap="${wrongFirst}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );
  await expect(page.locator('button[data-keycap="r"] [data-correct-guide]')).toBeVisible();

  // 按正确第一键
  await page.keyboard.press(answer.code[0]);
  await expect(page.locator("#practice-input")).toHaveValue(answer.code[0]);
  await expect(page.locator("[data-wrong-feedback]")).toHaveCount(0);
  await expect(page.locator("[data-correct-guide]")).toHaveCount(0);
  await expect(page.locator(`button[data-keycap="${answer.code[0]}"]`)).toHaveAttribute(
    "data-feedback",
    "typed",
  );
});

test("B. position 1 连续错误两次: 第一键保留且持续提示第二键", async ({ page }) => {
  await loadCharacterAt(page, 0); // "人" ("rf")

  const answer = await currentAnswer(page);
  const wrongSecond = wrongKeyAt(answer.accepted, 1, answer.code[0]);

  // 输入正确第一键
  await page.keyboard.press(answer.code[0]);
  await expect(page.locator("#practice-input")).toHaveValue(answer.code[0]);

  // 第一次按错第二键
  await page.keyboard.press(wrongSecond);
  await expect(page.locator("#practice-input")).toHaveValue(answer.code[0]); // 第一键保留
  await expect(page.locator("[data-wrong-feedback]")).toContainText("en→f");
  await expect(page.locator(`button[data-keycap="${answer.code[0]}"]`)).toHaveAttribute(
    "data-feedback",
    "typed",
  );
  await expect(page.locator(`button[data-keycap="${wrongSecond}"]`)).toHaveAttribute(
    "data-feedback",
    "error",
  );
  await expect(page.locator('button[data-keycap="f"] [data-correct-guide]')).toBeVisible();

  // 第二次按错第二键
  await page.keyboard.press(wrongSecond);
  await expect(page.locator("#practice-input")).toHaveValue(answer.code[0]); // 第一键仍保留
  await expect(page.locator("[data-wrong-feedback]")).toContainText("en→f");
  await expect(page.locator('button[data-keycap="f"] [data-correct-guide]')).toBeVisible();

  // 按正确第二键完成
  await page.keyboard.press(answer.code[1]);
  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(page.locator("#practice-input")).toHaveValue("");
});

test("C. 第二位错后不需要重输第一位: confirmed state 保持第一键", async ({ page }) => {
  await loadCharacterAt(page, 0); // "人" ("rf")

  const answer = await currentAnswer(page);
  const wrongSecond = wrongKeyAt(answer.accepted, 1, answer.code[0]);

  await page.keyboard.type(`${answer.code[0]}${wrongSecond}`);

  // 明确断言 confirmed input 仍为第一位正确 prefix
  await expect(page.locator("#practice-input")).toHaveValue(answer.code[0]);
  await expect(page.locator(`button[data-keycap="${answer.code[0]}"]`)).toHaveAttribute(
    "data-feedback",
    "typed",
  );

  // 仅输入第二位正确键即可直接完成
  await page.keyboard.press(answer.code[1]);
  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
});

test("D. 两字符一次性输入: 第一位非法只处理第一位；第一位合法第二位非法保留第一位", async ({
  page,
}) => {
  await loadCharacterAt(page, 0); // "人" ("rf")

  const answer = await currentAnswer(page);
  const wrongFirst = wrongKeyAt(answer.accepted, 0);
  const wrongSecond = wrongKeyAt(answer.accepted, 1, answer.code[0]);

  // 情况 1: 第一位非法 ("qk")
  await page.locator("#practice-input").fill(`${wrongFirst}${wrongSecond}`);
  await expect(page.locator("#practice-input")).toHaveValue("");
  await expect(page.locator("[data-wrong-feedback]")).toContainText("r→r");
  await expect(page.locator('button[data-keycap="r"] [data-correct-guide]')).toBeVisible();

  // 情况 2: 第一位合法第二位非法 ("rk")
  await page.locator("#practice-input").fill(`${answer.code[0]}${wrongSecond}`);
  await expect(page.locator("#practice-input")).toHaveValue(answer.code[0]);
  await expect(page.locator("[data-wrong-feedback]")).toContainText("en→f");
  await expect(page.locator('button[data-keycap="f"] [data-correct-guide]')).toBeVisible();
});

test("E1. compatibility: q -> wrong second -> u 可完成并提示 canonical v", async ({
  page,
}) => {
  const quIndex = CHARACTERS.findIndex((item) => item.pinyin === "qu");
  expect(quIndex).toBeGreaterThanOrEqual(0);

  await loadCharacterAt(page, quIndex);
  const answer = await currentAnswer(page);
  expect(answer.code).toBe("qv");
  expect(answer.accepted).toContain("qu");

  await page.keyboard.press("q");
  await expect(page.locator("#practice-input")).toHaveValue("q");

  const wrongSecond = wrongKeyAt(answer.accepted, 1, answer.code[0]);
  await page.keyboard.press(wrongSecond);
  await expect(page.locator("#practice-input")).toHaveValue("q");
  await expect(page.locator("[data-wrong-feedback]")).toBeVisible();
  await expect(page.locator('button[data-keycap="v"] [data-correct-guide]')).toBeVisible();

  // 随后按兼容键 u 可以完成
  await page.keyboard.press("u");
  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(page.locator("#practice-input")).toHaveValue("");
});

test("E2. compatibility: qu 一次性直接完成且无错误提示", async ({ page }) => {
  const quIndex = CHARACTERS.findIndex((item) => item.pinyin === "qu");
  expect(quIndex).toBeGreaterThanOrEqual(0);

  await loadCharacterAt(page, quIndex);
  await page.keyboard.type("qu");
  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(page.locator("[data-wrong-feedback]")).toHaveCount(0);
});

test("F. phrase: 词组多步重试完整状态流 (wrong first → retry 1st → wrong 2nd → correct)", async ({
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
  const wrongSecond = wrongKeyAt(answer.accepted, 1, answer.code[0]);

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

  // 3. retry wrong second (第一位保持)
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

  // 4. 仅输入第二位正确键即可推进到字 1
  await page.keyboard.press(answer.code[1]);
  await expect(phrase).toHaveAttribute("data-phrase-index", "1", { timeout: 2_000 });
  await expect(page.locator("[data-wrong-feedback]")).toHaveCount(0);
  await expect(page.locator("[data-correct-guide]")).toHaveCount(0);
  await expect(phrase.locator("span").nth(0)).toHaveClass(/text-muted-foreground/);
  await expect(phrase.locator("span").nth(1)).toHaveClass(/bg-\[var\(--brand-soft\)\]/);
});

test("G. repeated key canonical: ff 目标第一位 f confirmed，第二位错误时 f 保持 typed + guide", async ({
  page,
}) => {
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

test("H. store semantics regression: 答错后纠正统计 streak 归零，仅累计已练题数", async ({
  page,
}) => {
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

test("输入法 composing 状态不会阻断实体按键输入", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#practice-input");
  await input.waitFor({ state: "attached" });

  const answer = await currentCode(page);
  const wrongKey = guaranteedWrongKey(answer);
  await page.keyboard.type(wrongKey);
  await expect(input).toHaveValue("");

  await pressPhysicalWhileComposing(page, answer[0]);
  await expect(input).toHaveValue(answer[0]);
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
