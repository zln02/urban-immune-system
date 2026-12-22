// 앞으로 4주 예보와 지난 겨울 다시 보기.
// 예보 모델은 analysis/flu_forecast.py 가 학습해 flu-live.js 에 담았고, 여기서는 그 모델을 그대로 계산한다.
(function (root) {
  "use strict";
  const logit = (p) => Math.log((p + 1) / (101 - p)), back = (z) => Math.max(0, Math.min(100, 101 / (1 + Math.exp(-z)) - 1));

  /** 최근 27주 양성률과 마지막 주 날짜로 입력 10개를 만든다 (flu_forecast.features 와 같다) */
  function features(history) {
    const z = history.map((r) => (r[1] == null ? null : logit(r[1]))), n = z.length;
    for (let i = 1; i < n; i++) if (z[i] == null && history[i - 1][1] != null) z[i] = z[i - 1]; // 한 주만 비면 앞 값으로
    const day = new Date(history[n - 1][0]), a = ((day - Date.UTC(day.getUTCFullYear(), 0, 0)) / 864e5 / 365.25) * 2 * Math.PI;
    const l = z[n - 1];
    return [l, z[n - 2], z[n - 3], z[n - 4], Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a), Math.max(...z.filter((v) => v != null)) - l, l - z[n - 5]];
  }

  function trees(list, x) {
    let sum = 0;
    for (const t of list) { let i = 0; while (t[i].length === 3) i = x[t[i][0]] <= t[i][1] ? i + 1 : t[i][2]; sum += t[i][0]; }
    return sum / list.length;
  }
  const pct = (v, q) => { const k = (q / 100) * (v.length - 1), i = Math.floor(k); return v[i] + (k - i) * ((v[i + 1] ?? v[i]) - v[i]); };

  /** 4주치 [예측, 80% 아래, 80% 위, 지금보다 낮을 가능성] */
  function predict(live, history) {
    const x = features(history), now = x[0];
    return live.model.trees.map((list, k) => {
      const p = now + trees(list, x);
      const near = live.model.errors[k].map((e, i) => [Math.abs(e[0] - p), i, e[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, live.model.neighbours).map((e) => e[2]).sort((a, b) => a - b);
      return [back(p), back(p + pct(near, 10)), back(p + pct(near, 90)), near.filter((e) => p + e < now).length / near.length];
    });
  }

  if (typeof module !== "undefined") { module.exports = { predict }; return; }

  const $ = (id) => document.getElementById(id), R = root.RESULTS;
  const INK = "#16211d", TEAL = "#0f6b5c", GRAY = "#8a988f";
  const D = (iso) => new Date(iso), md = (iso) => `${D(iso).getUTCMonth() + 1}월 ${D(iso).getUTCDate()}일`;
  const path = (p) => p.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join("");
  const people = (v) => Math.round(v), within = (v, lo, hi) => people(v) >= people(lo) && people(v) <= people(hi); // 화면에 보이는 사람 수로 채점한다

  /** 실제 값 선과 앞으로 4주 부채꼴을 그린다. later 는 그 뒤 실제로 일어난 일(회색) */
  function chart(box, { days, value, at, ahead, later, H, label, tags }) {
    const W = Math.max(280, box.clientWidth), small = W < 520, L = 34, Rr = tags ? 74 : 10, T = 18, B = 28, n = days.length;
    const top = Math.max(40, Math.ceil((Math.max(...value.filter((v) => v != null), ...(ahead || []).map((a) => a[2])) + 4) / 10) * 10);
    const x = (i) => L + (i / (n - 1)) * (W - L - Rr), y = (v) => T + (1 - v / top) * (H - T - B);
    const step = top > 60 ? 20 : 10;
    let grid = "", months = "", m = -1, lastX = -99;
    for (let v = 0; v <= top; v += step) grid += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="${v ? "#e3ebe5" : "#9dbfa6"}"/><text x="${L - 7}" y="${y(v) + 5}" text-anchor="end">${v}</text>`;
    days.forEach((d, i) => { const k = D(d).getUTCMonth() + 1; if (k !== m && (i || D(d).getUTCDate() <= 7) && x(i) - lastX > (small ? 50 : 46) && x(i) < W - 26) { months += `<text x="${x(i)}" y="${H - 7}">${k}월</text>`; lastX = x(i); } m = k; });
    const seg = (from, to) => { const out = []; let cur = []; for (let i = from; i <= to; i++) { if (value[i] == null) { if (cur.length) out.push(cur); cur = []; } else cur.push([x(i), y(value[i])]); } if (cur.length) out.push(cur); return out.map(path).join(""); };
    let fan = "";
    if (ahead) {
      const s = [x(at), y(value[at])], pts = ahead.map((a, k) => [x(at + k + 1), a]).filter((q) => q[0] <= W - Rr + 1);
      fan = `<path d="${path([s, ...pts.map((q) => [q[0], y(q[1][2])]), ...pts.map((q) => [q[0], y(q[1][1])]).reverse()])}Z" fill="${TEAL}" fill-opacity=".17"/>
        <path d="${path([s, ...pts.map((q) => [q[0], y(q[1][0])])])}" fill="none" stroke="${TEAL}" stroke-width="2.6" stroke-dasharray="6 4"/>
        ${pts.map((q) => `<circle cx="${q[0]}" cy="${y(q[1][0])}" r="4" fill="${TEAL}" stroke="#fff" stroke-width="1.5"/>`).join("")}`;
    }
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${grid}${months}
      <line x1="${x(at)}" x2="${x(at)}" y1="${T}" y2="${H - B}" stroke="${GRAY}" stroke-dasharray="3 3"/>
      ${later ? `<path d="${seg(at, n - 1)}" fill="none" stroke="${GRAY}" stroke-width="2"/>` : ""}${fan}
      <path d="${seg(0, at)}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
      ${value[at] == null ? "" : `<circle cx="${x(at)}" cy="${y(value[at])}" r="5.5" fill="${INK}" stroke="#fff" stroke-width="2"/>`}
      ${tags ? `<text class="v" x="${x(at) - 8}" y="${T + 8}" text-anchor="end">${tags[0]}</text><text class="v" x="${x(at + 4) + 10}" y="${y(ahead[3][0]) + 5}" style="fill:${TEAL}">${tags[1]}</text>` : `<text class="v" x="${x(at) + (x(at) > W * .5 ? -8 : 8)}" y="${T + 6}" text-anchor="${x(at) > W * .5 ? "end" : "start"}">${md(days[at])} 주</text>`}</svg>`;
  }

  /** 100명 중 몇 명인지 점으로 보여 준다. 진한 점은 예측, 옅은 점은 많으면 여기까지 */
  function dots(box, count, upTo, color) {
    let s = "";
    for (let i = 0; i < 100; i++) {
      const cx = 7 + (i % 10) * 14, cy = 7 + Math.floor(i / 10) * 14;
      s += i < count ? `<circle cx="${cx}" cy="${cy}" r="5.4" fill="${color}"/>` : i < upTo ? `<circle cx="${cx}" cy="${cy}" r="4.7" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-width="1.3"/>` : `<circle cx="${cx}" cy="${cy}" r="4.9" fill="#dfe8e1"/>`;
    }
    box.innerHTML = `<svg viewBox="0 0 140 140" aria-hidden="true">${s}</svg>`;
  }

  // ── 앞으로 4주 ────────────────────────────────────
  let live = root.FLU_LIVE;
  function now() {
    const real = live.history[live.history.length - 1][1], v = +$("ifNow").value, changed = v !== people(real);
    const hist = live.history.map((r, i) => (i === live.history.length - 1 && changed ? [r[0], v] : r));
    const out = predict(live, hist), end = out[3], cur = changed ? v : real, lower = Math.round(end[3] * 10);
    const sure = Math.max(end[3], 1 - end[3]), way = end[3] > .5 ? "줄어들" : "늘어날"; // 확신이 약하면 말도 약하게 한다
    if (!changed) $("headline").textContent = "앞으로 4주, 독감은 " + (sure >= .75 ? `${way} 전망입니다` : sure >= .57 ? `조금 ${way} 것 같습니다` : "비슷하게 이어질 것 같습니다");
    $("nowNum").textContent = `${people(cur)}명`; $("nowLab").textContent = changed ? "바꿔 본 이번 주" : `지금 (${md(live.week)} 주)`;
    $("endNum").textContent = `${people(end[0])}명쯤`; $("endLab").textContent = `4주 뒤 (${md(live.ahead[3][0])} 주)`;
    $("say").textContent = `${changed ? "이번 주가 이 값이었다면, " : ""}4주 뒤는 적으면 ${people(end[1])}명, 많으면 ${people(end[2])}명까지 볼 수 있습니다. 지금보다 ${lower >= 5 ? "적을" : "많을"} 가능성은 열 번 중 ${lower >= 5 ? lower : 10 - lower}번쯤입니다.`;
    dots($("nowDots"), people(cur), 0, INK); dots($("endDots"), people(end[0]), people(end[2]), TEAL);
    $("ifNow").style.setProperty("--v", (v / 60) * 100 + "%"); $("ifOut").textContent = `100명 중 ${v}명`; $("ifReset").hidden = !changed;
    $("ifEnd").textContent = `이때 4주 뒤 예측은 ${people(end[0])}명쯤입니다. (${people(end[1])}~${people(end[2])}명)`;
    const days = [...hist.map((r) => r[0]), ...live.ahead.map((a) => a[0])], at = hist.length - 1;
    chart($("next4"), { days, value: [...hist.map((r) => r[1]), null, null, null, null], at, ahead: out, H: $("next4").clientWidth < 520 ? 230 : 262,
      label: `최근 반년의 독감 양성률과 앞으로 4주 예측. 지금 ${people(cur)}%, 4주 뒤 ${people(end[0])}%, 80% 범위 ${people(end[1])}~${people(end[2])}%.`, tags: [`${changed ? "이번 주" : "지금"} ${people(cur)}명`, `${people(end[0])}명쯤`] });
  }
  function log() {
    const rows = live.log.slice(-12);
    const done = live.log.filter((r) => r[8] != null), hit = done.filter((r) => within(r[8], r[5], r[6])).length;
    $("logSay").textContent = done.length ? `지금까지 채점한 예보 ${done.length}개 중 ${hit}개가 범위 안에 들었습니다.` : `첫 예보는 ${md(live.log[0][0])}에 남겼습니다. 아직 채점할 값이 나오지 않았습니다.`;
    $("log").innerHTML = `<table><thead><tr><th>맞힐 주</th><th>예보를 남긴 날</th><th>예보</th><th>범위</th><th>실제</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${md(r[3])} 주</td><td>${md(r[0])}</td><td>${people(r[4])}명</td><td>${people(r[5])}~${people(r[6])}명</td><td>${r[8] == null ? "기다리는 중" : people(r[8]) + "명"}</td></tr>`).join("")}</tbody></table>`;
  }

  // ── 지난 겨울 다시 보기 ───────────────────────────
  const S = R.scores, seasons = {};
  S.replay.forEach((r) => { const y = +r[0].slice(0, 4) - (+r[0].slice(5, 7) < 7 ? 1 : 0); (seasons[y] = seasons[y] || []).push(r); });
  const years = Object.keys(seasons).map(Number), onset = Object.fromEntries(S.onset.map((o) => [o.season, o]));
  let year = 2025, wk = 0, timer = 0;
  const lastWeek = () => { const rows = seasons[year]; let i = rows.length - 1; while (i > 0 && !(rows[i][2] && rows[i + 4] && rows[i + 4][1] != null)) i--; return i; };
  function tally() {
    const rows = seasons[year], known = rows.map((r, i) => [r[2] && r[2][3], rows[i + 4] && rows[i + 4][1]]).filter((q) => q[0] && q[1] != null);
    $("pastSum").textContent = `이 겨울에는 ${known.length}번 중 ${known.filter(([a, t]) => within(t, a[1], a[2])).length}번이 예상 범위 안에 들었습니다.`;
  }
  function past() {
    const rows = seasons[year], r = rows[wk], a = r[2] && r[2][3], truth = rows[wk + 4] && rows[wk + 4][1];
    $("pastWeek").value = wk; $("pastWeek").style.setProperty("--v", (wk / lastWeek()) * 100 + "%");
    $("pastWeek").setAttribute("aria-valuetext", `${md(r[0])} 주`);
    const inside = a && truth != null && within(truth, a[1], a[2]);
    $("pastRead").innerHTML = `<b>${r[0].slice(0, 4)}년 ${md(r[0])} 주에 예측한 4주 뒤</b>` + (a && truth != null
      ? `<span><i class="key" style="background:${TEAL}"></i>예측 ${people(a[0])}명 (${people(a[1])}~${people(a[2])}명)</span><span><i class="key" style="background:${GRAY}"></i>실제 ${people(truth)}명</span><span class="${inside ? "hitin" : "miss"}">${inside ? "예상 범위 안" : "빗나감"}</span>` : "<span>이 주는 검사 자료가 부족해 예측하지 않았습니다.</span>");
    chart($("past"), { days: rows.map((q) => q[0]), value: rows.map((q) => q[1]), at: wk, ahead: r[2], later: true, H: $("past").clientWidth < 520 ? 250 : 320,
      label: `${year}년 겨울 독감 양성률. ${md(r[0])} 주에 모델이 예측한 4주와 실제로 일어난 일을 겹쳐 보여 준다.` });
  }
  function pickYear(y) { year = y; const rows = seasons[y], i = onset[y] ? rows.findIndex((r) => r[0] === onset[y].crossed) : 0; $("pastWeek").max = lastWeek(); wk = Math.max(0, Math.min(lastWeek(), i)); past(); tally(); }
  function stop() { clearInterval(timer); timer = 0; $("pastPlay").textContent = "처음부터 보기"; }

  function bars() {
    const W = Math.max(280, $("fc").clientWidth), L = 62, h = 19, row = 60, list = [1, 2, 3, 4].map((k) => [k, S.horizons[k]]), x = (v) => (v / 9) * (W - L - 44);
    const b = (v, y, c) => `<rect x="${L}" y="${y}" width="${x(v)}" height="${h}" fill="${c}"/><text class="v" x="${L + x(v) + 8}" y="${y + 15}">${v.toFixed(1)}</text>`;
    $("fc").innerHTML = `<svg viewBox="0 0 ${W} ${row * 4 - 10}" role="img" aria-label="${list.map(([k, r]) => `${k}주 뒤: 모델 ${r.model}, 지금 값 그대로 ${r.last}`).join(". ")}">${list.map(([k, r], i) => `<text x="0" y="${i * row + 27}">${k}주 뒤</text>${b(r.model, i * row + 2, TEAL)}${b(r.last, i * row + 4 + h, "#a9b5ad")}`).join("")}</svg>`;
  }
  function alarms() {
    $("alarms").innerHTML = S.onset.map((o) => `<li><b>${o.season}년 겨울</b><span class="track" aria-hidden="true">${[4, 3, 2, 1].map((k) => `<i class="${k <= o.lead ? "on" : ""}"></i>`).join("")}<i class="hit"></i></span><span>${o.lead ? `${o.lead}주 먼저` : "못 울림"}</span></li>`).join("");
  }

  $("pastYear").innerHTML = years.map((y) => `<option value="${y}">${y}년 겨울${y === years[years.length - 1] ? " (진행 중)" : ""}</option>`).reverse().join("");
  $("pastYear").value = year;
  $("pastYear").onchange = (e) => { stop(); pickYear(+e.target.value); };
  $("pastWeek").oninput = (e) => { stop(); wk = +e.target.value; past(); };
  $("pastPlay").onclick = () => {
    if (timer) return stop();
    wk = 0; past(); $("pastPlay").textContent = "멈추기";
    timer = setInterval(() => { if (wk >= lastWeek()) return stop(); wk++; past(); }, 260);
  };
  $("ifNow").oninput = now;
  const reset = () => { $("ifNow").value = people(live.history[live.history.length - 1][1]); now(); };
  $("ifReset").onclick = () => { reset(); $("ifNow").focus(); };
  $("mModel").textContent = S.horizons[4].model.toFixed(1); $("mLast").textContent = S.horizons[4].last.toFixed(1);
  document.querySelectorAll("#home details").forEach((d) => d.addEventListener("toggle", () => { if (d.open && d.contains($("fc"))) bars(); }));
  alarms(); reset(); log(); pickYear(year); bars();
  let w = 0;
  new ResizeObserver(() => { if ($("past").clientWidth !== w) { w = $("past").clientWidth; now(); past(); bars(); } }).observe($("past"));

  // 매주 자동으로 만든 새 예보가 있으면 바꿔 보여 준다. 못 받으면 함께 담긴 예보를 그대로 쓴다
  if (location.hostname === "zln02.github.io") {
    fetch("https://raw.githubusercontent.com/zln02/urban-immune-system/forecast-log/latest.json").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d && d.week >= live.week && d.model && d.log && d.log.length) { live = d; reset(); log(); }
    }).catch(() => {});
  }
})(typeof window === "undefined" ? globalThis : window);
