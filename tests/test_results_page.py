"""설치 없이 보는 결과 페이지(docs/)가 원본 결과, 실제 경보 규칙과 같은지 확인한다."""

from __future__ import annotations

import io
import json
import shutil
import subprocess
from datetime import date
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from analysis import flu_forecast
from analysis.flu_forecast import RESULT, add_to_log, features, read_series, score_log
from pipeline import scorer
from pipeline.collectors.kowas_parser import parse_chart
from scripts.build_results_data import TARGET, build

DOCS = Path(__file__).resolve().parent.parent / "docs"


def test_results_data_matches_outputs() -> None:
    assert TARGET.read_text(encoding="utf-8") == build()


@pytest.mark.skipif(shutil.which("node") is None, reason="node 필요")
def test_page_rule_matches_scorer() -> None:
    grid = [0, 10, 29, 30, 31, 45, 55, 75, 95, 100]
    cases = [(a, b, c) for a in grid for b in grid for c in grid]
    script = (
        f"const r=require({json.dumps(str(DOCS / 'alert-rule.js'))});"
        f"const cases={json.dumps(cases)};"
        "console.log(JSON.stringify(cases.map(c=>{const o=r.evaluate(...c);return [o.score,o.level]})))"
    )
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True).stdout
    w1, w2, w3 = scorer._load_weights()
    for (l1, l2, l3), (score, level) in zip(cases, json.loads(out), strict=True):
        expected = w1 * l1 + w2 * l2 + w3 * l3
        assert score == pytest.approx(expected)
        assert level == scorer.determine_alert_level(expected, l1, l2, l3), (l1, l2, l3)


@pytest.mark.skipif(shutil.which("node") is None, reason="node 필요")
def test_page_chart_reader_matches_parser() -> None:
    """페이지의 막대 읽기가 실제 하수 보고서 판독 코드와 같은 값을 내는지 확인한다."""
    rng = np.random.default_rng(7)
    charts, expected = [], []
    for _ in range(12):
        image = np.full((90, 160, 3), 255, dtype=np.uint8)
        for i in range(int(rng.integers(2, 11))):
            top = int(rng.integers(5, 78))
            image[top:80, 6 + i * 14 : 14 + i * 14] = (240, 170, 130)
        level, count = parse_chart(Image.fromarray(image), "influenza")
        rgba = np.dstack([image, np.full(image.shape[:2], 255, dtype=np.uint8)])
        charts.append(rgba.flatten().tolist())
        expected.append((level, count))
    script = (
        f"const r=require({json.dumps(str(DOCS / 'chart-reader.js'))});"
        "let t='';process.stdin.on('data',d=>t+=d).on('end',()=>console.log(JSON.stringify("
        "JSON.parse(t).map(c=>{const o=r.read(c,160,90);return [o.level,o.bars.length]}))))"
    )
    out = subprocess.run(
        ["node", "-e", script], input=json.dumps(charts), capture_output=True, text=True, check=True
    ).stdout
    for (level, count), (page_level, page_count) in zip(expected, json.loads(out), strict=True):
        assert page_count == count
        assert page_level == pytest.approx(level, abs=0.01)


def read_live() -> dict:
    return json.loads((DOCS / "flu-live.js").read_text(encoding="utf-8").split("window.FLU_LIVE=", 1)[1].rstrip(";\n"))


@pytest.mark.skipif(shutil.which("node") is None, reason="node 필요")
def test_page_forecast_matches_analysis() -> None:
    """브라우저가 계산한 4주 예보가 analysis/flu_forecast.py 의 예보와 같은지 확인한다."""
    script = (
        f"const f=require({json.dumps(str(DOCS / 'forecast.js'))});"
        "let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{const l=JSON.parse(t);"
        "console.log(JSON.stringify(f.predict(l,l.history)))})"
    )
    live = read_live()
    out = subprocess.run(
        ["node", "-e", script], input=json.dumps(live), capture_output=True, text=True, check=True
    ).stdout
    for (_, *expected), page in zip(live["ahead"], json.loads(out), strict=True):
        assert page[:3] == pytest.approx(expected, abs=0.06)


def test_features_do_not_see_the_future() -> None:
    """뒤의 값을 지워도 그 주의 입력이 같아야 한다."""
    s = read_series()
    for i in (200, 400, 600, len(s) - 5):
        z = s.filled.copy()
        z[i + 1 :] = np.nan
        np.testing.assert_array_equal(features(z, s.days, i), s.x[i])


def test_replay_shows_what_really_happened() -> None:
    s = read_series()
    actual = {d.isoformat(): v for d, v in zip(s.days, s.pct, strict=True)}
    for day, value, _ in json.loads(RESULT.read_text(encoding="utf-8"))["replay"]:
        assert (value is None and np.isnan(actual[day])) or value == pytest.approx(actual[day], abs=0.051)


def test_claims_on_page_match_scores() -> None:
    """페이지 문장에 적은 성적이 실제 채점 결과와 같은지 확인한다."""
    page = (DOCS / "index.html").read_text(encoding="utf-8")
    scores = json.loads(RESULT.read_text(encoding="utf-8"))
    horizons, onset = scores["horizons"], scores["onset"]
    assert all(r["model"] < r["last"] for r in horizons.values())
    assert 0.30 < 1 - horizons["4"]["model"] / horizons["4"]["last"] < 0.37
    lost = [year for year, (model, last) in horizons["4"]["seasons"].items() if model >= last]
    assert lost == ["2016", "2022"] and "2016년과 2022년 겨울에 졌습니다" in page
    assert (sum(o["lead"] > 0 for o in onset), len(onset)) == (10, 11) and "겨울 11번 중 10번은 먼저 알았습니다" in page
    assert np.median([o["lead"] for o in onset]) == 3 and "보통 3주 빨랐습니다" in page
    assert sum(o["false_weeks"] for o in onset) == 6 and "모두 합쳐 6주" in page
    covered = [round(r["in_band"]) for r in horizons.values()]
    assert f"{min(covered)}~{max(covered)}%가 들어왔습니다" in page


def test_sewage_claims_match_data() -> None:
    page = (DOCS / "index.html").read_text(encoding="utf-8")
    rows = json.loads("{" + TARGET.read_text(encoding="utf-8").split("{", 1)[1].rstrip().rstrip(";"))["sewage"]
    winter = [r for r in rows if "2025-08-01" <= r[0] < "2026-04-20"]

    def half(column: int) -> str:
        return next(r[0] for r in winter if r[column] >= max(x[column] for x in winter) / 2)

    assert (half(3), half(2)) == ("2025-11-03", "2025-11-24") and "독감이 11월 3일, 하수가 11월 24일" in page


def test_log_keeps_first_forecast(tmp_path: Path) -> None:
    """같은 주의 예보는 한 번만 남고, 실제 값이 나오면 채점된다."""
    log, live = tmp_path / "log.csv", read_live()
    add_to_log(log, live, date(2026, 12, 23))
    changed = {**live, "ahead": [[target, 1.0, 0.0, 2.0] for target, *_ in live["ahead"]]}
    add_to_log(log, changed, date(2026, 12, 30))
    s = read_series()
    rows = score_log(log, s)
    assert len(rows) == 4 and rows[0][4] == live["ahead"][0][1]
    s.days[-1] = date.fromisoformat(live["ahead"][0][0])
    assert score_log(log, s)[0][8] == pytest.approx(s.pct[-1], abs=0.051)


def test_weekly_run_adds_data_and_scores(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """매주 도는 작업: 새 주를 받으면 지난 예보를 채점하고 새 예보를 덧붙인다."""
    base = flu_forecast.SERIES.read_text(encoding="utf-8").splitlines()[1:]
    rows = [line.split(",") for line in [*base, "2026-12-21,300,90"]]

    def respond(url: str, timeout: int) -> io.BytesIO:
        assert "COUNTRY_CODE" in url and timeout
        body = "ISO_WEEKSTARTDATE,SPEC_PROCESSED_NB,INF_ALL\n" + "".join(f"{d}T00:00:00Z,{a},{b}\n" for d, a, b in rows)
        return io.BytesIO(body.encode())

    monkeypatch.setattr(flu_forecast.urllib.request, "urlopen", respond)
    flu_forecast.weekly(tmp_path)
    latest = json.loads((tmp_path / "latest.json").read_text(encoding="utf-8"))
    assert latest["week"] == "2026-12-21" and len(latest["log"]) == 8
    assert latest["log"][0][3] == "2026-12-21" and latest["log"][0][8] == 30.0
    rows = rows[:50]
    with pytest.raises(RuntimeError):
        flu_forecast.weekly(tmp_path)
