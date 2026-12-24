import CONFIG from "./config.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const toAr = (v) => String(v).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const recipientLabel = { groom: CONFIG.groom.ar, bride: CONFIG.bride.ar, both: "العروسين" };
const dateFmt = new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: CONFIG.timeZone });

// The password only lives in this browser tab (sessionStorage) and is checked by the Worker.
let password = sessionStorage.getItem("adminPw") || "";
let items = [];
let filter = "all";

function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("is-on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("is-on"), 2500);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { authorization: `Bearer ${password}`, "content-type": "application/json", ...(options.headers || {}) },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `خطأ ${res.status}`); e.status = res.status; throw e; }
  return data;
}

function showPanel(on) {
  $("#login-form").hidden = on;
  $("#panel").hidden = !on;
}

async function load() {
  $("#panel-error").textContent = "";
  try {
    const data = await api("/api/admin/wishes");
    items = data.wishes;
    render();
  } catch (e) {
    if (e.status === 401) return logout();
    $("#panel-error").textContent = e.message;
  }
}

function render() {
  const counts = { all: items.length, visible: items.filter((w) => !w.hidden).length, hidden: items.filter((w) => w.hidden).length };
  $$("[data-count]").forEach((b) => (b.textContent = toAr(counts[b.dataset.count])));
  $("#admin-stats").textContent = `${toAr(counts.all)} رسالة — ${toAr(counts.hidden)} مخفية`;
  const shown = items.filter((w) => filter === "all" || (filter === "hidden" ? w.hidden : !w.hidden));
  const list = $("#admin-list");
  list.replaceChildren(...shown.map(card));
  $("#admin-empty").hidden = shown.length > 0;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text; // plain text only
  return n;
}

function card(w) {
  const c = el("article", "wish" + (w.hidden ? " is-hidden" : ""));
  const head = el("div");
  head.append(el("span", "wish__to", "إلى " + (recipientLabel[w.recipient] || "")));
  if (w.hidden) head.append(el("span", "wish__badge", "مخفية"));
  const meta = el("footer", "wish__meta");
  meta.append(el("span", "wish__name", w.name), el("time", "wish__date", dateFmt.format(new Date(w.created_at))));
  const actions = el("div", "wish__actions");
  const toggle = el("button", "", w.hidden ? "إظهار" : "إخفاء");
  toggle.type = "button";
  toggle.addEventListener("click", () => setHidden(w, !w.hidden, toggle));
  const del = el("button", "danger", "حذف نهائي");
  del.type = "button";
  del.addEventListener("click", () => remove(w, del));
  actions.append(toggle, del);
  c.append(head, el("p", "wish__msg", w.message), meta, actions);
  return c;
}

async function setHidden(w, hidden, btn) {
  btn.disabled = true;
  try {
    await api(`/api/admin/wishes/${w.id}`, { method: "PATCH", body: JSON.stringify({ hidden }) });
    w.hidden = hidden;
    render();
    toast(hidden ? "اتخفت الرسالة" : "الرسالة ظاهرة تاني");
  } catch (e) { toast(e.message); btn.disabled = false; }
}

async function remove(w, btn) {
  if (!confirm(`متأكد إنك عايز تمسح رسالة "${w.name}" نهائياً؟`)) return;
  btn.disabled = true;
  try {
    await api(`/api/admin/wishes/${w.id}`, { method: "DELETE" });
    items = items.filter((x) => x.id !== w.id);
    render();
    toast("اتمسحت الرسالة");
  } catch (e) { toast(e.message); btn.disabled = false; }
}

function logout() {
  password = "";
  sessionStorage.removeItem("adminPw");
  items = [];
  showPanel(false);
}

$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#login-error"), btn = $("#login-submit");
  password = $("#admin-password").value;
  if (!password) { err.textContent = "اكتب كلمة السر"; return; }
  btn.disabled = true; err.textContent = "";
  try {
    await api("/api/admin/login", { method: "POST" });
    sessionStorage.setItem("adminPw", password);
    $("#admin-password").value = "";
    showPanel(true);
    load();
  } catch (ex) {
    err.textContent = ex.message;
    password = "";
  } finally { btn.disabled = false; }
});

$("#admin-tabs").addEventListener("click", (e) => {
  const t = e.target.closest(".tab");
  if (!t) return;
  filter = t.dataset.filter;
  $$("#admin-tabs .tab").forEach((x) => { x.classList.toggle("is-active", x === t); x.setAttribute("aria-selected", String(x === t)); });
  render();
});
$("#btn-refresh").addEventListener("click", load);
$("#btn-logout").addEventListener("click", logout);

if (password) { showPanel(true); load(); }
