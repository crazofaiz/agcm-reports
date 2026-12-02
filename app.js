/* Agcm.trade website — dashboard, card studio, trade cards. Talks only to the Agcm.trade report server. */
const CFG = window.AGCM_CONFIG || {};
const C = window.AgcmCards;
const q = new URLSearchParams(location.search);
const clean = (s, re) => (s || "").replace(re, "");
const API_URL = (CFG.API_URL || "").trim().replace(/\/+$/, "");
const TOKEN = clean(q.get("u"), /[^a-f0-9]/gi).toLowerCase();
const RID = clean(q.get("r"), /[^0-9A-F_-]/gi).toUpperCase();
const VIEW = q.get("v") === "1";   // view-only link (what other people get)
const H = { "ngrok-skip-browser-warning": "1" };
const $ = id => document.getElementById(id);
const app = $("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pageLink = (tok, rid) => `${location.origin}${location.pathname}?u=${tok}${rid ? "&r=" + rid : ""}`;
const shareLink = (tok, rid) => pageLink(tok, rid) + "&v=1";
const fileUrl = (tok, rid, f) => `${API_URL}/files/${tok}/${rid}/${f}`;

const SECTIONS = [
  ["performance", "Summary numbers", "Net P/L, trades, win rate, lots, profit factor"],
  ["journal", "Trade history", "List of executed trades (entry, exit, SL/TP, P/L)"],
];

function toast(t) { const e = $("toast"); e.textContent = t; e.classList.add("show"); setTimeout(() => e.classList.remove("show"), 1800); }
async function copy(t) { try { await navigator.clipboard.writeText(t); toast("Link copied"); } catch { prompt("Copy this link:", t); } }
function zoom(src) { $("lbimg").src = src; $("lb").style.display = "flex"; }
const keys = () => { try { return JSON.parse(localStorage.getItem("agcm_keys") || "{}"); } catch { return {}; } };
const saveKey = (id, k) => { const o = keys(); o[id] = k; try { localStorage.setItem("agcm_keys", JSON.stringify(o)); } catch {} };

async function api(path, opts = {}) {
  const r = await fetch(API_URL + path, { ...opts, headers: { ...H, ...(opts.headers || {}) } });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok || !j.ok) throw new Error(j.error || `Server error ${r.status}`);
  return j;
}
const blobs = {};
const blob = url => (blobs[url] ||= fetch(url, { headers: H }).then(r => { if (!r.ok) throw 0; return r.blob(); }));
async function fillImages(root) {
  for (const el of root.querySelectorAll("[data-src]")) {
    try { const b = await blob(el.dataset.src); const img = document.createElement("img"); img.src = URL.createObjectURL(b); img.alt = "Report card"; el.replaceWith(img); }
    catch { el.textContent = "Preview unavailable"; }
  }
}
function setBadge(mode, acc, server) {
  $("badge").innerHTML = mode ? `<span class="badge ${esc(mode)}">${esc(mode)} ACCOUNT</span>` : "";
  $("acc").textContent = [acc && ("A/C " + acc), server].filter(Boolean).join("  ·  ");
}

/* =========================================================== FORM */
function showForm() {
  $("shell").hidden = true; $("plain").hidden = false; setBadge();
  history.replaceState(null, "", location.pathname);
  app.className = "formwrap"; app.innerHTML = $("formTpl").innerHTML;
  let period = "today";
  document.querySelectorAll("#seg button").forEach(b => b.onclick = () => {
    document.querySelectorAll("#seg button").forEach(x => x.classList.remove("on"));
    b.classList.add("on"); period = b.dataset.p; $("dates").classList.toggle("on", period === "custom");
  });
  $("eye").onclick = () => { const p = $("pw"); p.type = p.type === "password" ? "text" : "password"; $("eye").textContent = p.type === "password" ? "Show" : "Hide"; };
  const today = new Date().toISOString().slice(0, 10); $("to").value = today; $("from").value = today.slice(0, 8) + "01";
  try { const s = JSON.parse(localStorage.getItem("agcm_last") || "{}"); if (s.login) $("login").value = s.login; if (s.server) $("srv").value = s.server; } catch {}
  const showErr = m => { $("err").textContent = m; $("err").style.display = "block"; };
  ping();
  $("f").onsubmit = async e => {
    e.preventDefault(); $("err").style.display = "none";
    const body = { login: $("login").value.trim(), password: $("pw").value, server: $("srv").value.trim(), period, from: $("from").value, to: $("to").value };
    if (!/^\d{3,15}$/.test(body.login)) return showErr("Please enter a valid login number (digits only).");
    if (!API_URL) return showErr("The report server is not configured yet.");
    const go = $("go"); go.disabled = true; go.innerHTML = `<span class="spin"></span> Reading history from MT5…`;
    try {
      const d = await api("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      try { localStorage.setItem("agcm_last", JSON.stringify({ login: body.login, server: body.server })); } catch {}
      if (d.edit_key) saveKey(d.id, d.edit_key);
      history.pushState(null, "", pageLink(d.token, d.id) + "#overview");
      openDashboard(d);
    } catch (x) {
      showErr(x.message === "Failed to fetch" ? "The report server is offline right now. Please try again later." : x.message);
      go.disabled = false; go.textContent = "Generate report";
    }
  };
}
async function ping() {
  const dot = $("dot"), t = $("stxt");
  if (!API_URL) { dot.className = "dot off"; t.textContent = "Report server not configured"; return; }
  try { await api("/api/ping"); dot.className = "dot on"; t.textContent = "Report server online"; }
  catch { dot.className = "dot off"; t.textContent = "Report server offline"; }
}

/* =========================================================== DASHBOARD */
const S = { d: null, tab: "overview", owner: false, key: "", studio: { mode: "report", trade: null } };
const hidden = () => new Set((S.d.view && S.d.view.hidden) || []);
const vvis = k => !hidden().has(k);   // what VIEWERS see
const vis = k => true;                // the owner's own dashboard always shows everything

function cardPrefs() {
  const v = (S.d.view && S.d.view.card) || {};
  return {
    format: v.format || "portrait", theme: v.theme || "midnight",
    hidden: v.hidden || C.REPORT_DEFAULT_HIDDEN.slice(), trade_hidden: v.trade_hidden || C.TRADE_DEFAULT_HIDDEN.slice(),
  };
}
let saveTimer = null;
function saveView(msgEl) {
  if (!S.owner) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      const r = await api(`/api/view/${S.d.token}/${S.d.id}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Edit-Key": S.key }, body: JSON.stringify(S.d.view) });
      S.d.view = r.view; if (msgEl) msgEl.textContent = "Saved ✓";
    } catch (e) { toast(e.message === "Failed to fetch" ? "Could not save — server offline" : e.message); }
  }, 400);
}

function openDashboard(d) {
  S.d = d; S.d.brand = "Agcm.trade";
  S.d.view ||= { hidden: [], card: {} }; S.d.view.card ||= {};
  S.key = keys()[d.id] || d.edit_key || ""; S.owner = !!d.owner && !!S.key;
  $("plain").hidden = true; $("shell").hidden = false;
  document.title = `Agcm.trade — ${d.period} ${d.stats.net}`;
  const link = shareLink(d.token, d.id);
  $("ttl").textContent = d.period;
  $("tsub").innerHTML = `${esc(d.stats.trades)} trades · <span class="${(d.stats.net_value || 0) < 0 ? "neg" : "pos"}" style="font-weight:700">${esc(d.stats.net)}</span> · generated ${esc(d.generated || "")}`;
  $("accbox").innerHTML = `<span class="badge ${esc(d.mode)}" style="justify-self:start">${esc(d.mode)} ACCOUNT</span>
    <b>A/C ${esc(d.account)}</b>${d.server ? `<span>${esc(d.server)}</span>` : ""}<span>${esc(d.currency || "")}${d.leverage ? " · 1:" + d.leverage : ""}</span>`;
  $("copyBtn").onclick = () => copy(link);
  $("waBtn").href = `https://wa.me/?text=${encodeURIComponent(`Agcm.trade report (${d.mode}) ${d.period}: ${d.stats.net}\n${link}`)}`;
  $("shareBtn").onclick = () => shareCanvas(drawReportCard(document.createElement("canvas")), `Agcm.trade report (${d.mode}) ${d.period}: ${d.stats.net}`, link);
  $("allBtn").href = pageLink(d.token);
  $("custBtn").hidden = !S.owner; $("custBtn").onclick = openDrawer;
  const ob = $("ownerBar"); ob.hidden = !S.owner;
  if (S.owner) {
    const n = hidden().size;
    ob.innerHTML = `<span>🔒 This dashboard is only for you. People who open your shared link see a <b>view-only page</b>: account type, ${vvis("performance") ? "summary" : ""}${vvis("performance") && vvis("journal") ? " and " : ""}${vvis("journal") ? "trade history" : ""}${!vvis("performance") && !vvis("journal") ? "account type only" : ""} — no dashboard, no share card, no editing.</span>
      <span style="display:flex;gap:8px"><a class="btn sm" href="${shareLink(d.token, d.id)}" target="_blank" rel="noopener">Preview viewer page</a><button class="btn sm" onclick="openDrawer()">What viewers see</button></span>`;
  }
  const h = (location.hash || "#overview").slice(1);
  go(TABS().some(t => t[0] === h) ? h : "overview", true);
}
const TABS = () => [
  ["overview", "◧", "Overview"], ["studio", "▣", "Share card"],
  ...(vis("mistakes") ? [["mistakes", "⚑", "Mistakes & insights", ((S.d.analysis || {}).findings || []).filter(f => f.level === "critical").length]] : []),
  ...(vis("journal") ? [["journal", "☰", "Trade journal", ((S.d.analysis || {}).journal || []).length]] : []),
  ...(vis("news") ? [["news", "◷", "News"]] : []),
];
function go(tab, replace) {
  S.tab = tab;
  if (!replace) history.replaceState(null, "", location.pathname + location.search + "#" + tab);
  $("nav").innerHTML = TABS().map(([k, ic, l, n]) => `<button class="nbtn ${k === tab ? "on" : ""}" onclick="go('${k}')"><span class="ni">${ic}</span>${l}${n ? `<span class="cnt ${k === "mistakes" ? "bad" : ""}">${n}</span>` : ""}</button>`).join("");
  const v = $("view");
  ({ overview: vOverview, studio: vStudio, mistakes: vMistakes, journal: vJournal, news: vNews }[tab] || vOverview)(v);
  window.scrollTo({ top: 0 });
}
const hideBtn = k => "";
function hideSection(k) {
  const h = hidden(); h.add(k); S.d.view.hidden = [...h]; saveView(); toast("Hidden — viewers will not see it");
  openDashboard(S.d);
}

/* ---------- overview ---------- */
function ringHtml(score) {
  const c = score >= 75 ? "var(--green)" : score >= 50 ? "var(--amber)" : "var(--red)";
  return `<div class="ring" style="--p:${score};--c:${c}" data-v="${score}"></div>`;
}
function curveSvg(pts, h = 240) {
  const vals = [0, ...pts.map(p => p[1])]; if (vals.length < 2) return `<div class="empty">No closed trades</div>`;
  const W = 800, top = 10, bot = h - 10; let lo = Math.min(...vals), hi = Math.max(...vals); if (hi === lo) { hi++; lo--; }
  const x = i => 10 + i * (W - 20) / (vals.length - 1), y = v => bot - (v - lo) / (hi - lo) * (bot - top);
  const line = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const up = vals[vals.length - 1] >= 0, col = up ? "#22c55e" : "#ef4444";
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none">
    <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".35"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <line x1="10" x2="${W - 10}" y1="${y(0)}" y2="${y(0)}" stroke="#2a3347" stroke-dasharray="4 5"/>
    <path d="${line} L${x(vals.length - 1)},${y(0)} L${x(0)},${y(0)} Z" fill="url(#cg)"/>
    <path d="${line}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
  </svg><div class="chartlbl"><span>Trade 1</span><span>${S.d.currency || ""} ${Math.round(vals[vals.length - 1]).toLocaleString()}</span><span>Trade ${vals.length - 1}</span></div>`;
}
function tradeRow(t, compact) {
  return `<tr><td>${esc(t.close_time)}</td><td><b>${esc(t.symbol)}</b></td><td><span class="side-tag ${t.side}">${t.side}</span></td><td class="r">${Number(t.lots).toFixed(2)}</td>
    ${compact ? "" : `<td>${esc(t.open_time)}</td><td class="r">${t.open_price ?? "-"}</td><td class="r">${t.close_price}</td><td class="r">${t.sl ?? '<span class="neg">none</span>'}</td><td class="r">${t.tp ?? "-"}</td><td>${esc(t.hold)}</td><td>${esc(t.close_reason)}</td>`}
    <td class="r ${t.net < 0 ? "neg" : "pos"}"><b>${esc(t.net_txt)}</b></td>
    ${compact ? "" : `<td>${(t.flags || []).map(x => `<span class="chip ${x === "News" ? "News" : ""}">${esc(x)}</span>`).join("")}${t.news ? `<span class="muted" style="font-size:12px">${esc(t.news)}</span>` : ""}</td>`}
    <td class="r"><button class="iconbtn" title="Make a share card for this trade" onclick="tradeCard(${t.position})">⇪</button></td></tr>`;
}
function vOverview(v) {
  const a = S.d.analysis || {}, m = a.metrics || {}, st = S.d.stats;
  const neg = (st.net_value || 0) < 0;
  let html = "";
  if (vis("performance") && m.trades) {
    html += `<div class="row r4">
      <div class="card kpi hero"><div class="glow" style="background:${neg ? "var(--red)" : "var(--green)"}"></div><div class="l">Net profit / loss</div>
        <div class="v ${neg ? "neg" : "pos"}">${esc(m.net)}</div><div class="s">${m.trades} trades · ${m.lots} lots</div></div>
      <div class="card kpi"><div class="l">Win rate</div><div class="v goldt">${m.win_rate}%</div><div class="s">${m.wins} won · ${m.losses} lost</div></div>
      <div class="card kpi"><div class="l">Profit factor</div><div class="v">${esc(m.profit_factor)}</div><div class="s">R:R ${esc(m.risk_reward)}</div></div>
      <div class="card kpi"><div class="l">Max drawdown</div><div class="v neg">${esc(m.max_drawdown)}</div><div class="s">${m.max_drawdown_pct}% of peak</div></div>
    </div>`;
  } else if (!m.trades) html += `<div class="card empty">No closed trades in this period.</div>`;

  const left = vis("curve") && (a.curve || []).length ? `<div class="card"><h3>Equity curve <span class="muted">closed trades · ${esc(S.d.currency)}</span>${hideBtn("curve")}</h3>${curveSvg(a.curve)}</div>` : "";
  let right = "";
  if (vis("score") && a.score != null) {
    const crit = (a.findings || []).filter(f => f.level === "critical").length, warn = (a.findings || []).filter(f => f.level === "warning").length;
    right += `<div class="card"><h3>Discipline score ${hideBtn("score")}</h3><div class="ringwrap">${ringHtml(a.score)}
      <div class="small muted">${a.score >= 75 ? "Good discipline." : a.score >= 50 ? "Some habits need work." : "Risky habits found."}
      ${vis("mistakes") ? `<br><span class="neg">${crit} critical</span> · <span style="color:var(--amber)">${warn} warnings</span>` : ""}</div></div></div>`;
  }
  if (vis("mistakes") && (a.findings || []).length) {
    const top = a.findings.filter(f => f.level !== "good").slice(0, 3);
    right += `<div class="card" style="margin-top:${right ? 16 : 0}px"><h3>Top issues <a class="muted small" href="javascript:go('mistakes')">See all →</a></h3>
      ${top.map(f => `<div class="f ${f.level}" style="margin-bottom:8px"><div class="ic">${ICON[f.level]}</div><div><b>${esc(f.title)}</b></div></div>`).join("") || '<div class="muted small">No problems found 🎉</div>'}</div>`;
  }
  if (left || right) html += `<div class="row ${left && right ? "r21" : ""}">${left}${right ? `<div>${right}</div>` : ""}</div>`;

  if (vis("breakdown") && (a.by_hour || []).length) {
    const mx = Math.max(1, ...a.by_hour.map(h => Math.abs(h.net)));
    const bars = a.by_hour.map(h => `<div class="bar"><span class="muted">${String(h.key).padStart(2, "0")}:00</span>
      <div class="t"><span class="mid"></span><i style="left:${h.net < 0 ? 50 - Math.abs(h.net) / mx * 50 : 50}%;width:${Math.abs(h.net) / mx * 50}%;background:${h.net < 0 ? "var(--red)" : "var(--green)"}"></i></div>
      <span class="${h.net < 0 ? "neg" : "pos"}" style="text-align:right">${esc(h.net_txt)} <span class="muted">(${h.trades})</span></span></div>`).join("");
    const sym = (a.by_symbol || []).slice().reverse().map(s => `<tr><td><b>${esc(s.key)}</b></td><td class="r">${s.trades}</td><td class="r">${s.win_rate}%</td><td class="r ${s.net < 0 ? "neg" : "pos"}">${esc(s.net_txt)}</td></tr>`).join("");
    const side = (a.by_side || []).map(s => `<tr><td><span class="side-tag ${s.key}">${s.key}</span></td><td class="r">${s.trades}</td><td class="r">${s.win_rate}%</td><td class="r ${s.net < 0 ? "neg" : "pos"}">${esc(s.net_txt)}</td></tr>`).join("");
    html += `<div class="row r2"><div class="card"><h3>By hour <span class="muted">open time (server)</span>${hideBtn("breakdown")}</h3><div class="bars">${bars}</div></div>
      <div class="card"><h3>By symbol & direction</h3><table class="tbl"><thead><tr><th>Symbol</th><th class="r">Trades</th><th class="r">Win rate</th><th class="r">Net</th></tr></thead><tbody>${sym}${side}</tbody></table></div></div>`;
  }
  if (vis("performance") && m.trades) {
    const mm = [["Expectancy / trade", m.expectancy], ["Avg win", m.avg_win, "pos"], ["Avg loss", m.avg_loss, "neg"], ["Gross profit", m.gross_profit, "pos"], ["Gross loss", m.gross_loss, "neg"],
      ["Best trade", m.best, "pos"], ["Worst trade", m.worst, "neg"], ["Max wins in a row", m.max_consec_wins], ["Max losses in a row", m.max_consec_losses],
      ["Avg hold (win)", m.avg_hold_win], ["Avg hold (loss)", m.avg_hold_loss]];
    html += `<div class="card" style="margin-bottom:16px"><h3>All metrics ${hideBtn("performance")}</h3><div class="mini">${mm.map(([l, val, c]) => `<div class="m"><div class="l">${l}</div><div class="v ${c || ""}">${esc(val)}</div></div>`).join("")}</div></div>`;
  }
  if (vis("journal") && (a.journal || []).length) {
    const rec = a.journal.slice().sort((x, y) => (y.close_ts || 0) - (x.close_ts || 0)).slice(0, 6);
    html += `<div class="card"><h3>Recent trades <a class="muted small" href="javascript:go('journal')">Full journal →</a></h3>
      <div style="overflow:auto"><table class="tbl"><thead><tr><th>Closed</th><th>Symbol</th><th>Type</th><th class="r">Lots</th><th class="r">Net P/L</th><th></th></tr></thead>
      <tbody>${rec.map(t => tradeRow(t, true)).join("")}</tbody></table></div></div>`;
  }
  v.innerHTML = html || `<div class="card empty">All sections are hidden.</div>`;
}

/* ---------- studio ---------- */
function drawReportCard(cv) { const p = cardPrefs(); C.renderReport(cv, S.d, { format: p.format, theme: p.theme, hidden: p.hidden }); return cv; }
function drawTradeCard(cv, t) { const p = cardPrefs(); C.renderTrade(cv, S.d, t, { format: p.format, theme: p.theme, hidden: p.trade_hidden }); return cv; }
function tradeCard(pos) { S.studio = { mode: "trade", trade: pos }; go("studio"); }
async function shareCanvas(cv, text, link) {
  await document.fonts.ready;
  cv.toBlob(async b => {
    const file = new File([b], "agcm-card.png", { type: "image/png" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: text + "\n" + link }); return; }
      if (navigator.share) { await navigator.share({ title: "Agcm.trade", text, url: link }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    copy(link);
  }, "image/png");
}
function downloadCanvas(cv, name) { cv.toBlob(b => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }, "image/png"); }

function vStudio(v) {
  const a = S.d.analysis || {}, journal = (a.journal || []).slice().sort((x, y) => (y.close_ts || 0) - (x.close_ts || 0));
  if (S.studio.mode === "trade" && !journal.length) S.studio.mode = "report";
  if (S.studio.mode === "trade" && !journal.some(t => t.position === S.studio.trade)) S.studio.trade = journal[0]?.position;
  const p = cardPrefs(), isT = S.studio.mode === "trade", fields = isT ? C.TRADE_FIELDS : C.REPORT_FIELDS, hid = new Set(isT ? p.trade_hidden : p.hidden);
  const ro = !S.owner;
  v.innerHTML = `<div class="studio">
    <div class="preview"><canvas id="cv"></canvas></div>
    <div class="ctrl">
      <div class="tabs"><button class="${!isT ? "on" : ""}" onclick="S.studio.mode='report';go('studio')">Report card</button>
        <button class="${isT ? "on" : ""}" ${journal.length ? "" : "disabled title='Trade journal is hidden'"} onclick="S.studio.mode='trade';go('studio')">Trade card</button></div>
      ${isT ? `<div class="card"><h3>Trade</h3><select id="tsel">${journal.map(t => `<option value="${t.position}" ${t.position === S.studio.trade ? "selected" : ""}>${esc(t.close_time)} · ${esc(t.symbol)} ${t.side} ${Number(t.lots).toFixed(2)} · ${esc(t.net_txt)}</option>`).join("")}</select></div>` : ""}
      <div class="card"><h3>Format</h3><div class="opts">${[["portrait", "Portrait 4:5"], ["square", "Square 1:1"], ["story", "Story 9:16"]].map(([k, l]) => `<button class="chipbtn ${p.format === k ? "on" : ""}" onclick="setPref('format','${k}')">${l}</button>`).join("")}</div>
        <h3 style="margin-top:16px">Theme</h3><div class="opts">${[["midnight", "Midnight"], ["gold", "Gold"], ["emerald", "Emerald"], ["light", "Light"]].map(([k, l]) => `<button class="chipbtn ${p.theme === k ? "on" : ""}" onclick="setPref('theme','${k}')">${l}</button>`).join("")}</div></div>
      <div class="card"><h3>Show / hide on card ${ro ? '<span class="muted">set by report owner</span>' : '<span class="muted">tap to toggle</span>'}</h3>
        <div class="toggles">${fields.map(([k, l]) => `<div class="tg ${hid.has(k) ? "off" : "on"}" ${ro ? "" : `onclick="toggleField('${k}')"`}><span>${l}</span><span class="sw"></span></div>`).join("")}</div></div>
      <div class="card" style="display:grid;gap:8px">
        <button class="btn gold" id="shareCv" style="justify-content:center">Share image</button>
        <button class="btn" id="dlCv" style="justify-content:center">Download PNG</button>
        <button class="btn ghost" onclick="copy(shareLink(S.d.token,S.d.id))" style="justify-content:center">Copy view-only link</button>
        ${S.owner ? '<div class="muted small" id="smsg">Card design is saved with this report.</div>' : ""}
      </div>
    </div></div>`;
  const cv = $("cv");
  const draw = () => {
    if (isT) drawTradeCard(cv, journal.find(t => t.position === S.studio.trade)); else drawReportCard(cv);
  };
  document.fonts.ready.then(draw); draw();
  if (isT) $("tsel").onchange = e => { S.studio.trade = Number(e.target.value); draw(); };
  const name = isT ? `agcm-trade-${S.studio.trade}.png` : `agcm-report-${S.d.id}.png`;
  const t = isT ? journal.find(x => x.position === S.studio.trade) : null;
  const text = isT ? `${t.symbol} ${t.side} ${Number(t.lots).toFixed(2)} lots: ${t.net_txt} — Agcm.trade` : `Agcm.trade report (${S.d.mode}) ${S.d.period}: ${S.d.stats.net}`;
  $("dlCv").onclick = () => downloadCanvas(cv, name);
  $("shareCv").onclick = () => shareCanvas(cv, text, shareLink(S.d.token, S.d.id));
}
function setPref(k, val) { S.d.view.card = { ...cardPrefs(), [k]: val }; saveView($("smsg")); go("studio"); }
function toggleField(k) {
  const p = cardPrefs(), key = S.studio.mode === "trade" ? "trade_hidden" : "hidden", h = new Set(p[key]);
  h.has(k) ? h.delete(k) : h.add(k); S.d.view.card = { ...p, [key]: [...h] }; saveView($("smsg")); go("studio");
}

/* ---------- mistakes ---------- */
const ICON = { critical: "⛔", warning: "⚠️", info: "ℹ️", good: "✅" };
let mFilter = "all";
function vMistakes(v) {
  const a = S.d.analysis || {}, f = a.findings || [];
  const cnt = l => f.filter(x => x.level === l).length;
  const list = f.filter(x => mFilter === "all" || x.level === mFilter);
  v.innerHTML = `<div class="row ${vis("score") && a.score != null ? "r21" : ""}">
    <div class="card"><h3>Mistakes & insights <span class="muted">auto-analysis of your trades</span>${hideBtn("mistakes")}</h3>
      <div class="chips">${[["all", "All", f.length], ["critical", "Critical", cnt("critical")], ["warning", "Warnings", cnt("warning")], ["info", "Info", cnt("info")], ["good", "Good", cnt("good")]]
        .map(([k, l, n]) => `<button class="chipbtn ${mFilter === k ? "on" : ""}" onclick="mFilter='${k}';go('mistakes')">${l} · ${n}</button>`).join("")}</div>
      ${list.map(x => `<div class="f ${x.level}"><div class="ic">${ICON[x.level] || "•"}</div><div><b>${esc(x.title)}</b><p>${esc(x.detail)}</p></div></div>`).join("") || '<div class="empty">Nothing here.</div>'}</div>
    ${vis("score") && a.score != null ? `<div><div class="card"><h3>Discipline score ${hideBtn("score")}</h3><div class="ringwrap">${ringHtml(a.score)}<div class="small muted">Starts at 100. Points are removed for each risky habit found in your trades.</div></div></div></div>` : ""}
  </div>`;
}

/* ---------- journal ---------- */
const J = { q: "", f: "all", s: "all" };
function vJournal(v) {
  const a = S.d.analysis || {}, all = (a.journal || []).slice().sort((x, y) => (y.close_ts || 0) - (x.close_ts || 0));
  const syms = [...new Set(all.map(t => t.symbol))].sort();
  v.innerHTML = `<div class="card"><h3>Trade journal <span class="muted" id="jcount"></span>${hideBtn("journal")}</h3>
    <div class="toolbar"><input id="jq" placeholder="Search symbol, position, reason…" value="${esc(J.q)}">
      <select id="jf">${[["all", "All trades"], ["win", "Winners"], ["loss", "Losers"], ["flag", "With mistakes"], ["nosl", "No stop loss"], ["news", "During news"]].map(([k, l]) => `<option value="${k}" ${J.f === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      <select id="js"><option value="all">All symbols</option>${syms.map(s => `<option ${J.s === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
      <button class="btn" onclick="download(fileUrl(S.d.token,S.d.id,'trades.csv'),'agcm-journal-'+S.d.id+'.csv')">⇩ CSV</button></div>
    <div class="scroll"><table class="tbl"><thead><tr><th>Closed</th><th>Symbol</th><th>Type</th><th class="r">Lots</th><th>Opened</th><th class="r">Open</th><th class="r">Close</th><th class="r">SL</th><th class="r">TP</th><th>Held</th><th>Closed by</th><th class="r">Net P/L</th><th>Notes</th><th class="r">Card</th></tr></thead>
    <tbody id="jbody"></tbody></table></div></div>`;
  const draw = () => {
    const qq = J.q.toLowerCase();
    const rows = all.filter(t => (J.s === "all" || t.symbol === J.s)
      && (J.f === "all" || (J.f === "win" && t.net > 0) || (J.f === "loss" && t.net < 0) || (J.f === "flag" && (t.flags || []).length)
          || (J.f === "nosl" && t.sl == null) || (J.f === "news" && t.news))
      && (!qq || [t.symbol, t.position, t.close_reason, t.side, (t.flags || []).join(" ")].join(" ").toLowerCase().includes(qq)));
    $("jbody").innerHTML = rows.map(t => tradeRow(t, false)).join("") || `<tr><td colspan="14" class="empty">No trades match.</td></tr>`;
    const net = rows.reduce((s, t) => s + t.net, 0);
    $("jcount").innerHTML = `${rows.length} trades · <span class="${net < 0 ? "neg" : "pos"}">${C.money(net, S.d.currency)}</span>`;
  };
  $("jq").oninput = e => { J.q = e.target.value; draw(); };
  $("jf").onchange = e => { J.f = e.target.value; draw(); };
  $("js").onchange = e => { J.s = e.target.value; draw(); };
  draw();
}
async function download(url, name) {
  try { const b = await blob(url); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  catch { toast("Download failed — server offline"); }
}

/* ---------- news ---------- */
function vNews(v) {
  const a = S.d.analysis || {};
  if (!a.news_available && !(a.news || []).length) { v.innerHTML = `<div class="card empty">News data is not available on the report server yet.</div>`; return; }
  const rows = (a.news || []).slice().reverse().map(n => `<tr><td>${esc(n.when)}</td><td><b>${esc(n.currency)}</b></td><td>${esc(n.event)}</td>
    <td class="r">${esc(n.actual || "-")}</td><td class="r">${esc(n.forecast || "-")}</td><td class="r">${esc(n.previous || "-")}</td>
    <td>${n.traded ? '<span class="chip">You traded</span>' : ""}</td></tr>`).join("");
  v.innerHTML = `<div class="card"><h3>High-impact news <span class="muted">${(a.news || []).length} events for your symbols</span>${hideBtn("news")}</h3>
    ${rows ? `<div class="scroll"><table class="tbl"><thead><tr><th>Time (server)</th><th>CCY</th><th>Event</th><th class="r">Actual</th><th class="r">Forecast</th><th class="r">Previous</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
      : '<div class="empty">No high-impact news for your symbols in this period.</div>'}</div>`;
}

/* ---------- customize drawer ---------- */
function openDrawer() {
  if (!S.owner) return;
  const h = hidden();
  $("dlist").innerHTML = `<div class="toggles">${SECTIONS.map(([k, l, d]) => `<div class="tg ${h.has(k) ? "off" : "on"}" data-k="${k}"><span><b style="font-weight:600">${l}</b><br><span class="muted small">${d}</span></span><span class="sw"></span></div>`).join("")}</div>`;
  $("dlist").querySelectorAll(".tg").forEach(el => el.onclick = () => { el.classList.toggle("on"); el.classList.toggle("off"); $("dmsg").textContent = ""; });
  $("drawer").hidden = false; $("dmsg").textContent = "";
  $("dclose").onclick = () => { $("drawer").hidden = true; };
  $("drawer").onclick = e => { if (e.target.id === "drawer") $("drawer").hidden = true; };
  $("dsave").onclick = async () => {
    S.d.view.hidden = [...$("dlist").querySelectorAll(".tg.off")].map(el => el.dataset.k);
    $("dmsg").textContent = "Saving…";
    try {
      const r = await api(`/api/view/${S.d.token}/${S.d.id}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Edit-Key": S.key }, body: JSON.stringify(S.d.view) });
      S.d.view = r.view; $("drawer").hidden = true; toast("Saved"); openDashboard(S.d);
    } catch (e) { $("dmsg").textContent = e.message === "Failed to fetch" ? "Server offline" : e.message; }
  };
}

/* =========================================================== REPORT / GALLERY loaders */
async function openReport() {
  $("plain").hidden = false; app.className = "center"; app.textContent = "Loading report…";
  const k = VIEW ? "" : keys()[RID];
  try {
    const d = await api(`/api/report/${TOKEN}/${RID}`, k ? { headers: { "X-Edit-Key": k } } : {});
    d.owner && k ? openDashboard(d) : showViewer(d);
  } catch (e) { app.innerHTML = e.message === "Failed to fetch" ? "The Agcm.trade report server is offline right now, so this report cannot be shown. Please try again later." : esc(e.message); }
}

/* ---------- view-only page (what people get from a shared link) ---------- */
function showViewer(d) {
  $("shell").hidden = true; $("plain").hidden = false;
  setBadge(d.mode, d.account, d.server);
  document.title = `Agcm.trade — ${d.mode} account · ${d.period}`;
  const a = d.analysis || {}, m = a.metrics || {}, link = shareLink(d.token, d.id);
  const text = `Agcm.trade — ${d.mode} account trade history (${d.period})`;
  const rows = (a.journal || []).slice().sort((x, y) => (y.close_ts || 0) - (x.close_ts || 0));
  const kpi = (l, v, c = "") => `<div class="card kpi"><div class="l">${l}</div><div class="v ${c}">${esc(v)}</div></div>`;
  const net = rows.reduce((s, t) => s + t.net, 0);
  app.className = "";
  app.innerHTML = `
    <div class="card vtop">
      <div><div class="ttl">${esc(d.period)}</div>
        <div class="muted small">Executed trade history · data read directly from MetaTrader 5 · generated ${esc(d.generated || "")}</div></div>
      <div class="tact"><button class="btn" onclick="copy('${esc(link)}')">Copy link</button>
        <a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text + "\n" + link)}">WhatsApp</a></div>
    </div>
    ${m.trades ? `<div class="row r4" style="margin-top:16px">
      ${kpi("Net P/L", m.net, (m.net_value || 0) < 0 ? "neg" : "pos")}${kpi("Trades", m.trades)}
      ${kpi("Win rate", m.win_rate + "%", "goldt")}${kpi("Won / Lost", `${m.wins} / ${m.losses}`)}</div>` : ""}
    ${rows.length ? `<div class="card" style="margin-top:${m.trades ? 0 : 16}px"><h3>Trade history <span class="muted">${rows.length} executed trades · <span class="${net < 0 ? "neg" : "pos"}">${C.money(net, d.currency)}</span></span></h3>
      <div class="scroll"><table class="tbl"><thead><tr><th>Closed</th><th>Symbol</th><th>Type</th><th class="r">Lots</th><th>Opened</th><th class="r">Open price</th><th class="r">Close price</th>
        <th class="r">SL</th><th class="r">TP</th><th>Held</th><th>Closed by</th><th class="r">Net P/L</th></tr></thead><tbody>
      ${rows.map(t => `<tr><td>${esc(t.close_time)}</td><td><b>${esc(t.symbol)}</b></td><td><span class="side-tag ${t.side}">${t.side}</span></td><td class="r">${Number(t.lots).toFixed(2)}</td>
        <td>${esc(t.open_time)}</td><td class="r">${t.open_price ?? "-"}</td><td class="r">${t.close_price}</td><td class="r">${t.sl ?? "-"}</td><td class="r">${t.tp ?? "-"}</td>
        <td>${esc(t.hold)}</td><td>${esc(t.close_reason)}</td><td class="r ${t.net < 0 ? "neg" : "pos"}"><b>${esc(t.net_txt)}</b></td></tr>`).join("")}
      </tbody></table></div></div>` : (m.trades ? "" : `<div class="card empty" style="margin-top:16px">No trades to show.</div>`)}
  `;
}
async function showGallery() {
  $("plain").hidden = false; app.className = "center"; app.textContent = "Loading reports…";
  let list;
  try { list = (await api(`/api/list/${TOKEN}`)).reports; }
  catch (e) { app.innerHTML = e.message === "Failed to fetch" ? "The Agcm.trade report server is offline right now. Please try again later." : esc(e.message); return; }
  if (!list.length) { app.textContent = "No reports have been created for this account yet."; return; }
  setBadge(list[0].mode, list[0].account, list[0].server);
  app.className = "grid";
  app.innerHTML = list.map(r => {
    const neg = (r.stats.net_value || 0) < 0, link = pageLink(TOKEN, r.id);
    return `<div class="gcard"><div class="gmeta" style="padding-top:16px"><b>${esc(r.period)}</b><b class="${neg ? "neg" : "pos"}">${esc(r.stats.net)}</b></div>
      <div class="gsmall">${esc(r.stats.trades)} trades · Win rate ${esc(r.stats.win_rate)} · ${esc(r.generated || "")}</div>
      <div class="gact"><a class="btn gold sm" href="${link}">Open</a><button class="btn sm" onclick="copy('${shareLink(TOKEN, r.id)}')">Copy link</button></div></div>`;
  }).join("");
}

Object.assign(window, { shareLink, copy, zoom, go, showForm, tradeCard, setPref, toggleField, hideSection, openDrawer, download, fileUrl, pageLink, S });
window.addEventListener("popstate", () => location.reload());
if (TOKEN && RID) openReport(); else if (TOKEN) showGallery(); else showForm();
