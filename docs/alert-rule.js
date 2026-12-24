// pipeline/scorer.py 의 기본 경보 규칙을 화면에서 만져 볼 수 있게 옮긴 것.
// 두 규칙이 같은지는 tests/test_results_page.py 가 확인한다.
(function (root) {
  const WEIGHTS = { shopping: 0.35, sewage: 0.4, search: 0.25 };
  const SIGNAL_MIN = 30; // 신호 하나가 "올랐다"고 보는 기준
  const SIGNALS_NEEDED = 2; // 함께 올라야 하는 신호 수
  const LEVELS = [
    [75, "RED"],
    [55, "ORANGE"],
    [30, "YELLOW"],
  ];

  function evaluate(shopping, sewage, search) {
    const score = WEIGHTS.shopping * shopping + WEIGHTS.sewage * sewage + WEIGHTS.search * search;
    const raised = [shopping, sewage, search].filter((v) => v >= SIGNAL_MIN).length;
    const hit = LEVELS.find(([min]) => score >= min);
    const byScore = hit ? hit[1] : "GREEN";
    const blocked = byScore !== "GREEN" && raised < SIGNALS_NEEDED;
    return { score, raised, byScore, blocked, level: blocked ? "GREEN" : byScore };
  }

  root.AlertRule = { evaluate, WEIGHTS, SIGNAL_MIN, SIGNALS_NEEDED };
  if (typeof module !== "undefined") module.exports = root.AlertRule;
})(typeof window !== "undefined" ? window : globalThis);
