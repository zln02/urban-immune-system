// 실제 겨울 세 번을 한 주씩 다시 그리는 기록 장치.
// 신호 세 개만 먼저 보이고, 독감 양성률은 경보를 누른 뒤에 공개한다.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const DATA = window.RESULTS.seasons;
  const DAY = 86400000;

  const SEASONS = [
    {
      key: "2017-18", name: "2017년 겨울", official: "2017-12-01",
      hint: "여름부터 시작합니다. 신호가 심상치 않다 싶으면 누르세요.",
      title: "쇼핑이 먼저 움직인 겨울",
      story: "감기약 관련 쇼핑은 10월부터 올랐고, 독감 양성률은 11월 말에야 뛰었습니다. 이 겨울만 보면 쇼핑을 믿으면 될 것 같습니다.",
    },
    {
      key: "2018-19", name: "2018년 겨울", official: "2018-11-16",
      hint: "지난겨울에 배운 대로 해 보세요.",
      title: "검색이 기록지를 벗어난 겨울",
      story: "12월 24일 주에 검색량이 폭증했습니다. 그런데 양성률은 앞 주와 비슷했습니다. 그 무렵 독감 치료제 부작용을 걱정하는 보도가 이어졌습니다. 병이 아니라 뉴스에 반응한 것으로 보입니다.",
    },
    {
      key: "2025-26", name: "2025년 겨울", official: "2025-10-17",
      hint: "하수 바이러스 농도가 새로 들어왔습니다. 이번에는 신호가 세 개입니다.",
      title: "쇼핑이 조용했던 겨울",
      story: "독감은 예년보다 이른 10월에 번지기 시작했습니다. 그런데 쇼핑 신호는 거의 움직이지 않았습니다. 새로 들어온 하수도 11월이 되어서야 올랐습니다.",
    },
  ];
  SEASONS.forEach((s) => {
    s.rows = DATA[s.key];
    s.officialAt = s.rows.filter((r) => Date.parse(r[0]) <= Date.parse(s.official)).length - 1;
  });

  const LANES = [
    { name: "감기 관련 검색량", col: 3, ink: "#a02c8e", lit: "#f0a6e2" },
    { name: "감기약 관련 쇼핑", col: 2, ink: "#1d4fb8" },
    { name: "하수 바이러스 농도", col: 4, ink: "#a86a00", max: 120000 },
    { name: "독감 양성률", col: 1, ink: "#16211d", max: 84, flu: true },
  ];

  const cv = $("paper"), cx = cv.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const state = { i: 0, t: 0, mode: "idle", alarm: null, flu: 0, shake: 0, results: [] };
  let W = 0, H = 0, G = {}, last = 0;

  const season = () => SEASONS[state.i];
  const end = () => season().rows.length - 1;
  const monday = (i) => new Date(season().rows[Math.max(0, Math.min(end(), i))][0]);
  const weekLabel = (i) => { const d = monday(i); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 주`; };

  function layout() {
    W = cv.clientWidth;
    const small = W < 640;
    // [위 여백, 신호 칸, 양성률 칸] 화면 높이에 맞춰 단추까지 한눈에 보이게 한다
    const size = small ? (innerHeight < 700 ? [84, 50, 68] : [84, 62, 82])
      : innerHeight < 480 ? [64, 36, 50] : innerHeight < 720 ? [64, 50, 66] : innerHeight < 880 ? [84, 62, 80] : [104, 84, 108];
    G = { top: size[0], lane: size[1], flu: size[2], foot: 26, left: 14, right: small ? 14 : 22 };
    H = G.top + 22 + G.lane * 3 + G.flu + G.foot;
    const dpr = Math.min(3, devicePixelRatio || 1);
    cv.style.height = H + "px";
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
    // 시작 단추가 첫 화면 밖이면 기록지 위에도 하나 보여 준다
    if (state.mode === "idle") $("early").hidden = $("alarm").getBoundingClientRect().bottom - $("machine").getBoundingClientRect().top <= innerHeight;
  }

  const X = (t) => G.left + 8 + (t / end()) * (W - G.left - G.right - 16);
  // 하수 자료가 없던 해에는 칸을 두 개만 쓰고, 남는 높이를 나눠 갖는다
  const hasSewage = () => season().key === "2025-26";
  const shown = () => (hasSewage() ? [0, 1, 2, 3] : [0, 1, 3]);
  const laneH = (n) => (n === 3 ? G.flu : hasSewage() ? G.lane : G.lane * 1.5);
  const base = (n) => G.top + 22 + (n === 3 ? G.lane * 3 + G.flu : laneH(n) * (n + 1)) - 9;
  const Y = (n, v) => base(n) - (v / (LANES[n].max || 100)) * (laneH(n) - 20);

  function valueAt(col, t) {
    const rows = season().rows, a = Math.floor(t), f = t - a;
    let p = rows[a][col], q = rows[Math.min(end(), a + 1)][col];
    if (p == null) p = q; if (q == null) q = p;
    return p == null ? null : p + (q - p) * f;
  }

  function trace(n, upto) {
    const c = LANES[n].col, rows = season().rows;
    cx.beginPath();
    let pen = false;
    for (let i = 0; i <= Math.floor(upto); i++) {
      if (rows[i][c] == null) continue;
      cx[pen ? "lineTo" : "moveTo"](X(i), Y(n, rows[i][c])); pen = true;
    }
    const v = valueAt(c, upto);
    if (v != null && pen) cx.lineTo(X(upto), Y(n, v));
    cx.lineJoin = cx.lineCap = "round";
    cx.stroke();
  }

  function mark(t, color) {
    cx.strokeStyle = color; cx.lineWidth = 1.5;
    cx.beginPath(); cx.moveTo(X(t), G.top + 22); cx.lineTo(X(t), H - G.foot); cx.stroke();
  }

  function stamp(t, text, date, y, color, tilt, left) {
    const x = X(t), small = W < 640;
    cx.save();
    cx.font = `700 ${small ? 13 : 15}px ${FONT}`;
    const w = Math.max(cx.measureText(text).width, cx.measureText(date).width) + 18, h = small ? 40 : 46;
    let px = x + 8; if (px + w > W - 10 || (left && x - w - 8 > 122)) px = x - w - 8; // 급등하는 선을 가리지 않게
    cx.translate(px + w / 2, y + h / 2); cx.rotate(tilt);
    cx.fillStyle = "#fbfdf9"; cx.globalAlpha = .94; cx.fillRect(-w / 2, -h / 2, w, h); cx.globalAlpha = 1;
    cx.strokeStyle = color; cx.lineWidth = 2.5; cx.strokeRect(-w / 2, -h / 2, w, h);
    cx.fillStyle = color; cx.textAlign = "center"; cx.fillText(text, 0, -3);
    cx.font = `600 ${small ? 12 : 13}px ${FONT}`; cx.fillText(date, 0, h / 2 - 8);
    cx.restore();
  }

  const FONT = '"Plex KR","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';

  function draw() {
    const s = season(), rows = s.rows, small = W < 640;
    cx.clearRect(0, 0, W, H);

    // 종이
    cx.fillStyle = "#fdfefc"; cx.fillRect(0, G.top, W, H - G.top);
    cx.fillStyle = "rgba(20,40,34,.10)"; cx.fillRect(0, G.top, W, 3);
    cx.strokeStyle = "#dbe9dc"; cx.lineWidth = 1;
    cx.beginPath();
    for (let i = 0; i <= end(); i++) { const x = Math.round(X(i)) + .5; cx.moveTo(x, G.top + 22); cx.lineTo(x, H - G.foot); }
    for (const n of shown()) for (let k = 1; k < 4; k++) {
      const y = Math.round(base(n) - k * (laneH(n) - 20) / 3) + .5; cx.moveTo(G.left, y); cx.lineTo(W - G.right, y);
    }
    cx.stroke();
    cx.strokeStyle = "#9dbfa6"; cx.beginPath();
    for (const n of shown()) { const y = Math.round(base(n)) + .5; cx.moveTo(G.left, y); cx.lineTo(W - G.right, y); }
    cx.stroke();
    // 달 표시와 구멍
    cx.font = `600 ${small ? 12 : 13}px ${FONT}`; cx.fillStyle = "#4b6a56"; cx.textAlign = "left";
    let m = -1;
    rows.forEach((r, i) => {
      const d = new Date(r[0]), mm = d.getUTCMonth() + 1;
      if (mm !== m && d.getUTCDate() <= 7) {
        cx.fillText(`${mm}월`, X(i) + 3, H - G.foot + 17);
        cx.strokeStyle = "#9dbfa6"; cx.beginPath(); cx.moveTo(Math.round(X(i)) + .5, G.top + 22); cx.lineTo(Math.round(X(i)) + .5, H - G.foot + 16); cx.stroke();
      }
      m = mm;
    });
    cx.fillStyle = "#18302b";
    for (let x = 12; x < W; x += 24) { cx.beginPath(); cx.arc(x, G.top + 11, 3.4, 0, 7); cx.fill(); }

    // 이름표
    shown().forEach((n) => {
      const L = LANES[n], y = base(n) - laneH(n) + 21;
      cx.font = `600 ${small ? 13 : 14}px ${FONT}`; cx.fillStyle = L.ink; cx.textAlign = "left";
      cx.fillText(L.name, G.left + 6, y + 3);
    });

    // 가려진 양성률
    const open = state.mode === "flu" || state.mode === "done";
    if (!open) {
      const y0 = base(3) - G.flu + 32;
      cx.save(); cx.beginPath(); cx.rect(G.left, y0, W - G.left - G.right, base(3) - y0); cx.clip();
      cx.fillStyle = "#e6efe5"; cx.fillRect(0, y0, W, H);
      cx.strokeStyle = "#cddccf"; cx.lineWidth = 5; cx.beginPath();
      for (let x = -80; x < W; x += 16) { cx.moveTo(x, base(3)); cx.lineTo(x + 80, y0); } cx.stroke();
      cx.restore();
      cx.font = `600 ${small ? 13 : 14}px ${FONT}`; cx.textAlign = "center"; cx.fillStyle = "#3c5246";
      const msg = "경보를 울리면 공개합니다", tw = cx.measureText(msg).width + 20;
      cx.fillStyle = "#fdfefc"; cx.fillRect(W / 2 - tw / 2, (y0 + base(3)) / 2 - 14, tw, 27);
      cx.fillStyle = "#3c5246"; cx.fillText(msg, W / 2, (y0 + base(3)) / 2 + 5);
    }

    // 잉크
    const live = state.mode !== "idle";
    if (live) {
      for (const n of shown().filter((k) => k < 3)) {
        cx.lineWidth = small ? 2 : 2.4; cx.strokeStyle = LANES[n].ink;
        cx.save(); cx.beginPath(); cx.rect(0, G.top, W, H); cx.clip(); trace(n, state.t); cx.restore();
        if (LANES[n].lit) { // 종이 밖으로 나간 부분
          cx.save(); cx.beginPath(); cx.rect(0, 0, W, G.top); cx.clip();
          cx.strokeStyle = LANES[n].lit; cx.lineWidth = 3; trace(n, state.t); cx.restore();
        }
      }
    }
    if (open) {
      const n = 3, u = state.flu;
      cx.save(); cx.beginPath(); cx.rect(0, 0, X(u) + 1, H); cx.clip();
      cx.beginPath(); cx.moveTo(X(0), base(n));
      rows.forEach((r, i) => { const v = r[1] == null ? valueAt(1, i) : r[1]; cx.lineTo(X(i), Y(n, v)); });
      cx.lineTo(X(end()), base(n)); cx.closePath(); cx.fillStyle = "rgba(22,33,29,.12)"; cx.fill();
      cx.restore();
      cx.lineWidth = small ? 2.4 : 2.8; cx.strokeStyle = LANES[3].ink; trace(3, u);
      if (state.mode === "done") {
        const pk = rows.reduce((a, r, i) => ((r[1] || 0) > (rows[a][1] || 0) ? i : a), 0);
        cx.fillStyle = "#16211d"; cx.font = `700 ${small ? 13 : 14}px ${FONT}`; cx.textAlign = "center";
        cx.beginPath(); cx.arc(X(pk), Y(3, rows[pk][1]), 4.5, 0, 7); cx.fill();
        cx.fillText(`최고 ${Math.round(rows[pk][1])}%`, X(pk), Y(3, rows[pk][1]) - 10);
      }
    }

    // 도장
    const y1 = G.top + 27;
    if (state.mode === "done") mark(s.officialAt, "#16211d");
    if (state.alarm != null) mark(state.alarm, "#c4281a");
    if (state.mode === "done") stamp(s.officialAt, "공식 유행주의보", officialLabel(s), hasSewage() ? base(1) - laneH(1) + 12 : base(1) - (small ? 44 : 50), "#16211d", .012);
    if (state.alarm != null) stamp(state.alarm, "내 경보", weekLabel(state.alarm), y1, "#c4281a", -.035, true);

    // 펜
    if (state.mode !== "done") {
      shown().forEach((n) => {
        const L = LANES[n];
        if (L.flu !== (state.mode === "flu")) if (L.flu || state.mode === "flu") return;
        const t = L.flu ? state.flu : state.t, v = valueAt(L.col, t);
        if (v == null) return;
        const over = Y(n, v) < 16, rest = live || still ? 0 : Math.sin(performance.now() / 420 + n * 1.7) * 2.2;
        const x = X(t) + (over && !still ? Math.sin(performance.now() / 14) * 3 : 0), y = Math.max(16, Y(n, v)) - 1 + rest;
        cx.save(); cx.translate(x, y);
        cx.fillStyle = y < G.top ? "#dfe9e4" : "#33423c";
        cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(7, -13); cx.lineTo(24, -26); cx.lineTo(29, -19); cx.lineTo(13, -6); cx.closePath(); cx.fill();
        cx.fillStyle = L.lit && y < G.top ? L.lit : L.ink; cx.beginPath(); cx.arc(0, 0, 3.6, 0, 7); cx.fill();
        cx.restore();
      });
    }
  }

  const officialLabel = (s) => { const d = new Date(s.official); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };

  // ── 진행 ──────────────────────────────────────────
  function readout() {
    const i = Math.floor(state.t);
    $("season").textContent = season().name;
    $("week").textContent = state.mode === "idle" ? "대기 중" : weekLabel(i);
    $("deck").classList.toggle("done", state.mode === "done");
    $("lamp").dataset.on = state.alarm != null ? "1" : "0";
    const playing = state.mode === "run" || state.mode === "pause", idle = state.mode === "idle";
    $("alarm").disabled = !(playing || idle);
    $("alarmText").innerHTML = idle ? "시작" : "경보<br>울리기";
    $("pause").hidden = !(state.mode === "run" || state.mode === "pause");
    $("step").hidden = state.mode !== "pause";
    $("pause").textContent = state.mode === "pause" ? "이어서 보기" : "잠깐 멈추기";
  }

  function say(title, body, button) {
    $("deckTitle").textContent = title;
    $("deckBody").innerHTML = body;
    $("next").hidden = !button;
    if (button) $("next").textContent = button;
  }

  function start(i) {
    $("early").hidden = true;
    Object.assign(state, { i, t: 0, mode: still ? "pause" : "run", alarm: null, flu: 0 });
    say(season().name, season().hint);
    readout(); draw();
    $("alarm").focus({ preventScroll: true });
    const box = $("machine").getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight) $("machine").scrollIntoView({ behavior: still ? "auto" : "smooth", block: innerHeight > box.height ? "center" : "end" });
  }

  function ring() {
    if (state.mode !== "run" && state.mode !== "pause") return;
    state.alarm = Math.floor(state.t);
    state.mode = "rush"; state.hold = 0;
    say("경보를 울렸습니다", "남은 겨울을 마저 그립니다.");
    readout();
    if (still) finish();
  }

  function verdict() {
    const s = season();
    if (state.alarm == null) return { weeks: null, text: "경보를 울리지 않았습니다" };
    const weeks = s.officialAt - state.alarm, pos = valueAt(1, state.alarm);
    const text = weeks > 8 ? `${weeks}주 일찍, 너무 빨랐습니다` : weeks > 0 ? `질병관리청보다 ${weeks}주 빨랐습니다` : weeks === 0 ? "질병관리청과 같은 주에 울렸습니다" : `질병관리청보다 ${-weeks}주 늦었습니다`;
    return { weeks, text, pos };
  }

  function finish() {
    state.mode = "done"; state.t = end(); state.flu = end();
    const s = season(), v = verdict();
    state.results[state.i] = v;
    const pos = v.pos == null ? "" : `<p>경보를 울린 주의 독감 검사 양성률은 <b>${v.pos < 1 ? "1% 미만" : Math.round(v.pos) + "%"}</b>였습니다.${v.weeks > 8 ? " 이때 울리면 헛경보에 가깝습니다." : v.weeks > 0 && v.pos < 3 ? " 아직 독감이 거의 없던 때라, 알아챈 것인지 운이 좋았던 것인지는 알기 어렵습니다." : ""}</p>`;
    say(v.text, `${pos}<p><b>${s.title}.</b> ${s.story}</p>`, state.i < 2 ? `다음은 ${SEASONS[state.i + 1].name}` : "세 겨울 결과 보기");
    readout(); draw();
    showDeck();
  }

  function showDeck() {
    $("next").focus({ preventScroll: true });
    if ($("deck").getBoundingClientRect().bottom > innerHeight) $("deck").scrollIntoView({ behavior: still ? "auto" : "smooth", block: "end" });
  }

  function summary() {
    const short = (r) => (!r || r.weeks == null ? "울리지 않음" : r.weeks > 0 ? `${r.weeks}주 빠름` : r.weeks === 0 ? "같은 주" : `${-r.weeks}주 늦음`);
    say("세 겨울 모두 먼저 알려 준 신호는 없었습니다",
      `<ol class="tally">${SEASONS.map((s, i) => `<li><span>${s.name}<small>${s.title}</small></span><b>${short(state.results[i])}</b></li>`).join("")}</ol>`, "처음부터 다시");
    state.over = true;
    showDeck();
  }

  $("next").onclick = () => {
    if (state.over) { state.over = false; state.results = []; return start(0); }
    if (state.i < 2) return start(state.i + 1);
    summary();
  };
  $("alarm").onclick = () => (state.mode === "idle" ? start(0) : ring());
  $("early").onclick = () => start(0);
  $("pause").onclick = () => { state.mode = state.mode === "pause" ? "run" : "pause"; readout(); };
  $("step").onclick = () => { advance(1); readout(); draw(); };

  function advance(weeks) {
    state.t = Math.min(end(), state.t + weeks);
    if (state.t >= end()) { state.mode = "flu"; state.flu = still ? end() : 0; if (still) finish(); }
  }

  function frame(now) {
    const dt = Math.min(60, now - last) / 1000; last = now;
    if (state.mode === "run") advance(dt * (valueAt(3, state.t) > 110 ? 0.8 : 1.9));
    else if (state.mode === "rush") {
      const top = valueAt(3, state.t) > 300; // 기록지를 벗어나면 잠시 멈춰 보여 준다
      if (top && !state.hold) say("검색량이 기록지를 벗어났습니다", "<p>독감이 갑자기 몇 배로 늘어난 걸까요?</p>");
      if (top) state.hold += dt;
      if (!top || state.hold > 2.2) advance(dt * (valueAt(3, state.t) > 110 ? 4 : 11));
    } else if (state.mode === "flu") { state.flu = Math.min(end(), state.flu + dt * 17); if (state.flu >= end()) finish(); }
    if (["run", "rush", "flu"].includes(state.mode)) { readout(); draw(); }
    else if (state.mode === "idle" && !still) draw();
    requestAnimationFrame(frame);
  }

  new ResizeObserver(layout).observe(cv.parentElement);
  layout(); readout();
  if (document.fonts) document.fonts.ready.then(draw);
  requestAnimationFrame(frame);
  window.__recorder = { state, start, ring, finish };
})();
