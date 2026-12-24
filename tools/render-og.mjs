// Renders tools/og.html to public/assets/og-image.jpg (1200×630).
// Usage: node tools/render-og.mjs   (needs: npx playwright install chromium)
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto("file://" + path.join(dir, "og.html"));
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(dir, "..", "public", "assets", "og-image.jpg"), type: "jpeg", quality: 88 });
await browser.close();
console.log("wrote public/assets/og-image.jpg");
