// 하수 장면 두 개와 이번 겨울 그래프
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.RESULTS;
  const INK = "#16211d", OCHRE = "#a86a00", BLUE = "#1d4fb8", GRAY = "#8a988f";
  const md = (iso) => { const d = new Date(iso); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 주`; };
  const ymd = (iso) => `${iso.slice(0, 4)}년 ${md(iso)}`;

  /** 가로축을 따라 가장 가까운 주를 고르는 공통 처리. 마우스, 손가락, 방향키 모두 된다 */
  function scrub(svg, n, xOf, onPick, first) {
    let at = first;
    const pick = (i) => { at = Math.max(0, Math.min(n - 1, i)); onPick(at); };
    const move = (e) => {
      const b = svg.getBoundingClientRect(), px = ((e.clientX - b.left) / b.width) * svg.viewBox.baseVal.width;
      let best = 0;
      for (let i = 1; i < n; i++) if (Math.abs(xOf(i) - px) < Math.abs(xOf(best) - px)) best = i;
      pick(best);
    };
    svg.onpointermove = move; svg.onpointerdown = move;
    svg.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); pick(at + d); } };
    pick(first);
  }
  const path = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");

  // ── 하수와 독감 위아래로 놓고 보기 ───────────────
  const man = (v) => (v < 430 ? "거의 0" : v < 10000 ? `약 ${Math.round(v / 1000)}천` : `약 ${(v / 10000).toFixed(1)}만`);
  let same = 1;
  function overlay() {
    const col = same ? 3 : 1;
    const box = $("overlay"), rows = R.sewage, W = Math.max(300, box.clientWidth), small = W < 560, h = small ? 105 : 130, gap = 38, T = 42, B = 28;
    const H = T + h * 2 + gap + B, L = 6, Rr = 6, n = rows.length, x = (i) => L + (i / (n - 1)) * (W - L - Rr);
    const f0 = T + h, s0 = f0 + gap + h, yf = (v) => f0 - (v / 60) * h, ys = (v) => s0 - (v / 340000) * h;
    const at = (iso) => rows.findIndex((r) => r[0] === iso);
    let months = "", m = -1;
    rows.forEach((r, i) => { const k = +r[0].slice(5, 7); if (k !== m && k % (small ? 12 : 3) === 1 && +r[0].slice(8) <= 7 && x(i) < W - 40) months += `<line x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${s0}" stroke="#e3ebe5"/><text x="${x(i) + 3}" y="${H - 8}">${k === 1 ? r[0].slice(0, 4) + "년 " : ""}${k}월</text>`; m = k; });
    const flu = rows.map((r, i) => [x(i), yf(r[col])]), sew = rows.map((r, i) => [x(i), ys(r[2])]);
    const area = (p, b, c, o) => `<path d="${path(p)}L${x(n - 1)},${b}L${x(0)},${b}Z" fill="${c}" fill-opacity="${o}"/><path d="${path(p)}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"/>`;
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="위는 독감 양성률, 아래는 전국 하수 바이러스 농도. 좌우 방향키로 한 주씩 볼 수 있다.">
      ${months}
      <line x1="${L}" x2="${W - Rr}" y1="${f0}" y2="${f0}" stroke="#9dbfa6"/><line x1="${L}" x2="${W - Rr}" y1="${s0}" y2="${s0}" stroke="#9dbfa6"/>
      ${area(flu, f0, INK, .1)}${area(sew, s0, OCHRE, .16)}
      <text class="v" x="${L + 2}" y="${T - 24}">독감${same ? " (3주 평균)" : ""}</text><text class="v" x="${L + 2}" y="${f0 + 24}">하수 속 바이러스 (3주 평균)</text>
      <line class="c" y1="${T}" y2="${s0}" stroke="#4a5c53"/><circle class="f" r="5" fill="${INK}" stroke="#fff" stroke-width="2"/><circle class="s" r="5" fill="${OCHRE}" stroke="#fff" stroke-width="2"/></svg>`;
    const svg = box.firstChild, c = svg.querySelector(".c"), f = svg.querySelector(".f"), s = svg.querySelector(".s");
    scrub(svg, n, x, (i) => {
      c.setAttribute("x1", x(i)); c.setAttribute("x2", x(i));
      f.setAttribute("cx", x(i)); f.setAttribute("cy", flu[i][1]); s.setAttribute("cx", x(i)); s.setAttribute("cy", sew[i][1]);
      $("overlayRead").innerHTML = `<b>${ymd(rows[i][0])}</b><span><i class="key" style="background:${INK}"></i>독감 100명 중 ${Math.round(rows[i][col])}명</span><span><i class="key" style="background:${OCHRE}"></i>하수 농도 ${man(rows[i][2])}</span>`;
    }, at("2025-10-27"));
  }

  /** 하수를 앞뒤로 밀어 겹쳤을 때 얼마나 비슷한지 */
  function lag() {
    const v = (same ? R.lag.same : R.lag.raw).filter((r) => Math.abs(r[0]) <= 3), best = v.reduce((a, b) => (b[1] > a[1] ? b : a));
    const W = Math.max(270, $("lag").clientWidth), row = 32, L = 118, x = (k) => (k / 1) * (W - L - 46), name = (k) => (k ? `하수가 ${Math.abs(k)}주 ${k < 0 ? "늦음" : "빠름"}` : "같은 때");
    $("lag").innerHTML = `<p class="note" style="margin:0 0 8px">어떻게 밀어 겹쳤을 때 가장 비슷한가 (1이면 똑같음)</p><svg viewBox="0 0 ${W} ${row * 7}" role="img" aria-label="${v.map((r) => `${name(r[0])} ${r[1].toFixed(2)}`).join(", ")}">${v.map((r, i) => `<text x="0" y="${i * row + 20}" class="${r === best ? "v" : ""}">${name(r[0])}</text><rect x="${L}" y="${i * row + 6}" width="${x(r[1])}" height="18" fill="${r === best ? OCHRE : "#e3cda3"}"/><text class="${r === best ? "v" : ""}" x="${L + x(r[1]) + 7}" y="${i * row + 20}">${r[1].toFixed(2)}</text>`).join("")}</svg>`;
    $("lagSay").textContent = same ? "공개되는 하수 값은 최근 3주 평균입니다. 독감도 3주 평균으로 맞춰 겹쳤습니다." : "독감은 그 주 값, 하수는 3주 평균입니다. 조건이 달라 하수가 실제보다 더 늦어 보입니다.";
    document.querySelectorAll("[data-same]").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.same === same));
  }
  document.querySelectorAll("[data-same]").forEach((b) => { b.onclick = () => { same = +b.dataset.same; overlay(); lag(); }; });

  // ── 시·도별 하수 ──────────────────────────────────
  function regions() {
    const names = Object.keys(R.regions);
    $("regionsBox").innerHTML = names.map((name) => {
      const v = R.regions[name], now = v[25], up = now > v[24], top = now === 100;
      return `<li class="${top ? "top" : ""}"><b>${name}</b><svg viewBox="0 0 104 40" aria-hidden="true">${v.map((k, i) => `<rect x="${i * 4}" y="${40 - Math.max(1, k * .4)}" width="3" height="${Math.max(1, k * .4)}" fill="${i === 25 ? "#b32416" : "#d9a860"}"/>`).join("")}</svg><span>${top ? "반년 중 최고" : up ? "오르는 중" : "내려가는 중"}</span></li>`;
    }).join("");
  }

  // ── 이번 겨울 ─────────────────────────────────────
  function winter() {
    const box = $("winter"), { last: old, now } = R.winters, W = Math.max(300, box.clientWidth), small = W < 560, H = small ? 250 : 320;
    const L = 40, Rr = 12, T = 40, B = 30, n = old.length, x = (i) => L + (i / (n - 1)) * (W - L - Rr), y = (v) => T + (1 - v / 50) * (H - T - B);
    let months = "", m = -1;
    old.forEach((r, i) => { const k = +r[0].slice(5, 7); if (k !== m && +r[0].slice(8) <= 7) months += `<text x="${x(i)}" y="${H - 9}">${k}월</text>`; m = k; });
    const flag = (iso, set, text, color, dy, anchor) => { const i = set.findIndex((r, k) => r[0] <= iso && (!set[k + 1] || set[k + 1][0] > iso)); return `<line x1="${x(i)}" x2="${x(i)}" y1="${y(set[i][1])}" y2="${T + dy}" stroke="${color}" stroke-width="1.5"/><circle cx="${x(i)}" cy="${y(set[i][1])}" r="4.5" fill="${color}" stroke="#fff" stroke-width="2"/><text class="v" x="${x(i) + (anchor === "end" ? 4 : -4)}" y="${T + dy - 7}" text-anchor="${anchor}">${text}</text>`; };
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="지난 겨울과 이번 겨울의 주간 독감 양성률. 이번 겨울은 8월 24일 주에 12%를 넘어 지난 겨울보다 8주 빨랐다. 좌우 방향키로 한 주씩 볼 수 있다.">
      ${[0, 10, 20, 30, 40].map((v) => `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="${v ? "#e3ebe5" : "#9dbfa6"}"/><text x="${L - 8}" y="${y(v) + 5}" text-anchor="end">${v}${v === 40 ? "%" : ""}</text>`).join("")}${months}
      <path d="${path(old.map((r, i) => [x(i), y(r[1])]))}" fill="none" stroke="${GRAY}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="${path(now.map((r, i) => [x(i), y(r[1])]))}" fill="none" stroke="${BLUE}" stroke-width="3" stroke-linejoin="round"/>
      ${flag("2026-09-11", now, small ? "올해 9.11" : "올해 유행주의보 9월 11일", BLUE, 0, small ? "middle" : "end")}${flag("2025-10-17", old, small ? "지난해 10.17" : "지난해 유행주의보 10월 17일", "#5b6a62", small ? 24 : 0, small ? "middle" : "start")}
      <line class="c" y1="${T}" y2="${H - B}" stroke="#4a5c53" stroke-dasharray="3 3"/></svg>`;
    const svg = box.firstChild, c = svg.querySelector(".c");
    scrub(svg, n, x, (i) => {
      c.setAttribute("x1", x(i)); c.setAttribute("x2", x(i));
      $("winterRead").innerHTML = `<b>${md((now[i] || old[i])[0])}</b><span><i class="key" style="background:${BLUE}"></i>올해 ${now[i] ? now[i][1] + "%" : "아직 자료 없음"}</span><span><i class="key" style="background:${GRAY}"></i>지난해 같은 때 ${old[i][1]}%</span>`;
    }, now.length - 1);
  }

  // ── 그림에서 숫자 읽기 ───────────────────────────
  const cv = $("report"), cx = cv.getContext("2d", { willReadFrequently: true });
  const RW = 480, RH = 230, FLOOR = 196, TOP = 40, N = 12, S = 2; // S: 선명하게 그리려고 두 배로 그린다
  const START = [10, 9, 12, 11, 16, 22, 34, 52, 60, 64, 62, 60];
  let bars = [...START], sweep = 1, raf = 0, drag = -1;
  const bx = (i) => 40 + i * 35, bh = (v) => Math.round((v / 100) * (FLOOR - TOP));

  cv.width = RW * S; cv.height = RH * S;

  const fs = (px) => Math.round(px * Math.max(1, RW / (cv.clientWidth || RW))); // 좁은 화면에서도 글자가 작아지지 않게

  function drawReport() {
    cx.setTransform(S, 0, 0, S, 0, 0);
    cx.fillStyle = "#fff"; cx.fillRect(0, 0, RW, RH);
    cx.strokeStyle = "#d9d9d9"; cx.lineWidth = 1;
    for (let k = 0; k <= 4; k++) { const y = FLOOR + .5 - (k * (FLOOR - TOP)) / 4; cx.beginPath(); cx.moveTo(30, y); cx.lineTo(RW - 14, y); cx.stroke(); }
    cx.fillStyle = "rgb(240,170,130)";
    bars.forEach((v, i) => cx.fillRect(bx(i), FLOOR - bh(v), 22, bh(v)));
    cx.fillStyle = "#555"; cx.font = `600 ${fs(14)}px "Plex KR",sans-serif`; cx.textAlign = "left"; cx.fillText("예시 그래프 (실제 자료 아님)", 30, 24);
    cx.font = `400 ${fs(13)}px "Plex KR",sans-serif`;
    cx.textAlign = "left"; cx.fillText("11주 전", bx(0), 219); cx.textAlign = "right"; cx.fillText("이번 주", bx(N - 1) + 22, 219);
  }

  function readReport() {
    drawReport();
    const out = window.ChartReader.read(cx.getImageData(0, 0, RW * S, RH * S).data, RW * S, RH * S);
    const edge = sweep * RW, seen = out.bars.filter((b) => b.x1 / S <= edge), top = Math.max(1, ...out.bars.map((b) => b.height));
    cx.save();
    cx.fillStyle = "rgba(22,33,29,.82)"; cx.globalAlpha = 1;
    seen.forEach((b, i) => {
      const isLast = i === out.bars.length - 1, isTop = b.height === top;
      cx.strokeStyle = isLast ? "#b32416" : isTop ? "#16211d" : "#1d4fb8"; cx.lineWidth = isLast || isTop ? 3 : 1.5;
      cx.strokeRect(b.x0 / S - 2, b.top / S - 2, (b.x1 - b.x0) / S + 4, b.height / S + 3);
      if (isLast || isTop) { cx.fillStyle = isLast ? "#b32416" : "#16211d"; cx.font = `700 ${fs(14)}px "Plex KR",sans-serif`; cx.textAlign = "center"; cx.fillText(b.height, (b.x0 + b.x1) / 2 / S, b.top / S - 8); }
    });
    if (sweep < 1) { cx.fillStyle = "rgba(29,79,184,.14)"; cx.fillRect(0, 0, edge, RH); cx.fillStyle = "#1d4fb8"; cx.fillRect(edge - 2, 0, 3, RH); }
    cx.restore();
    const now = out.bars[out.bars.length - 1];
    $("readNum").textContent = sweep < 1 ? "읽는 중" : `${Math.round(out.level)}점`;
    $("readWhy").textContent = sweep < 1 ? "주황색 점만 골라 막대 높이를 잽니다." : `이번 주 높이 ${now.height}픽셀 ÷ 가장 높은 주 ${top}픽셀`;
    $("thisWeek").value = bars[N - 1]; $("thisWeek").style.setProperty("--v", bars[N - 1] + "%");
  }

  function scan() {
    cancelAnimationFrame(raf);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { sweep = 1; return readReport(); }
    const t0 = performance.now();
    const tick = (t) => { sweep = Math.min(1, (t - t0) / 1100); readReport(); if (sweep < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  }

  const at = (e) => { const b = cv.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * RW, ((e.clientY - b.top) / b.height) * RH]; };
  const set = (e) => { const [, y] = at(e); bars[drag] = Math.max(4, Math.min(100, Math.round(((FLOOR - y) / (FLOOR - TOP)) * 100))); sweep = 1; readReport(); };
  cv.onpointerdown = (e) => { const [x] = at(e), i = Math.round((x - bx(0) - 11) / 35); if (i < 0 || i >= N) return; cancelAnimationFrame(raf); drag = i; cv.setPointerCapture(e.pointerId); $("raiseNote").textContent = ""; $("raisePast").setAttribute("aria-pressed", false); set(e); };
  cv.onpointermove = (e) => { if (drag >= 0) set(e); };
  cv.onpointerup = cv.onpointercancel = () => { drag = -1; };
  $("thisWeek").oninput = (e) => { cancelAnimationFrame(raf); bars[N - 1] = +e.target.value; sweep = 1; readReport(); };
  $("scan").onclick = scan;
  // 이번 주 막대는 그대로 두고 지난 최고 기록만 바꿔, 점수의 뜻이 달라지는 것을 보여 준다
  $("raisePast").onclick = () => {
    cancelAnimationFrame(raf);
    const up = bars[9] !== 100 || bars[N - 1] !== 60;
    bars = [...START]; if (up) bars[9] = 100;
    sweep = 1; readReport();
    $("raisePast").setAttribute("aria-pressed", up);
    $("raiseNote").textContent = up ? "이번 주 막대는 그대로인데 점수가 94점에서 60점으로 내려갔습니다." : "";
  };

  regions();
  function all() { overlay(); lag(); }
  $("lagBox").addEventListener("toggle", lag);
  let w = 0;
  new ResizeObserver(() => { if ($("overlay").clientWidth !== w) { w = $("overlay").clientWidth; all(); } }).observe($("overlay"));
  let ww = 0;
  new ResizeObserver(() => { if ($("winter").clientWidth !== ww) { ww = $("winter").clientWidth; if (ww) { winter(); readReport(); } } }).observe($("winter"));
  readReport();
  if (document.fonts) document.fonts.ready.then(readReport);
  new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); scan(); } }, { threshold: .6 }).observe(cv);
})();
