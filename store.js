// Themes, potency helpers and order data (data/order.json)
const THEMES = {
  apothecary: "Victorian Apothecary", parchment: "Old Parchment", typewriter: "Typewriter",
  terminal: "Green Terminal", artdeco: "Art Deco", library: "Mahogany Library",
  gothic: "Gothic Manuscript", newspaper: "Old Newspaper", sepia: "Sepia Photograph", arcade: "8‑bit Arcade",
  botanical: "Botanical Herbarium", delft: "Delft Blue Porcelain", blueprint: "Engineer's Blueprint",
  ledger: "Green Ledger Book", wanted: "Wild West Poster", nautical: "Nautical Chart", amber: "Amber Monitor",
  chalkboard: "Schoolroom Chalkboard", woodblock: "Japanese Woodblock", seventies: "1970s Retro",
};

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// One spelling per potency for searching: 200C = 200, 1000 = 1M
function normPot(v) {
  let s = String(v ?? "").toUpperCase().replace(/\s+/g, "").replace(/^(\d+)CH?$/, "$1");
  if (/^\d+$/.test(s) && +s >= 1000 && +s % 1000 === 0) s = +s / 1000 + "M";
  return s;
}
// 50 millesimal (0/2, 0/3…) first, then centesimal low to high
function potRank(p) {
  p = normPot(p);
  const lm = /^0\/(\d+)$/.exec(p); if (lm) return +lm[1] / 1000;
  if (p === "CM") return 100000;
  const x = /^(\d+)X$/.exec(p); if (x) return +x[1] - 0.5; // 3X sits just below 3
  const m = /^(\d+)(M)?$/.exec(p);
  return m ? +m[1] * (m[2] ? 1000 : 1) : 1e9;
}
function potClass(p) {
  const r = potRank(p);
  return r < 200 ? "mid" : r < 1000 ? "hi" : "max";
}

const Store = {
  sections: [],
  async load() {
    const r = await fetch(`data/order.json?v=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) throw new Error("order.json");
    this.sections = (await r.json()).sections;
  },
  items() { return this.sections.flatMap(s => s.medicines.map(m => ({ ...m, list: s.id }))); },
  section(id) { return this.sections.find(s => s.id === id); },
};

const DEFAULT_THEME = "typewriter";
// save = false shows a theme without remembering it (this browser shares the choice with the Medicine Inventory page)
function setTheme(k, save = true) {
  if (!THEMES[k]) k = DEFAULT_THEME;
  document.body.dataset.theme = k;
  if (save) localStorage.setItem("medTheme", k);
  const sel = document.getElementById("theme");
  if (sel) sel.value = k;
}
function initThemes() {
  const sel = document.getElementById("theme");
  sel.innerHTML = Object.entries(THEMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  sel.onchange = () => setTheme(sel.value);
  setTheme(localStorage.getItem("medTheme"), false);
  document.addEventListener("keydown", e => {
    const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName);
    if ((e.key === "t" || e.key === "T") && !typing && !e.ctrlKey && !e.metaKey) {
      const keys = Object.keys(THEMES);
      setTheme(keys[(keys.indexOf(document.body.dataset.theme) + 1) % keys.length]);
    }
  });
}

// Back-to-top button (both pages): appears after scrolling down
document.addEventListener("DOMContentLoaded", () => {
  const b = document.getElementById("toTop"); if (!b) return;
  const show = () => b.classList.toggle("show", window.scrollY > 400);
  window.addEventListener("scroll", show, { passive: true }); show();
  b.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
});
