const state = {
  tab: "lm", q: "", mode: "contains", pots: new Set(), letter: null,
  sort: "orig", view: "table", both: false,
};
const $ = (id) => document.getElementById(id);
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
let items = [];

function loadItems() { items = Store.items().map((r, i) => ({ ...r, i })); }

function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return d[a.length][b.length];
}

// Query: "quoted phrase", potency tokens (200, 1m, 0/5), -exclude
function parseQuery(q) {
  const known = new Set(items.flatMap(r => r.potencies.map(normPot)));
  const terms = [], excl = [], pots = [];
  const re = /(-?)"([^"]+)"|(-?)(\S+)/g; let m;
  while ((m = re.exec(q))) {
    const neg = m[1] || m[3]; const raw = m[2] || m[4]; const t = norm(raw);
    if (!t) continue;
    const p = normPot(raw);
    if (!neg && known.has(p)) { pots.push(p); continue; }
    (neg ? excl : terms).push(t);
  }
  return { terms, excl, pots };
}

// Search the full name and the short way it is usually written (Merc Sol, Kali Bi…)
const namesOf = (r) => [r.name, ...(r.alsoWritten ? r.alsoWritten.split(", ") : [])];
function matchTerm(name, t) {
  const n = norm(name);
  switch (state.mode) {
    case "starts": return n.startsWith(t) || n.split(" ").some(w => w.startsWith(t));
    case "exact": return n === t;
    case "fuzzy": {
      if (n.includes(t)) return true;
      const tol = Math.max(1, Math.floor(t.length / 4));
      return n.split(" ").some(w => lev(w.slice(0, t.length + 1), t) <= tol) || lev(n, t) <= tol;
    }
    default: return n.includes(t);
  }
}

function filtered() {
  let rows = allLists() ? items : items.filter(r => r.list === state.tab);
  const { terms, excl, pots } = parseQuery(state.q);
  const potSet = new Set([...state.pots, ...pots]);
  rows = rows.filter(r =>
    terms.every(t => namesOf(r).some(n => matchTerm(n, t))) &&
    !excl.some(t => namesOf(r).some(n => norm(n).includes(t))) &&
    (!potSet.size || r.potencies.some(p => potSet.has(normPot(p)))) &&
    (!state.letter || r.name[0]?.toUpperCase() === state.letter));
  const s = state.sort, pr = r => Math.min(...r.potencies.map(potRank));
  rows = [...rows].sort((a, b) =>
    s === "name-asc" ? a.name.localeCompare(b.name) || pr(a) - pr(b) :
    s === "name-desc" ? b.name.localeCompare(a.name) :
    s === "pot-asc" ? pr(a) - pr(b) || a.name.localeCompare(b.name) :
    s === "pot-desc" ? pr(b) - pr(a) || a.name.localeCompare(b.name) : a.i - b.i);
  return { rows, terms };
}

function hl(name, terms) {
  if (!terms.length || state.mode === "fuzzy" || state.mode === "exact") return esc(name);
  const re = new RegExp("(" + terms.map(t => t.replace(/ /g, "\\s+")).sort((x, y) => y.length - x.length).join("|") + ")", "ig");
  return name.split(re).map((s, i) => i % 2 ? `<mark>${esc(s)}</mark>` : esc(s)).join("");
}
const badge = (p) => `<span class="badge ${potClass(p)}">${esc(p)}</span>`;
// 50 millesimal medicines show their range; the others show each potency
const badges = (r) => (r.range ? `<span class="badge mid lm-range">${esc(r.range)}</span>` : r.potencies.map(badge).join(" ")) +
  (r.note ? ` <span class="pot-note">${esc(r.note)}</span>` : "");
const listTag = l => `<span class="list-tag ${l}">${esc(Store.section(l).short)}</span>`;
// Medicines come in phials, ointments in tubes; books, forms and chests are counted as themselves
const unitOf = r => Store.section(r.list).unit || "phial";
const amount = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
// Column headings: a section can name its own; a mix of medicines and other goods gets general ones
const headsFor = rows => {
  const h = new Set(rows.map(r => (Store.section(r.list).heads || ["Medicine", "Potency"]).join("|")));
  return h.size === 1 ? [...h][0].split("|") : ["Item", "Details"];
};
const totalLabel = rows => { const u = new Set(rows.map(unitOf)); return u.size === 1 ? `Total ${[...u][0]}s` : "Total"; };
const sum = rows => rows.reduce((t, r) => t + r.total, 0);
// Typing a search looks through ALL sections at once; tabs are for browsing
const allLists = () => state.both || state.q.trim() !== "";

function render() {
  if (!items.length) return;
  const { rows, terms } = filtered();
  const searching = allLists();
  const sec = Store.section(state.tab);
  $("supply").innerHTML = searching ? "" : esc(sec.supply) + (sec.each ? ` <small>(${esc(sec.each)})</small>` : "");
  $("status").textContent = searching
    ? `Found ${rows.length} across all sections${rows.length ? " — " : ""}` + Store.sections.map(s => [rows.filter(r => r.list === s.id).length, s.short]).filter(([n]) => n).map(([n, s]) => `${n} in ${s}`).join(", ")
    : `Showing ${rows.length} of ${sec.medicines.length} ${sec.noun || "medicines"} — ${amount(sum(rows), sec.unit || "phial")}`;
  document.querySelector(".tabs").classList.toggle("muted-tabs", searching);
  renderSuggest(rows, terms);
  const res = $("results");
  if (!rows.length) { res.innerHTML = `<div class="empty">Nothing found in this order.</div>`; return; }
  if (state.view === "cards") {
    res.innerHTML = `<div class="cards">${rows.map(r => `
      <div class="card"><div class="card-name">${hl(r.name, terms)}</div>${badges(r)}
      <span class="qty">${amount(r.total, unitOf(r))}</span>${searching ? listTag(r.list) : ""}</div>`).join("")}</div>`;
    return;
  }
  const [h1, h2] = headsFor(rows);
  const foot = (cols) => `<tfoot><tr><td></td><td>${totalLabel(rows)}</td>${(cols > 1 ? '<td class="sec-col"></td>' : "") + "<td></td>"}<td class="qty">${sum(rows)}</td></tr></tfoot>`;
  if (state.view === "grouped") {
    const g = new Map();
    rows.forEach(r => { if (!g.has(r.name)) g.set(r.name, []); g.get(r.name).push(r); });
    res.innerHTML = `<table><thead><tr><th>#</th><th>${h1}</th><th>${h2 === "Potency" ? "Potencies ordered" : h2}</th><th class="qty">Total</th></tr></thead><tbody>${
      [...g].map(([name, rs], i) => `<tr><td>${i + 1}</td><td>${hl(name, terms)}</td><td>${
        rs.map(badges).join(" ")}</td><td class="qty">${sum(rs)}</td></tr>`).join("")}</tbody>${foot(1)}</table>`;
  } else {
    res.innerHTML = `<table><thead><tr><th>#</th><th>${h1}</th><th>${h2}</th>${searching ? '<th class="sec-col">Section</th>' : ""}<th class="qty">Total</th></tr></thead><tbody>${
      rows.map(r => `<tr><td>${r.no}</td><td>${hl(r.name, terms)}${searching ? `<div class="sec-under">${listTag(r.list)}</div>` : ""}</td><td>${badges(r)}</td>${
        searching ? `<td class="sec-col">${listTag(r.list)}</td>` : ""}<td class="qty">${r.total}</td></tr>`).join("")}</tbody>${foot(searching ? 2 : 1)}</table>`;
  }
}

/* ---------- Suggestions dropdown (all sections) ---------- */
let sugIdx = -1, sugRows = [];
function renderSuggest(rows, terms) {
  const box = $("suggest");
  if (!state.q.trim() || document.activeElement !== $("q")) { box.classList.add("hidden"); return; }
  sugRows = rows.slice(0, 10); sugIdx = -1;
  if (!sugRows.length) { box.innerHTML = `<div class="sug-empty">Not in this order</div>`; box.classList.remove("hidden"); return; }
  box.innerHTML = sugRows.map((r, i) => `
    <div class="sug" data-i="${i}">
      <span class="sug-name">${hl(r.name, terms)}</span>
      ${badges(r)} ${listTag(r.list)}
    </div>`).join("") + (rows.length > 10 ? `<div class="sug-more">+ ${rows.length - 10} more below</div>` : "");
  box.classList.remove("hidden");
}
function pickSuggest(i) {
  const r = sugRows[i]; if (!r) return;
  state.q = `"${r.name}"`; $("q").value = state.q; $("qClear").classList.remove("hidden");
  $("suggest").classList.add("hidden"); $("q").blur(); render();
}
function moveSuggest(d) {
  const els = document.querySelectorAll(".sug"); if (!els.length) return;
  sugIdx = (sugIdx + d + els.length) % els.length;
  els.forEach((e, i) => e.classList.toggle("active", i === sugIdx));
  els[sugIdx].scrollIntoView({ block: "nearest" });
}

function buildChips() {
  const all = [...new Set(items.flatMap(r => r.potencies.map(normPot)))].sort((a, b) => potRank(a) - potRank(b));
  $("potencies").innerHTML = all.map(p => `<button class="chip" data-p="${esc(p)}">${esc(p)}</button>`).join("");
  Store.sections.forEach(s => $("count-" + s.id).textContent = `(${s.medicines.length})`);
}

function buildControls() {
  initThemes();
  $("potencies").onclick = e => {
    const b = e.target.closest(".chip"); if (!b) return;
    const p = b.dataset.p; state.pots.has(p) ? state.pots.delete(p) : state.pots.add(p);
    b.classList.toggle("on"); render();
  };
  $("letters").innerHTML = `<button class="letter on" data-l="">All</button>` +
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(l => `<button class="letter" data-l="${l}">${l}</button>`).join("");
  $("letters").onclick = e => {
    const b = e.target.closest(".letter"); if (!b) return;
    state.letter = b.dataset.l || null;
    document.querySelectorAll(".letter").forEach(x => x.classList.toggle("on", x === b)); render();
  };
  document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === t));
    state.tab = t.dataset.tab; render();
  });
  // Phones: keep the search box at the top of the screen so suggestions are visible above the keyboard
  const isPhone = () => window.matchMedia("(max-width: 640px)").matches;
  const pinSearch = () => {
    if (!isPhone()) return;
    const y = $("q").getBoundingClientRect().top + window.scrollY - 10;
    if (Math.abs(window.scrollY - y) > 4) window.scrollTo({ top: y, behavior: "instant" }); // instant: smooth scrolls get cancelled by focus/keyboard
  };
  const pinSoon = () => { pinSearch(); setTimeout(pinSearch, 350); setTimeout(pinSearch, 700); }; // again after the keyboard opens
  const syncClear = () => $("qClear").classList.toggle("hidden", !$("q").value);
  $("q").oninput = e => { state.q = e.target.value; syncClear(); render(); pinSearch(); };
  $("q").onfocus = () => { render(); pinSoon(); };
  window.visualViewport && window.visualViewport.addEventListener("resize", () => { if (document.activeElement === $("q")) pinSearch(); });
  $("qClear").onmousedown = e => e.preventDefault();   // keep keyboard open
  $("qClear").onclick = () => { $("q").value = ""; state.q = ""; syncClear(); render(); $("q").focus(); };
  $("q").onblur = () => setTimeout(() => $("suggest").classList.add("hidden"), 150);
  $("q").onkeydown = e => {
    if ($("suggest").classList.contains("hidden")) return;
    if (e.key === "ArrowDown") { e.preventDefault(); moveSuggest(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveSuggest(-1); }
    else if (e.key === "Enter") { e.preventDefault(); sugIdx >= 0 ? pickSuggest(sugIdx) : ($("suggest").classList.add("hidden"), $("q").blur()); }
  };
  $("suggest").onmousedown = e => { const s = e.target.closest(".sug"); if (s) { e.preventDefault(); pickSuggest(+s.dataset.i); } };
  $("mode").onchange = e => { state.mode = e.target.value; render(); };
  $("sort").onchange = e => { state.sort = e.target.value; render(); };
  $("view").onchange = e => { state.view = e.target.value; render(); };
  $("both").onchange = e => { state.both = e.target.checked; render(); };
  // Two Advanced buttons: beside the search box (desktop) and beside the tabs (phones)
  document.querySelectorAll("[data-adv]").forEach(b => b.onclick = () => {
    const h = $("adv").classList.toggle("hidden");
    document.querySelectorAll("[data-adv]").forEach(x => x.textContent = h ? "Advanced ▾" : "Advanced ▴");
  });
  $("reset").onclick = () => {
    Object.assign(state, { q: "", mode: "contains", letter: null, sort: "orig", view: "table", both: false });
    state.pots.clear();
    $("q").value = ""; $("qClear").classList.add("hidden"); $("mode").value = "contains"; $("sort").value = "orig"; $("view").value = "table"; $("both").checked = false;
    document.querySelectorAll(".chip").forEach(c => c.classList.remove("on"));
    document.querySelectorAll(".letter").forEach((x, i) => x.classList.toggle("on", i === 0));
    render();
  };
  document.addEventListener("keydown", e => {
    const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName);
    if (e.key === "/" && !typing) { e.preventDefault(); $("q").focus(); }
    else if (e.key === "Escape") { $("q").value = ""; state.q = ""; $("qClear").classList.add("hidden"); render(); $("q").blur(); }
  });
}


buildControls();
$("status").textContent = "Opening the order…";
Store.load()
  .then(() => { loadItems(); buildChips(); render(); })
  .catch(() => {
    $("status").textContent = "";
    $("results").innerHTML = `<div class="empty">Could not load the order list. If you opened this file directly, open the website address instead.</div>`;
  });
