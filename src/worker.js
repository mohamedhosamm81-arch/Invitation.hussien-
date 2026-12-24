/**
 * Cloudflare Worker — engagement invitation
 *
 *  GET    /                         → index.html with Open Graph tags filled from config.js
 *  GET    /calendar.ics             → calendar file generated from config.js
 *  GET    /api/wishes               → visible wishes (public)
 *  POST   /api/wishes               → add a wish (validated, rate-limited, spam-checked)
 *  POST   /api/admin/login          → check the admin password
 *  GET    /api/admin/wishes         → all wishes incl. hidden        (admin)
 *  PATCH  /api/admin/wishes/:id     → { hidden: true|false }        (admin)
 *  DELETE /api/admin/wishes/:id     → delete                         (admin)
 *
 * Bindings (see wrangler.toml):  DB (D1), ASSETS (static files)
 * Secrets:  ADMIN_PASSWORD (required for admin), IP_SALT (optional)
 */
import CONFIG from "../public/config.js";

const LIMITS = {
  name: 40,
  message: 300,
  bodyBytes: 4096,
  perIp10Min: 5, // messages per IP per 10 minutes (families share Wi-Fi / mobile IPs)
  perIpDay: 30, // messages per IP per 24 hours
  globalPerMin: 20, // all messages per minute (flood guard)
  minFillMs: 2500, // humans need a few seconds to write
  adminFails15Min: 5, // wrong passwords per IP per 15 minutes
  listSize: 300,
};
const RECIPIENTS = new Set(["groom", "bride", "both"]);
const MIN = 60_000, DAY = 86_400_000;

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; " +
  "font-src https://fonts.gstatic.com; img-src 'self' data:; media-src 'self' https:; " +
  "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

/* ------------------------------------------------------------------ */
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/")) return await handleApi(request, env, ctx, url);
      if (url.pathname === "/calendar.ics") return calendar(url);
      if (url.pathname === "/" || url.pathname === "/index.html") return await indexPage(request, env, url);
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);
      return json({ error: "حصلت مشكلة في السيرفر، جرّب تاني بعد شوية" }, 500);
    }
  },
};

/* ------------------------------ API ------------------------------- */
async function handleApi(request, env, ctx, url) {
  const { pathname } = url;
  const method = request.method;
  if (!env.DB) return json({ error: "قاعدة البيانات مش متوصّلة (DB binding)" }, 503);

  if (pathname === "/api/wishes") {
    if (method === "GET") return listPublic(env);
    if (method === "POST") return createWish(request, env, ctx, url);
    return json({ error: "Method not allowed" }, 405, { Allow: "GET, POST" });
  }

  if (pathname.startsWith("/api/admin/")) {
    const ipHash = await hashIp(request, env);
    const auth = await checkAdmin(request, env, ipHash);
    if (auth) return auth;

    if (pathname === "/api/admin/login" && method === "POST") return json({ ok: true });
    if (pathname === "/api/admin/wishes" && method === "GET") {
      const { results } = await env.DB.prepare(
        "SELECT id, name, recipient, message, created_at, hidden FROM wishes ORDER BY created_at DESC LIMIT 1000"
      ).all();
      return json({ wishes: results.map((w) => ({ ...w, hidden: !!w.hidden })) });
    }
    const m = pathname.match(/^\/api\/admin\/wishes\/(\d{1,12})$/);
    if (m) {
      const id = Number(m[1]);
      if (method === "PATCH") {
        const body = await readJson(request);
        if (!body || typeof body.hidden !== "boolean") return json({ error: "hidden must be true or false" }, 400);
        const r = await env.DB.prepare("UPDATE wishes SET hidden = ? WHERE id = ?").bind(body.hidden ? 1 : 0, id).run();
        if (!r.meta.changes) return json({ error: "الرسالة مش موجودة" }, 404);
        return json({ ok: true, id, hidden: body.hidden });
      }
      if (method === "DELETE") {
        const r = await env.DB.prepare("DELETE FROM wishes WHERE id = ?").bind(id).run();
        if (!r.meta.changes) return json({ error: "الرسالة مش موجودة" }, 404);
        return json({ ok: true, id });
      }
    }
  }
  return json({ error: "Not found" }, 404);
}

async function listPublic(env) {
  const { results } = await env.DB.prepare(
    "SELECT id, name, recipient, message, created_at FROM wishes WHERE hidden = 0 ORDER BY created_at DESC LIMIT ?"
  ).bind(LIMITS.listSize).all();
  return json({ wishes: results });
}

async function createWish(request, env, ctx, url) {
  // 1. Same-origin only (blocks simple scripted posts from other sites / curl without Origin)
  const origin = request.headers.get("Origin");
  if (!origin || new URL(origin).host !== url.host) return json({ error: "طلب غير مسموح" }, 403);
  if (!(request.headers.get("content-type") || "").includes("application/json")) return json({ error: "Bad request" }, 415);

  const body = await readJson(request);
  if (!body) return json({ error: "Bad request" }, 400);

  // 2. Honeypot: bots fill hidden fields. Pretend success, store nothing.
  if (typeof body.website === "string" && body.website.trim() !== "") return json({ ok: true });

  // 3. Validate + normalise (plain text only)
  const name = cleanText(body.name, false);
  const message = cleanText(body.message, true);
  const recipient = RECIPIENTS.has(body.recipient) ? body.recipient : null;
  if (!name) return json({ error: "اكتب اسمك من فضلك" }, 400);
  if (!message) return json({ error: "اكتب رسالتك من فضلك" }, 400);
  if (!recipient) return json({ error: "اختار الرسالة لمين" }, 400);
  if (chars(name) > LIMITS.name) return json({ error: `الاسم لازم يكون ${toAr(LIMITS.name)} حرف أو أقل` }, 400);
  if (chars(message) > LIMITS.message) return json({ error: `الرسالة لازم تكون ${toAr(LIMITS.message)} حرف أو أقل` }, 400);

  // 4. Basic spam heuristics
  const elapsed = Number(body.elapsed) || 0;
  if (elapsed < LIMITS.minFillMs) return json({ error: "على مهلك 🙂 استنى ثواني وابعت تاني" }, 400);
  if (/(https?:\/\/|www\.|\b[\w-]+\.(com|net|org|xyz|ru|info|io|me|ly|link|top|site|online|shop|click|biz)\b)/i.test(name + " " + message))
    return json({ error: "ممنوع الروابط في التهاني" }, 400);
  if (/(.)\1{29,}/u.test(message)) return json({ error: "الرسالة فيها تكرار كتير" }, 400);

  // 5. Rate limiting (per IP sliding window + global flood guard)
  const now = Date.now();
  const ipHash = await hashIp(request, env);
  const bucket = `post:${ipHash}`;
  const [r10, rDay, rGlobal, dup] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM rate_events WHERE bucket = ? AND created_at > ?").bind(bucket, now - 10 * MIN),
    env.DB.prepare("SELECT COUNT(*) AS n FROM rate_events WHERE bucket = ? AND created_at > ?").bind(bucket, now - DAY),
    env.DB.prepare("SELECT COUNT(*) AS n FROM wishes WHERE created_at > ?").bind(now - MIN),
    env.DB.prepare(
      "SELECT COUNT(*) AS n FROM wishes WHERE message = ? AND (ip_hash = ? AND created_at > ? OR created_at > ?)"
    ).bind(message, ipHash, now - DAY, now - 10 * MIN),
  ]);
  if (r10.results[0].n >= LIMITS.perIp10Min || rDay.results[0].n >= LIMITS.perIpDay)
    return json({ error: "بعت رسايل كتير ورا بعض 🙂 جرّب تاني بعد شوية" }, 429, { "Retry-After": "600" });
  if (rGlobal.results[0].n >= LIMITS.globalPerMin)
    return json({ error: "في ضغط كبير دلوقتي، جرّب تاني بعد دقيقة" }, 429, { "Retry-After": "60" });
  if (dup.results[0].n > 0) return json({ error: "الرسالة دي اتبعتت قبل كده 🤍" }, 409);

  // 6. Save
  const [, inserted] = await env.DB.batch([
    env.DB.prepare("INSERT INTO rate_events (bucket, created_at) VALUES (?, ?)").bind(bucket, now),
    env.DB.prepare(
      "INSERT INTO wishes (name, recipient, message, created_at, ip_hash) VALUES (?, ?, ?, ?, ?) RETURNING id, name, recipient, message, created_at"
    ).bind(name, recipient, message, now, ipHash),
  ]);

  // occasional cleanup of old rate-limit rows
  if (Math.random() < 0.05) ctx.waitUntil(env.DB.prepare("DELETE FROM rate_events WHERE created_at < ?").bind(now - 2 * DAY).run());

  return json({ ok: true, wish: inserted.results[0] }, 201);
}

/* ---------------------------- Admin auth -------------------------- */
async function checkAdmin(request, env, ipHash) {
  if (!env.ADMIN_PASSWORD) return json({ error: "لوحة التحكم مش متفعّلة: لازم تضيف ADMIN_PASSWORD كـ secret" }, 503);
  const now = Date.now();
  const bucket = `admin:${ipHash}`;
  const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM rate_events WHERE bucket = ? AND created_at > ?")
    .bind(bucket, now - 15 * MIN).first("n");
  if (fails >= LIMITS.adminFails15Min)
    return json({ error: "محاولات كتير غلط. استنى ربع ساعة وجرّب تاني." }, 429, { "Retry-After": "900" });

  const given = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (given && (await safeEqual(given, env.ADMIN_PASSWORD))) return null;

  await env.DB.prepare("INSERT INTO rate_events (bucket, created_at) VALUES (?, ?)").bind(bucket, now).run();
  return json({ error: "كلمة السر غلط" }, 401);
}

async function safeEqual(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

/* ------------------------------ Pages ----------------------------- */
async function indexPage(request, env, url) {
  const res = await env.ASSETS.fetch(request);
  if (!(res.headers.get("content-type") || "").includes("text/html")) return res;
  const image = new URL(CONFIG.share.image, url.origin).href;
  const pageUrl = url.origin + "/";
  const set = (value) => ({ element: (el) => el.setAttribute("content", value) });
  const out = new HTMLRewriter()
    .on("title", { element: (el) => el.setInnerContent(CONFIG.share.title.replace(/\s*💍\s*/u, "")) })
    .on('meta[name="description"]', set(CONFIG.share.description))
    .on('meta[property="og:title"]', set(CONFIG.share.title))
    .on('meta[name="twitter:title"]', set(CONFIG.share.title))
    .on('meta[property="og:description"]', set(CONFIG.share.description))
    .on('meta[property="og:image"]', set(image))
    .on('meta[name="twitter:image"]', set(image))
    .on('meta[property="og:image:alt"]', set(CONFIG.share.title))
    .on('meta[property="og:url"]', set(pageUrl))
    .transform(res);
  const headers = new Headers(out.headers);
  applySecurity(headers);
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  return new Response(out.body, { status: out.status, headers });
}

function calendar(url) {
  const start = new Date(CONFIG.eventDate);
  const end = new Date(start.getTime() + (CONFIG.eventDurationHours || 4) * 3600e3);
  const stamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const title = `${CONFIG.eventTitle} ${CONFIG.groom.ar} و${CONFIG.bride.ar}`;
  const location = [CONFIG.venue.name, CONFIG.venue.address].filter(Boolean).join("، ");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Engagement Invitation//AR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:engagement-${stamp(start)}@${url.host}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(title)}`,
    `LOCATION:${esc(location)}`,
    `DESCRIPTION:${esc(`مستنيينكم تنوّروا فرحتنا 💍\nالموقع: ${CONFIG.venue.mapUrl}\nالدعوة: ${url.origin}/`)}`,
    `URL:${url.origin}/`,
    "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", `DESCRIPTION:${esc("بكرة " + title + " 🤍")}`, "END:VALARM",
    "BEGIN:VALARM", "TRIGGER:-PT3H", "ACTION:DISPLAY", `DESCRIPTION:${esc(title + " النهارده 🤍")}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ];
  const body = lines.map(fold).join("\r\n") + "\r\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="engagement.ics"',
      "Cache-Control": "public, max-age=300",
      ...SECURITY_HEADERS,
    },
  });
}

// RFC 5545: fold lines longer than 75 octets
function fold(line) {
  const enc = new TextEncoder();
  let out = "", cur = "", bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > 74) { out += cur + "\r\n "; cur = ""; bytes = 1; }
    cur += ch; bytes += b;
  }
  return out + cur;
}

/* ----------------------------- Helpers ---------------------------- */
function cleanText(value, multiline) {
  if (typeof value !== "string") return "";
  let s = value
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "") // control chars (keep \n)
    .replace(/[\u200B\u202A-\u202E\u2066-\u2069\uFEFF]/g, ""); // bidi overrides / zero-width space
  s = multiline ? s.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n") : s.replace(/\s+/g, " ");
  return s.trim();
}
const chars = (s) => [...s].length;
const toAr = (v) => String(v).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

async function readJson(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > LIMITS.bodyBytes) return null;
  const text = await request.text();
  if (text.length > LIMITS.bodyBytes) return null;
  try { const v = JSON.parse(text); return v && typeof v === "object" ? v : null; } catch { return null; }
}

async function hashIp(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "local";
  const data = new TextEncoder().encode(`${env.IP_SALT || "hussien-gomana"}|${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function applySecurity(headers) {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  headers.set("Content-Security-Policy", CSP);
}

function json(data, status = 200, extra = {}) {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra });
  applySecurity(headers);
  return new Response(JSON.stringify(data), { status, headers });
}
