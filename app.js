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
  const res = await fetch(base + path, { headers });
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
      const snap = await (await fetch("snapshot.json")).json();
      state.data = snap.categories; state.source = "snapshot"; state.fetchedAt = new Date(snap.captured_at);
      showBanner(`CoinGecko public endpoints are rate-limiting this browser (${esc(err.message)}). Showing a snapshot captured from the same API on ${state.fetchedAt.toLocaleString()}. Add a free Demo key below, or wait a minute and refresh.`);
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
      <td><div class="asset"><img src="${esc(r.image)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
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
function renderHero() {
  const seen = new Map();
  for (const cat of CATEGORIES) for (const r of state.data[cat] || []) seen.set(r.id, enrich(r));
  const rows = [...seen.values()];
  if (!rows.length) return;
  $("#statMarkets").textContent = rows.length;
  $("#statMcap").textContent = fmtUSD(rows.reduce((s, r) => s + (r.market_cap || 0), 0));
  $("#statVolume").textContent = fmtUSD(rows.reduce((s, r) => s + (r.total_volume || 0), 0));
  const weak = rows.filter((r) => r.score < 65).length;
  $("#statWeak").textContent = weak + " of " + rows.length;
  const worst = [...rows].filter((r) => r.market_cap > 1e6).sort((a, b) => a.score - b.score).slice(0, 5);
  $("#worstList").innerHTML = worst.map((r) =>
    `<li><span>${esc(r.name)} <span class="asset-sym">${esc(r.symbol)}</span></span><span class="mono">${r.grade} · ${r.score}</span></li>`).join("");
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
      <p class="small muted">Bar scaled to 14 days. ${bad ? "This is a position you marry, not trade." : "Manageable at this size, if volume holds."}</p>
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
  $("#drawer").hidden = false;
  document.body.style.overflow = "hidden";
  try {
    let mint = state.mintCache[id];
    if (mint === undefined) {
      const coin = await cgFetch(`/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`);
      mint = coin.platforms?.solana || null;
      state.mintCache[id] = mint;
    }
    const box = $("#drawerMint");
    if (!box) return;
    if (!mint) { box.innerHTML = `<p class="muted">CoinGecko lists no Solana mint for this asset. It may be native, wrapped elsewhere, or tracked offchain.</p>`; return; }
    box.innerHTML = `<p class="mono small">${esc(mint)}</p><div id="drawerMintResult"><p class="muted">Reading mint account from Solana mainnet.</p></div>`;
    const info = await checkMint(mint);
    const target = $("#drawerMintResult");
    if (target) target.innerHTML = mintHtml(info);
  } catch (err) {
    const box = $("#drawerMint");
    if (box) box.innerHTML = `<p class="muted">${rpcBusy(err)
      ? "Solana public RPCs are refusing reads right now, so mint authorities could not be checked. The market grade above is unaffected. Try again in a minute."
      : "Mint details could not be loaded right now. The market grade above is unaffected."}</p>`;
  }
}
function closeDrawer() { $("#drawer").hidden = true; document.body.style.overflow = ""; }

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
    largest = res.value.map((a) => ({ address: a.address, amount: a.uiAmount, share: supply > 0 ? (a.uiAmount / supply) * 100 : 0 }));
  } catch (e) { largestError = e.message; }
  return { address, slot: info.context.slot, decimals: m.decimals,
           supply: Number(m.supply) / 10 ** m.decimals,
           mintAuthority: m.mintAuthority, freezeAuthority: m.freezeAuthority, largest, largestError };
}
function mintHtml(info) {
  const flag = (v, warnText) => v
    ? `<span class="flag flag-warn">${warnText}</span>`
    : `<span class="flag flag-ok">revoked</span>`;
  let largest = "";
  if (info.largest) {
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
    $("#walletBox").innerHTML = `<p>No Solana wallet found in this browser. Install Phantom or another Solana wallet, or keep using TailExit without one. Nothing here requires a wallet.</p>`;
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
    const bal = await rpc("getBalance", [state.wallet]);
    $("#walletBox").innerHTML = `<div class="row"><span class="k">Address</span><span class="v small">${esc(state.wallet)}</span></div>
      <div class="row"><span class="k">SOL balance</span><span class="v">${(bal.value / 1e9).toFixed(4)} SOL</span></div>
      <div class="row"><span class="k">Permissions granted</span><span class="v">none, read-only</span></div>`;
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
    out.innerHTML = `<div class="result-box"><p>Signing was not completed (${esc(err.message || "rejected")}). Nothing was sent anywhere.</p></div>`;
  } finally { $("#signBtn").disabled = false; $("#signBtn").textContent = "Sign watchlist attestation"; }
}

/* ---------- Export ---------- */
function exportCsv() {
  const rows = visibleRows();
  const head = "id,symbol,name,price_usd,market_cap_usd,volume_24h_usd,vol_mcap_pct,change_7d_pct,position_usd,days_to_exit,exit_score,exit_grade,source,fetched_at";
  const lines = rows.map((r) => [r.id, r.symbol, `"${r.name.replace(/"/g, '""')}"`, r.current_price, r.market_cap, r.total_volume,
    (r.volRatio * 100).toFixed(3), r.chg7 ?? "", position(), isFinite(r.daysToExit) ? r.daysToExit.toFixed(2) : "",
    r.score, r.grade, state.source, state.fetchedAt?.toISOString() || ""].join(","));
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
document.querySelectorAll("th.sortable").forEach((th) => th.addEventListener("click", () => {
  if (state.sortKey === th.dataset.sort) state.sortDir *= -1;
  else { state.sortKey = th.dataset.sort; state.sortDir = -1; }
  renderTable();
}));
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
    : "Solana public RPCs are refusing reads right now. Wait a minute and try again."}</p>`; }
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
  const key = raw.startsWith("#/") ? raw.slice(1) : raw;
  const page = PAGES[key] || "home";
  document.querySelectorAll(".page").forEach((el) => { el.hidden = el.dataset.page !== page; });
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("is-active", a.dataset.nav === page));
  document.title = PAGE_TITLES[page];
  closeDrawer();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
route();
