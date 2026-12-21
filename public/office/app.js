import { HQ_LAYOUT, Office, register } from "/office/office.js";

const ROLE_ORDER = ["scout", "researcher", "writer", "editor", "publisher"];
const STAGES = ["Scout", "Research", "Write", "Edit", "Publish"];
const STAGE_INDEX = { researching: 1, writing: 2, editing: 3, publishing: 4 };
const HQ_COLORS = { wallLeft: "#334155", wallRight: "#475569", floorA: "#3f3a4f", floorB: "#38344a", rug: "#39ff88" };

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ago = (iso) => {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
const hhmm = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

let state = null;
let filter = "all";
const offices = {};
const tagEls = {};

// ---------- clocks ----------
function tickClock() {
  const now = new Date();
  const utc = now.toISOString().slice(11, 16);
  const dhaka = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" });
  $("#clock").innerHTML = `UTC ${utc}<br>Dhaka ${dhaka}`;
}
setInterval(tickClock, 15_000);
tickClock();

// ---------- name tags drawn over a canvas ----------
function placeTags(stageEl, key, names, tags) {
  let els = tagEls[key];
  if (!els) {
    els = tagEls[key] = {};
    for (const [k, name] of Object.entries(names)) {
      const el = document.createElement("div");
      el.className = "tag";
      el.textContent = name;
      stageEl.appendChild(el);
      els[k] = el;
    }
  }
  // Stack tags that would overlap so every name stays readable.
  const sw = stageEl.clientWidth || 1, sh = stageEl.clientHeight || 1;
  const placed = [];
  const sorted = [...tags].sort((a, b) => b.y - a.y);
  for (const t of sorted) {
    const el = els[t.key];
    if (!el) continue;
    const w = (el._w ||= el.offsetWidth || 40), h = (el._h ||= el.offsetHeight || 16);
    const x = t.x * sw;
    let y = t.y * sh;
    for (let guard = 0; guard < 6; guard++) {
      const hit = placed.find((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 2 && Math.abs(p.y - y) < h + 1);
      if (!hit) break;
      y = hit.y - h - 2;
    }
    placed.push({ x, y, w });
    el.style.left = `${((x / sw) * 100).toFixed(2)}%`;
    el.style.top = `${((y / sh) * 100).toFixed(2)}%`;
    const cls = `tag ${t.status === "working" ? "working" : t.status === "error" ? "error" : ""}`;
    if (el.className !== cls) el.className = cls;
  }
}

function makeOffice(key, canvas, stageEl, colors, people, desks) {
  const office = new Office(canvas, {
    colors,
    people,
    desks,
    onLayout: (tags) => placeTags(stageEl, key, people, tags),
  });
  // Pause drawing when off-screen.
  new IntersectionObserver(([e]) => (office.visible = e.isIntersecting)).observe(canvas);
  register(office);
  offices[key] = office;
  return office;
}

// ---------- room cards ----------
function buildRooms(rooms) {
  const wrap = $("#rooms");
  wrap.innerHTML = rooms
    .map(
      (r) => `
    <article class="room" id="room-${r.id}" style="--accent:${r.accent}">
      <div class="room-head">
        <span class="dot" style="background:${r.accent};box-shadow:0 0 8px ${r.accent}"></span>
        <h3>${esc(r.room.toUpperCase())}</h3>
        <a class="site" href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)} · ${esc(r.domain)} ↗</a>
        <span class="spacer"></span>
        <span class="pill" data-k="today"></span>
        <span class="pill paused" data-k="paused" hidden>Paused</span>
      </div>
      <div class="room-body">
        <div class="stage"><canvas></canvas></div>
        <ul class="workers"></ul>
      </div>
      <div class="desk" data-k="desk"></div>
      <div class="room-foot">
        <div class="latest" data-k="latest"></div>
        <button data-act="run">Start article now</button>
        <button data-act="pause">Pause</button>
      </div>
    </article>`,
    )
    .join("");
  for (const r of rooms) {
    const el = $(`#room-${r.id}`);
    const people = Object.fromEntries(r.workers.map((w) => [w.role, w.name]));
    makeOffice(r.id, $("canvas", el), $(".stage", el), r.office, people);
    el.querySelectorAll("button[data-act]").forEach((b) =>
      b.addEventListener("click", () => act(r.id, b.dataset.act === "pause" ? (b.textContent === "Resume" ? "resume" : "pause") : "run", b)),
    );
  }
  $("#filters").innerHTML = [`<button data-f="all" class="on">All</button>`, ...rooms.map((r) => `<button data-f="${r.id}">${esc(r.name)}</button>`)].join("");
  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-f]");
    if (!b) return;
    filter = b.dataset.f;
    $("#filters").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    renderFeed();
  });
}

async function act(site, action, btn) {
  btn.disabled = true;
  try {
    const res = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ site, action }) });
    if (!res.ok) throw new Error(await res.text());
    if (action === "run") btn.textContent = "Starting…";
    setTimeout(load, 1500);
  } catch (e) {
    alert(`Could not ${action}: ${e.message}`);
  } finally {
    setTimeout(() => { btn.disabled = false; if (action === "run") btn.textContent = "Start article now"; }, 8000);
  }
}

function renderRoom(r) {
  const el = $(`#room-${r.id}`);
  const hour = new Date(state.now).getUTCHours();
  offices[r.id].setAgents(Object.fromEntries(r.workers.map((w) => [w.role, { status: w.status }])), hour);
  $('[data-k="today"]', el).textContent = `Today ${r.today}/${r.target} · Total ${r.total}`;
  $('[data-k="paused"]', el).hidden = !r.paused;
  $('button[data-act="pause"]', el).textContent = r.paused ? "Resume" : "Pause";
  $(".workers", el).innerHTML = ROLE_ORDER.map((role) => {
    const w = r.workers.find((x) => x.role === role);
    return `<li><span class="dot ${esc(w.status)}"></span><div><div class="who">${esc(w.name)} <span>${esc(w.title)}</span></div><div class="what" title="${esc(w.activity)}">${esc(w.activity)}${w.updatedAt ? ` · ${ago(w.updatedAt)}` : ""}</div></div></li>`;
  }).join("");

  const a = r.active[0];
  let desk;
  if (a) {
    const idx = STAGE_INDEX[a.status] ?? 0;
    desk = `<div class="desk-title">On the desk: ${esc(a.title)} <span class="muted">· ${esc(a.source_name ?? "")}${a.revisions ? ` · revision ${a.revisions}` : ""}</span></div>
      <div class="steps">${STAGES.map((_, i) => `<div class="${i < idx ? "done" : i === idx ? "now" : ""}"></div>`).join("")}</div>
      <div class="step-labels">${STAGES.map((s) => `<span>${s}</span>`).join("")}</div>
      ${a.error && a.attempts ? `<div class="muted" style="color:#ff5c6c;margin-top:6px">Retrying: ${esc(a.error.slice(0, 160))}</div>` : ""}`;
  } else if (r.paused) {
    desk = `<span class="muted">Room is paused.</span>`;
  } else if (r.today >= r.target) {
    desk = `<span class="muted">Daily target reached. The team is relaxing until tomorrow.</span>`;
  } else {
    desk = `<span class="muted">Next article starts at ${String(r.nextSlotUtc ?? 0).padStart(2, "0")}:00 UTC${r.rejectedToday ? ` · ${r.rejectedToday} stories dropped today` : ""}.</span>`;
  }
  $('[data-k="desk"]', el).innerHTML = desk;
  const last = r.published[0];
  $('[data-k="latest"]', el).innerHTML = last ? `Latest: <a href="${esc(r.url)}/article/${esc(last.slug)}" target="_blank" rel="noopener">${esc(last.title)}</a> · ${ago(last.published_at)}` : "No articles yet";
}

function renderFeed() {
  const names = Object.fromEntries(state.rooms.map((r) => [r.id, r]));
  const roleName = (site, role) => {
    if (role === "coordinator") return "Nadia";
    return names[site]?.workers.find((w) => w.role === role)?.name ?? role;
  };
  $("#feed").innerHTML = state.activity
    .filter((a) => filter === "all" || a.site === filter)
    .map((a) => `<li class="${esc(a.level)}"><time>${hhmm(a.created_at)}</time><span class="src" style="color:${names[a.site]?.accent ?? "#ccc"}">${esc(names[a.site]?.name ?? "HQ")} · ${esc(roleName(a.site, a.role))}</span><span class="msg">${esc(a.message)}</span></li>`)
    .join("") || `<li class="muted" style="display:block">No activity yet.</li>`;
}

function render() {
  if (!offices.hq) {
    makeOffice("hq", $("#hq-canvas"), $("#hq-stage"), HQ_COLORS, { coordinator: state.coordinator.name }, HQ_LAYOUT);
    buildRooms(state.rooms);
  }
  const c = state.coordinator;
  offices.hq.setAgents({ coordinator: { status: c.status } }, new Date(state.now).getUTCHours());
  $("#coord-dot").className = `dot ${c.status}`;
  $("#coord-activity").textContent = `${c.activity ?? ""}${c.updated_at ? ` · ${ago(c.updated_at)}` : ""}`;
  $("#briefs").innerHTML = state.rooms
    .filter((r) => r.brief)
    .map((r) => `<div class="brief"><b style="color:${r.accent}">${esc(r.name)} brief</b>${esc(r.brief)}</div>`)
    .join("");

  state.rooms.forEach(renderRoom);
  renderFeed();

  const today = state.rooms.reduce((n, r) => n + r.today, 0);
  const target = state.rooms.reduce((n, r) => n + r.target, 0);
  const total = state.rooms.reduce((n, r) => n + r.total, 0);
  const working = state.rooms.reduce((n, r) => n + r.workers.filter((w) => w.status === "working").length, 0) + (c.status === "working" ? 1 : 0);
  $("#chips").innerHTML = [
    `<span class="chip">Today <b>${today}/${target}</b></span>`,
    `<span class="chip">All-time <b>${total}</b> articles</span>`,
    `<span class="chip">Working now <b>${working}</b>/21</span>`,
    `<span class="chip">Writer engine <b>${state.llm === "gemini" ? "Gemini" : "AI Gateway"}</b></span>`,
  ].join("");

  const pubs = state.rooms.flatMap((r) => r.published.map((p) => ({ ...p, r }))).sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)).slice(0, 30);
  $("#published").innerHTML = pubs
    .map((p) => `<li><a href="${esc(p.r.url)}/article/${esc(p.slug)}" target="_blank" rel="noopener">${esc(p.title)}</a><div class="m"><span style="color:${p.r.accent}">${esc(p.r.name)}</span> · ${esc(p.category ?? "")} · ${p.word_count ?? "?"} words${p.score ? ` · editor ${esc(p.score)}/10` : ""} · ${ago(p.published_at)}</div></li>`)
    .join("") || `<li class="muted">Nothing published yet.</li>`;
  $("#foot").textContent = `Updated ${new Date().toLocaleTimeString()} · refreshes every 5 seconds`;
}

async function load() {
  try {
    const res = await fetch("/api/office", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state = await res.json();
    render();
  } catch (e) {
    $("#foot").textContent = `Could not load the office: ${e.message}. Retrying…`;
  }
}

load();
setInterval(load, 5000);
