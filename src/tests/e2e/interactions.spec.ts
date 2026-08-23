import { expect, test, type Page } from "@playwright/test";

import { CHARACTERS } from "../../data/characters";
import { encodeSyllable, encodeSyllableDetailed } from "../../lib/shuangpin/encode";
import { getScheme } from "../../data/schemes";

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

async function expectOnlyCurrentHint(page: Page, canonical: string, index: number) {
  const key = canonical[index] ?? "";
  const feedback = page.locator("[data-wrong-feedback]");

  await expect(feedback).toBeVisible();
  await expect(feedback.locator("[data-current-correct-key]")).toHaveText(key);
  await expect(page.locator("[data-correct-guide]")).toHaveCount(1);
  await expect(
    page.locator(`button[data-keycap="${key}"] [data-correct-guide]`),
  ).toBeVisible();
}

async function openDesktopSettings(page: Page) {
  await page.locator("[data-slot='popover-trigger']").click();
}

test("默认主题为天青", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/clean/);
});

test("打开页面即可连续练习，答对后直接进入下一题", async ({ page }) => {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  const answer = await currentCode(page);
  await page.keyboard.type(answer);

  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(page.locator("[data-result-panel]")).toHaveCount(0);
  await expect(page.locator("#practice-input")).toBeFocused();
});

test("第一键错时只提示 canonical 第一键，并停在当前题直到打对", async ({ page }) => {
  await loadCharacterAt(page, 0);

  const pinyin = (await page.locator("[data-practice-pinyin]").textContent()) ?? "";
  const answer = await currentAnswer(page);
  const wrongFirst = wrongKeyAt(answer.accepted, 0);
  await page.keyboard.press(wrongFirst);

  await expectOnlyCurrentHint(page, answer.code, 0);
  await expect(page.locator("[data-wrong-feedback]")).toContainText("r→r");
  await expect(page.locator("[data-wrong-feedback]")).not.toContainText("en→f");

  await expect(page.getByText(/已练\s*0/)).toBeVisible();
  await expect(page.locator("#practice-input")).toBeFocused();
  await page.waitForTimeout(900);
  await expect(page.locator("[data-wrong-feedback]")).toBeVisible();
  await expect(page.locator("[data-practice-pinyin]")).toHaveText(pinyin);

  await page.keyboard.type(answer.code);
  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(page.locator("[data-wrong-feedback]")).toBeHidden();
});

test("第二键错时只提示 canonical 第二键", async ({ page }) => {
  await loadCharacterAt(page, 0);

  const answer = await currentAnswer(page);
  const wrongSecond = wrongKeyAt(answer.accepted, 1);
  await page.keyboard.type(`${answer.code[0]}${wrongSecond}`);

  await expectOnlyCurrentHint(page, answer.code, 1);
  await expect(page.locator("[data-wrong-feedback]")).toContainText("en→f");
  await expect(page.locator("[data-wrong-feedback]")).not.toContainText("r→r");
});

test("两键都错时只提示第一个错误位置", async ({ page }) => {
  await loadCharacterAt(page, 0);

  const answer = await currentAnswer(page);
  const wrongFirst = wrongKeyAt(answer.accepted, 0);
  const wrongSecond = wrongKeyAt(answer.accepted, 1);
  await page.locator("#practice-input").fill(`${wrongFirst}${wrongSecond}`);

  await expectOnlyCurrentHint(page, answer.code, 0);
  await expect(page.locator("[data-wrong-feedback]")).toContainText("r→r");
  await expect(page.locator("[data-wrong-feedback]")).not.toContainText("en→f");
});

test("重试后提示可从第一键移动到第二键", async ({ page }) => {
  await loadCharacterAt(page, 0);

  const answer = await currentAnswer(page);
  const wrongFirst = wrongKeyAt(answer.accepted, 0);
  const wrongSecond = wrongKeyAt(answer.accepted, 1);

  await page.keyboard.press(wrongFirst);
  await expectOnlyCurrentHint(page, answer.code, 0);
  await expect(page.locator("[data-wrong-feedback]")).toContainText("r→r");

  await page.keyboard.type(`${answer.code[0]}${wrongSecond}`);
  await expectOnlyCurrentHint(page, answer.code, 1);
  await expect(page.locator("[data-wrong-feedback]")).toContainText("en→f");
  await expect(page.locator("[data-wrong-feedback]")).not.toContainText("r→r");
});

test("compatibility 正确输入不触发错误提示", async ({ page }) => {
  const quIndex = CHARACTERS.findIndex((item) => item.pinyin === "qu");
  expect(quIndex).toBeGreaterThanOrEqual(0);
  await loadCharacterAt(page, quIndex);

  const answer = await currentAnswer(page);
  expect(answer.code).toBe("qv");
  expect(answer.accepted).toContain("qu");

  await page.keyboard.type("qu");

  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
  await expect(page.locator("[data-wrong-feedback]")).toHaveCount(0);
  await expect(page.locator("[data-correct-guide]")).toHaveCount(0);
});

test("实体键盘输入显示呼吸点和完整轨迹", async ({ page }) => {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  const answer = await currentCode(page);
  await page.keyboard.press(answer[0]);
  await expect(page.locator("[data-input-trace] [data-trace-point]")).toHaveCount(1);

  await page.keyboard.press(answer[1]);
  await expect(page.locator("[data-input-trace] path")).toBeVisible();
});

test("失焦后仍可直接继续输入", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#practice-input");
  await input.waitFor({ state: "attached" });

  const answer = await currentCode(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.type(answer);

  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
});

test("切换主题后自动回到练习焦点", async ({ page }) => {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  await page.getByLabel("界面主题").click();
  await page.getByRole("option", { name: "朱砂" }).click();
  await expect(page.locator("html")).toHaveClass(/ink/);
  await expect(page.locator("#practice-input")).toBeFocused();
});

test("玄青保持明确的暗调主题", async ({ page }) => {
  await page.goto("/");
  const lightBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

  await page.getByLabel("界面主题").click();
  await page.getByRole("option", { name: "玄青" }).click();
  await expect(page.locator("html")).toHaveClass(/graphite/);

  const darkBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(darkBackground).not.toBe(lightBackground);
  const channels = darkBackground.match(/\d+/g)?.slice(0, 3).map(Number) ?? [];
  expect(channels).toHaveLength(3);
  expect(channels.reduce((sum, channel) => sum + channel, 0) / 3).toBeLessThan(70);
});

test("Space 暂停，再按 Space 恢复", async ({ page }) => {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  await page.keyboard.press("Space");
  await expect(page.getByText("已暂停")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByText("已暂停")).toBeHidden();
});

test("设置只保留真正需要的少量选项", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 768, "桌面端 Popover 专用");
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });
  await openDesktopSettings(page);

  await expect(page.getByLabel("界面布局")).toHaveCount(0);
  await expect(page.getByLabel("显示键位图")).toBeVisible();
  await expect(page.getByLabel("输入轨迹")).toBeVisible();
  await expect(page.getByLabel("显示拼音")).toBeVisible();
  await expect(page.getByLabel("每组题数")).toHaveCount(0);
  await expect(page.getByLabel("答对自动下一题")).toHaveCount(0);
  await expect(page.getByLabel("错题优先")).toHaveCount(0);
});

test("可以隐藏键位图，练习本身不中断", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 768, "桌面端 Popover 专用");
  await page.goto("/");
  const input = page.locator("#practice-input");
  await input.waitFor({ state: "attached" });
  await expect(page.getByRole("group", { name: "双拼键位图" })).toBeVisible();

  await openDesktopSettings(page);
  await page.getByLabel("显示键位图").click();
  await expect(page.getByRole("group", { name: "双拼键位图" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(input).toBeFocused();

  const answer = await currentCode(page);
  await page.keyboard.type(answer);
  await expect(page.getByText(/已练\s*1/)).toBeVisible({ timeout: 2_000 });
});

test("谱面和键盘作为主练习视图直接切换", async ({ page }) => {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  const layoutSwitch = page.getByRole("group", { name: "键位布局" });
  await expect(layoutSwitch).toBeVisible();
  await expect(layoutSwitch.getByRole("button", { name: "谱面" })).toHaveAttribute("aria-pressed", "true");
  await expect(layoutSwitch.getByRole("button", { name: "键盘" })).toBeVisible();
  await expect(layoutSwitch.getByRole("button", { name: "极简" })).toHaveCount(0);

  await layoutSwitch.getByRole("button", { name: "键盘" }).click();
  await expect(layoutSwitch.getByRole("button", { name: "键盘" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#practice-input")).toBeFocused();
});

test("谱面三行键位保持等宽且最后一行自身视觉居中", async ({ page }) => {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  const q = await page.locator('button[data-keycap="q"]').boundingBox();
  const a = await page.locator('button[data-keycap="a"]').boundingBox();
  const zLocator = page.locator('button[data-keycap="z"]');
  const mLocator = page.locator('button[data-keycap="m"]');
  const z = await zLocator.boundingBox();
  const m = await mLocator.boundingBox();
  const bottomRow = await zLocator.locator("..").boundingBox();
  expect(q && a && z && m && bottomRow).toBeTruthy();
  expect(Math.abs(q!.width - a!.width)).toBeLessThan(1);
  expect(Math.abs(q!.width - z!.width)).toBeLessThan(1);

  const keysCenter = (z!.x + m!.x + m!.width) / 2;
  const rowCenter = bottomRow!.x + bottomRow!.width / 2;
  expect(Math.abs(keysCenter - rowCenter)).toBeLessThan(2);
});

test("谱面和键盘共用同一套键位尺寸", async ({ page }) => {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  const scoreKey = await page.locator('button[data-keycap="q"]').boundingBox();
  expect(scoreKey).toBeTruthy();

  const layoutSwitch = page.getByRole("group", { name: "键位布局" });
  await layoutSwitch.getByRole("button", { name: "键盘" }).click();

  const keyboardKey = await page.locator('button[data-keycap="q"]').boundingBox();
  expect(keyboardKey).toBeTruthy();
  expect(Math.abs(scoreKey!.width - keyboardKey!.width)).toBeLessThan(1);
  expect(Math.abs(scoreKey!.height - keyboardKey!.height)).toBeLessThan(1);
});

test("响应式键位保持可用尺寸", async ({ page }) => {
  await page.goto("/");
  await page.locator("#practice-input").waitFor({ state: "attached" });

  const key = await page.locator('button[data-keycap="q"]').boundingBox();
  expect(key).toBeTruthy();
  expect(key!.width).toBeGreaterThanOrEqual(64);
  expect(key!.width).toBeLessThanOrEqual(90);
  expect(key!.height).toBeGreaterThanOrEqual(76);
  expect(key!.height).toBeLessThanOrEqual(98);
});

test("词组当前字使用相同的逐位错误提示，并停在该字直到打对", async ({ page }) => {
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
  await page.keyboard.press(wrongFirst);

  await expectOnlyCurrentHint(page, answer.code, 0);
  await expect(page.locator("[data-current-breakdown]")).toHaveCount(0);
  await expect(phrase).toHaveAttribute("data-phrase-index", "0");
  await page.waitForTimeout(900);
  await expect(phrase).toHaveAttribute("data-phrase-index", "0");

  await page.keyboard.type(answer.code);
  await expect(phrase).toHaveAttribute("data-phrase-index", "1", { timeout: 2_000 });
  await expect(phrase).toHaveText(text);
  await expect(page.locator("[data-wrong-feedback]")).toHaveCount(0);
});
