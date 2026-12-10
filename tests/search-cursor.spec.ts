import { expect, test, type Page } from "@playwright/test";

/**
 * The search box is typed into faster than router navigations commit. The
 * box owns a local draft while focused (the URL updates underneath), so a
 * still-committing keystroke can never rewrite the field and yank the
 * cursor — while chips, clear and back/forward still flow in from the URL.
 *
 * These tests wait for the client-rendered station count first: typing into
 * pre-hydration SSR HTML would be wiped by React's first render.
 *
 * The directory is mocked: the count comes from the live stats endpoint,
 * whose worst-case mirror failover (3 × 10s timeouts) exceeds the gate
 * timeout below whenever radio-browser is degraded — the assertions here
 * only care about the input, cursor and URL, not live data.
 */

const STATION = {
  stationuuid: "aaaaaaaa-1111-1111-1111-111111111111",
  name: "Cursor FM",
  url: "https://example.com/cursor.mp3",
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
};

/** Deterministic directory — never hits the live servers. */
async function mockDirectory(page: Page) {
  await page.route(/https:\/\/.*\.api\.radio-browser\.info\/.*/, (route) => {
    const url = route.request().url();
    if (url.includes("/json/stats"))
      return route.fulfill({ json: { stations: 81_234, tags: 1, clicks: 1, languages: 1, countries: 1 } });
    return route.fulfill({ json: [STATION] });
  });
}

test.beforeEach(async ({ page }) => {
  await mockDirectory(page);
});
async function readySearch(page: Page) {
  await page.goto("/");
  await expect(page.getByText(/stations ·/)).toBeVisible({ timeout: 20_000 });
  const search = page.getByTestId("radio-search");
  await expect(search).toBeVisible();
  return search;
}

test("rapid mid-string typing keeps the cursor in place", async ({ page }) => {
  const search = await readySearch(page);
  await search.fill("hello");
  await expect(search).toHaveValue("hello");
  await search.press("Home");
  await search.press("ArrowRight");
  await search.press("ArrowRight");
  await search.press("x");
  await search.press("y");
  await search.press("z");
  await expect(search).toHaveValue("hexyzllo");
  const cursor = await search.evaluate((el: HTMLInputElement) => el.selectionStart);
  expect(cursor).toBe(5);
});

test("clear button empties the box", async ({ page }) => {
  const search = await readySearch(page);
  await search.fill("jazz");
  await expect(search).toHaveValue("jazz");
  // exact: typing commits `?q=`, which reveals the filtered-home back arrow
  // whose label ("Clear search and filters") also contains "Clear search".
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(search).toHaveValue("");
});

test("genre chip keeps the typed text", async ({ page }) => {
  const search = await readySearch(page);
  await search.fill("jazz");
  await expect(search).toHaveValue("jazz");
  await page.getByRole("link", { name: "News" }).click();
  await expect(search).toHaveValue("jazz");
  await expect(page).toHaveURL(/tag=news/);
});
