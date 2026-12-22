// pipeline/collectors/kowas_parser.py 의 parse_chart(influenza)를 옮긴 것.
// 보고서 속 막대그래프 그림에서 주황색 픽셀만 골라 막대 높이를 잰다.
// 두 코드가 같은 답을 내는지는 tests/test_results_page.py 가 확인한다.
(function (root) {
  const RANGE = { r: [210, 255], g: [140, 200], b: [100, 170] };
  const MIN_PIXELS = 3; // 한 세로줄에 이만큼은 있어야 막대로 본다

  const isBar = (d, i) =>
    d[i] >= RANGE.r[0] && d[i] <= RANGE.r[1] && d[i + 1] >= RANGE.g[0] && d[i + 1] <= RANGE.g[1] && d[i + 2] >= RANGE.b[0] && d[i + 2] <= RANGE.b[1];

  /** data: RGBA 배열. 반환 { level: 이번 주 / 최고 (0~100), bars: [{x0, x1, top, bottom, height}] } */
  function read(data, width, height) {
    const count = new Array(width).fill(0);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (isBar(data, (y * width + x) * 4)) count[x]++;

    const groups = [];
    let start = -1, prev = -1;
    for (let x = 0; x < width; x++) {
      if (count[x] < MIN_PIXELS) continue;
      if (start < 0) start = x;
      else if (x - prev > 2) { groups.push([start, prev]); start = x; }
      prev = x;
    }
    if (start >= 0) groups.push([start, prev]);

    const bars = groups.map(([x0, x1]) => {
      let top = -1, bottom = -1;
      for (let y = 0; y < height; y++) for (let x = x0; x <= x1; x++) if (isBar(data, (y * width + x) * 4)) { if (top < 0) top = y; bottom = y; break; }
      return { x0, x1, top, bottom, height: top < 0 ? 0 : bottom - top + 1 };
    });
    const max = bars.reduce((m, b) => Math.max(m, b.height), 0);
    return { level: max ? (bars[bars.length - 1].height / max) * 100 : 0, bars };
  }

  root.ChartReader = { read };
  if (typeof module !== "undefined") module.exports = root.ChartReader;
})(typeof window !== "undefined" ? window : globalThis);
