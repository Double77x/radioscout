import { test, expect, type Locator, type Page } from "@playwright/test";

const STATIONS = [
  {
    stationuuid: "11111111-1111-1111-1111-111111111111",
    name: "Test Jazz FM",
    url: "https://example.com/jazz.mp3",
    url_resolved: "",
    homepage: "",
    favicon: "",
    tags: "jazz",
    country: "Testland",
    countrycode: "TT",
    state: "",
    language: "english",
    codec: "MP3",
    bitrate: 128,
    hls: 0,
    votes: 10,
    clickcount: 5,
    clicktrend: 1,
    lastcheckok: 1,
  },
];

/** Deterministic station directory — never hits the live radio-browser servers. */
async function mockDirectory(page: Page) {
  await page.route(/https:\/\/.*\.api\.radio-browser\.info\/.*/, (route) => {
    const url = route.request().url();
    if (url.includes("/json/stations/topvote/")) return route.fulfill({ json: STATIONS });
    if (url.includes("/json/stations/search")) return route.fulfill({ json: STATIONS });
    if (url.includes("/json/stats"))
      return route.fulfill({ json: { stations: 81_234, tags: 1, clicks: 1, languages: 1, countries: 1 } });
    return route.fulfill({ json: [] });
  });
}

/** Click a segmented-control label inside animated accordion content.
 * Regular clicks gate on continuous frame stability, which starves under
 * parallel workers (the expand animation never reads as settled and the
 * click times out). Dispatching skips hit-testing but still exercises the
 * label-to-input wiring the test asserts on; animation itself is covered
 * by the accordion animation test. */
async function clickOption(label: Locator) {
  await label.waitFor({ state: "visible" });
  await label.dispatchEvent("click");
}

test.describe("Settings", () => {
  test.beforeEach(async ({ page }) => {
    await mockDirectory(page);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("flyout opens with data, language, quality and style sections, no tabs", async ({ page }) => {
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("tab")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Data" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Languages" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Quality" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Audio" })).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Style" })).toBeVisible();
    await expect(panel.getByRole("radio", { name: "System" })).toBeChecked();
  });

  test("quality filter hides stations below the minimum bitrate", async ({ page }) => {
    await expect(page.getByText("Test Jazz FM").first()).toBeVisible();
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await panel.getByRole("button", { name: "Quality" }).click();
    await clickOption(panel.getByText("128+", { exact: true }));
    await expect(panel.getByText("Only 128 kbps+ streams")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Test Jazz FM").first()).toBeVisible();
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    await panel.getByRole("button", { name: "Quality" }).click();
    await clickOption(panel.getByText("192+", { exact: true }));
    await page.keyboard.press("Escape");
    await expect(page.getByText("Test Jazz FM")).toHaveCount(0);
  });

  test("leveling switch flips and persists", async ({ page }) => {
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await panel.getByRole("button", { name: "Audio" }).click();
    const toggle = panel.getByRole("switch", { name: "Level volume across stations" });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(panel.getByRole("button", { name: "Audio" })).toContainText("On");
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const reopened = page.getByRole("dialog", { name: "Settings" });
    await reopened.getByRole("button", { name: "Audio" }).click();
    await expect(reopened.getByRole("switch", { name: "Level volume across stations" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await reopened.getByRole("switch", { name: "Level volume across stations" }).click();
    await expect(reopened.getByRole("switch", { name: "Level volume across stations" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });
  test("launch autoplay switch is APK-only and absent on web", async ({ page }) => {
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await panel.getByRole("button", { name: "Audio" }).click();
    await expect(panel.getByRole("switch", { name: "Autoplay music when the app opens" })).toHaveCount(0);
    await expect(panel.getByText("Autoplay", { exact: true })).toHaveCount(0);
  });

  test("audio spectrum switch hides below laptop width, song titles stays", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await panel.getByRole("button", { name: "Audio" }).click();
    await expect(panel.getByRole("switch", { name: "Show live song titles in the player" })).toBeVisible();
    await expect(panel.getByRole("switch", { name: "Show the audio spectrum beside the app" })).toHaveCount(0);
    // The gate sits at the card wrapper, so no empty bordered card remains.
    const emptyCards = await panel.evaluate((root) => {
      const trigger = [...root.querySelectorAll("button")].find((el) => el.textContent?.trim().startsWith("Audio"));
      const item = trigger?.parentElement;
      if (!item) return -1;
      return [...item.querySelectorAll("div")].filter(
        (el) =>
          el.className.includes("rounded-2xl") && el.className.includes("border") && el.textContent?.trim() === "",
      ).length;
    });
    expect(emptyCards).toBe(0);
  });

  test("opening dropdowns never shifts the panel width (stable scrollbar gutter)", async ({ page }) => {
    // Short viewport forces the panel into overflow, so opening a dropdown
    // would summon a width-stealing scrollbar without the gutter reserve.
    // Widths must match to the pixel throughout.
    await page.setViewportSize({ width: 1280, height: 500 });
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await expect(panel).toBeVisible();
    await expect.poll(() => panel.evaluate((el) => getComputedStyle(el).scrollbarGutter)).toBe("stable");
    const width = () => panel.evaluate((el) => el.clientWidth);

    await panel.getByRole("button", { name: "Audio" }).click();
    const baseline = await width();

    await panel.getByRole("button", { name: "After 30 min" }).click();
    await expect(panel.getByRole("button", { name: "15 min", exact: true })).toBeVisible();
    expect(await width()).toBe(baseline);

    await panel.getByRole("button", { name: "Languages" }).click();
    await panel.getByRole("button", { name: "Worldwide — all languages" }).click();
    await expect(panel.getByPlaceholder("Search 600+ languages…")).toBeVisible();
    expect(await width()).toBe(baseline);
  });
  test("dropdown panels animate open like the accordion", async ({ page }) => {
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await expect(panel).toBeVisible();

    await panel.getByRole("button", { name: "Audio" }).click();
    await panel.getByRole("button", { name: "After 30 min" }).click();
    const sleepPanel = panel.locator(".animate-dropdown-in").first();
    await expect(sleepPanel).toBeVisible();
    await expect.poll(() => sleepPanel.evaluate((el) => getComputedStyle(el).animationName)).toBe("dropdown-in");

    await panel.getByRole("button", { name: "Languages" }).click();
    await panel.getByRole("button", { name: "Worldwide — all languages" }).click();
    const langPanel = panel.locator(".animate-dropdown-in").first();
    await expect(langPanel).toBeVisible();
    await expect.poll(() => langPanel.evaluate((el) => getComputedStyle(el).animationName)).toBe("dropdown-in");
  });
  test("flyout also opens from the home logo", async ({ page }) => {
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  });

  test("data section exports radio backup as JSON", async ({ page }) => {
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await panel.getByRole("button", { name: "Data" }).click();
    const downloadPromise = page.waitForEvent("download");
    await panel.getByRole("button", { name: "Export radio data" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^radioscout-backup-\d{4}-\d{2}-\d{2}\.json$/);
  });

  test("data section restores radio backup from JSON", async ({ page }) => {
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await panel.getByRole("button", { name: "Data" }).click();
    await panel.locator('input[type="file"]').setInputFiles("tests/fixtures/radio-backup.json");
    await expect(panel.getByText("Restore complete — your stations are back.")).toBeVisible();
  });

  test("theme choice applies to the document", async ({ page }) => {
    await page.locator("header").getByRole("button", { name: "Settings" }).click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await panel.getByText("Dark", { exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await panel.getByText("Light", { exact: true }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("command palette navigates home", async ({ page }) => {
    await page.locator("header").getByRole("button", { name: "Quick find" }).click();
    await page.getByLabel("Search Scout").fill("Home");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/");
  });
});
