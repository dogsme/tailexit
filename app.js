"use strict";
/* TailExit. CoinGecko market data + Solana mainnet RPC reads.
   No transaction code exists in this file. The only signature it can
   request is a plain-text message. */
const $ = (s) => document.querySelector(s);
/* Public no-key Solana RPCs, tried in order. The solana.com endpoints
   return 403 "Access forbidden" to browser origins, so publicnode leads. */
const RPCS = [
  "https://solana-rpc.publicnode.com",
  "https://api.mainnet.solana.com",
  "https://api.mainnet-beta.solana.com",
];
let rpcIndex = 0;
const CATEGORIES = ["solana-ecosystem", "xstocks-ecosystem", "solana-meme-coins"];

const state = {
  data: {},            // category -> rows
  source: null,        // "live" | "snapshot"
  fetchedAt: null,
  activeCat: "solana-ecosystem",
  sortKey: "market_cap",
  sortDir: -1,
  search: "",
  watchlist: new Set(JSON.parse(localStorage.getItem("tailexit.watchlist") || "[]")),
  wallet: null,
  mintCache: {},       // coin id -> mint address | null
  drawerSeq: 0,
};

const fmtUSD = (v) => {
  if (v == null || !isFinite(v)) return "-";
  if (Math.abs(v) >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
  if (Math.abs(v) >= 1e6) return "$" + (v / 1e6).toFixed(1) + "M";
  if (Math.abs(v) >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
  return "$" + v.toFixed(2);
};
const fmtPrice = (v) => {
  if (v == null || !isFinite(v)) return "-";
  if (v >= 100) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (v >= 1) return "$" + v.toFixed(3);
  if (v >= 0.01) return "$" + v.toFixed(4);
  return "$" + v.toPrecision(3);
};
const fmtPct = (v) => (v == null || !isFinite(v) ? "-" : (v >= 0 ? "+" : "") + v.toFixed(1) + "%");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function position() { return Math.max(0, Number($("#positionInput").value) || 0); }
function participation() { return Number($("#participationSelect").value) || 0.1; }

/* Published formula. Keep in sync with the Method section and README. */
function exitScore(r) {
  const volRatio = r.market_cap > 0 ? (r.total_volume || 0) / r.market_cap : 0;
  const volPts = 40 * Math.min(1, volRatio / 0.10);
  const mcapPts = 25 * Math.max(0, Math.min(1, (Math.log10(Math.max(r.market_cap || 1, 1)) - 6) / 4));
  const chg7 = Math.abs(r.price_change_percentage_7d_in_currency ?? 60);
  const stabPts = 20 * Math.max(0, Math.min(1, (60 - chg7) / 55));
  const athDrop = Math.abs(Math.min(0, r.ath_change_percentage ?? -95));
  const athPts = 15 * Math.max(0, Math.min(1, (95 - athDrop) / 95));
  return { score: Math.round(volPts + mcapPts + stabPts + athPts), volRatio, parts: { volPts, mcapPts, stabPts, athPts } };
}
function gradeOf(score) { return score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : score >= 35 ? "D" : score >= 20 ? "E" : "F"; }
function daysToExit(r) {
  const daily = (r.total_volume || 0) * participation();
  return daily > 0 ? position() / daily : Infinity;
}
function enrich(r) {
  const s = exitScore(r);
  return { ...r, score: s.score, grade: gradeOf(s.score), volRatio: s.volRatio, parts: s.parts,
           chg7: r.price_change_percentage_7d_in_currency, daysToExit: daysToExit(r) };
}

/* ---------- CoinGecko ---------- */
function cgConfig() {
  const key = localStorage.getItem("tailexit.cgkey");
  const type = localStorage.getItem("tailexit.cgkeytype") || "demo";
  if (key && type === "pro") return { base: "https://pro-api.coingecko.com/api/v3", headers: { "x-cg-pro-api-key": key } };
  if (key) return { base: "https://api.coingecko.com/api/v3", headers: { "x-cg-demo-api-key": key } };
  return { base: "https://api.coingecko.com/api/v3", headers: {} };
}
async function cgFetch(path) {
  const { base, headers } = cgConfig();
  let res;
  try { res = await fetch(base + path, { headers, signal: AbortSignal.timeout(12000) }); }
  catch (err) { throw new Error(err?.name === "TimeoutError" ? "CoinGecko request timed out after 12 seconds" : "CoinGecko request failed"); }
  if (!res.ok) throw new Error("CoinGecko HTTP " + res.status);
  return res.json();
}
async function loadMarkets() {
  $("#refreshBtn").disabled = true;
  try {
    const out = {};
    for (const cat of CATEGORIES) {
      out[cat] = await cgFetch(`/coins/markets?vs_currency=usd&category=${cat}&order=market_cap_desc&per_page=50&page=1&price_change_percentage=24h,7d,30d`);
      await new Promise((r) => setTimeout(r, 350)); // stay polite on public limits
    }
    state.data = out; state.source = "live"; state.fetchedAt = new Date();
    hideBanner();
  } catch (err) {
    try {
      const snapRes = await fetch("snapshot.json", { signal: AbortSignal.timeout(12000) }); if (!snapRes.ok) throw new Error("Snapshot HTTP " + snapRes.status); const snap = await snapRes.json();
      state.data = snap.categories; state.source = "snapshot"; state.fetchedAt = new Date(snap.captured_at);
      showBanner(`${/429/.test(err.message) ? "CoinGecko returned HTTP 429, a rate limit." : "The CoinGecko request failed (" + esc(err.message) + ")."} TailExit is showing a snapshot from the same API, captured ${state.fetchedAt.toLocaleString()}. Add a Demo key in the app, or refresh later.`);
    } catch {
      $("#marketsBody").innerHTML = `<tr><td colspan="9" class="empty">Could not load market data (${esc(err.message)}). Check your connection and refresh.</td></tr>`;
      $("#refreshBtn").disabled = false;
      return;
    }
  }
  $("#refreshBtn").disabled = false;
  renderAll();
}
function showBanner(html) { const b = $("#banner"); b.innerHTML = html; b.hidden = false; }
function hideBanner() { $("#banner").hidden = true; }

/* ---------- Rendering ---------- */
function allRows() {
  if (state.activeCat === "watchlist") {
    const seen = new Map();
    for (const cat of CATEGORIES) for (const r of state.data[cat] || []) if (state.watchlist.has(r.id)) seen.set(r.id, r);
    return [...seen.values()].map(enrich);
  }
  return (state.data[state.activeCat] || []).map(enrich);
}
function visibleRows() {
  let rows = allRows();
  const q = state.search.trim().toLowerCase();
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.symbol.toLowerCase().includes(q));
  rows.sort((a, b) => {
    const av = a[state.sortKey], bv = b[state.sortKey];
    if (av == null) return 1; if (bv == null) return -1;
    return (av - bv) * state.sortDir;
  });
  return rows;
}
function renderTable() {
  const rows = visibleRows();
  const body = $("#marketsBody");
  document.querySelectorAll("th.sortable").forEach((th) => {
    const on = th.dataset.sort === state.sortKey;
    th.setAttribute("aria-sort", on ? (state.sortDir < 0 ? "descending" : "ascending") : "none");
    th.innerHTML = th.textContent.replace(/ [▲▼]$/, "") + (on ? ` <span class="arrow">${state.sortDir < 0 ? "▼" : "▲"}</span>` : "");
  });
  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="9" class="empty">${state.activeCat === "watchlist"
      ? "Your watchlist is empty. Use the star on any market row to add it."
      : "No markets match that search."}</td></tr>`;
    return;
  }
  body.innerHTML = rows.map((r) => `
    <tr data-id="${esc(r.id)}" tabindex="0" aria-label="${esc(r.name)} report">
      <td><div class="asset"><img src="${esc(r.image)}" alt="" loading="lazy" decoding="async" width="28" height="28" onerror="this.style.visibility='hidden'">
        <div><div class="asset-name">${esc(r.name)}</div><div class="asset-sym">${esc(r.symbol)}${r.market_cap_rank ? " · rank " + r.market_cap_rank : ""}</div></div></div></td>
      <td class="num">${fmtPrice(r.current_price)}</td>
      <td class="num">${fmtUSD(r.market_cap)}</td>
      <td class="num">${fmtUSD(r.total_volume)}</td>
      <td class="num">${(r.volRatio * 100).toFixed(2)}%</td>
      <td class="num ${r.chg7 >= 0 ? "pos" : "neg"}">${fmtPct(r.chg7)}</td>
      <td class="num">${isFinite(r.daysToExit) ? r.daysToExit.toFixed(r.daysToExit < 1 ? 2 : 1) : "no volume"}</td>
      <td class="num"><span class="grade grade-${r.grade.toLowerCase()}">${r.grade}</span><span class="score-sub">${r.score} / 100</span></td>
      <td><button class="watch-btn ${state.watchlist.has(r.id) ? "is-on" : ""}" data-watch="${esc(r.id)}" aria-label="Toggle ${esc(r.name)} on watchlist" title="Watchlist">${state.watchlist.has(r.id) ? "★" : "☆"}</button></td>
    </tr>`).join("");
  body.querySelectorAll("tr[data-id]").forEach((tr) => {
    tr.addEventListener("click", (e) => { if (!e.target.closest("[data-watch]")) openDrawer(tr.dataset.id); });
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter") openDrawer(tr.dataset.id); });
  });
  body.querySelectorAll("[data-watch]").forEach((btn) => btn.addEventListener("click", () => toggleWatch(btn.dataset.watch)));
}
const CAT_LABELS = { "solana-ecosystem": "Solana ecosystem", "xstocks-ecosystem": "Tokenized stocks", "solana-meme-coins": "Solana meme" };
const GRADE_COLORS = { A: "#63A96B", B: "#A3B75A", C: "#E0B23E", D: "#DE7A2E", E: "#D64533", F: "#93301F" };
function uniqueRows() {
  const seen = new Map();
  for (const cat of CATEGORIES) for (const r of state.data[cat] || []) seen.set(r.id, enrich(r));
  return [...seen.values()];
}
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const fmtMedian = (xs) => { const v = median(xs); return (Number.isInteger(v) ? String(v) : v.toFixed(1)) + " / 100"; };
const daysFor = (r, usd) => (r.total_volume > 0 ? usd / (r.total_volume * 0.10) : Infinity);
const fmtDays = (d) => (!isFinite(d) ? "no volume" : d < 0.01 ? "<0.01" : d.toFixed(d < 1 ? 2 : 1));

function renderHero() {
  const rows = uniqueRows();
  if (!rows.length) return;
  $("#statMarkets").textContent = rows.length;
  $("#statMcap").textContent = fmtUSD(rows.reduce((s, r) => s + (r.market_cap || 0), 0));
  $("#statVolume").textContent = fmtUSD(rows.reduce((s, r) => s + (r.total_volume || 0), 0));
  $("#statMedian").textContent = fmtMedian(rows.map((r) => r.score));
  const weak = rows.filter((r) => r.score < 65).length;
  $("#statWeak").textContent = weak + " of " + rows.length;
  $("#statUpdated").textContent = state.source === "snapshot"
    ? "Snapshot, " + state.fetchedAt.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : "Updated " + state.fetchedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const counts = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 };
  rows.forEach((r) => counts[r.grade]++);
  $("#distBar").innerHTML = Object.entries(counts).filter(([, n]) => n > 0).map(([g, n]) =>
    `<span style="width:${(n / rows.length) * 100}%;background:${GRADE_COLORS[g]}" title="Grade ${g}: ${n}"></span>`).join("");
  $("#distBar").setAttribute("aria-label",
    "Grade distribution: " + Object.entries(counts).map(([g, n]) => `${n} graded ${g}`).join(", "));
  $("#distLegend").innerHTML = Object.entries(counts).map(([g, n]) =>
    `<span><i style="background:${GRADE_COLORS[g]}"></i>${g} ${n}</span>`).join("");
  const worst = [...rows].filter((r) => r.market_cap > 1e6).sort((a, b) => a.score - b.score).slice(0, 5);
  $("#worstList").innerHTML = worst.map((r) =>
    `<li><button type="button" class="worst-link" data-open-report="${esc(r.id)}">${esc(r.name)} <span class="asset-sym">${esc(r.symbol)}</span></button><span class="mono">${fmtDays(daysFor(r, 10000))}d · <span class="grade grade-${r.grade.toLowerCase()} grade-sm">${r.grade}</span> ${r.score}</span></li>`).join("");
  bindReportLinks($("#worstList"));
  renderPreview(rows);
  renderUniverses();
}
function bindReportLinks(root) {
  root.querySelectorAll("[data-open-report]").forEach((el) => el.addEventListener("click", () => {
    location.hash = "#/app";
    setTimeout(() => openDrawer(el.dataset.openReport), 60);
  }));
}
function breakdownHtml(r) {
  const part = (label, pts, max) => `<div class="weight-row"><span>${label}</span><span class="weight-bar"><i style="width:${(pts / max) * 100}%"></i></span><span class="mono">${pts.toFixed(1)} / ${max}</span></div>`;
  return `<div class="breakdown-head"><div><div class="asset-name">${esc(r.name)}</div><div class="asset-sym">${esc(r.symbol)} · ${fmtUSD(r.market_cap)} mcap · ${fmtUSD(r.total_volume)} 24h vol</div></div>
    <span class="grade grade-${r.grade.toLowerCase()}">${r.grade}</span></div>
    <p class="breakdown-score mono">${r.score} <span class="muted">/ 100</span></p>
    ${part("Volume / market cap", r.parts.volPts, 40)}
    ${part("Market cap size", r.parts.mcapPts, 25)}
    ${part("7-day stability", r.parts.stabPts, 20)}
    ${part("Distance from ATH", r.parts.athPts, 15)}
    <p class="small muted">A $10,000 exit at 10% of daily volume takes about ${fmtDays(daysFor(r, 10000))} days. Price impact can lengthen it.</p>
    <button type="button" class="btn btn-ghost btn-sm" data-open-report="${esc(r.id)}">Open full report</button>`;
}
function renderPreview(rows) {
  /* One market per grade band present: the middle market by score in each band. */
  const picks = ["A", "B", "C", "D", "E", "F"].map((g) => {
    const band = rows.filter((r) => r.grade === g).sort((a, b) => a.score - b.score);
    return band.length ? band[Math.floor(band.length / 2)] : null;
  }).filter(Boolean);
  const body = $("#previewBody");
  if (!picks.length) { body.innerHTML = `<tr><td colspan="4" class="empty">No grade bands in the current load.</td></tr>`; $("#breakdownBody").innerHTML = `<p class="muted">Load markets to see a breakdown.</p>`; return; }
  body.innerHTML = picks.map((r, i) => `<tr data-preview="${esc(r.id)}" tabindex="0" class="${i === 0 ? "is-selected" : ""}" aria-label="Show score breakdown for ${esc(r.name)}">
      <td><div class="asset"><img src="${esc(r.image)}" alt="" loading="lazy" decoding="async" width="28" height="28" onerror="this.style.visibility='hidden'">
        <div><div class="asset-name">${esc(r.name)}</div><div class="asset-sym">${esc(r.symbol)}</div></div></div></td>
      <td class="num">${(r.volRatio * 100).toFixed(2)}%</td>
      <td class="num">${fmtDays(daysFor(r, 10000))}</td>
      <td class="num"><span class="grade grade-${r.grade.toLowerCase()}">${r.grade}</span><span class="score-sub">${r.score} / 100</span></td></tr>`).join("");
  const show = (r, tr) => {
    body.querySelectorAll("tr").forEach((x) => x.classList.toggle("is-selected", x === tr));
    $("#breakdownBody").innerHTML = breakdownHtml(r);
    bindReportLinks($("#breakdownBody"));
  };
  body.querySelectorAll("tr[data-preview]").forEach((tr, i) => {
    tr.addEventListener("click", () => show(picks[i], tr));
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(picks[i], tr); } });
  });
  if (picks.length) show(picks[Math.min(2, picks.length - 1)], body.querySelectorAll("tr")[Math.min(2, picks.length - 1)]);
}
function renderUniverses() {
  $("#universeGrid").innerHTML = CATEGORIES.map((cat) => {
    const rows = (state.data[cat] || []).map(enrich);
    if (!rows.length) return "";
    const weak = rows.filter((r) => r.score < 65).length;
    const thinnest = [...rows].filter((r) => r.market_cap > 1e6).sort((a, b) => a.score - b.score)[0];
    return `<div class="card universe">
      <h3>${CAT_LABELS[cat]}</h3>
      <dl class="universe-stats">
        <div><dt>Markets</dt><dd class="mono">${rows.length}</dd></div>
        <div><dt>Median score</dt><dd class="mono">${fmtMedian(rows.map((r) => r.score))}</dd></div>
        <div><dt>Graded C or worse</dt><dd class="mono">${weak} of ${rows.length}</dd></div>
        <div><dt>24h volume</dt><dd class="mono">${fmtUSD(rows.reduce((s, r) => s + (r.total_volume || 0), 0))}</dd></div>
      </dl>
      ${thinnest ? `<p class="small muted">Thinnest exit over $1M cap: ${esc(thinnest.name)} <span class="asset-sym">${esc(thinnest.symbol)}</span>, grade ${thinnest.grade} (${thinnest.score}).</p>` : ""}
      <button type="button" class="btn btn-ghost btn-sm" data-goto-cat="${cat}">Open in app</button>
    </div>`;
  }).join("");
  document.querySelectorAll("[data-goto-cat]").forEach((btn) => btn.addEventListener("click", () => {
    document.querySelector(`.tab[data-cat="${btn.dataset.gotoCat}"]`)?.click();
    location.hash = "#/app";
  }));
}
function renderAll() {
  $("#watchCount").textContent = state.watchlist.size;
  renderHero(); renderTable();
}
function toggleWatch(id) {
  state.watchlist.has(id) ? state.watchlist.delete(id) : state.watchlist.add(id);
  localStorage.setItem("tailexit.watchlist", JSON.stringify([...state.watchlist]));
  renderAll();
}

/* ---------- Detail drawer ---------- */
function findRow(id) {
  for (const cat of CATEGORIES) {
    const r = (state.data[cat] || []).find((x) => x.id === id);
    if (r) return enrich(r);
  }
  return null;
}
async function openDrawer(id) {
  const r = findRow(id);
  if (!r) return;
  const seq = ++state.drawerSeq;
  const share = r.total_volume > 0 ? (position() / r.total_volume) * 100 : Infinity;
  const bad = r.daysToExit > 7;
  $("#drawerBody").innerHTML = `
    <h2 id="drawerTitle">${esc(r.name)}</h2>
    <p class="sub"><span class="asset-sym">${esc(r.symbol)}</span> · exit grade <strong>${r.grade}</strong> (${r.score} / 100) · data by CoinGecko</p>
    <dl class="kv">
      <dt>Price</dt><dd>${fmtPrice(r.current_price)}</dd>
      <dt>Market cap</dt><dd>${fmtUSD(r.market_cap)}</dd>
      <dt>24h volume</dt><dd>${fmtUSD(r.total_volume)}</dd>
      <dt>Volume / market cap</dt><dd>${(r.volRatio * 100).toFixed(2)}%</dd>
      <dt>24h change</dt><dd>${fmtPct(r.price_change_percentage_24h_in_currency)}</dd>
      <dt>7d change</dt><dd>${fmtPct(r.chg7)}</dd>
      <dt>30d change</dt><dd>${fmtPct(r.price_change_percentage_30d_in_currency)}</dd>
      <dt>From all-time high</dt><dd>${fmtPct(r.ath_change_percentage)}</dd>
    </dl>
    <section>
      <h3>Your exit</h3>
      <p>A ${fmtUSD(position())} position is ${isFinite(share) ? share.toFixed(2) + "%" : "more than"} of one day of reported volume.
      At ${Math.round(participation() * 100)}% participation it takes about
      <strong>${isFinite(r.daysToExit) ? r.daysToExit.toFixed(1) + " days" : "an unbounded time"}</strong> to leave,
      before any price impact.</p>
      <div class="exit-bar ${bad ? "is-bad" : ""}"><div style="width:${Math.min(100, (r.daysToExit / 14) * 100)}%"></div></div>
      <p class="small muted">Bar scaled to 14 days. ${bad ? "A sale at this size would take over a week at the chosen rate." : "This size fits recent volume at the chosen rate."}</p>
    </section>
    <section>
      <h3>Score breakdown</h3>
      <dl class="kv">
        <dt>Volume / market cap</dt><dd>${r.parts.volPts.toFixed(1)} / 40</dd>
        <dt>Market cap size</dt><dd>${r.parts.mcapPts.toFixed(1)} / 25</dd>
        <dt>7d stability</dt><dd>${r.parts.stabPts.toFixed(1)} / 20</dd>
        <dt>Distance from ATH</dt><dd>${r.parts.athPts.toFixed(1)} / 15</dd>
      </dl>
    </section>
    <section>
      <h3>Solana mint</h3>
      <div id="drawerMint"><p class="muted">Looking up the mint address on CoinGecko, then reading it on Solana.</p></div>
    </section>`;
  state.lastFocus = document.activeElement;
  $("#drawer").hidden = false;
  document.body.style.overflow = "hidden";
  $("#drawerClose").focus();
  try {
    let mint = state.mintCache[id];
    if (mint === undefined) {
      const coin = await cgFetch(`/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`);
      mint = coin.platforms?.solana || null;
      state.mintCache[id] = mint;
    }
    if (seq !== state.drawerSeq || $("#drawer").hidden) return;
    const box = $("#drawerMint");
    if (!box) return;
    if (!mint) { box.innerHTML = `<p class="muted">CoinGecko lists no Solana mint for this asset. Check the asset page on CoinGecko for its platform data.</p>`; return; }
    box.innerHTML = `<p class="mono small">${esc(mint)}</p><div id="drawerMintResult"><p class="muted">Reading mint account from Solana mainnet.</p></div>`;
    const info = await checkMint(mint);
    if (seq !== state.drawerSeq || $("#drawer").hidden) return;
    const target = $("#drawerMintResult");
    if (target) target.innerHTML = mintHtml(info);
  } catch (err) {
    if (seq !== state.drawerSeq || $("#drawer").hidden) return;
    const box = $("#drawerMint");
    if (box) box.innerHTML = `<p class="muted">Mint details failed to load (${esc(err.message || "request failed")}). The market grade still uses CoinGecko data. Try again later.</p>`;
  }
}
function closeDrawer() { state.drawerSeq++; const was = !$("#drawer").hidden; $("#drawer").hidden = true; document.body.style.overflow = ""; if (was && state.lastFocus?.focus) state.lastFocus.focus(); }

/* ---------- Solana RPC ---------- */
async function rpc(method, params) {
  let lastErr = null;
  for (let attempt = 0; attempt < RPCS.length; attempt++) {
    const url = RPCS[(rpcIndex + attempt) % RPCS.length];
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(12000) });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.error) {
        const msg = json?.error?.message || ("HTTP " + res.status);
        /* A method the public endpoints refuse (403 / blocked) will fail
           everywhere; still try the rest, then surface one clean error. */
        lastErr = new Error(msg);
        continue;
      }
      rpcIndex = (rpcIndex + attempt) % RPCS.length; // stick with what works
      return json.result;
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error("Solana RPC unreachable");
}
const rpcBusy = (err) => /forbidden|blocked|403|429|rate|too many/i.test(err?.message || "");
async function checkMint(address) {
  const info = await rpc("getAccountInfo", [address, { encoding: "jsonParsed" }]);
  if (!info.value) throw new Error("Account not found on Solana mainnet");
  const parsed = info.value.data?.parsed;
  if (!parsed || parsed.type !== "mint") throw new Error("That address is not an SPL token mint");
  const m = parsed.info;
  let largest = null, largestError = null;
  try {
    const res = await rpc("getTokenLargestAccounts", [address]);
    const supply = Number(m.supply) / 10 ** m.decimals;
    largest = (res.value || []).map((a) => { const amount = a.uiAmount != null ? Number(a.uiAmount) : Number(a.uiAmountString); return { address: a.address, amount, share: supply > 0 && isFinite(amount) ? (amount / supply) * 100 : NaN }; }).filter((a) => isFinite(a.share));
  } catch (e) { largestError = e.message; }
  return { address, slot: info.context.slot, decimals: m.decimals,
           supply: isFinite(Number(m.supply) / 10 ** m.decimals) ? Number(m.supply) / 10 ** m.decimals : 0,
           mintAuthority: m.mintAuthority, freezeAuthority: m.freezeAuthority, largest, largestError };
}
function mintHtml(info) {
  const flag = (v, warnText) => v
    ? `<span class="flag flag-warn">${warnText}</span>`
    : `<span class="flag flag-ok">revoked</span>`;
  let largest = "";
  if (info.largest && info.largest.length) {
    const top5 = info.largest.slice(0, 5).reduce((s, a) => s + a.share, 0);
    largest = `<div class="row"><span class="k">Top 5 accounts hold</span><span class="v">${top5.toFixed(1)}% of supply</span></div>` +
      info.largest.slice(0, 5).map((a) =>
        `<div class="row"><span class="k mono small">${esc(a.address.slice(0, 6))}…${esc(a.address.slice(-4))}</span><span class="v">${a.share.toFixed(2)}%</span></div>`).join("");
  } else {
    largest = `<div class="row"><span class="k">Holder concentration</span><span class="v">not available from public RPC</span></div>`;
  }
  return `<div class="result-box">
    <div class="row"><span class="k">Mint authority</span><span class="v">${flag(info.mintAuthority, "live: supply can grow")}</span></div>
    ${info.mintAuthority ? `<div class="row"><span class="k">Authority address</span><span class="v small">${esc(info.mintAuthority)}</span></div>` : ""}
    <div class="row"><span class="k">Freeze authority</span><span class="v">${flag(info.freezeAuthority, "live: balances can freeze")}</span></div>
    ${info.freezeAuthority ? `<div class="row"><span class="k">Authority address</span><span class="v small">${esc(info.freezeAuthority)}</span></div>` : ""}
    <div class="row"><span class="k">Supply</span><span class="v">${info.supply.toLocaleString("en-US", { maximumFractionDigits: 2 })}</span></div>
    <div class="row"><span class="k">Decimals</span><span class="v">${info.decimals}</span></div>
    ${largest}
    <div class="row"><span class="k">Read at Solana slot</span><span class="v">${info.slot.toLocaleString()}</span></div>
  </div>`;
}

/* ---------- Wallet (read-only + message signing) ---------- */
function solanaProvider() { return window.phantom?.solana || window.solana || null; }
async function connectWallet() {
  const btn = $("#walletBtn");
  const provider = solanaProvider();
  if (!provider) {
    $("#walletBox").innerHTML = `<p>No Solana wallet found in this browser. Install Phantom or another Solana wallet if you want the balance view. Grades and mint checks work without one.</p>`;
    location.hash = "#/app"; document.querySelector("#walletTitle").scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  btn.disabled = true; btn.textContent = "Connecting";
  try {
    const res = await provider.connect();
    state.wallet = res.publicKey.toString();
    btn.textContent = state.wallet.slice(0, 4) + "…" + state.wallet.slice(-4);
    $("#signBtn").disabled = false;
    $("#walletBox").innerHTML = `<p class="muted">Connected. Reading SOL balance from mainnet.</p>`;
    try {
      const bal = await rpc("getBalance", [state.wallet]);
      $("#walletBox").innerHTML = `<div class="row"><span class="k">Address</span><span class="v small">${esc(state.wallet)}</span></div>
        <div class="row"><span class="k">SOL balance</span><span class="v">${(bal.value / 1e9).toFixed(4)} SOL</span></div>
        <div class="row"><span class="k">Permissions granted</span><span class="v">none, read-only</span></div>`;
    } catch (balErr) {
      $("#walletBox").innerHTML = `<div class="row"><span class="k">Address</span><span class="v small">${esc(state.wallet)}</span></div><p>Wallet connected. The balance read failed (${esc(balErr.message || "RPC error")}). Try again later.</p>`;
    }
  } catch (err) {
    btn.textContent = "Connect wallet";
    $("#walletBox").innerHTML = `<p>Connection was not completed (${esc(err.message || "rejected")}). TailExit works without a wallet.</p>`;
  } finally { btn.disabled = false; }
}
async function signAttestation() {
  const provider = solanaProvider();
  const out = $("#signResult");
  if (!provider || !state.wallet) return;
  const ids = [...state.watchlist];
  const message = `TailExit watchlist attestation\nWallet: ${state.wallet}\nWatching: ${ids.length ? ids.join(", ") : "(empty watchlist)"}\nTime: ${new Date().toISOString()}\nThis signature moves no funds and grants no permissions.`;
  $("#signBtn").disabled = true; $("#signBtn").textContent = "Waiting for signature";
  try {
    const signed = await provider.signMessage(new TextEncoder().encode(message), "utf8");
    const sig = [...signed.signature].map((b) => b.toString(16).padStart(2, "0")).join("");
    out.innerHTML = `<div class="result-box"><div class="row"><span class="k">Signed</span><span class="v">message only, no transaction</span></div>
      <div class="row"><span class="k">Signature (hex)</span><span class="v small">${esc(sig.slice(0, 48))}…</span></div></div>`;
  } catch (err) {
    out.innerHTML = `<div class="result-box"><p>Signing stopped (${esc(err.message || "rejected")}). TailExit sent no transaction.</p></div>`;
  } finally { $("#signBtn").disabled = false; $("#signBtn").textContent = "Sign watchlist attestation"; }
}

/* ---------- Export ---------- */
function csvCell(v) { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
function exportCsv() {
  const rows = visibleRows();
  if (!rows.length) { showBanner("No rows to export. Load markets or clear the search, then export again."); return; }
  const head = "id,symbol,name,price_usd,market_cap_usd,volume_24h_usd,vol_mcap_pct,change_7d_pct,position_usd,days_to_exit,exit_score,exit_grade,source,fetched_at";
  const lines = rows.map((r) => [csvCell(r.id), csvCell(r.symbol), csvCell(r.name), r.current_price ?? "", r.market_cap ?? "", r.total_volume ?? "",
    (r.volRatio * 100).toFixed(3), r.chg7 ?? "", position(), isFinite(r.daysToExit) ? r.daysToExit.toFixed(2) : "",
    r.score, csvCell(r.grade), csvCell(state.source || ""), csvCell(state.fetchedAt?.toISOString() || "")].join(","));
  const blob = new Blob([[head, ...lines].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "tailexit-" + state.activeCat + ".csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- Wiring ---------- */
document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach((t) => { t.classList.remove("is-active"); t.setAttribute("aria-selected", "false"); });
  tab.classList.add("is-active"); tab.setAttribute("aria-selected", "true");
  state.activeCat = tab.dataset.cat;
  renderTable();
}));
document.querySelectorAll("th.sortable").forEach((th) => {
  th.tabIndex = 0; th.setAttribute("role", "button"); th.setAttribute("scope", "col");
  th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); th.click(); } });
  th.addEventListener("click", () => {
  if (state.sortKey === th.dataset.sort) state.sortDir *= -1;
  else { state.sortKey = th.dataset.sort; state.sortDir = -1; }
  renderTable();
  });
});
$("#searchInput").addEventListener("input", (e) => { state.search = e.target.value; renderTable(); });
$("#positionInput").addEventListener("input", renderTable);
$("#participationSelect").addEventListener("change", renderTable);
$("#refreshBtn").addEventListener("click", loadMarkets);
$("#exportBtn").addEventListener("click", exportCsv);
$("#walletBtn").addEventListener("click", connectWallet);
$("#signBtn").addEventListener("click", signAttestation);
$("#drawerClose").addEventListener("click", closeDrawer);
$("#drawerBackdrop").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

$("#mintForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const address = $("#mintInput").value.trim();
  const box = $("#mintResult");
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
    box.innerHTML = `<p>That does not look like a Solana address. Mint addresses are 32 to 44 base58 characters.</p>`;
    return;
  }
  $("#mintBtn").disabled = true; $("#mintBtn").textContent = "Reading mint";
  box.innerHTML = `<p class="muted">Reading ${esc(address)} from Solana mainnet.</p>`;
  try { box.innerHTML = mintHtml(await checkMint(address)); }
  catch (err) { box.innerHTML = `<p>${/not found|not an SPL/i.test(err.message)
    ? esc(err.message) + ". Check the address and try again."
    : "The mint read failed (" + esc(err.message || "request failed") + "). Try again later."}</p>`; }
  finally { $("#mintBtn").disabled = false; $("#mintBtn").textContent = "Check mint"; }
});

$("#keyForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const key = $("#keyInput").value.trim();
  if (key) {
    localStorage.setItem("tailexit.cgkey", key);
    localStorage.setItem("tailexit.cgkeytype", $("#keyType").value);
    $("#keyStatus").textContent = "Key saved in this browser. Reloading market data with it.";
  } else {
    localStorage.removeItem("tailexit.cgkey");
    $("#keyStatus").textContent = "Key cleared. Using public endpoints.";
  }
  $("#keyInput").value = "";
  loadMarkets();
});
if (localStorage.getItem("tailexit.cgkey")) {
  $("#keyType").value = localStorage.getItem("tailexit.cgkeytype") || "demo";
  $("#keyStatus").textContent = "A key is saved in this browser. Submit an empty field to clear it.";
}

loadMarkets();

/* ---------- Page router (hash routes) ---------- */
const PAGES = { "": "home", "/": "home", "/app": "app", "/how": "how", "/docs": "docs", "/roadmap": "roadmap", "/faq": "faq",
                "#markets": "app", "#method": "how", "#top": "home" };
const PAGE_TITLES = { home: "TailExit: exit-liquidity risk for long-tail Solana markets", app: "App · TailExit",
  how: "How it works · TailExit", docs: "Docs · TailExit", roadmap: "Roadmap · TailExit", faq: "FAQ · TailExit" };
function route() {
  const raw = location.hash || "#/";
  if (raw === "#main") { const m = document.getElementById("main"); if (m) { m.focus({ preventScroll: true }); m.scrollIntoView(); } return; }
  const key = raw.startsWith("#/") ? raw.slice(1) : raw;
  const page = PAGES[key] || "home";
  document.querySelectorAll(".page").forEach((el) => { el.hidden = el.dataset.page !== page; });
  document.querySelectorAll("[data-nav]").forEach((a) => { const on = a.dataset.nav === page; a.classList.toggle("is-active", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  document.title = PAGE_TITLES[page];
  closeDrawer();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
route();

document.querySelectorAll("[data-doclink]").forEach((a) => a.addEventListener("click", () => {
  setTimeout(() => document.getElementById(a.dataset.doclink)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
}));
