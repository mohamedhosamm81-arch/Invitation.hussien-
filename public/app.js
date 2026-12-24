import CONFIG from "./config.js";

/* =========================================================
   Helpers
   ========================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const toAr = (v) => String(v).replace(/\d/g, (d) => AR_DIGITS[d]);
const pad2 = (n) => toAr(String(n).padStart(2, "0"));
const eventDate = new Date(CONFIG.eventDate);
const pageUrl = () => location.origin + location.pathname;

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-on"), 2800);
}

/* =========================================================
   Fill content from config
   ========================================================= */
const dateText =
  CONFIG.dateText ||
  new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: CONFIG.timeZone }).format(eventDate);
const timeText =
  CONFIG.timeText ||
  "الساعة " + new Intl.DateTimeFormat("ar-EG", { hour: "numeric", minute: "2-digit", timeZone: CONFIG.timeZone }).format(eventDate).replace("م", "مساءً").replace("ص", "صباحاً");

const bindings = {
  groom: CONFIG.groom.ar,
  bride: CONFIG.bride.ar,
  groomInitial: CONFIG.groom.initial,
  brideInitial: CONFIG.bride.initial,
  eventTitle: CONFIG.eventTitle,
  dateText,
  timeText,
  venueName: CONFIG.venue.name,
  venueAddress: CONFIG.venue.address || "",
  verseText: CONFIG.verse.text,
  verseSource: CONFIG.verse.source,
  blessing: CONFIG.blessing,
};
$$("[data-bind]").forEach((el) => {
  const v = bindings[el.dataset.bind];
  if (v !== undefined) el.textContent = v;
});
const recipientLabel = { groom: CONFIG.groom.ar, bride: CONFIG.bride.ar, both: "العروسين" };

/* =========================================================
   Music
   ========================================================= */
const audio = $("#bg-music");
const musicBtn = $("#btn-music");
audio.src = CONFIG.music.src;
audio.volume = CONFIG.music.volume ?? 0.5;
let wantMusic = true;

function setMusicUI(playing) {
  musicBtn.setAttribute("aria-pressed", String(playing));
  musicBtn.setAttribute("aria-label", playing ? "إيقاف الموسيقى" : "تشغيل الموسيقى");
  musicBtn.classList.toggle("is-playing", playing);
}
async function playMusic() {
  try {
    await audio.play();
    setMusicUI(true);
  } catch {
    setMusicUI(false);
  }
}
function fadeIn() {
  const target = CONFIG.music.volume ?? 0.5;
  audio.volume = 0;
  playMusic();
  if (reduceMotion.matches) { audio.volume = target; return; }
  let v = 0;
  const id = setInterval(() => {
    v = Math.min(target, v + target / 25);
    audio.volume = v;
    if (v >= target) clearInterval(id);
  }, 80);
}
musicBtn.addEventListener("click", () => {
  if (audio.paused) { wantMusic = true; playMusic(); }
  else { wantMusic = false; audio.pause(); setMusicUI(false); }
});
audio.addEventListener("pause", () => setMusicUI(false));
audio.addEventListener("play", () => setMusicUI(true));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) audio.pause();
  else if (wantMusic && document.body.classList.contains("is-open")) playMusic();
});

/* =========================================================
   1. Envelope gate
   ========================================================= */
const gate = $("#gate");
function openInvitation() {
  if (gate.classList.contains("is-opening")) return;
  gate.classList.add("is-opening");
  fadeIn();
  const delay = reduceMotion.matches ? 50 : 1900;
  setTimeout(() => {
    gate.classList.add("is-gone");
    document.body.classList.remove("is-locked");
    document.body.classList.add("is-open");
    $("#fab").hidden = false;
    $$(".hero .reveal").forEach((el) => el.classList.add("is-in"));
    startPetals();
    setTimeout(() => gate.remove(), 1200);
  }, delay);
}
$("#open-envelope").addEventListener("click", openInvitation);

/* =========================================================
   Reveal on scroll + progress bar
   ========================================================= */
const io = new IntersectionObserver(
  (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }),
  { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
);
$$("main .reveal").forEach((el) => io.observe(el));

const progress = document.createElement("div");
progress.className = "progress";
progress.setAttribute("aria-hidden", "true");
document.body.append(progress);
let progressRaf = 0;
addEventListener("scroll", () => {
  if (progressRaf) return;
  progressRaf = requestAnimationFrame(() => {
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
    progressRaf = 0;
  });
}, { passive: true });

/* =========================================================
   2. Falling petals (canvas)
   ========================================================= */
function startPetals() {
  if (reduceMotion.matches) return;
  const canvas = $("#petals");
  const ctx = canvas.getContext("2d");
  const hero = $("#hero");
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let w, h, petals = [], running = true, raf;
  const colors = ["#d6b896", "#b88b61", "#efe3d3", "#8c623d", "#f8f1e7"];

  function resize() {
    w = hero.clientWidth; h = hero.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function make(initial) {
    return {
      x: Math.random() * w, y: initial ? Math.random() * h : -20,
      r: 5 + Math.random() * 7, vy: 0.35 + Math.random() * 0.7, vx: -0.3 + Math.random() * 0.6,
      rot: Math.random() * Math.PI, vr: -0.02 + Math.random() * 0.04, sway: Math.random() * 6.28,
      c: colors[(Math.random() * colors.length) | 0], a: 0.45 + Math.random() * 0.45,
    };
  }
  resize();
  const count = Math.round(Math.min(34, w / 12));
  for (let i = 0; i < count; i++) petals.push(make(true));
  addEventListener("resize", resize);

  let lastT = performance.now();
  function draw(t) {
    const dt = Math.min((t - lastT) / 16.667, 2.5);
    lastT = t;
    ctx.clearRect(0, 0, w, h);
    for (const p of petals) {
      p.sway += 0.015 * dt; p.y += p.vy * dt; p.x += (p.vx + Math.sin(p.sway) * 0.4) * dt; p.rot += p.vr * dt;
      if (p.y > h + 20) Object.assign(p, make(false));
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = p.a; ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.moveTo(0, -p.r);
      ctx.bezierCurveTo(p.r * 0.9, -p.r * 0.6, p.r * 0.7, p.r * 0.7, 0, p.r);
      ctx.bezierCurveTo(-p.r * 0.7, p.r * 0.7, -p.r * 0.9, -p.r * 0.6, 0, -p.r);
      ctx.fill();
      ctx.restore();
    }
    if (running) raf = requestAnimationFrame(draw);
  }
  new IntersectionObserver(([e]) => {
    running = e.isIntersecting && !document.hidden;
    cancelAnimationFrame(raf);
    if (running) { lastT = performance.now(); raf = requestAnimationFrame(draw); }
  }).observe(hero);
}

/* =========================================================
   Confetti + fireworks (shared particle engine)
   ========================================================= */
const GOLDS = ["#a6774e", "#d6b896", "#654834", "#f5ede0", "#c89f72", "#ffffff"];
function confettiBurst() {
  if (reduceMotion.matches) return;
  const canvas = $("#confetti");
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = innerWidth, h = innerHeight;
  canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const parts = Array.from({ length: 140 }, (_, i) => {
    const fromLeft = i % 2 === 0;
    const angle = (fromLeft ? -60 : -120) + (Math.random() * 30 - 15);
    const speed = 9 + Math.random() * 9;
    return {
      x: fromLeft ? 0 : w, y: h * 0.75,
      vx: Math.cos((angle * Math.PI) / 180) * speed, vy: Math.sin((angle * Math.PI) / 180) * speed,
      s: 5 + Math.random() * 6, rot: Math.random() * 6, vr: -0.2 + Math.random() * 0.4,
      c: GOLDS[(Math.random() * GOLDS.length) | 0], life: 0,
    };
  });
  const start = performance.now();
  let lastT = start;
  (function frame(t) {
    const dt = Math.min((t - lastT) / 16.667, 2.5);
    lastT = t;
    ctx.clearRect(0, 0, w, h);
    for (const p of parts) {
      p.vy += 0.25 * dt; p.vx *= Math.pow(0.985, dt); p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    }
    if (t - start < 4200) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, w, h);
  })(start);
}

function startFireworks() {
  if (reduceMotion.matches) return;
  const canvas = $("#fireworks");
  const ctx = canvas.getContext("2d");
  const section = $("#closing");
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let w, h, rockets = [], sparks = [], running = false, raf, lastLaunch = 0, lastT = performance.now();
  function resize() {
    w = section.clientWidth; h = section.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  addEventListener("resize", resize);
  function launch() {
    rockets.push({ x: w * (0.15 + Math.random() * 0.7), y: h, vy: -(h * 0.011 + Math.random() * 3), ty: h * (0.15 + Math.random() * 0.3), c: GOLDS[(Math.random() * GOLDS.length) | 0] });
  }
  function explode(r) {
    const n = 46 + ((Math.random() * 20) | 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, sp = 1.4 + Math.random() * 2.6;
      sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, c: Math.random() < 0.7 ? r.c : "#fffdf4" });
    }
  }
  function frame(t) {
    const dt = Math.min((t - lastT) / 16.667, 2.5);
    lastT = t;
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    if (t - lastLaunch > 900 + Math.random() * 700) { launch(); lastLaunch = t; }
    rockets = rockets.filter((r) => {
      r.y += r.vy * dt; r.vy *= Math.pow(0.985, dt);
      ctx.fillStyle = r.c; ctx.beginPath(); ctx.arc(r.x, r.y, 2, 0, 7); ctx.fill();
      if (r.y <= r.ty || r.vy > -1) { explode(r); return false; }
      return true;
    });
    sparks = sparks.filter((s) => {
      const drag = Math.pow(0.985, dt);
      s.vy += 0.035 * dt; s.vx *= drag; s.vy *= drag; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= 0.012 * dt;
      ctx.globalAlpha = Math.max(0, s.life); ctx.fillStyle = s.c;
      ctx.beginPath(); ctx.arc(s.x, s.y, 1.7, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
      return s.life > 0;
    });
    if (running) raf = requestAnimationFrame(frame);
  }
  new IntersectionObserver(([e]) => {
    running = e.isIntersecting;
    cancelAnimationFrame(raf);
    if (running) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  }, { threshold: 0.2 }).observe(section);
}
startFireworks();
let closingCelebrated = false;
new IntersectionObserver(([e]) => {
  if (e.isIntersecting && !closingCelebrated) { closingCelebrated = true; confettiBurst(); }
}, { threshold: 0.5 }).observe($("#closing"));

/* =========================================================
   4. Countdown
   ========================================================= */
const cd = { days: $("#cd-days"), hours: $("#cd-hours"), minutes: $("#cd-minutes"), seconds: $("#cd-seconds") };
let cdTimer;
function setNum(el, val) {
  if (el.textContent === val) return;
  el.textContent = val;
  el.classList.remove("tick");
  requestAnimationFrame(() => el.classList.add("tick"));
}
function updateCountdown() {
  const diff = eventDate.getTime() - Date.now();
  if (diff <= 0) {
    clearInterval(cdTimer);
    Object.values(cd).forEach((el) => (el.textContent = toAr("00")));
    $("#timer").hidden = true;
    $("#celebrate").hidden = false;
    $("#countdown-title").textContent = "الليلة ليلتنا";
    if (!sessionStorage.getItem("celebrated")) { sessionStorage.setItem("celebrated", "1"); setTimeout(confettiBurst, 600); }
    return;
  }
  const s = Math.floor(diff / 1000);
  setNum(cd.days, pad2(Math.floor(s / 86400)));
  setNum(cd.hours, pad2(Math.floor((s % 86400) / 3600)));
  setNum(cd.minutes, pad2(Math.floor((s % 3600) / 60)));
  setNum(cd.seconds, pad2(s % 60));
  $("#timer").setAttribute("aria-label", `باقي ${toAr(Math.floor(s / 86400))} يوم`);
}
updateCountdown();
cdTimer = setInterval(updateCountdown, 1000);

/* =========================================================
   5. Map + calendar
   ========================================================= */
$("#btn-map").href = CONFIG.venue.mapUrl;
const toUTC = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const endDate = new Date(eventDate.getTime() + (CONFIG.eventDurationHours || 4) * 3600e3);
const calTitle = `${CONFIG.eventTitle} ${CONFIG.groom.ar} و${CONFIG.bride.ar}`;
$("#cal-google").href =
  "https://calendar.google.com/calendar/render?" +
  new URLSearchParams({
    action: "TEMPLATE",
    text: calTitle,
    dates: `${toUTC(eventDate)}/${toUTC(endDate)}`,
    details: `مستنيينكم تنوّروا فرحتنا 💍\n${pageUrl()}`,
    location: [CONFIG.venue.name, CONFIG.venue.address].filter(Boolean).join("، "),
    ctz: CONFIG.timeZone,
  });
const calBtn = $("#btn-calendar"), calMenu = $("#cal-menu");
function toggleCal(open) {
  calMenu.hidden = !open;
  calBtn.setAttribute("aria-expanded", String(open));
}
calBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleCal(calMenu.hidden); });
document.addEventListener("click", (e) => { if (!calMenu.hidden && !calMenu.contains(e.target)) toggleCal(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggleCal(false); });
calMenu.addEventListener("click", () => setTimeout(() => toggleCal(false), 50));

/* =========================================================
   6. RSVP via WhatsApp
   ========================================================= */
const countInput = $("#rsvp-count");
const clampCount = (n) => Math.max(1, Math.min(20, Number.isFinite(n) ? n : 1));
$("#count-plus").addEventListener("click", () => (countInput.value = clampCount(+countInput.value + 1)));
$("#count-minus").addEventListener("click", () => (countInput.value = clampCount(+countInput.value - 1)));
$$('#rsvp-form input[name="attend"]').forEach((r) =>
  r.addEventListener("change", () => ($("#rsvp-count-field").hidden = $('#rsvp-form input[name="attend"]:checked').value === "no"))
);
$("#rsvp-name").addEventListener("input", () => { if ($("#rsvp-error").textContent) $("#rsvp-error").textContent = ""; });
$("#rsvp-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("#rsvp-name").value.trim().slice(0, 40);
  const err = $("#rsvp-error");
  if (!name) { err.textContent = "من فضلك اكتب اسمك الأول 🌸"; $("#rsvp-name").focus(); return; }
  err.textContent = "";
  const attending = $('#rsvp-form input[name="attend"]:checked').value === "yes";
  const count = clampCount(parseInt(countInput.value, 10));
  const couple = `${CONFIG.groom.ar} و${CONFIG.bride.ar}`;
  const text = attending
    ? `أهلاً 🌸\nأنا ${name}، وبأكّد حضوري لخطوبة ${couple} إن شاء الله 💍\nعدد الأفراد: ${count}\nألف مبروك! 🤍`
    : `أهلاً 🌸\nأنا ${name}، للأسف مش هقدر أحضر خطوبة ${couple} 💔\nبس قلبي معاكم، وألف مبروك! 🤍`;
  window.open(`https://wa.me/${CONFIG.whatsappNumber}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  toast(attending ? "شكراً! مستنيينك تنوّرنا 🤍" : "شكراً لذوقك 🤍");
});

/* =========================================================
   8. Share
   ========================================================= */
async function share() {
  const data = { title: CONFIG.share.title, text: `${CONFIG.share.title}\n${CONFIG.share.description}`, url: pageUrl() };
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  try {
    await navigator.clipboard.writeText(pageUrl());
    toast("تم نسخ رابط الدعوة ✨");
  } catch {
    window.open(`https://wa.me/?text=${encodeURIComponent(`${data.text}\n${data.url}`)}`, "_blank", "noopener");
  }
}
$("#btn-share").addEventListener("click", share);
$("#btn-share-bottom").addEventListener("click", share);
$("#btn-celebrate")?.addEventListener("click", () => {
  if (reduceMotion.matches) toast("🎉 ألف مبروك! 🎉");
  else confettiBurst();
});

/* =========================================================
   7. Public wishes wall
   ========================================================= */
const wall = {
  list: $("#wish-list"), empty: $("#wish-empty"), status: $("#wish-status"),
  items: [], filter: "all", seen: new Set(), first: true,
};
const dateFmt = new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: CONFIG.timeZone });

function renderCard(w, isNew) {
  // Everything is inserted with textContent — never as HTML.
  const card = document.createElement("article");
  card.className = "wish" + (isNew ? " is-new" : "");
  card.dataset.recipient = w.recipient;
  const to = document.createElement("span");
  to.className = "wish__to";
  to.textContent = "إلى " + (recipientLabel[w.recipient] || recipientLabel.both);
  const msg = document.createElement("p");
  msg.className = "wish__msg";
  msg.textContent = w.message;
  const meta = document.createElement("footer");
  meta.className = "wish__meta";
  const name = document.createElement("span");
  name.className = "wish__name";
  name.textContent = w.name;
  const time = document.createElement("time");
  time.className = "wish__date";
  time.dateTime = new Date(w.created_at).toISOString();
  time.textContent = dateFmt.format(new Date(w.created_at));
  meta.append(name, time);
  card.append(to, msg, meta);
  return card;
}

function renderWall(newIds = new Set()) {
  const counts = { all: wall.items.length, groom: 0, bride: 0, both: 0 };
  wall.items.forEach((w) => counts[w.recipient]++);
  $$("[data-count]").forEach((b) => (b.textContent = toAr(counts[b.dataset.count] ?? 0)));
  const shown = wall.items.filter((w) => wall.filter === "all" || w.recipient === wall.filter);
  const frag = document.createDocumentFragment();
  shown.forEach((w) => frag.append(renderCard(w, newIds.has(w.id))));
  wall.list.replaceChildren(frag);
  wall.empty.hidden = shown.length > 0;
}

const SB_HEADERS = {
  apikey: CONFIG.supabase.key,
  Authorization: `Bearer ${CONFIG.supabase.key}`,
  "content-type": "application/json",
};

async function loadWishes() {
  try {
    const res = await fetch(
      `${CONFIG.supabase.url}/rest/v1/wishes?select=id,name,recipient,message,created_at&order=created_at.desc&limit=300`,
      { headers: { apikey: CONFIG.supabase.key, Authorization: `Bearer ${CONFIG.supabase.key}`, accept: "application/json" }, cache: "no-store" }
    );
    if (!res.ok) throw new Error(res.status);
    const list = await res.json();
    const fresh = new Set();
    list.forEach((w) => { if (!wall.first && !wall.seen.has(w.id)) fresh.add(w.id); wall.seen.add(w.id); });
    const changed = wall.first || fresh.size || list.length !== wall.items.length ||
      list.some((w, i) => wall.items[i]?.id !== w.id);
    wall.items = list;
    wall.first = false;
    if (changed) renderWall(fresh);
    wall.status.textContent = "";
  } catch {
    wall.status.textContent = "مش قادرين نحمّل التهاني دلوقتي… هنحاول تاني بعد شوية";
  }
}

$("#wish-tabs").addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (!tab) return;
  wall.filter = tab.dataset.filter;
  $$(".tab").forEach((t) => { const on = t === tab; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", String(on)); });
  renderWall();
});

// live character counter
const wishMsg = $("#wish-message"), wishCount = $("#wish-count");
const charLen = (s) => [...s].length;
wishMsg.addEventListener("input", () => {
  const n = charLen(wishMsg.value);
  wishCount.textContent = `${toAr(n)} / ${toAr(300)}`;
  wishCount.classList.toggle("is-near", n > 260);
});

let formStarted = 0;
$("#wish-form").addEventListener("focusin", () => { if (!formStarted) formStarted = Date.now(); });

$("#wish-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#wish-error"), btn = $("#wish-submit");
  const name = $("#wish-name").value.trim();
  const message = wishMsg.value.trim();
  const recipient = $('#wish-form input[name="recipient"]:checked')?.value || "both";
  err.textContent = "";
  if ($("#wish-website").value.trim() !== "") return;
  if (!name) { err.textContent = "اكتب اسمك عشان العرسان يعرفوا مين صاحب الكلام الحلو ده 🌸"; $("#wish-name").focus(); return; }
  if (charLen(name) > 40) { err.textContent = "الاسم لازم يكون ٤٠ حرف أو أقل"; return; }
  if (!message) { err.textContent = "اكتب رسالتك الأول ✍️"; wishMsg.focus(); return; }
  if (charLen(message) > 300) { err.textContent = "الرسالة لازم تكون ٣٠٠ حرف أو أقل"; return; }
  if (/(https?:\/\/|www\.)/i.test(name + " " + message)) { err.textContent = "ممنوع الروابط في التهاني"; return; }
  if (formStarted && Date.now() - formStarted < 2000) { err.textContent = "على مهلك 🙂 استنى ثواني وابعت تاني"; return; }

  btn.disabled = true;
  btn.textContent = "بننشر تهنئتك…";
  try {
    const res = await fetch(`${CONFIG.supabase.url}/rest/v1/wishes`, {
      method: "POST",
      headers: { ...SB_HEADERS, Prefer: "return=representation" },
      body: JSON.stringify({ name, message, recipient }),
    });
    const rows = await res.json().catch(() => null);
    if (!res.ok) throw new Error(rows?.message || "حصلت مشكلة، جرّب تاني بعد شوية");
    const wish = Array.isArray(rows) ? rows[0] : rows;
    if (wish) {
      wall.seen.add(wish.id);
      wall.items = [wish, ...wall.items.filter((w) => w.id !== wish.id)];
      if (wall.filter !== "all" && wall.filter !== wish.recipient) {
        wall.filter = "all";
        $$(".tab").forEach((t) => { const on = t.dataset.filter === "all"; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", String(on)); });
      }
      renderWall(new Set([wish.id]));
    }
    wishMsg.value = "";
    wishMsg.dispatchEvent(new Event("input"));
    formStarted = 0;
    toast("وصلت تهنئتك للعرسان 🤍");
    confettiBurst();
    wall.list.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
  } catch (ex) {
    err.textContent = ex.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "انشر التهنئة";
  }
});

loadWishes();
setInterval(() => { if (!document.hidden) loadWishes(); }, 15000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) loadWishes(); });
