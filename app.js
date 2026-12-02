/* Agcm.trade website — talks only to the Agcm.trade report server (via ngrok). */
const CFG = window.AGCM_CONFIG || {};
const q = new URLSearchParams(location.search);
const clean = (s, re) => (s || "").replace(re, "");
const API_URL = (CFG.API_URL || "").trim().replace(/\/+$/, "");
const TOKEN = clean(q.get("u"), /[^a-f0-9]/gi).toLowerCase();
const RID = clean(q.get("r"), /[^0-9A-F_-]/gi).toUpperCase();
const H = { "ngrok-skip-browser-warning": "1" };
const app = document.getElementById("app");
const $ = id => document.getElementById(id);

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pageLink = (tok, rid) => `${location.origin}${location.pathname}?u=${tok}${rid ? "&r=" + rid : ""}`;
const fileUrl = (tok, rid, f) => `${API_URL}/files/${tok}/${rid}/${f}`;

function toast(t){const e=$("toast");e.textContent=t;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),1700)}
async function copy(t){try{await navigator.clipboard.writeText(t);toast("Link copied")}catch{prompt("Copy this link:",t)}}
function zoom(src){$("lbimg").src=src;$("lb").style.display="flex"}

async function api(path, opts = {}) {
  const r = await fetch(API_URL + path, { ...opts, headers: { ...H, ...(opts.headers || {}) } });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok || !j.ok) throw new Error(j.error || `Server error ${r.status}`);
  return j;
}
const blobCache = {};
async function blob(url) {
  if (!blobCache[url]) blobCache[url] = fetch(url, { headers: H }).then(r => { if (!r.ok) throw 0; return r.blob(); });
  return blobCache[url];
}
async function fillImages(root) {
  for (const el of root.querySelectorAll("[data-src]")) {
    try {
      const b = await blob(el.dataset.src);
      const img = document.createElement("img");
      img.src = URL.createObjectURL(b); img.alt = "Report card"; img.onclick = () => zoom(img.src);
      el.replaceWith(img);
    } catch { el.textContent = "Image unavailable (server offline)"; }
  }
}
async function download(url, name) {
  try { const b = await blob(url); const a = document.createElement("a");
        a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  } catch { toast("Download failed — server offline"); }
}
async function shareReport(link, text, imgUrl) {
  try {
    if (imgUrl && navigator.canShare) {
      const b = await blob(imgUrl);
      const file = new File([b], "agcm-report.png", { type: "image/png" });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: text + "\n" + link }); return; }
    }
    if (navigator.share) { await navigator.share({ title: "Agcm.trade report", text, url: link }); return; }
  } catch (e) { if (e && e.name === "AbortError") return; }
  copy(link);
}
Object.assign(window, { copy, zoom, download, shareReport });

function setAccount(mode, acc, server){
  $("badge").innerHTML = mode ? `<span class="badge ${esc(mode)}">${esc(mode)} ACCOUNT</span>` : "";
  $("acc").textContent = [acc && ("A/C " + acc), server].filter(Boolean).join("  ·  ");
}

/* =================== 1) FORM =================== */
function showForm(){
  setAccount();
  history.replaceState(null, "", location.pathname);
  app.className = "formwrap";
  app.innerHTML = $("formTpl").innerHTML;
  let period = "today";
  document.querySelectorAll("#seg button").forEach(b => b.onclick = () => {
    document.querySelectorAll("#seg button").forEach(x => x.classList.remove("on"));
    b.classList.add("on"); period = b.dataset.p;
    $("dates").classList.toggle("on", period === "custom");
  });
  $("eye").onclick = () => { const p = $("pw"); p.type = p.type === "password" ? "text" : "password"; $("eye").textContent = p.type === "password" ? "Show" : "Hide"; };
  const today = new Date().toISOString().slice(0, 10);
  $("to").value = today; $("from").value = today.slice(0, 8) + "01";
  try { const s = JSON.parse(localStorage.getItem("agcm_last") || "{}"); if (s.login) $("login").value = s.login; if (s.server) $("srv").value = s.server; } catch {}
  const showErr = m => { $("err").textContent = m; $("err").style.display = "block"; };
  ping();
  $("f").onsubmit = async e => {
    e.preventDefault();
    $("err").style.display = "none";
    const body = { login: $("login").value.trim(), password: $("pw").value, server: $("srv").value.trim(), period,
                   from: $("from").value, to: $("to").value };
    if (!/^\d{3,15}$/.test(body.login)) return showErr("Please enter a valid login number (digits only).");
    if (!API_URL) return showErr("The report server is not configured yet.");
    const go = $("go");
    go.disabled = true; go.innerHTML = `<span class="spin"></span> Reading history from MT5…`;
    try {
      const d = await api("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      try { localStorage.setItem("agcm_last", JSON.stringify({ login: body.login, server: body.server })); } catch {}
      history.pushState(null, "", pageLink(d.token, d.id));
      showReport(d);
    } catch (x) {
      showErr(x.message === "Failed to fetch" ? "The report server is offline right now. Please try again later." : x.message);
      go.disabled = false; go.textContent = "Generate report";
    }
  };
}
async function ping(){
  const dot = $("dot"), t = $("stxt");
  if (!API_URL) { dot.className = "dot off"; t.textContent = "Report server not configured"; return; }
  try { await api("/api/ping"); dot.className = "dot on"; t.textContent = "Report server online"; }
  catch { dot.className = "dot off"; t.textContent = "Report server offline"; }
}

/* =================== 2) REPORT =================== */
const ICON = { critical: "⛔", warning: "⚠️", info: "ℹ️", good: "✅" };
function scoreColor(s){ return s >= 75 ? "var(--green)" : s >= 50 ? "var(--amber)" : "var(--red)"; }

function showReport(d){
  setAccount(d.mode, d.account, d.server);
  const a = d.analysis || {};
  const m = a.metrics || {};
  const link = pageLink(d.token, d.id);
  const img1 = fileUrl(d.token, d.id, "card_1.png");
  const neg = (d.stats.net_value || 0) < 0;
  const text = `Agcm.trade report (${d.mode}) ${d.period}: ${d.stats.net}`;
  document.title = `Agcm.trade — ${d.period} ${d.stats.net}`;
  const pages = Array.from({ length: d.pages || 1 }, (_, i) => `<div class="ph" data-src="${fileUrl(d.token, d.id, `card_${i + 1}.png`)}">Loading card…</div>`).join("");

  const metric = (l, v, cls = "") => `<div class="m"><div class="l">${l}</div><div class="v ${cls}">${esc(v)}</div></div>`;
  const metricsHtml = m.trades ? [
    metric("Net P/L", m.net, m.net_value < 0 ? "neg" : "pos"), metric("Trades", m.trades), metric("Win rate", m.win_rate + "%"),
    metric("Profit factor", m.profit_factor), metric("Risk : Reward", m.risk_reward), metric("Expectancy / trade", m.expectancy),
    metric("Avg win", m.avg_win, "pos"), metric("Avg loss", m.avg_loss, "neg"), metric("Max drawdown", `${m.max_drawdown} (${m.max_drawdown_pct}%)`, "neg"),
    metric("Best trade", m.best, "pos"), metric("Worst trade", m.worst, "neg"), metric("Lots traded", m.lots),
    metric("Max losses in a row", m.max_consec_losses), metric("Avg hold (win)", m.avg_hold_win), metric("Avg hold (loss)", m.avg_hold_loss),
  ].join("") : `<div class="muted">No closed trades in this period.</div>`;

  const findings = (a.findings || []).map(f => `<div class="f ${f.level}"><div class="ic">${ICON[f.level] || "•"}</div>
      <div><b>${esc(f.title)}</b><p>${esc(f.detail)}</p></div></div>`).join("");

  const maxAbs = Math.max(1, ...(a.by_hour || []).map(h => Math.abs(h.net)));
  const hours = (a.by_hour || []).map(h => `<div class="bar"><span class="muted">${String(h.key).padStart(2, "0")}:00</span>
      <div class="t"><i style="left:${h.net < 0 ? 50 - Math.abs(h.net) / maxAbs * 50 : 50}%;width:${Math.abs(h.net) / maxAbs * 50}%;background:${h.net < 0 ? "var(--red)" : "var(--green)"}"></i></div>
      <span class="${h.net < 0 ? "neg" : "pos"}" style="text-align:right">${esc(h.net_txt)} <span class="muted">(${h.trades})</span></span></div>`).join("");

  const symRows = (a.by_symbol || []).slice().reverse().map(s => `<tr><td>${esc(s.key)}</td><td class="r">${s.trades}</td><td class="r">${s.win_rate}%</td>
      <td class="r ${s.net < 0 ? "neg" : "pos"}">${esc(s.net_txt)}</td></tr>`).join("");

  const newsRows = (a.news || []).slice().reverse().map(n => `<tr><td>${esc(n.when)}</td><td>${esc(n.currency)}</td><td>${esc(n.event)}</td>
      <td class="r">${esc(n.actual || "-")}</td><td class="r">${esc(n.forecast || "-")}</td><td class="r">${esc(n.previous || "-")}</td>
      <td>${n.traded ? '<span class="chip">You traded</span>' : ""}</td></tr>`).join("");

  const jRows = (a.journal || []).slice().reverse().map(t => `<tr>
      <td>${esc(t.close_time)}</td><td>${esc(t.symbol)}</td><td class="${t.side === "BUY" ? "pos" : "neg"}">${t.side}</td>
      <td class="r">${t.lots.toFixed(2)}</td><td>${esc(t.open_time)}</td><td class="r">${t.open_price ?? "-"}</td><td class="r">${t.close_price}</td>
      <td class="r">${t.sl ?? '<span class="neg">none</span>'}</td><td class="r">${t.tp ?? "-"}</td><td>${esc(t.hold)}</td><td>${esc(t.close_reason)}</td>
      <td class="r ${t.net < 0 ? "neg" : "pos"}"><b>${esc(t.net_txt)}</b></td>
      <td>${(t.flags || []).map(x => `<span class="chip ${x === "News" ? "News" : ""}">${esc(x)}</span>`).join("")}${t.news ? `<span class="muted" style="font-size:12px">${esc(t.news)}</span>` : ""}</td></tr>`).join("");

  app.className = "";
  app.innerHTML = `
    <button class="back" onclick="showForm()">← New report</button>
    <div class="rtop">
      <div><div class="period" style="font-size:20px">${esc(d.period)}</div>
        <div class="muted" style="font-size:14px">${esc(d.stats.trades)} trades · Win rate ${esc(d.stats.win_rate)} · generated ${esc(d.generated || "")}</div></div>
      <div class="score">
        ${a.score != null ? `<div class="ring" style="border:5px solid ${scoreColor(a.score)};color:${scoreColor(a.score)}">${a.score}</div>
        <div class="muted" style="font-size:13px;line-height:1.3">Discipline<br>score</div>` : ""}
        <div class="net ${neg ? "neg" : "pos"}" style="font-size:30px;margin-left:10px">${esc(d.stats.net)}</div>
      </div>
    </div>
    <div class="linkbox" style="margin-bottom:10px"><input readonly value="${esc(link)}" onclick="this.select()"><button class="btn gold" onclick="copy('${esc(link)}')">Copy link</button></div>
    <div class="actions" style="padding:0;margin-bottom:22px">
      <button class="btn gold" onclick="shareReport('${esc(link)}', ${esc(JSON.stringify(text))}, '${esc(img1)}')">Share</button>
      <a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text + " " + link)}">WhatsApp</a>
      <a class="btn" target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}">Telegram</a>
      <button class="btn" onclick="download('${esc(img1)}','agcm-report-${esc(d.id)}.png')">Download card</button>
      <button class="btn" onclick="download('${esc(fileUrl(d.token, d.id, "trades.csv"))}','agcm-journal-${esc(d.id)}.csv')">Journal CSV</button>
      <a class="btn" href="${esc(pageLink(d.token))}">All reports</a>
    </div>

    <div class="rgrid">
      <div class="imgs">${pages}</div>
      <div>
        <h2>Performance</h2><div class="mgrid">${metricsHtml}</div>
        <h2>Mistakes & insights <span class="muted" style="font-size:13px;font-weight:500">auto-analysis</span></h2>
        ${findings || '<div class="muted">No analysis available.</div>'}
      </div>
    </div>

    ${(a.by_symbol || []).length ? `<div class="two">
      <div><h2>By symbol</h2><div class="scroll" style="max-height:320px"><table class="tbl"><thead><tr><th>Symbol</th><th class="r">Trades</th><th class="r">Win rate</th><th class="r">Net</th></tr></thead><tbody>${symRows}</tbody></table></div></div>
      <div><h2>By hour <span class="muted" style="font-size:13px;font-weight:500">open time, server</span></h2><div class="bars">${hours}</div></div>
    </div>` : ""}

    <h2>High-impact news ${a.news_available ? `<span class="muted" style="font-size:13px;font-weight:500">${(a.news || []).length} events for your symbols</span>` : ""}</h2>
    ${a.news_available ? ((a.news || []).length ? `<div class="scroll" style="max-height:360px"><table class="tbl"><thead><tr><th>Time (server)</th><th>CCY</th><th>Event</th><th class="r">Actual</th><th class="r">Forecast</th><th class="r">Previous</th><th></th></tr></thead><tbody>${newsRows}</tbody></table></div>`
      : '<div class="muted">No high-impact news for your symbols in this period.</div>')
      : '<div class="muted">News data is not available on the report server yet.</div>'}

    <h2>Full trade journal <span class="muted" style="font-size:13px;font-weight:500">${(a.journal || []).length} trades</span></h2>
    ${(a.journal || []).length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Close</th><th>Symbol</th><th>Type</th><th class="r">Lots</th><th>Open</th>
      <th class="r">Open price</th><th class="r">Close price</th><th class="r">SL</th><th class="r">TP</th><th>Held</th><th>Closed by</th><th class="r">Net P/L</th><th>Notes</th></tr></thead>
      <tbody>${jRows}</tbody></table></div>` : '<div class="muted">No trades.</div>'}
  `;
  fillImages(app);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function openReport(){
  app.className = "center"; app.textContent = "Loading report…";
  try { showReport(await api(`/api/report/${TOKEN}/${RID}`)); }
  catch (e) { app.innerHTML = e.message === "Failed to fetch"
      ? "The Agcm.trade report server is offline right now, so this report cannot be shown. Please try again later."
      : esc(e.message); }
}

/* =================== 3) ALL REPORTS OF AN ACCOUNT =================== */
async function showGallery(){
  app.className = "center"; app.textContent = "Loading reports…";
  let list;
  try { list = (await api(`/api/list/${TOKEN}`)).reports; }
  catch (e) { app.innerHTML = e.message === "Failed to fetch" ? "The Agcm.trade report server is offline right now. Please try again later." : esc(e.message); return; }
  if (!list.length) { app.textContent = "No reports have been created for this account yet."; return; }
  setAccount(list[0].mode, list[0].account, list[0].server);
  app.className = "grid";
  app.innerHTML = list.map(r => {
    const neg = (r.stats.net_value || 0) < 0, link = pageLink(TOKEN, r.id);
    return `<div class="card">
      <a href="${link}"><div class="ph" data-src="${fileUrl(TOKEN, r.id, "card_1.png")}">Loading…</div></a>
      <div class="meta"><div class="period">${esc(r.period)}</div><div class="net ${neg ? "neg" : "pos"}">${esc(r.stats.net)}</div></div>
      <div class="small">${esc(r.stats.trades)} trades · Win rate ${esc(r.stats.win_rate)}${r.score != null ? ` · Score ${r.score}` : ""}</div>
      <div class="actions"><a class="btn gold" href="${link}">Open</a><button class="btn" onclick="copy('${link}')">Copy link</button></div></div>`;
  }).join("");
  fillImages(app);
}

window.showForm = showForm;
window.addEventListener("popstate", () => location.reload());
if (TOKEN && RID) openReport(); else if (TOKEN) showGallery(); else showForm();
