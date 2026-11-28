// KING_COMMCENTER v1 (Nov 28 2026) - King's private communication center.
const SB_URL = "https://cqetawiuvnwkmmcrluxj.supabase.co";
const SB_KEY = "sb_publishable_lpyZu3BGBfMRHRzEqLmqXw_VbxFAN5U";
const sb = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, storageKey: "comm-auth" } });
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const GROUPS = {
  partner: { label: "Partner", c: "#ece8e0" }, family: { label: "Family", c: "#6b9cf0" }, "in-law": { label: "In-laws", c: "#9db8f2" }, "close friend": { label: "Close friends", c: "#5bb48f" },
  friend: { label: "Friends", c: "#7fbfc4" }, work: { label: "Work", c: "#d3b36a" }, church: { label: "Church", c: "#a9b4c6" },
  school: { label: "School", c: "#c4a98a" }, business: { label: "Business", c: "#9fd0b4" }, service: { label: "Services", c: "#6e695f" },
  other: { label: "Other", c: "#8d887e" }, unknown: { label: "Light contact", c: "#55524c" },
};
const S = { people: [], byKey: {}, groups: [], meta: {}, answers: {}, filter: "all", q: "", hidden: new Set(), labels: true, chatLinks: false };

/* ---------- sign in ---------- */
async function gate() {
  const { data } = await sb.auth.getSession();
  if (data.session) return start();
  const dev = JSON.parse(localStorage.getItem("commDevice") || "null");
  if (dev) {
    const r = await sb.auth.signInWithPassword(dev);
    if (!r.error) return start();
  }
  $("#gate").hidden = false; $("#code").focus();
}
$("#gateForm").addEventListener("submit", async (e) => {
  e.preventDefault(); const code = $("#code").value.trim(); $("#gateErr").textContent = "";
  if (!code) return;
  const btn = e.submitter || $("#gateForm button"); btn.disabled = true; btn.textContent = "Checking";
  try {
    const r = await fetch(SB_URL + "/functions/v1/comm-device", { method: "POST", headers: { "Content-Type": "application/json", apikey: SB_KEY },
      body: JSON.stringify({ code, device: (navigator.userAgentData?.platform || navigator.platform || "device") + " " + (innerWidth < 700 ? "phone" : "desktop") }) });
    const j = await r.json();
    if (!r.ok || !j.ok) throw new Error(j.error || "Couldn't unlock");
    const cred = { email: j.email, password: j.password };
    localStorage.setItem("commDevice", JSON.stringify(cred));
    const s = await sb.auth.signInWithPassword(cred); if (s.error) throw s.error;
    $("#gate").hidden = true; start();
  } catch (err) { $("#gateErr").textContent = err.message; }
  btn.disabled = false; btn.textContent = "Unlock";
});

/* ---------- data ---------- */
async function load() {
  const [p, g, m, a] = await Promise.all([
    sb.from("comm_people").select("key,data"), sb.from("comm_groups").select("id,data"),
    sb.from("comm_meta").select("k,v"), sb.from("comm_answers").select("key,real_name,note")]);
  if (p.error) throw p.error;
  S.answers = Object.fromEntries((a.data || []).map((x) => [x.key, x]));
  S.people = p.data.map((r) => ({ key: r.key, ...r.data })).filter((x) => x.msgs > 0 && !x.hidden); // KING_COMMHIDE: hidden people stay in the data for Claude, off the map for King
  S.people.forEach((x) => { const an = S.answers[x.key]; if (an?.real_name) { x.real_name = an.real_name; x.answered = true; } x.g = GROUPS[x.group] ? x.group : (x.profile ? "other" : "unknown"); });
  S.people.sort((a, b) => b.msgs - a.msgs);
  S.byKey = Object.fromEntries(S.people.map((x) => [x.key, x]));
  S.groups = (g.data || []).map((r) => ({ id: r.id, ...r.data })).sort((a, b) => (b.last || "").localeCompare(a.last || ""));
  S.meta = Object.fromEntries((m.data || []).map((r) => [r.k, r.v]));
}
const clean = (s) => String(s || "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
const gName = (g) => g.name || (() => { const n = (g.members || []).map((m, i) => S.byKey[m] ? nameOf(S.byKey[m]) : (g.member_names?.[i] || fmtNum(m))); return n.slice(0, 3).join(", ") + (n.length > 3 ? ` +${n.length - 3}` : ""); })();
const nameOf = (x) => { const r = clean(x.real_name); if (r && !/^(not saved|unknown|null|none)/i.test(r)) return r; return clean(x.contact_name) || clean(x.phone_label) || fmtNum(x.key); };
function fmtNum(k) { const d = String(k).replace(/\D/g, "").slice(-10); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : k; }
const initials = (n) => n.replace(/\(.*?\)/g, "").trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";
const col = (x) => GROUPS[x.g]?.c || GROUPS.other.c;
const dots = (n) => `<span class="dots" aria-label="closeness ${n || 0} of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= (n || 0) ? "f" : ""}"></i>`).join("")}</span>`;
const ago = (d) => { if (!d) return "only in group chats"; const t = (Date.now() - new Date(d.replace(" ", "T"))) / 864e5; return t < 1 ? "today" : t < 2 ? "yesterday" : t < 45 ? Math.round(t) + " days ago" : t < 540 ? Math.round(t / 30) + " months ago" : (t / 365).toFixed(1) + " years ago"; };
const relTarget = (r) => (r.key && S.byKey[r.key]) || (r.key ? null : findByName(r.name));   // KING_COMMFIX: checked links point at a phone number
function findByName(n) {
  if (!n) return null; const q = n.toLowerCase().replace(/\(.*?\)/g, "").trim(); if (!q) return null;
  let hit = S.people.filter((x) => [x.real_name, x.contact_name, x.phone_label].some((v) => v && v.toLowerCase().replace(/\(.*?\)/g, "").trim() === q));
  return hit.length === 1 ? hit[0] : null;   // KING_COMMFIX: exact names only, never a shared first name
}

/* ---------- tabs ---------- */
function show(v) {
  $$("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  $$(".view").forEach((s) => s.classList.toggle("on", s.id === "v-" + v));
  if (v === "brain") G.resize();
  history.replaceState(null, "", "#" + v);
}
$("#tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.v); });
$("#q").addEventListener("input", (e) => { S.q = e.target.value.trim().toLowerCase(); renderPeople(); G.highlightSearch(); if (S.q && !$("#v-brain").classList.contains("on") && !$("#v-people").classList.contains("on")) show("people"); });

/* ---------- people ---------- */
function matches(x) {
  if (S.filter !== "all" && x.g !== S.filter) return false;
  if (!S.q) return true;
  return [nameOf(x), x.contact_name, x.relation, x.key, x.josh_note, ...(x.topics || []), ...Object.values(x.sections || {}).flat()].join(" ").toLowerCase().includes(S.q);
}
function renderFilters() {
  const counts = {}; S.people.forEach((x) => (counts[x.g] = (counts[x.g] || 0) + 1));
  $("#filters").innerHTML = `<button data-f="all" class="${S.filter === "all" ? "on" : ""}">Everyone ${S.people.length}</button>` +
    Object.keys(GROUPS).filter((k) => counts[k]).map((k) => `<button data-f="${k}" class="${S.filter === k ? "on" : ""}">${GROUPS[k].label} ${counts[k]}</button>`).join("");
}
$("#filters").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.filter = b.dataset.f; renderFilters(); renderPeople(); });
function card(x) {
  return `<button class="card" data-k="${esc(x.key)}"><div class="row"><div class="av" style="background:${col(x)}">${esc(initials(nameOf(x)))}</div>
  <div><h3>${esc(nameOf(x))}</h3><div class="rel">${esc(x.relation || (x.contact_name ? "In your contacts" : "Not in your contacts"))}</div></div></div>
  ${x.my_read ? `<div class="read">${esc(x.my_read)}</div>` : ""}
  <div class="meta"><span>${x.msgs.toLocaleString()} texts</span><span>${esc(ago(x.last))}</span>${x.closeness ? dots(x.closeness) : ""}</div></button>`;
}
function renderPeople() {
  const list = S.people.filter(matches);
  $("#peopleGrid").innerHTML = list.length ? list.map(card).join("") : `<div class="empty">Nobody matches that. Try another name.</div>`;
}
document.addEventListener("click", (e) => { const c = e.target.closest("[data-k]"); if (c && !c.closest("#panel .qa")) openPerson(c.dataset.k); });

/* ---------- person panel ---------- */
function openPerson(k) {
  const x = S.byKey[k]; if (!x) return; window.__openedAt = Date.now();
  const rel = (x.related_to || []).map((r) => { const t = relTarget(r); return t ? `<button data-k="${esc(t.key)}"><b>${esc(nameOf(t))}</b><span>${esc(r.how || "")}</span></button>` : r.key ? "" : `<div><b>${esc(clean(r.name))}</b><span>${esc(r.how || "")}</span></div>`; }).join("");
  const grp = S.groups.filter((g) => (g.members || []).includes(k)).slice(0, 8);
  const qs = x.questions_for_josh || [];
  const sx = x.sections || (x.facts ? { about: x.facts } : {});
  const list = (a) => `<ul>${a.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`;
  const block = (t, body, cls = "") => body ? `<section class="sec ${cls}"><h3>${t}</h3>${body}</section>` : "";
  const SEC = [["about", "About them"], ["family", "Their people"], ["work_school", "Work & school"], ["money", "Money"], ["events", "Moments together"], ["plans", "Open plans"]];
  // KING_COMMFIX layout: who -> numbers -> the facts by section -> connections -> how you talk -> groups -> questions
  $("#panelBody").innerHTML = `
  <div class="ph"><div class="av" style="background:${col(x)}">${esc(initials(nameOf(x)))}</div><div>
    <h2>${esc(nameOf(x))}</h2><div class="sub strong">${esc(x.relation || "")}</div>
    <div class="tags">${GROUPS[x.g] ? `<span class="tag" style="--c:${col(x)}">${esc(GROUPS[x.g].label)}</span>` : ""}${x.closeness ? `<span class="tag">${dots(x.closeness)}</span>` : ""}${x.confidence ? `<span class="tag">${esc(x.confidence)} confidence</span>` : ""}</div>
    <div class="sub">${x.contact_name ? `Saved as "${esc(x.contact_name)}"` : "Not saved in your contacts"} · ${esc(fmtNum(x.key))}</div>${x.name_note ? `<div class="sub">${esc(x.name_note)}</div>` : ""}</div></div>
  ${x.josh_note || x.change ? `<div class="notes">${x.josh_note ? `<div><span>Your note</span>${esc(x.josh_note)}</div>` : ""}${x.change ? `<div class="chg"><span>Since the sync</span>${esc(x.change)}</div>` : ""}</div>` : ""}
  <div class="stats"><div><b>${x.msgs.toLocaleString()}</b><span>texts</span></div><div><b>${x.from_me ? Math.round(100 * x.from_me / Math.max(1, x.from_me + x.from_them)) + "%" : "-"}</b><span>from you</span></div><div><b>${esc(ago(x.last).replace(" ago", ""))}</b><span>last talked</span></div></div>
  ${block("How you know them", x.how_they_know ? `<p>${esc(x.how_they_know)}</p>` : "")}
  ${block("My read", x.my_read ? `<p>${esc(x.my_read)}</p>` : "", "read")}
  ${SEC.map(([k2, t]) => block(t, (sx[k2] || []).length ? list(sx[k2]) : "")).join("")}
  ${block("Connected to", rel ? `<div class="rel-list">${rel}</div>` : "")}
  ${block("What you talk about", (x.topics || []).length ? `<div class="mem">${x.topics.map((f) => `<span>${esc(f)}</span>`).join("")}</div>` : "")}
  ${x.josh_style || x.their_style ? `<section class="sec"><h3>How you two text</h3><div class="duo">${x.josh_style ? `<div><span>You</span><p>${esc(x.josh_style)}</p></div>` : ""}${x.their_style ? `<div><span>Them</span><p>${esc(x.their_style)}</p></div>` : ""}</div></section>` : ""}
  ${block("A text in your voice", x.mockup_message ? `<div class="bubble-wrap"><div class="bubble">${esc(x.mockup_message)}</div><small>Written by Claude in your style. Never sent.</small></div>` : "")}
  ${block("Group chats together", grp.length ? `<div class="mem">${grp.map((g) => `<button data-g="${g.id}">${esc(gName(g))}</button>`).join("")}</div>` : "")}
  <section class="sec"><h3>${qs.length ? "Questions for you" : "Correct me"}</h3>${qs.length ? `<ul class="qs">${qs.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>` : ""}
    <div class="qa"><label class="lbl">Name only</label><input id="nameFix" placeholder="e.g. Eevie" value="${esc(S.answers[k]?.real_name || "")}">
    <label class="lbl">Anything I got wrong or should know</label><textarea id="noteFix" placeholder="e.g. her boyfriend is Jack">${esc(S.answers[k]?.note || "")}</textarea>
    <button class="btn ink" id="saveFix" data-key="${esc(k)}">Save</button></div></section>`;
  $("#panel").classList.add("on"); $("#panel").setAttribute("aria-hidden", "false"); $("#scrim").classList.add("on"); $("#panel").scrollTop = 0;
  G.focus(k);
}
function closePanel() { $("#panel").classList.remove("on"); $("#panel").setAttribute("aria-hidden", "true"); $("#scrim").classList.remove("on"); G.focus(null); }
$("#closePanel").onclick = closePanel; $("#scrim").onclick = () => { if (Date.now() - (window.__openedAt || 0) > 450) closePanel(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanel(); });
document.addEventListener("click", async (e) => {
  const b = e.target.closest("#saveFix"); if (!b) return;
  const key = b.dataset.key, real_name = $("#nameFix").value.trim() || null, note = $("#noteFix").value.trim() || null;
  b.disabled = true;
  const r = await sb.from("comm_answers").upsert({ key, real_name, note, updated_at: new Date().toISOString() });
  b.disabled = false;
  if (r.error) return toast("Couldn't save: " + r.error.message);
  S.answers[key] = { key, real_name, note }; if (real_name) { S.byKey[key].real_name = real_name; S.byKey[key].answered = true; }
  toast("Saved. I'll read this next time."); renderPeople(); renderWho(); G.refreshLabels();
});
document.addEventListener("click", (e) => { const g = e.target.closest("[data-g]"); if (!g) return; closePanel(); show("groups"); const el = document.getElementById("g" + g.dataset.g); if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.animate([{ borderColor: "#ece8e0" }, { borderColor: "rgba(236,232,224,.11)" }], 1400); } });
function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), 2600); }

/* ---------- group chats ---------- */
function renderGroups() {
  $("#groupList").innerHTML = `<div class="prose" style="padding:0 0 10px"><h2>Group chats</h2><p class="mut">${S.groups.length} group chats, newest first. Tap a name to open them.</p></div>` +
    S.groups.map((g) => `<div class="box" id="g${g.id}"><div class="gitem"><div class="gi"><svg viewBox="0 0 24 24"><path d="M4 6h16v9H9l-4 3v-3H4z"/></svg></div><div style="flex:1">
    <h4>${esc(gName(g))}</h4>${g.name ? "" : `<div class="mut" style="font-size:12px">No group name</div>`}<div class="mut" style="font-size:14px">${(g.msgs || 0).toLocaleString()} texts · last ${esc(ago(g.last))}</div>
    <div class="mem">${(g.members || []).map((m, i) => { const p = S.byKey[m]; return `<button ${p ? `data-k="${esc(m)}"` : "disabled"}>${esc(p ? nameOf(p) : (g.member_names?.[i] || fmtNum(m)))}</button>`; }).join("")}</div></div></div></div>`).join("");
}

/* ---------- your voice ---------- */
function renderStyle() {
  const s = S.meta.style;
  if (!s) { $("#styleBox").innerHTML = `<div class="empty">Your writing profile is still being built.</div>`; return; }
  const by = S.people.filter((x) => x.josh_style).slice(0, 14);
  $("#styleBox").innerHTML = `<h2>How you write</h2><p class="mut">Based on your most recent sent texts, and how you write to each person.</p>
  <div class="box"><p>${esc(s.summary)}</p></div>
  <h3>Your habits</h3>${(s.traits || []).map((t) => `<div class="box"><p><b>${esc(t.name)}</b></p><p class="mut">${esc(t.detail)}</p>${(t.examples || []).map((e) => `<span class="ex">${esc(e)}</span>`).join("")}</div>`).join("")}
  <h3>How you change by person</h3>${(s.by_relation || []).map((r) => `<div class="box"><p><b>${esc(r.who)}</b></p><p class="mut">${esc(r.how)}</p></div>`).join("")}
  <h3>To sound like you</h3><div class="box"><ul style="margin:0;padding-left:18px">${(s.do || []).map((d) => `<li>${esc(d)}</li>`).join("")}</ul></div>
  <h3>Things you never do</h3><div class="box"><ul style="margin:0;padding-left:18px">${(s.dont || []).map((d) => `<li>${esc(d)}</li>`).join("")}</ul></div>
  <h3>Per person</h3>${by.map((x) => `<button class="box gitem" data-k="${esc(x.key)}"><div class="av" style="background:${col(x)};width:36px;height:36px;font-size:13px">${esc(initials(nameOf(x)))}</div><div><h4>${esc(nameOf(x))}</h4><p class="mut" style="font-size:14px">${esc(x.josh_style)}</p></div></button>`).join("")}`;
}

/* ---------- who is this ---------- */
function renderWho() {
  const list = S.people.filter((x) => x.msgs >= 25 && !x.answered && x.g !== "service" && (!x.contact_name || (x.contact_name.trim().length <= 2 && !x.relation)));
  $("#whoCount").hidden = !list.length; $("#whoCount").textContent = list.length;
  $("#whoBox").innerHTML = `<h2>Who is this?</h2><p class="mut">People you have real history with (25+ texts) who aren't saved in your contacts by name. Type who they are and I'll update everything. Anyone else: open their profile and use "Correct me".</p>` +
    (list.length ? list.map((x) => `<div class="box"><div class="who"><div><b>${esc(x.contact_name || fmtNum(x.key))}</b> <span class="mut">· ${x.msgs.toLocaleString()} texts · ${esc(ago(x.last))}</span>
    ${x.real_name ? `<div class="mut" style="font-size:14px">My guess: ${esc(x.real_name)}${x.relation ? ", " + esc(x.relation) : ""}</div>` : x.relation ? `<div class="mut" style="font-size:14px">My guess: ${esc(x.relation)}</div>` : ""}</div>
    <button class="chip" data-k="${esc(x.key)}">Profile</button>
    <div class="whoin"><input class="note" data-whoname="${esc(x.key)}" placeholder="Name only"><input class="note" data-who="${esc(x.key)}" placeholder="How you know them"><button class="btn ink" data-whosave="${esc(x.key)}">Save</button></div></div></div>`).join("") : `<div class="empty">Everyone's named. Nothing to answer right now.</div>`);
}
$("#whoBox").addEventListener("click", async (e) => {   // KING_COMMFIX: the name box is the name; the note never becomes a name
  const b = e.target.closest("[data-whosave]"); if (!b) return; const key = b.dataset.whosave;
  const real_name = (document.querySelector(`[data-whoname="${CSS.escape(key)}"]`).value || "").trim() || null, note = (document.querySelector(`[data-who="${CSS.escape(key)}"]`).value || "").trim() || null;
  if (!real_name && !note) return toast("Type a name or a note first");
  const r = await sb.from("comm_answers").upsert({ key, real_name, note, updated_at: new Date().toISOString() });
  if (r.error) return toast("Couldn't save: " + r.error.message);
  S.answers[key] = { key, real_name, note }; Object.assign(S.byKey[key], real_name ? { real_name, answered: true } : { answered: true });
  toast("Saved" + (real_name ? " " + real_name : "")); renderWho(); renderPeople(); G.refreshLabels();
});

/* ---------- sources ---------- */
function renderSources() {
  const st = S.meta.stats || {};
  const src = [
    ["iMessage", `${Number(st.messages || 0).toLocaleString()} texts read, ${S.people.length} people, ${S.groups.length} group chats. Updated ${esc(ago(S.meta.generated?.at))}.`, true, '<path d="M4 6h16v9H9l-4 3v-3H4z"/>'],
    ["Email", "Gmail can plug in here later.", false, '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m3 7 9 6 9-6"/>'],
    ["Discord", "Later.", false, '<path d="M7 7c3-1.5 7-1.5 10 0l2 9c-2 1.5-4 2-4 2l-1-2m-4 0-1 2s-2-.5-4-2z"/><circle cx="9.5" cy="12" r="1"/><circle cx="14.5" cy="12" r="1"/>'],
    ["Instagram", "Later.", false, '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/>'],
    ["Slack", "Later.", false, '<path d="M9 4v7m6-7v7M4 9h7m2 0h7M9 13v7m6-7v7M4 15h7m2 0h7"/>'],
  ];
  $("#sourcesBox").innerHTML = `<h2>Sources</h2><p class="mut">Where this map comes from. More can plug in later.</p>` +
    src.map(([n, d, live, ic]) => `<div class="box src"><div class="gi"><svg viewBox="0 0 24 24">${ic}</svg></div><div><b>${n}</b><div class="mut" style="font-size:14px">${d}</div></div><span class="tag ${live ? "live" : ""}">${live ? "Connected" : "Later"}</span></div>`).join("") +
    `<h3>Privacy</h3><div class="box"><p class="mut">Only devices you unlock with your code can read this. Claude never messages anyone from here, and keeps what's in these profiles out of other tasks unless you ask.</p></div>
    <div style="margin-top:14px"><button class="btn ghost" id="signOut">Lock this device</button></div>`;
}
document.addEventListener("click", async (e) => { if (!e.target.closest("#signOut")) return; localStorage.removeItem("commDevice"); await sb.auth.signOut(); location.reload(); });

/* ---------- brain graph ---------- */
const G = (() => {
  const cv = $("#graph"), cx = cv.getContext("2d"); let W = 0, H = 0, dpr = 1, nodes = [], sectors = [], links = [], byId = {}, sim = null, T = { x: 0, y: 0, k: 1 };
  let focused = null, hover = null, drag = null, pts = new Map(), moved = false, startPinch = null, anim = 0, touched = false, ticks = 0;
  function build() {
    const me = { id: "me", name: "You", r: 16, c: "#ece8e0", fx: 0, fy: 0, me: true };
    const ppl = S.people.filter((x) => !S.hidden.has(x.g) && (x.profile || x.msgs >= 25));
    const order = ["partner", "family", "close friend", "friend", "school", "church", "work", "business", "service", "other", "unknown"];
    const gs = order.filter((g) => g !== "partner" && ppl.some((x) => x.g === g)), cnt = Object.fromEntries(gs.map((g) => [g, Math.max(3, ppl.filter((x) => x.g === g).length)]));
    const tot = gs.reduce((a, g) => a + cnt[g], 0); let acc = -Math.PI / 2; const ang = { partner: -Math.PI / 2 }, span = {};
    gs.forEach((g) => { const w = (cnt[g] / tot) * Math.PI * 2; ang[g] = acc + w / 2; span[g] = w * 0.8; acc += w; });
    const idxIn = {}, seenIn = {}; ppl.forEach((x) => { seenIn[x.g] = (seenIn[x.g] || 0); idxIn[x.key] = seenIn[x.g]++; });
    sectors = gs.map((g) => ({ g, a: ang[g] }));
    const rank = Object.fromEntries(ppl.slice().sort((a, b) => b.msgs - a.msgs).map((x, i) => [x.key, i]));
    nodes = [me, ...ppl.map((x) => { const R = x.g === "partner" ? 70 : 170 + (5 - (x.closeness || 2)) * 55 + (x.profile ? 0 : 70);
      const n = seenIn[x.g] || 1, a = ang[x.g] + (span[x.g] ? ((idxIn[x.key] + 0.5) / n - 0.5) * span[x.g] : 0);
      return { id: x.key, p: x, name: nameOf(x), rank: rank[x.key], r: 4.5 + Math.min(9, Math.log10(x.msgs + 1) * 2.3), c: col(x), tx: Math.cos(a) * R, ty: Math.sin(a) * R }; })];
    byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    links = ppl.map((x) => ({ source: "me", target: x.key, kind: "me", w: x.closeness || 2 }));
    const seen = new Set();
    ppl.forEach((x) => (x.related_to || []).forEach((r) => { const t = relTarget(r); if (t && byId[t.key] && t.key !== x.key) { const id = [x.key, t.key].sort().join("|"); if (!seen.has(id)) { seen.add(id); links.push({ source: x.key, target: t.key, kind: "rel", how: r.how }); } } }));
    if (S.chatLinks) {
      const pair = {};
      S.groups.forEach((g) => { const m = (g.members || []).filter((k) => byId[k]); if (m.length > 12) return; for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) { const id = [m[i], m[j]].sort().join("|"); pair[id] = (pair[id] || 0) + 1; } });
      Object.entries(pair).forEach(([id, n]) => { if (seen.has(id)) return; const [a, b] = id.split("|"); links.push({ source: a, target: b, kind: "chat", n }); });
    }
    if (sim) sim.stop();
    if (window.d3?.forceSimulation) {
      sim = d3.forceSimulation(nodes)
        .force("link", d3.forceLink(links).id((d) => d.id).distance((l) => l.kind === "rel" ? 70 : 140).strength((l) => l.kind === "me" ? 0 : l.kind === "rel" ? 0.03 : 0.004))
        .force("charge", d3.forceManyBody().strength((d) => d.me ? -300 : -90))
        .force("collide", d3.forceCollide((d) => d.r + 16))
        .force("x", d3.forceX((d) => d.tx || 0).strength(0.3)).force("y", d3.forceY((d) => d.ty || 0).strength(0.3))
        .alphaDecay(0.03).stop();
      sim.tick(320); sim.on("tick", draw); if (W) fit(false);
    } else {
      nodes.forEach((n, i) => { if (n.me) return; const a = i * 2.39996, d = 60 + 18 * Math.sqrt(i); n.x = Math.cos(a) * d; n.y = Math.sin(a) * d; });
      const idx = Object.fromEntries(nodes.map((n) => [n.id, n])); links.forEach((l) => { l.source = idx[l.source]; l.target = idx[l.target]; }); draw();
    }
  }
  function resize() {
    const r = cv.getBoundingClientRect(); if (!r.width) return; dpr = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; if (!T.init) { fit(false); T.init = 1; } draw();
  }
  function fit(animate = true) {
    if (!nodes.length || !W) return; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    nodes.forEach((n) => { if (n.x == null) return; x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); });
    if (!isFinite(x0)) { T = { x: W / 2, y: H / 2, k: 1, init: 1 }; return; }
    const pad = W < 700 ? 34 : 110, top = W < 700 ? 64 : 120, bot = W < 700 ? 110 : 70;
    const k = Math.min(2, Math.min((W - pad * 2) / Math.max(1, x1 - x0), (H - top - bot) / Math.max(1, y1 - y0)));
    const to = { k, x: W / 2 - ((x0 + x1) / 2) * k, y: top + (H - top - bot) / 2 - ((y0 + y1) / 2) * k, init: 1 };
    if (!animate || document.hidden) { T = to; draw(); return; }
    const from = { ...T }, t0 = performance.now(); cancelAnimationFrame(anim);
    const step = (t) => { const p = Math.min(1, (t - t0) / 450), e = 1 - Math.pow(1 - p, 3); T = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k + (to.k - from.k) * e, init: 1 }; draw(); if (p < 1) anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step);
  }
  const nb = (id) => { const s = new Set([id]); links.forEach((l) => { if (l.source.id === id) s.add(l.target.id); if (l.target.id === id) s.add(l.source.id); }); return s; };
  function draw() {
    if (!W) return; cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    cx.save(); cx.translate(T.x, T.y); cx.scale(T.k, T.k);
    const act = focused || hover, near = act ? nb(act) : null, q = S.q;
    if (!act && !q) { cx.textAlign = "center"; cx.textBaseline = "middle"; cx.font = `600 ${13 / Math.sqrt(T.k)}px Inter`;
      sectors.forEach((s) => { if (s.g === "partner") return; const ns = nodes.filter((n) => n.p && n.p.g === s.g && n.x != null); if (ns.length < 4) return;
        const mx = ns.reduce((a, n) => a + n.x, 0) / ns.length, my = ns.reduce((a, n) => a + n.y, 0) / ns.length, d = Math.hypot(mx, my) || 1, far = d + 120;
        cx.fillStyle = (GROUPS[s.g]?.c || "#8d887e") + "77"; const lbl = GROUPS[s.g].label.toUpperCase(), tw = cx.measureText(lbl).width / 2 + 10 / T.k; let lx = mx / d * far, ly = my / d * far; const x0 = -T.x / T.k + tw, x1 = (W - T.x) / T.k - tw; lx = Math.max(x0, Math.min(x1, lx)); cx.fillText(lbl, lx, ly); }); }
    links.forEach((l) => {
      if (!l.source.x && l.source.x !== 0) return;
      const on = near && near.has(l.source.id) && near.has(l.target.id) && (l.source.id === act || l.target.id === act);
      cx.strokeStyle = l.kind === "rel" ? (on ? "rgba(236,232,224,.9)" : "rgba(107,156,240,.22)") : l.kind === "chat" ? "rgba(236,232,224,.08)" : (on ? "rgba(236,232,224,.6)" : "rgba(236,232,224,.07)");
      cx.lineWidth = (l.kind === "rel" ? 1.6 : 1) / Math.sqrt(T.k);
      if (near && !on) cx.globalAlpha = 0.25; cx.beginPath(); cx.moveTo(l.source.x, l.source.y); cx.lineTo(l.target.x, l.target.y); cx.stroke(); cx.globalAlpha = 1;
    });
    nodes.forEach((n) => {
      if (n.x == null) return; const dim = (near && !near.has(n.id)) || (q && !n.me && !n.name.toLowerCase().includes(q));
      cx.globalAlpha = dim ? 0.18 : 1; cx.fillStyle = n.c; cx.beginPath(); cx.arc(n.x, n.y, n.r, 0, 7); cx.fill();
      if (n.id === act) { cx.strokeStyle = "#ece8e0"; cx.lineWidth = 2 / T.k; cx.beginPath(); cx.arc(n.x, n.y, n.r + 4, 0, 7); cx.stroke(); }
      if (n.me) { cx.fillStyle = "#121110"; cx.font = `600 ${11}px Inter`; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillText("YOU", n.x, n.y + 0.5); }
      cx.globalAlpha = 1;
    });
    if (S.labels) {
      cx.textAlign = "center"; cx.textBaseline = "top";
      nodes.forEach((n) => {
        if (n.me || n.x == null) return; const dim = (near && !near.has(n.id)) || (q && !n.name.toLowerCase().includes(q));
        const big = n.rank < 12 || T.k > 1.7 || (near && near.has(n.id)) || (q && !dim);
        if (!big || (dim && near)) return;
        const fs = Math.max(10, 12.5 / Math.sqrt(T.k)); cx.font = `500 ${fs}px Inter`;
        const label = n.name.length > 22 ? n.name.slice(0, 21) + "…" : n.name;
        cx.globalAlpha = dim ? 0.25 : 1; cx.lineWidth = 3.4 / T.k; cx.strokeStyle = "#121110"; cx.strokeText(label, n.x, n.y + n.r + 4);
        cx.fillStyle = "#ece8e0"; cx.fillText(label, n.x, n.y + n.r + 4); cx.globalAlpha = 1;
      });
    }
    cx.restore();
  }
  const world = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - T.x) / T.k, y: (e.clientY - r.top - T.y) / T.k }; };
  const pick = (w) => { let best = null, bd = Infinity; nodes.forEach((n) => { const d = Math.hypot(n.x - w.x, n.y - w.y); if (d < n.r + 10 / T.k && d < bd) { bd = d; best = n; } }); return best; };
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; startPinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: T.k, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, T: { ...T } }; drag = null; return; }
    const n = pick(world(e)); drag = n && !n.me ? { n, w: world(e) } : { pan: true, x: e.clientX, y: e.clientY, T: { ...T } };
    if (drag.n && sim) { sim.alphaTarget(0.25).restart(); drag.n.fx = drag.n.x; drag.n.fy = drag.n.y; }
    cv.classList.add("drag"); $("#hint").style.opacity = 0; touched = true;
  });
  cv.addEventListener("pointermove", (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (startPinch && pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), k = Math.max(0.2, Math.min(5, startPinch.k * d / startPinch.d));
      const r = cv.getBoundingClientRect(), px = startPinch.cx - r.left, py = startPinch.cy - r.top;
      T = { ...T, k, x: px - (px - startPinch.T.x) * (k / startPinch.T.k), y: py - (py - startPinch.T.y) * (k / startPinch.T.k) }; moved = true; draw(); return;
    }
    if (!drag) { const n = pick(world(e)); if ((n?.id || null) !== hover) { hover = n && !n.me ? n.id : null; cv.style.cursor = hover ? "pointer" : "grab"; draw(); } return; }
    if (drag.pan) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; T = { ...T, x: drag.T.x + dx, y: drag.T.y + dy }; draw(); }
    else { const w = world(e); if (Math.hypot(w.x - drag.w.x, w.y - drag.w.y) * T.k > 4) moved = true; drag.n.fx = w.x; drag.n.fy = w.y; if (!sim) { drag.n.x = w.x; drag.n.y = w.y; draw(); } }
  });
  const end = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) startPinch = null; cv.classList.remove("drag");
    if (drag?.n) { if (sim) sim.alphaTarget(0); drag.n.fx = null; drag.n.fy = null; if (!moved) openPerson(drag.n.id); }
    else if (drag?.pan && !moved && focused) closePanel();
    drag = null;
  };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  cv.addEventListener("pointerleave", () => { if (hover) { hover = null; draw(); } });
  cv.addEventListener("wheel", (e) => { e.preventDefault(); touched = true; const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, k = Math.max(0.2, Math.min(5, T.k * Math.exp(-e.deltaY * 0.0015))); T = { ...T, k, x: px - (px - T.x) * (k / T.k), y: py - (py - T.y) * (k / T.k) }; draw(); }, { passive: false });
  addEventListener("resize", () => { resize(); });
  $("#fit").onclick = () => fit(true);
  $("#lblBtn").onclick = (e) => { S.labels = !S.labels; e.currentTarget.classList.toggle("on", S.labels); draw(); };
  $("#grpBtn").onclick = (e) => { S.chatLinks = !S.chatLinks; e.currentTarget.classList.toggle("on", S.chatLinks); build(); };
  function legend() {
    const used = new Set(S.people.map((x) => x.g));
    $("#legend").innerHTML = Object.keys(GROUPS).filter((k) => used.has(k)).map((k) => `<button data-lg="${k}" class="${S.hidden.has(k) ? "" : "on"}"><i style="background:${GROUPS[k].c}"></i>${GROUPS[k].label}</button>`).join("");
  }
  $("#legend").addEventListener("click", (e) => { const b = e.target.closest("[data-lg]"); if (!b) return; const k = b.dataset.lg; S.hidden.has(k) ? S.hidden.delete(k) : S.hidden.add(k); legend(); build(); setTimeout(() => fit(true), 900); });
  return {
    init() { legend(); build(); resize(); setTimeout(() => fit(true), 1400); },
    resize() { requestAnimationFrame(() => { resize(); }); },
    focus(id) { focused = id; draw(); }, refreshLabels() { nodes.forEach((n) => { if (n.p) n.name = nameOf(n.p); }); draw(); },
    highlightSearch() { draw(); },
    screenOf(id) { const n = nodes.find((m) => m.id === id); const r = cv.getBoundingClientRect(); return n ? { x: r.left + T.x + n.x * T.k, y: r.top + T.y + n.y * T.k } : null; },
  };
})();

/* ---------- start ---------- */
async function start() {
  $("#gate").hidden = true; $("#app").hidden = false;
  try { await load(); } catch (e) { $("#app").hidden = true; $("#gate").hidden = false; $("#gateErr").textContent = "Couldn't load: " + (e.message || e); localStorage.removeItem("commDevice"); return; }
  renderFilters(); renderPeople(); renderGroups(); renderStyle(); renderWho(); renderSources(); G.init();
  const v = location.hash.slice(1); if (["brain", "people", "groups", "style", "who", "sources"].includes(v)) show(v);
}
gate();
