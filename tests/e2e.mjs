// End-to-end check on a phone-sized screen + two independent browsers.
// Usage: npm run dev   (in another terminal, after npm run db:init:local)
//        node tests/e2e.mjs [baseUrl] [screenshotDir]
import { chromium, devices } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] || "http://127.0.0.1:8787";
const OUT = process.argv[3] || "/tmp/e2e";
const ADMIN_PW = process.env.ADMIN_PASSWORD || "local-test-password";
mkdirSync(OUT, { recursive: true });

const phone = { ...devices["iPhone 13"], locale: "ar-EG", timezoneId: "Africa/Cairo" };
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "✅" : "❌"} ${msg}`); if (!cond) failures++; };
const shot = (page, name, full = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });

// Two separate browser processes = two different "browsers" with no shared state.
const browserA = await chromium.launch();
const browserB = await chromium.launch();
const ctxA = await browserA.newContext({ ...phone, permissions: ["clipboard-read", "clipboard-write"] });
const ctxB = await browserB.newContext(phone);
const A = await ctxA.newPage();
const B = await ctxB.newPage();
const errors = [];
let allow400 = false;
for (const p of [A, B]) {
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() !== "error") return;
    if (allow400 && m.text().includes("400")) return;
    errors.push(m.text());
  });
}
// capture window.open calls (WhatsApp / maps) instead of leaving the page
await ctxA.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });

/* ---------- 1. Envelope ---------- */
await A.goto(BASE, { waitUntil: "networkidle" });
await A.evaluate(() => document.fonts.ready);
ok(await A.isVisible("#gate"), "Envelope gate is shown first");
ok((await A.textContent(".seal__text")).replace(/\s/g, "") === "ح&ج", "Seal shows ح & ج");
ok(await A.evaluate(() => document.documentElement.dir === "rtl" && document.documentElement.lang === "ar"), "Page is Arabic RTL");
await shot(A, "01-envelope");
await A.click("#open-envelope", { force: true });
await A.waitForTimeout(700);
await shot(A, "02-envelope-opening");
await A.waitForSelector("#gate", { state: "detached", timeout: 6000 });
await A.waitForTimeout(900);
ok(await A.evaluate(() => !document.body.classList.contains("is-locked")), "Envelope opens and unlocks scrolling");
ok(await A.isVisible("#fab"), "Music + share buttons appear");
ok(await A.evaluate(() => !document.querySelector("#bg-music").paused), "Music starts after tapping the envelope");
await shot(A, "03-hero");

/* ---------- music toggle ---------- */
await A.click("#btn-music");
ok(await A.evaluate(() => document.querySelector("#bg-music").paused && document.querySelector("#btn-music").getAttribute("aria-pressed") === "false"), "Music button pauses");
await A.click("#btn-music");
ok(await A.evaluate(() => !document.querySelector("#bg-music").paused), "Music button resumes");

/* ---------- 2/3. Hero + invitation ---------- */
ok((await A.textContent(".names")).includes("حسين") && (await A.textContent(".names")).includes("جومانا"), "Hero shows both names");
await A.locator("#invitation").scrollIntoViewIfNeeded();
await A.waitForTimeout(1000);
await shot(A, "04-invitation");

/* ---------- 4. Countdown ---------- */
await A.locator("#countdown").scrollIntoViewIfNeeded();
await A.waitForTimeout(800);
const s1 = await A.textContent("#cd-seconds");
await A.waitForTimeout(1100);
const s2 = await A.textContent("#cd-seconds");
ok(s1 !== s2 && /^[٠-٩]{2}$/.test(s2), `Countdown ticks with Arabic digits (${s1} → ${s2})`);
const days = await A.textContent("#cd-days");
const expectedDays = Math.floor((new Date("2027-01-20T20:00:00+02:00") - Date.now()) / 864e5);
ok(days === String(expectedDays).padStart(2, "0").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]), `Countdown days correct (${days})`);
await shot(A, "05-countdown");

/* ---------- 5. Event card ---------- */
await A.locator("#details").scrollIntoViewIfNeeded();
await A.waitForTimeout(900);
ok((await A.textContent("#details")).includes("الأربعاء") && (await A.textContent("#details")).includes("قاعة الملك"), "Event card shows day + venue");
ok((await A.textContent("#details")).includes("٨:٠٠"), "Event card shows 8:00 PM");
ok((await A.getAttribute("#btn-map", "href")).startsWith("https://www.google.com/maps"), "Google Maps button has the map link");
await A.click("#btn-calendar");
await A.waitForTimeout(300);
ok(await A.isVisible("#cal-menu"), "Add-to-calendar menu opens");
const gcal = await A.getAttribute("#cal-google", "href");
ok(gcal.includes("20270120T180000Z%2F20270120T220000Z"), "Google Calendar link has correct UTC time (20:00 Cairo)");
await shot(A, "06-event-card");
const ics = await A.evaluate(async () => (await fetch("/calendar.ics")).text());
ok(ics.includes("DTSTART:20270120T180000Z") && ics.includes("BEGIN:VEVENT"), ".ics file is valid");
await A.keyboard.press("Escape");

/* ---------- 6. RSVP ---------- */
await A.locator("#rsvp").scrollIntoViewIfNeeded();
await A.waitForTimeout(800);
await A.click("#rsvp-submit");
ok((await A.textContent("#rsvp-error")).length > 0, "RSVP asks for a name when empty");
await A.fill("#rsvp-name", "محمد حسام");
await A.click("#count-plus"); await A.click("#count-plus");
await shot(A, "07-rsvp");
await A.click("#rsvp-submit");
const wa = await A.evaluate(() => window.__opened.at(-1));
ok(wa && wa.startsWith("https://wa.me/") && decodeURIComponent(wa).includes("محمد حسام") && decodeURIComponent(wa).includes("عدد الأفراد: 3"), "RSVP opens WhatsApp with name + 3 people");

/* ---------- 8. Share ---------- */
await A.click("#btn-share");
await A.waitForTimeout(300);
ok((await A.textContent("#toast")).includes("نسخ") || (await A.evaluate(() => window.__opened.length > 1)), "Share button copies link / opens share");

/* ---------- 7. Wishes: post in A, see it in B ---------- */
await B.goto(BASE, { waitUntil: "networkidle" });
await B.click("#open-envelope", { force: true });
await B.waitForSelector("#gate", { state: "detached", timeout: 6000 });
await B.locator("#wishes").scrollIntoViewIfNeeded();
const before = await B.locator("#wish-list .wish").count();

await A.locator("#wishes").scrollIntoViewIfNeeded();
await A.waitForTimeout(800);
ok((await A.textContent("#wish-form .notice")).includes("هيظهروا لكل"), "Public-visibility warning shown before sending");
const stamp = Date.now().toString().slice(-5).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const msg = `ألف مبروك يا حسين، ربنا يتمم بخير 🤍 <b>${stamp}</b>`;
await A.fill("#wish-name", "<img src=x onerror=alert(1)>عمّو سامي");
await A.check('#wish-form input[value="groom"]', { force: true });
await A.fill("#wish-message", msg);
ok((await A.textContent("#wish-count")).includes("/ ٣٠٠"), "Live character counter works");
await A.waitForTimeout(2700); // humans take a few seconds
await shot(A, "08-wish-form");
await A.click("#wish-submit");
await A.waitForFunction((m) => [...document.querySelectorAll("#wish-list .wish__msg")].some((p) => p.textContent === m), msg, { timeout: 5000 });
ok(true, "New wish appears immediately in browser A");
ok(await A.evaluate(() => !document.querySelector("#wish-list img, #wish-list b")), "Wish is rendered as plain text (no HTML injected)");
await A.waitForTimeout(1200);
await shot(A, "09-wall");

const t0 = Date.now();
await B.waitForFunction((m) => [...document.querySelectorAll("#wish-list .wish__msg")].some((p) => p.textContent === m), msg, { timeout: 17000 });
ok(true, `Wish appears in browser B by auto-refresh after ${((Date.now() - t0) / 1000).toFixed(1)}s (≤15s poll)`);
ok((await B.locator("#wish-list .wish").count()) === before + 1, "Browser B wall count increased by one");

/* ---------- filter tabs ---------- */
await B.click("#tab-bride");
const brideCards = await B.locator("#wish-list .wish").evaluateAll((els) => els.every((e) => e.dataset.recipient === "bride"));
ok(brideCards, "Filter 'لجومانا' shows only Gomana's wishes");
await B.click("#tab-groom");
ok((await B.locator(`#wish-list .wish__msg:text-is("${msg}")`).count()) === 1, "Filter 'لحسين' includes the new wish");
await B.locator("#wishes").scrollIntoViewIfNeeded();
await shot(B, "10-browserB-filter");
await B.click("#tab-all");

/* ---------- validation ---------- */
await A.fill("#wish-name", "x");
await A.fill("#wish-message", "زوروا موقعنا www.spam.com");
await A.waitForTimeout(2700);
allow400 = true;
await A.click("#wish-submit");
await A.waitForTimeout(800);
allow400 = false;
ok((await A.textContent("#wish-error")).includes("الروابط"), "Links are rejected (spam protection)");
ok((await A.getAttribute("#wish-name", "maxlength")) === "40" && (await A.getAttribute("#wish-message", "maxlength")) === "300", "Inputs capped at 40 / 300 characters");

/* ---------- admin: hide message, disappears for guests ---------- */
const ctxC = await browserB.newContext(phone);
const C = await ctxC.newPage();
await C.goto(BASE + "/admin");
await C.fill("#admin-password", "wrong");
await C.click("#login-submit");
await C.waitForTimeout(500);
ok((await C.textContent("#login-error")).includes("غلط"), "Admin rejects a wrong password");
await C.fill("#admin-password", ADMIN_PW);
await C.click("#login-submit");
await C.waitForSelector("#admin-list .wish");
const card = C.locator("#admin-list .wish", { hasText: stamp });
await card.locator("button", { hasText: "إخفاء" }).click();
await C.waitForTimeout(600);
await shot(C, "11-admin");
const visible = await B.evaluate(async () => (await (await fetch("/api/wishes")).json()).wishes.map((w) => w.message));
ok(!visible.includes(msg), "Hidden wish is no longer public");
C.on("dialog", (d) => d.accept());
await C.locator("#admin-list .wish", { hasText: stamp }).locator("button.danger").click();
await C.waitForTimeout(600);
ok((await C.locator("#admin-list .wish", { hasText: stamp }).count()) === 0, "Admin can delete a wish");
ok(!(await C.content()).includes(ADMIN_PW), "Admin password is not in the page code");

/* ---------- closing ---------- */
await A.locator("#closing").scrollIntoViewIfNeeded();
await A.waitForTimeout(2200);
await shot(A, "12-closing");
await A.click("#btn-celebrate");
await A.waitForTimeout(500);
await shot(A, "13-confetti");

/* ---------- full-page ---------- */
await A.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-in")));
await shot(A, "00-fullpage", true);
const overflow = await A.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
ok(!overflow, "No horizontal overflow on a phone screen");

/* ---------- reduced motion ---------- */
const ctxR = await browserA.newContext({ ...phone, reducedMotion: "reduce" });
const R = await ctxR.newPage();
await R.goto(BASE);
await R.click("#open-envelope", { force: true });
await R.waitForSelector("#gate", { state: "detached", timeout: 2500 });
ok(await R.evaluate(() => getComputedStyle(document.querySelector("#petals")).display === "none"), "Reduced motion: opens instantly, petals off");

/* ---------- countdown reaches zero ---------- */
const ctxZ = await browserA.newContext(phone);
const Z = await ctxZ.newPage();
await Z.clock.install({ time: new Date("2027-01-20T19:59:58+02:00") });
await Z.goto(BASE);
await Z.click("#open-envelope", { force: true });
await Z.clock.runFor(4000);
await Z.locator("#countdown").scrollIntoViewIfNeeded();
ok(await Z.isVisible("#celebrate"), "At zero the countdown turns into a celebration message");
await Z.clock.runFor(1500);
await shot(Z, "14-celebration");

ok(errors.length === 0, `No JavaScript errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await Promise.all([browserA.close(), browserB.close()]);
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed 🎉");
process.exit(failures ? 1 : 0);
