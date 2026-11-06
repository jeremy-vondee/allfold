/* ==================================================================
   Allfold — charts
   ==================================================================

   The donut, the sparkline, the trend chart in its five styles, and the
   period-comparison rows. All return SVG or HTML strings; none hold state.
*/

/* ---------------- charts ---------------- */
function donut(parts, centerV, centerK) {
  // parts: [{name, value, color}]
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const R = 60, C = 2 * Math.PI * R;
  let off = 0;
  const arcs = parts.map(p => {
    const len = (p.value / total) * C;
    const a = `<circle cx="75" cy="75" r="${R}" fill="none" stroke="${p.color}" stroke-width="20"
      stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}"
      transform="rotate(-90 75 75)" stroke-linecap="butt"></circle>`;
    off += len;
    return a;
  }).join("");
  return `<div class="donut">
    <svg viewBox="0 0 150 150" width="150" height="150">${arcs}</svg>
    <div class="center"><div><div class="v">${centerV}</div><div class="k">${centerK}</div></div></div>
  </div>`;
}

function legend(parts) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return `<div class="legend">${parts.map(p => `<div class="li">
      <span class="dot" style="background:${p.color}"></span>
      <span class="nm">${esc(p.name)}</span>
      <span class="pc">${(p.value/total*100).toFixed(0)}%</span>
    </div>`).join("")}</div>`;
}

function sparkline(points, up = true) {
  const w = 320, h = 90, min = Math.min(...points), max = Math.max(...points), r = (max - min) || 1;
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i/(points.length-1))*w},${h - ((p-min)/r)*(h-14) - 7}`).join(" ");
  const c = up ? "var(--pos)" : "var(--neg)";
  const fill = d + ` L${w},${h} L0,${h} Z`;
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <path d="${fill}" fill="${c}" opacity=".12"></path>
    <path d="${d}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></path>
  </svg>`;
}

/* ---- trend chart, several styles ---- */
const TREND_STYLES = ["Bars","Grouped bars","Lines","Area","Stacked"];

function trendChart(data, style, currency) {
  const max = Math.max(...data.map(d => Math.max(d.income, d.expense)), 1);
  const W = 320, H = 130, pad = 6;

  if (style === "Bars" || style === "Stacked") {
    return `<div class="bars">
      ${data.map(d => {
        const ih = (d.income / max) * 100, eh = (d.expense / max) * 100;
        return `<div class="bar">
          <div class="b" style="height:${ih}%;background:var(--pos);opacity:.9"></div>
          <div class="b" style="height:${eh}%;background:var(--neg);opacity:.9"></div>
          <div class="k">${d.key}</div></div>`;
      }).join("")}
    </div>
    <div class="legend" style="display:flex;gap:14px;margin-top:8px">
      <div class="li"><span class="dot" style="background:var(--pos)"></span><span class="nm">Income</span></div>
      <div class="li"><span class="dot" style="background:var(--neg)"></span><span class="nm">Expenses</span></div>
    </div>`;
  }

  if (style === "Grouped bars") {
    const gw = (W - pad*2) / data.length;
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" style="height:140px">
      ${data.map((d, i) => {
        const x = pad + i * gw;
        const ih = (d.income / max) * (H - 22), eh = (d.expense / max) * (H - 22);
        return `<rect x="${x + gw*0.10}" y="${H - 16 - ih}" width="${gw*0.34}" height="${ih}" rx="2" fill="var(--pos)"></rect>
                <rect x="${x + gw*0.52}" y="${H - 16 - eh}" width="${gw*0.34}" height="${eh}" rx="2" fill="var(--neg)"></rect>
                <text x="${x + gw/2}" y="${H - 3}" font-size="9" fill="var(--text-2)" text-anchor="middle">${d.key}</text>`;
      }).join("")}
    </svg>`;
  }

  const line = (key, colour) => {
    const pts = data.map((d, i) => {
      const x = pad + (i / Math.max(data.length - 1, 1)) * (W - pad*2);
      const y = H - 18 - (d[key] / max) * (H - 28);
      return [x, y];
    });
    const dPath = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const area = dPath + ` L${pts[pts.length-1][0]},${H-18} L${pts[0][0]},${H-18} Z`;
    return { dPath, area, colour, pts };
  };

  const inc = line("income", "var(--pos)"), exp = line("expense", "var(--neg)");

  if (style === "Area") {
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" style="height:150px">
      <path d="${inc.area}" fill="var(--pos)" opacity=".18"></path>
      <path d="${inc.dPath}" fill="none" stroke="var(--pos)" stroke-width="2.5"></path>
      <path d="${exp.area}" fill="var(--neg)" opacity=".14"></path>
      <path d="${exp.dPath}" fill="none" stroke="var(--neg)" stroke-width="2.5"></path>
      ${data.map((d, i) => `<text x="${pad + (i/Math.max(data.length-1,1))*(W-pad*2)}" y="${H-3}"
        font-size="9" fill="var(--text-2)" text-anchor="middle">${d.key}</text>`).join("")}
    </svg>`;
  }

  // Lines (default fallback)
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" style="height:150px">
    <path d="${inc.dPath}" fill="none" stroke="var(--pos)" stroke-width="2.5" stroke-linejoin="round"></path>
    <path d="${exp.dPath}" fill="none" stroke="var(--neg)" stroke-width="2.5" stroke-linejoin="round"></path>
    ${inc.pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--pos)"></circle>`).join("")}
    ${exp.pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--neg)"></circle>`).join("")}
    ${data.map((d, i) => `<text x="${pad + (i/Math.max(data.length-1,1))*(W-pad*2)}" y="${H-3}"
      font-size="9" fill="var(--text-2)" text-anchor="middle">${d.key}</text>`).join("")}
  </svg>`;
}

/* ---- comparison rows: this period vs the same period earlier ---- */
function compareBlock(now, before, label, currency, fmtFn) {
  const rows = [
    { k:"Income",   a:now.income,  b:before.income,  good:"up" },
    { k:"Expenses", a:now.expense, b:before.expense, good:"down" },
    { k:"Net",      a:now.net,     b:before.net,     good:"up" }
  ];
  return rows.map(r => {
    const delta = pctChange(r.a, r.b);
    const improving = r.good === "up" ? delta >= 0 : delta <= 0;
    const cls = Math.abs(delta) < 0.05 ? "muted" : improving ? "pos" : "neg";
    const arrow = delta > 0.05 ? "▲" : delta < -0.05 ? "▼" : "=";
    return `<div class="row">
      <div class="meta"><div class="t">${r.k}</div>
        <div class="s">vs ${esc(label)} · was ${fmtFn(r.b)}</div></div>
      <div class="amt"><span class="blurme">${fmtFn(r.a)}</span>
        <div class="s ${cls}">${arrow} ${Math.abs(delta).toFixed(1)}%</div></div>
    </div>`;
  }).join("");
}

