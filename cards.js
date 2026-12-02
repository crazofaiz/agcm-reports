/* Agcm.trade — share cards drawn on <canvas> (report card + single-trade card). */
(function () {
  const W = 1080, PAD = 64;
  const SIZES = { portrait: 1350, square: 1080, story: 1920 };
  const THEMES = {
    midnight: { bg: "#0a0d14", bg2: "#0f1420", panel: "#131824", line: "#242b3c", txt: "#eceff4", muted: "#8b94a6", accent: "#d6af55", accent2: "#f0cf7a", green: "#22c55e", red: "#ef4444", amber: "#f59e0b", purple: "#a855f7" },
    gold:     { bg: "#110d05", bg2: "#1a1409", panel: "#1e180c", line: "#3a2f17", txt: "#fbf3df", muted: "#b9a77d", accent: "#e8c15f", accent2: "#ffe39a", green: "#4ade80", red: "#f87171", amber: "#fbbf24", purple: "#c084fc" },
    emerald:  { bg: "#04110c", bg2: "#071a12", panel: "#0b2119", line: "#16382a", txt: "#e8fff4", muted: "#8fb8a5", accent: "#34d399", accent2: "#6ee7b7", green: "#34d399", red: "#f87171", amber: "#fbbf24", purple: "#c084fc" },
    light:    { bg: "#f7f8fb", bg2: "#eef1f7", panel: "#ffffff", line: "#e2e6ee", txt: "#0f172a", muted: "#64748b", accent: "#b8860b", accent2: "#d4a017", green: "#16a34a", red: "#dc2626", amber: "#d97706", purple: "#9333ea" },
  };
  const REPORT_FIELDS = [
    ["account", "Account & server"], ["period", "Period"], ["net", "Net P/L"], ["balance", "Balance & equity"],
    ["curve", "P/L curve"], ["trades", "Trades"], ["winrate", "Win rate"], ["lots", "Lots traded"], ["wonlost", "Won / Lost"],
    ["best", "Best trade"], ["worst", "Worst trade"], ["pf", "Profit factor"], ["rr", "Risk : Reward"], ["dd", "Max drawdown"],
    ["recent", "Recent trades list"], ["footer", "Footer & report ID"],
  ];
  const REPORT_DEFAULT_HIDDEN = ["pf", "rr", "dd"];
  const TRADE_FIELDS = [
    ["account", "Account & server"], ["lots", "Lot size"], ["pl", "P/L amount"], ["pct", "% of balance"], ["prices", "Entry → Exit"],
    ["move", "Price move"], ["hold", "Hold time"], ["closedby", "Closed by"], ["sl", "Stop loss"], ["tp", "Take profit"],
    ["dates", "Open / close time"], ["footer", "Footer & report ID"],
  ];
  const TRADE_DEFAULT_HIDDEN = [];
  const CUR = { USD: "$", USC: "¢", EUR: "€", GBP: "£", JPY: "¥", INR: "₹" };

  const money = (v, cur, sign = true) => {
    const s = CUR[cur] ?? (cur + " ");
    const t = s + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return sign ? (v >= 0 ? "+" : "-") + t : (v < 0 ? "-" : "") + t;
  };
  const pad2 = n => String(n).padStart(2, "0");
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const tShort = ts => { if (!ts) return "-"; const d = new Date(ts * 1000); return `${pad2(d.getUTCDate())}-${pad2(d.getUTCMonth() + 1)} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`; };
  const tLong = ts => { if (!ts) return "-"; const d = new Date(ts * 1000); return `${pad2(d.getUTCDate())} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`; };

  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
  function txt(c, s, x, y, font, color, align = "left") { c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = "top"; c.fillText(s, x, y); }
  function fit(c, s, font, maxW, size, min = 30) { let z = size; c.font = font.replace("{}", z); while (c.measureText(s).width > maxW && z > min) { z -= 2; c.font = font.replace("{}", z); } return font.replace("{}", z); }
  const F = (w, s) => `${w} ${s}px Inter, "Segoe UI", Arial, sans-serif`;

  function base(c, H, T, brand, label, mode) {
    c.fillStyle = T.bg; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(W - 140, -160, 40, W - 140, -160, 760);
    g.addColorStop(0, hexA(T.accent, .22)); g.addColorStop(1, hexA(T.accent, 0));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const g2 = c.createLinearGradient(0, H * .55, 0, H); g2.addColorStop(0, hexA(T.bg2, 0)); g2.addColorStop(1, hexA(T.bg2, .9));
    c.fillStyle = g2; c.fillRect(0, 0, W, H);
    // brand
    const [a, b] = brand.includes(".") ? [brand.split(".")[0], "." + brand.split(".").slice(1).join(".")] : [brand, ""];
    txt(c, a, PAD, 50, F(900, 58), T.txt);
    c.font = F(900, 58); const aw = c.measureText(a).width;
    txt(c, b, PAD + aw, 50, F(900, 58), T.accent);
    txt(c, label, PAD + 2, 122, F(500, 26), T.muted);
    // badge
    const col = { REAL: T.green, DEMO: T.amber, CONTEST: T.purple }[mode] || T.muted;
    const lab = `${mode || ""} ACCOUNT`; c.font = F(700, 25); const bw = c.measureText(lab).width + 70;
    const bx = W - PAD - bw, by = 64;
    rr(c, bx, by, bw, 54, 27); c.fillStyle = hexA(col, .14); c.fill(); c.lineWidth = 2.5; c.strokeStyle = col; c.stroke();
    c.beginPath(); c.arc(bx + 28, by + 27, 7.5, 0, Math.PI * 2); c.fillStyle = col; c.fill();
    txt(c, lab, bx + 46, by + 13, F(700, 25), col);
  }
  function footer(c, H, T, left, right) {
    const y = H - 70;
    c.fillStyle = T.line; c.fillRect(PAD, y - 22, W - 2 * PAD, 2);
    txt(c, left, PAD, y, F(500, 21), T.muted);
    txt(c, right, W - PAD, y, F(500, 21), T.muted, "right");
  }
  function hexA(hex, a) {
    const h = hex.replace("#", ""); const n = parseInt(h.length === 3 ? h.split("").map(x => x + x).join("") : h, 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }
  function tile(c, T, x, y, w, h, label, value, color) {
    rr(c, x, y, w, h, 20); c.fillStyle = T.panel; c.fill(); c.strokeStyle = T.line; c.lineWidth = 1.5; c.stroke();
    txt(c, label.toUpperCase(), x + 24, y + 20, F(700, 19), T.muted);
    txt(c, value, x + 24, y + 52, fit(c, value, F(800, "{}"), w - 48, 38, 22), color || T.txt);
  }
  function tiles(c, T, y, items, h = 116) {
    const gap = 18, rows = [];
    for (let i = 0; i < items.length; i += 3) rows.push(items.slice(i, i + 3));
    rows.forEach((row, r) => {
      const n = row.length, w = (W - 2 * PAD - gap * (n - 1)) / n;
      row.forEach((it, i) => tile(c, T, PAD + i * (w + gap), y + r * (h + gap), w, h, it[0], it[1], it[2]));
    });
    return rows.length ? rows.length * (h + gap) - gap : 0;
  }
  function curve(c, T, x, y, w, h, pts) {
    rr(c, x, y, w, h, 20); c.fillStyle = T.panel; c.fill(); c.strokeStyle = T.line; c.lineWidth = 1.5; c.stroke();
    txt(c, "P/L CURVE", x + 22, y + 18, F(700, 18), T.muted);
    const vals = [0, ...pts.map(p => p[1])];
    if (vals.length < 2) { txt(c, "No closed trades", x + 22, y + 70, F(500, 22), T.muted); return; }
    const ix1 = x + 22, iy1 = y + 56, ix2 = x + w - 22, iy2 = y + h - 20;
    let lo = Math.min(...vals), hi = Math.max(...vals); if (hi === lo) { hi += 1; lo -= 1; }
    const sx = (ix2 - ix1) / (vals.length - 1), py = v => iy2 - (v - lo) / (hi - lo) * (iy2 - iy1);
    const P = vals.map((v, i) => [ix1 + i * sx, py(v)]), zero = py(0), col = vals[vals.length - 1] >= 0 ? T.green : T.red;
    const g = c.createLinearGradient(0, iy1, 0, iy2); g.addColorStop(0, hexA(col, .32)); g.addColorStop(1, hexA(col, .02));
    c.beginPath(); c.moveTo(P[0][0], zero); P.forEach(p => c.lineTo(p[0], p[1])); c.lineTo(P[P.length - 1][0], zero); c.closePath(); c.fillStyle = g; c.fill();
    c.strokeStyle = T.line; c.lineWidth = 2; c.beginPath(); c.moveTo(ix1, zero); c.lineTo(ix2, zero); c.stroke();
    c.strokeStyle = col; c.lineWidth = 4.5; c.lineJoin = "round"; c.beginPath(); P.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke();
    const e = P[P.length - 1]; c.beginPath(); c.arc(e[0], e[1], 8, 0, Math.PI * 2); c.fillStyle = col; c.fill();
  }

  /* ================= REPORT CARD ================= */
  function renderReport(cv, d, o) {
    const H = SIZES[o.format] || 1350, T = THEMES[o.theme] || THEMES.midnight, hid = new Set(o.hidden || []), on = k => !hid.has(k);
    cv.width = W; cv.height = H; const c = cv.getContext("2d");
    const m = (d.analysis && d.analysis.metrics) || {}, st = d.stats || {}, cur = d.currency || "USD";
    base(c, H, T, d.brand || "Agcm.trade", "Trading Report", d.mode);
    const footTop = on("footer") ? H - 100 : H - 40;

    // header info (fixed)
    let y = 186;
    if (on("account")) { txt(c, [`A/C ${d.account}`, d.server, cur, d.leverage ? `1:${d.leverage}` : ""].filter(Boolean).join("   ·   "), PAD, y, F(500, 25), T.txt); y += 40; }
    if (on("period")) { txt(c, `Period: ${d.period}  (server time)`, PAD, y, F(500, 23), T.muted); y += 38; }
    if (y > 186) { y += 8; c.fillStyle = T.line; c.fillRect(PAD, y, W - 2 * PAD, 2); y += 28; }

    // blocks
    const blocks = [];
    const hasNet = on("net"), hasCurve = on("curve") && (d.analysis?.curve || []).length > 0, hasBal = on("balance");
    if (hasNet || hasCurve || hasBal) {
      const bh = (hasNet || hasCurve) ? (hasNet && hasBal ? 196 : 176) : 40;
      blocks.push({ h: bh, draw: (y) => {
        if (hasNet) {
          txt(c, "NET PROFIT / LOSS", PAD, y + 4, F(700, 21), T.muted);
          const v = st.net || m.net || "-", neg = String(v).startsWith("-");
          txt(c, v, PAD - 3, y + 34, fit(c, v, F(900, "{}"), hasCurve ? 500 : W - 2 * PAD, 90, 50), neg ? T.red : T.green);
        }
        if (hasBal) {
          const bl = `Balance ${money(d.balance || 0, cur, false)}   ·   Equity ${money(d.equity || 0, cur, false)}`;
          txt(c, bl, PAD, hasNet ? y + 150 : (hasCurve ? y + 150 : y + 6), F(500, 22), T.muted);
        }
        if (hasCurve) {
          const cx = hasNet ? 590 : PAD, cw = hasNet ? W - PAD - 590 : W - 2 * PAD;
          curve(c, T, cx, y, cw, hasNet ? bh - 6 : (hasBal ? 136 : bh), d.analysis.curve);
        }
      } });
    }
    const T3 = [];
    if (on("trades")) T3.push(["Trades", String(m.trades ?? st.trades ?? 0)]);
    if (on("winrate")) T3.push(["Win rate", `${Math.round(m.win_rate ?? parseFloat(st.win_rate) ?? 0)}%`, T.accent]);
    if (on("lots")) T3.push(["Lots traded", String(m.lots ?? "-")]);
    if (on("wonlost")) T3.push(["Won / Lost", `${m.wins ?? "-"} / ${m.losses ?? "-"}`]);
    if (on("best")) T3.push(["Best trade", m.best || "-", String(m.best || "").startsWith("-") ? T.red : T.green]);
    if (on("worst")) T3.push(["Worst trade", m.worst || "-", String(m.worst || "").startsWith("-") ? T.red : T.green]);
    if (on("pf")) T3.push(["Profit factor", String(m.profit_factor ?? "-")]);
    if (on("rr")) T3.push(["Risk : Reward", m.risk_reward || "-"]);
    if (on("dd")) T3.push(["Max drawdown", m.max_drawdown ? `${m.max_drawdown}` : "-", T.red]);
    if (T3.length) { const rows = Math.ceil(T3.length / 3); blocks.push({ h: rows * 134 - 18, draw: (y) => tiles(c, T, y, T3) }); }

    const journal = (d.analysis?.journal || []).slice().sort((a, b) => (b.close_ts || 0) - (a.close_ts || 0));
    const wantRecent = on("recent") && journal.length;
    const gap = 30;
    let total = blocks.reduce((s, b) => s + b.h, 0) + gap * Math.max(0, blocks.length - 1);
    if (!wantRecent) y = y + Math.max(0, (footTop - 20 - y - total) / 2);
    blocks.forEach(b => { b.draw(y); y += b.h + gap; });

    if (wantRecent) {
      y += 6;
      const rh = 46, avail = footTop - 20 - (y + 44 + 46), n = Math.max(0, Math.floor(avail / rh));
      const rows = journal.slice(0, n);
      if (rows.length) {
        txt(c, journal.length > rows.length ? `RECENT TRADES  (${rows.length} of ${journal.length})` : "RECENT TRADES", PAD, y, F(800, 22), T.accent);
        y += 44;
        const cols = [["CLOSE TIME", PAD + 4, "left"], ["SYMBOL", 252, "left"], ["TYPE", 414, "left"], ["LOTS", 568, "right"], ["OPEN", 712, "right"], ["CLOSE", 856, "right"], ["P/L", W - PAD - 4, "right"]];
        cols.forEach(([t, x, al]) => txt(c, t, x, y, F(700, 19), T.muted, al));
        y += 34; c.fillStyle = T.line; c.fillRect(PAD, y, W - 2 * PAD, 2); y += 8;
        rows.forEach((t, i) => {
          if (i % 2 === 0) { rr(c, PAD, y, W - 2 * PAD, rh - 4, 9); c.fillStyle = hexA(T.panel, 1); c.fill(); }
          const dg = t.digits ?? 2, cy = y + 8;
          txt(c, tShort(t.close_ts), PAD + 4, cy, F(500, 23), T.txt);
          txt(c, String(t.symbol).slice(0, 10), 252, cy, F(500, 23), T.txt);
          txt(c, t.side, 414, cy, F(700, 23), t.side === "BUY" ? T.green : T.red);
          txt(c, Number(t.lots).toFixed(2), 568, cy, F(500, 23), T.txt, "right");
          txt(c, t.open_price == null ? "-" : Number(t.open_price).toFixed(dg), 712, cy, F(500, 23), T.txt, "right");
          txt(c, Number(t.close_price).toFixed(dg), 856, cy, F(500, 23), T.txt, "right");
          txt(c, t.net_txt, W - PAD - 4, cy, F(700, 23), t.net < 0 ? T.red : T.green, "right");
          y += rh;
        });
      }
    }
    if (on("footer")) footer(c, H, T, "Data read directly from MetaTrader 5", `ID ${String(d.id || "").split("_").pop()}  ·  ${d.generated || ""}`);
  }

  /* ================= TRADE CARD ================= */
  function renderTrade(cv, d, t, o) {
    const H = SIZES[o.format] || 1350, T = THEMES[o.theme] || THEMES.midnight, hid = new Set(o.hidden || []), on = k => !hid.has(k);
    cv.width = W; cv.height = H; const c = cv.getContext("2d");
    const cur = d.currency || "USD", dg = t.digits ?? 2, neg = t.net < 0, col = neg ? T.red : T.green;
    base(c, H, T, d.brand || "Agcm.trade", "Trade Result", d.mode);
    const footTop = on("footer") ? H - 100 : H - 40;
    let y = 186;
    if (on("account")) { txt(c, [`A/C ${d.account}`, d.server].filter(Boolean).join("   ·   "), PAD, y, F(500, 25), T.muted); y += 44; }

    const blocks = [];
    // symbol + side + lots
    blocks.push({ h: 96, draw: (y) => {
      const sym = String(t.symbol);
      txt(c, sym, PAD, y, F(900, 76), T.txt);
      c.font = F(900, 76); let x = PAD + c.measureText(sym).width + 26;
      const sc = t.side === "BUY" ? T.green : T.red; c.font = F(800, 30); const sw = c.measureText(t.side).width + 44;
      rr(c, x, y + 18, sw, 52, 14); c.fillStyle = hexA(sc, .16); c.fill(); c.strokeStyle = sc; c.lineWidth = 2; c.stroke();
      txt(c, t.side, x + 22, y + 28, F(800, 30), sc);
      if (on("lots")) txt(c, `${Number(t.lots).toFixed(2)} lots`, x + sw + 22, y + 30, F(600, 30), T.muted);
    } });
    if (on("pl")) {
      const pct = (d.balance && on("pct")) ? (t.net / Math.max(1, (d.balance - (d.analysis?.metrics?.net_value || 0))) * 100) : null;
      blocks.push({ h: pct != null ? 196 : 150, draw: (y) => {
        txt(c, "PROFIT / LOSS", PAD, y, F(700, 22), T.muted);
        txt(c, t.net_txt || money(t.net, cur), PAD - 4, y + 30, fit(c, t.net_txt, F(900, "{}"), W - 2 * PAD, 136, 60), col);
        if (pct != null) txt(c, `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}% of account`, PAD, y + 160, F(600, 30), col);
      } });
    }
    if (on("prices")) {
      blocks.push({ h: 170, draw: (y) => {
        const w = (W - 2 * PAD - 90) / 2;
        [["ENTRY", t.open_price, tShort(t.open_ts)], ["EXIT", t.close_price, tShort(t.close_ts)]].forEach(([lab, p, tm], i) => {
          const x = PAD + i * (w + 90);
          rr(c, x, y, w, 170, 22); c.fillStyle = T.panel; c.fill(); c.strokeStyle = T.line; c.lineWidth = 1.5; c.stroke();
          txt(c, lab, x + 26, y + 22, F(700, 20), T.muted);
          txt(c, p == null ? "-" : Number(p).toFixed(dg), x + 26, y + 56, F(800, 52), T.txt);
          if (on("dates")) txt(c, tm, x + 26, y + 124, F(500, 22), T.muted);
        });
        const ax = PAD + w + 45, ay = y + 85;
        c.strokeStyle = T.accent; c.lineWidth = 5; c.lineCap = "round";
        c.beginPath(); c.moveTo(ax - 22, ay); c.lineTo(ax + 20, ay); c.moveTo(ax + 6, ay - 15); c.lineTo(ax + 21, ay); c.lineTo(ax + 6, ay + 15); c.stroke();
      } });
    }
    const T3 = [];
    if (on("move") && t.open_price != null) {
      const mv = (t.close_price - t.open_price) * (t.side === "BUY" ? 1 : -1);
      T3.push(["Price move", `${mv >= 0 ? "+" : ""}${mv.toFixed(dg)}`, mv >= 0 ? T.green : T.red]);
    }
    if (on("hold")) T3.push(["Hold time", t.hold || "-"]);
    if (on("closedby")) T3.push(["Closed by", t.close_reason || "-", t.close_reason === "TP hit" ? T.green : (t.close_reason === "SL hit" || t.close_reason === "Stop-out") ? T.red : T.txt]);
    if (on("sl")) T3.push(["Stop loss", t.sl != null ? Number(t.sl).toFixed(dg) : "None", t.sl != null ? T.txt : T.red]);
    if (on("tp")) T3.push(["Take profit", t.tp != null ? Number(t.tp).toFixed(dg) : "None"]);
    if (on("dates") && !on("prices")) { T3.push(["Opened", tShort(t.open_ts)]); T3.push(["Closed", tShort(t.close_ts)]); }
    if (T3.length) blocks.push({ h: Math.ceil(T3.length / 3) * 134 - 18, draw: (y) => tiles(c, T, y, T3) });

    const gap = 34, total = blocks.reduce((s, b) => s + b.h, 0) + gap * (blocks.length - 1);
    y = y + 10 + Math.max(0, (footTop - 30 - y - total) / 2);
    blocks.forEach(b => { b.draw(y); y += b.h + gap; });
    if (on("footer")) footer(c, H, T, "Data read directly from MetaTrader 5", `#${t.position}  ·  ${tLong(t.close_ts)}`);
  }

  window.AgcmCards = { renderReport, renderTrade, REPORT_FIELDS, TRADE_FIELDS, REPORT_DEFAULT_HIDDEN, TRADE_DEFAULT_HIDDEN, THEMES, SIZES, money, tLong, tShort };
})();
