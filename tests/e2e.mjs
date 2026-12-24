// End-to-end check on a phone-sized screen + two independent browsers.
// Usage: node tests/e2e.mjs [baseUrl] [screenshotDir]
import { chromium, devices } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] || "http://127.0.0.1:8787";
const OUT = process.argv[3] || "/tmp/e2e-cafe";
mkdirSync(OUT, { recursive: true });

const phone = { ...devices["iPhone 13"], locale: "ar-EG", timezoneId: "Africa/Cairo" };
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "✅" : "❌"} ${msg}`); if (!cond) failures++; };
const shot = (page, name, full = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });

const browserA = await chromium.launch();
const browserB = await chromium.launch();
const ctxA = await browserA.newContext({ ...phone, permissions: ["clipboard-read", "clipboard-write"] });
const ctxB = await browserB.newContext(phone);
const A = await ctxA.newPage();
const B = await ctxB.newPage();
const errors = [];
for (const p of [A, B]) {
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
}
await ctxA.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });

/* ---------- 1. Envelope ---------- */
await A.goto(BASE, { waitUntil: "networkidle" });
await A.evaluate(() => document.fonts.ready);
ok(await A.isVisible("#gate"), "Envelope gate is shown first");
ok((await A.textContent(".seal__text")).replace(/\s/g, "") === "ح&ج", "Seal shows ح & ج");
ok(await A.evaluate(() => document.documentElement.dir === "rtl" && document.documentElement.lang === "ar"), "Page is Arabic RTL");
await shot(A, "01-envelope");
await A.click("#open-envelope", { force: true });
await A.waitForSelector("#gate", { state: "detached", timeout: 6000 });
await A.waitForTimeout(900);
ok(await A.evaluate(() => !document.body.classList.contains("is-locked")), "Envelope opens and unlocks scrolling");
ok(await A.isVisible("#fab"), "Music + share buttons appear");
ok(await A.evaluate(() => !document.querySelector("#bg-music").paused), "Music starts after tapping the envelope");
await shot(A, "02-hero");

/* ---------- 2/3/4. Hero + Countdown ---------- */
ok((await A.textContent(".names")).includes("حسين") && (await A.textContent(".names")).includes("جومانا"), "Hero shows both names");
await A.locator("#countdown").scrollIntoViewIfNeeded();
await A.waitForTimeout(800);
const s1 = await A.textContent("#cd-seconds");
await A.waitForTimeout(1100);
const s2 = await A.textContent("#cd-seconds");
ok(s1 !== s2 && /^[٠-٩]{2}$/.test(s2), `Countdown ticks with Arabic digits (${s1} → ${s2})`);
await shot(A, "03-countdown");

/* ---------- 5. Event card ---------- */
await A.locator("#details").scrollIntoViewIfNeeded();
await A.waitForTimeout(800);
ok((await A.textContent("#details")).includes("الأربعاء") && (await A.textContent("#details")).includes("قاعة الملك"), "Event card shows day + venue");
await A.click("#btn-calendar");
await A.waitForTimeout(300);
ok(await A.isVisible("#cal-menu"), "Add-to-calendar menu opens");
const ics = await A.evaluate(async () => (await fetch("/calendar.ics")).text());
ok(ics.includes("DTSTART:20270120T180000Z") && ics.includes("BEGIN:VEVENT"), ".ics file is valid");
await A.keyboard.press("Escape");
await shot(A, "04-event");

/* ---------- 6. RSVP ---------- */
await A.locator("#rsvp").scrollIntoViewIfNeeded();
await A.waitForTimeout(600);
await A.fill("#rsvp-name", "محمد حسام");
await A.click("#count-plus");
await A.click("#rsvp-submit");
const wa = await A.evaluate(() => window.__opened.at(-1));
ok(wa && wa.startsWith("https://wa.me/") && decodeURIComponent(wa).includes("محمد حسام"), "RSVP opens WhatsApp with name");

/* ---------- 7. Wishes: post in A, see it permanently in B ---------- */
await B.goto(BASE, { waitUntil: "networkidle" });
await B.click("#open-envelope", { force: true });
await B.waitForSelector("#gate", { state: "detached", timeout: 6000 });
await B.locator("#wishes").scrollIntoViewIfNeeded();

await A.locator("#wishes").scrollIntoViewIfNeeded();
await A.waitForTimeout(600);
const stamp = Date.now().toString().slice(-5).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const msg = `ألف مبروك يا حسين وجومانا 🤍 <b>${stamp}</b>`;
await A.fill("#wish-name", "<img src=x onerror=alert(1)>عمّو سامي");
await A.check('#wish-form input[value="both"]', { force: true });
await A.fill("#wish-message", msg);
await A.waitForTimeout(2200);
await A.click("#wish-submit");
await A.waitForFunction((m) => [...document.querySelectorAll("#wish-list .wish__msg")].some((p) => p.textContent === m), msg, { timeout: 8000 });
ok(true, "New wish appears immediately in browser A");
ok(await A.evaluate(() => !document.querySelector("#wish-list img, #wish-list b")), "Wish is rendered as plain text");
await shot(A, "05-wall");

const t0 = Date.now();
await B.waitForFunction((m) => [...document.querySelectorAll("#wish-list .wish__msg")].some((p) => p.textContent === m), msg, { timeout: 17000 });
ok(true, `Wish appears in browser B by auto-refresh after ${((Date.now() - t0) / 1000).toFixed(1)}s`);

/* ---------- 8. Closing + overflow ---------- */
await A.locator("#closing").scrollIntoViewIfNeeded();
await A.waitForTimeout(1200);
await shot(A, "06-closing");
ok(!(await A.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), "No horizontal overflow on phone");

ok(errors.length === 0, `No JavaScript errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await Promise.all([browserA.close(), browserB.close()]);
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed 🎉");
process.exit(failures ? 1 : 0);
