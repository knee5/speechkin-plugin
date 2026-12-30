import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const repo = join(import.meta.dirname, "../..");
const file = path => readFileSync(join(repo, path));
const skill = file("skills/write-speech/SKILL.md").toString();
const key = "speechkin:v0-session";
const config = JSON.parse(file("site/vercel.json"));
const guides = readdirSync(join(repo, "site/content/guides")).map(name => `/blog/${name.replace(".md", "")}`);
const pages = ["/", "/blog", "/for-planners", "/privacy", "/terms", ...guides];

test("each app shows its own README steps and file", async ({ page }, { project }) => {
  await page.goto("/");
  if (project.name === "phone") await page.getByRole("link", { name: /install it on a computer/ }).click();
  const height = await page.evaluate(() => document.body.scrollHeight);
  await page.getByRole("radio", { name: "ChatGPT" }).focus();
  for (const [app, zip] of [["ChatGPT", "chatgpt"], ["Claude", "claude"], ["Gemini", "skill"], ["Grok", "skill"]]) {
    await expect(page.getByRole("radio", { name: app })).toBeChecked();
    await expect(page.getByRole("link", { name: /^Download for/ })).toHaveCount(1);
    await expect(page.getByRole("link", { name: `Download for ${app}` })).toHaveAttribute("href", `/downloads/speechkin-${zip}.zip`);
    const steps = await page.locator("#install li:visible").allTextContents();
    const block = file("README.md").toString().split(`**${app}** · `)[1].split("\n\n")[0];
    expect(steps).toEqual(block.split("\n").slice(1).map(line => line.replace(/^\d+\. |\*\*|`/g, "")));
    await page.keyboard.press("ArrowRight");
  }
  expect(await page.evaluate(() => document.body.scrollHeight)).toBe(height);
});

test("a narrow computer window still has the downloads", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Download for ChatGPT" })).toBeVisible();
});

test("the copy button gives exactly SKILL.md", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Copy the instructions" }).click();
  await expect(page.getByRole("status")).toContainText("Copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(skill);
});

test("the text is there to select when the browser refuses the copy", async ({ page }) => {
  await page.addInitScript(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("refused")); });
  await page.goto("/");
  await page.getByRole("button", { name: "Copy the instructions" }).click();
  await expect(page.getByRole("textbox", { name: "Speechkin instructions" })).toHaveValue(skill);
});

test("the example is word for word from the repository", async ({ page }) => {
  await page.goto("/");
  const run = file("examples/birthday.md").toString();
  const parts = await page.locator(".chat dd, blockquote").evaluateAll(nodes => nodes.map(node => [...node.children].map(child => child.textContent).join("\n\n") || node.textContent));
  expect(parts).toHaveLength(4);
  for (const part of parts) expect(run).toContain(`:** ${part}\n\n`);
});

test("downloads are the files of the repository build", async ({ request }) => {
  for (const name of ["speechkin-chatgpt.zip", "speechkin-claude.zip", "speechkin-skill.zip"]) {
    const response = await request.get(`/downloads/${name}`);
    expect(response.status()).toBe(200);
    expect((await response.body()).equals(file(`dist/${name}`)), name).toBe(true);
  }
});

test("old addresses still lead somewhere", async ({ request }) => {
  for (const [from, to] of [
    ["/interview", "/saved"], ["/draft", "/saved"], ["/cards", "/saved"], ["/account", "/"], ["/sign-in", "/"],
    ["/auth/callback", "/"], ["/rehearse", "/saved"], ["/rehearse/podium", "/saved"], ["/keepsake/speech", "/saved"], ["/restore", "/saved"], ["/welcome", "/"],
  ]) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect([response.status(), response.headers().location], from).toEqual([308, to]);
  }
  for (const gone of ["/api/llm", "/api/checkout", "/nope", "/blog/nope"]) expect((await request.get(gone)).status(), gone).toBe(404);
});

test("every page is complete, readable and free of outside requests", async ({ page }) => {
  test.setTimeout(45_000);
  const outside = [];
  const errors = [];
  page.on("request", request => { if (!/^(http:\/\/127\.0\.0\.1:4173\/|blob:|data:)/.test(request.url())) outside.push(request.url()); });
  page.on("pageerror", error => errors.push(String(error)));
  page.on("console", message => { if (/Content Security Policy/.test(message.text())) errors.push(message.text()); });
  const links = new Set();
  for (const path of [...pages, "/nope"]) {
    await page.goto(path);
    const facts = await page.evaluate(() => {
      const channel = value => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      const light = color => { const [r, g, b] = color.match(/[\d.]+/g).map(Number); return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b); };
      const back = node => { for (; node; node = node.parentElement) { const color = getComputedStyle(node).backgroundColor; if (color !== "rgba(0, 0, 0, 0)") return color; } };
      const faint = [...document.body.querySelectorAll("*")]
        .filter(node => node.checkVisibility({ visibilityProperty: true }) && [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim()))
        .filter(node => {
          const [a, b] = [light(getComputedStyle(node).color), light(back(node))].sort((x, y) => y - x);
          return (a + 0.05) / (b + 0.05) < 4.5;
        }).map(node => node.textContent.trim());
      return {
        faint, h1: document.querySelectorAll("h1").length, wide: document.documentElement.scrollWidth > innerWidth,
        canonical: document.querySelector("link[rel=canonical]")?.href,
        data: document.querySelector("script[type='application/ld+json']")?.textContent,
        links: [...document.querySelectorAll("a[href]")].map(link => link.getAttribute("href")),
      };
    });
    expect(facts, path).toMatchObject({ faint: [], h1: 1, wide: false });
    if (path !== "/nope") expect(facts.canonical).toBe(`https://speechkin.com${path}`);
    if (facts.data) expect(JSON.parse(facts.data)["@graph"].length).toBeGreaterThan(1);
    facts.links.filter(href => href.startsWith("/")).forEach(href => links.add(href.split("#")[0]));
  }
  for (const href of links) expect((await page.request.get(href)).status(), href).toBe(200);
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  for (const guide of guides) expect(sitemap).toContain(`<loc>https://speechkin.com${guide}</loc>`);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test("the home page does not move while it loads", async ({ page }) => {
  await page.addInitScript(() => {
    window.shift = 0;
    new PerformanceObserver(list => list.getEntries().forEach(entry => { window.shift += entry.value; })).observe({ type: "layout-shift", buffered: true });
  });
  await page.route("**/fonts/*", async route => { await new Promise(done => setTimeout(done, 1000)); await route.continue(); });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.shift)).toBeLessThan(0.05);
});

test("page visits are counted without private parts of the address", async ({ page }) => {
  await page.goto("/?unlock=secret&utm_source=x");
  const sent = await page.evaluate(() => window.vaq.find(call => call[0] === "beforeSend")[1]({ type: "pageview", url: location.href }));
  expect(sent.url).toBe("http://127.0.0.1:4173/?utm_source=x");
});

/* ---- Saved writing ---- */

async function save(page, raw) {
  await page.addInitScript(([key, raw]) => {
    if (sessionStorage.ready) return;
    localStorage.setItem(key, raw);
    localStorage.setItem("speechkin.other", " kept ");
    sessionStorage.ready = "yes";
  }, [key, raw]);
  await page.addInitScript(() => {
    window.writes = []; // Every attempt counts, also one that changes nothing.
    for (const name of ["setItem", "removeItem", "clear"]) {
      const original = Storage.prototype[name];
      Storage.prototype[name] = function (...args) { window.writes.push(name); return original.apply(this, args); };
    }
  });
}
async function downloaded(page, name) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name }).click()]);
  return readFileSync(await download.path(), "utf8");
}

async function expectUntouched(page, raw) {
  expect(await page.evaluate(() => Object.entries(localStorage).sort())).toEqual([[key, raw], ["speechkin.other", " kept "]].sort());
  expect(await page.evaluate(() => window.writes)).toEqual([]);
}

test("without saved writing there is no link, and /saved goes home", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Saved writing" })).toBeHidden();
  await page.goto("/saved");
  await expect(page).toHaveURL("/");
});

test("a preview draft and script text are shown as text, and no byte changes", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const script = "<img src=x onerror=\"document.title='run'\"><script>document.title='run'</script>";
  const raw = JSON.stringify({ draftAccess: "preview", draftSealed: "x", draft: "Good evening.", answers: { a: script } }) + " \r\n";
  await save(page, raw);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Saved writing" })).toBeVisible();
  await expectUntouched(page, raw);
  await page.getByRole("link", { name: "Saved writing" }).click();
  await expect(page.getByText("The full draft cannot be opened here.")).toBeVisible();
  await expect(page.getByText(script)).toBeVisible();
  await expect(page.locator("#writing img, #writing script")).toHaveCount(0);
  await expect(page).toHaveTitle("Saved writing | Speechkin");
  const text = `Draft opening\nGood evening.\n\nYour answers\n${script}`;
  await page.getByRole("button", { name: "Copy text" }).click();
  await expect(page.getByRole("status")).toHaveText("Copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  expect(await downloaded(page, "Download .txt")).toBe(text);
  expect(await downloaded(page, "Download raw saved data")).toBe(raw);
  await expectUntouched(page, raw);
});

test("unreadable data says so, and the raw file has every byte", async ({ page }) => {
  const raw = '{"draft":"My sp\u00e9ech, cut';
  await save(page, raw);
  await page.goto("/draft?session_id=old");
  await expect(page).toHaveURL(/\/saved/);
  await expect(page.getByText(/could not read the saved data/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy text" })).toBeHidden();
  expect(await downloaded(page, "Download raw saved data")).toBe(raw);
  await expectUntouched(page, raw);
});

test("the text stays when another tab clears the saved row", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto("/privacy");
  await other.evaluate(([key, raw]) => localStorage.setItem(key, raw), [key, JSON.stringify({ draft: "My last copy." })]);
  await page.goto("/saved");
  await expect(page.getByText("My last copy.")).toBeVisible();
  await other.evaluate(key => localStorage.removeItem(key), key);
  await page.waitForTimeout(200);
  await expect(page.getByText("My last copy.")).toBeVisible();
  await expect(page).toHaveURL("/saved");
});

test("an open page withholds a draft that another tab makes private", async ({ page, context }) => {
  const draft = "A blue canoe.";
  const other = await context.newPage();
  await other.goto("/privacy");
  const put = session => other.evaluate(([key, raw]) => localStorage.setItem(key, raw), [key, JSON.stringify(session)]);
  await put({ draft });
  await page.goto("/saved");
  await expect(page.getByText(draft)).toBeVisible();
  await put({ draft, engineState: { offLimits: ["canoe"] } });
  await expect(page.getByText(/draft was held back/)).toBeVisible();
  await expect(page.getByText(draft)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy text" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Download .txt" })).toBeHidden();
});

test("a download waits for a change that comes in at the same moment", async ({ page }) => {
  await page.goto("/privacy");
  // The newest draft sits in a second row, and its check takes time.
  const rows = await page.evaluate(async () => {
    const build = async (revision, extra) => {
      const base = { sessionRevision: revision, createdAt: Date.now() - 1000, draft: "Old.", ...extra };
      const raw = JSON.stringify(base);
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)))].map(byte => byte.toString(16).padStart(2, "0")).join("");
      const link = { version: 1, baseIdentity: `v1:${revision}:${base.createdAt}:${hash}`, operationId: "op", overlayRevision: "o" };
      return {
        "speechkin:v0-session": raw, "speechkin:v0-draft-overlay-pointer": JSON.stringify(link),
        "speechkin:v0-draft-overlay-op:op": JSON.stringify({ ...link, baseCreatedAt: base.createdAt, fields: { draft: "A blue canoe." } }),
      };
    };
    const open = await build("r1", {});
    for (const [name, value] of Object.entries(open)) localStorage.setItem(name, value);
    return build("r2", { engineState: { offLimits: ["canoe"] } });
  });
  await page.goto("/saved");
  await expect(page.getByText("A blue canoe.")).toBeVisible();
  let downloads = 0;
  page.on("download", () => { downloads += 1; });
  await page.evaluate(rows => {
    const digest = SubtleCrypto.prototype.digest;
    let calls = 0; // The first read is fast and the second is slow, so they would end in the wrong order.
    SubtleCrypto.prototype.digest = async function (...args) { const wait = calls++ ? 150 : 0; const out = await digest.apply(this, args); await new Promise(done => setTimeout(done, wait)); return out; };
    for (const [name, value] of Object.entries(rows)) localStorage.setItem(name, value);
    document.getElementById("download-text").click();
    window.dispatchEvent(new StorageEvent("storage"));
  }, rows);
  await expect(page.getByText(/draft was held back/)).toBeVisible();
  await page.waitForTimeout(400);
  expect(downloads).toBe(0);
});

test("a draft that passes the limit while the page is open is not exported", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-30T12:00:00Z") });
  await save(page, JSON.stringify({ createdAt: Date.parse("2026-12-01T12:00:00Z"), draft: "A blue canoe." }));
  await page.goto("/saved");
  await expect(page.getByText("A blue canoe.")).toBeVisible();
  await page.clock.setFixedTime(new Date("2027-01-01T12:00:00Z"));
  await page.getByRole("button", { name: "Download .txt" }).click();
  await expect(page.getByText(/30 days/)).toBeVisible();
  await expect(page.getByText("A blue canoe.")).toHaveCount(0);
});

test("writing past the 30-day limit is closed, and nothing is deleted", async ({ page }) => {
  const raw = JSON.stringify({ createdAt: Date.now() - 31 * 86_400_000, draft: "A blue canoe." });
  await save(page, raw);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Saved writing" })).toBeHidden();
  await page.goto("/saved");
  await expect(page.getByText(/30 days/)).toBeVisible();
  await expect(page.getByText("A blue canoe.")).toHaveCount(0);
  await expect(page.locator("#saved").getByRole("button")).toHaveCount(0);
  await expectUntouched(page, raw);
});

test("a text file with answers and story cards says so", async ({ page }) => {
  await save(page, JSON.stringify({ answers: { first: "At the lake." } }));
  await page.goto("/saved");
  await expect(page.getByText(/includes your answers and story cards/)).toBeVisible();
});

test("the deployment settings name the build that these tests ran", () => {
  expect([config.buildCommand, config.outputDirectory, config.cleanUrls]).toEqual(["node build.mjs", "dist", true]);
});
