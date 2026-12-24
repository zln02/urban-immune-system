"""결과 페이지(docs/index.html)가 읽는 docs/results-data.js 를 만든다.

analysis/outputs 의 검증 결과에서 화면에 쓰는 값만 옮긴다. 값을 손으로 고치지 않는다.

    python scripts/build_results_data.py          # 다시 만들기
    python scripts/build_results_data.py --check  # 원본과 같은지만 확인
"""

from __future__ import annotations

import csv
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUTS = ROOT / "analysis" / "outputs"
TARGET = ROOT / "docs" / "results-data.js"


def load_seasons() -> dict[str, list[list[float | str | None]]]:
    """세 겨울의 주간 자료. 한 줄은 [주 시작일, 양성률(%), 쇼핑, 검색, 하수]."""
    seasons: dict[str, list[list[float | str | None]]] = {}
    with (OUTPUTS / "season_replay.csv").open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            tested = int(row["flu_tested"])
            positivity = round(int(row["flu_positive"]) / tested * 100, 1) if tested else None
            sewage = float(row["sewage"]) if row["sewage"] else None
            seasons.setdefault(row["season"], []).append(
                [row["week_start"], positivity, int(row["shopping"]), int(row["search"]), sewage]
            )
    return seasons


def load_flunet() -> list[tuple[date, float]]:
    """WHO FluNet 한국 주간 독감 양성률(%)."""
    with (OUTPUTS / "who_flunet_kor.csv").open(encoding="utf-8") as f:
        return [
            (date.fromisoformat(r["week_start"]), round(int(r["flu_positive"]) / int(r["flu_tested"]) * 100, 2))
            for r in csv.DictReader(f)
            if int(r["flu_tested"])
        ]


def load_sewage(flunet: list[tuple[date, float]]) -> list[list[float | str]]:
    """전국 하수 농도와 양성률을 같은 주끼리 묶는다. 한 줄은 [주 시작일, 양성률, 농도(copies/mL), 양성률 3주 평균]."""
    with (OUTPUTS / "kowas_national_influenza.csv").open(encoding="utf-8") as f:
        levels = {r["week_start"]: int(r["copies_per_ml"]) for r in csv.DictReader(f)}
    return [
        [d.isoformat(), v, levels[d.isoformat()], round(sum(x for _, x in flunet[i - 2 : i + 1]) / 3, 2)]
        for i, (d, v) in enumerate(flunet)
        if d.isoformat() in levels
    ]


def load_regions() -> dict[str, list[int]]:
    """최신 보고서의 시·도별 26주. 각 지역의 최고를 100으로 본 값이라 지역끼리 비교하지 않는다."""
    with (OUTPUTS / "kowas_regions_latest.csv").open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    return {name: [int(r[name]) for r in rows] for name in rows[0] if name != "week_start"}


def load_winters(flunet: list[tuple[date, float]]) -> dict[str, list[list[float | str]]]:
    """지난 겨울과 이번 겨울을 같은 ISO 주(30주차부터 이듬해 9주차)로 맞춘다."""
    winters: dict[str, list[list[float | str]]] = {"last": [], "now": []}
    for day, value in flunet:
        if date(2025, 7, 21) <= day < date(2026, 3, 1):
            winters["last"].append([day.isoformat(), round(value, 1)])
        elif day >= date(2026, 7, 20):
            winters["now"].append([day.isoformat(), round(value, 1)])
    return winters


def build() -> str:
    clinical = json.loads((OUTPUTS / "clinical_validation_real.json").read_text(encoding="utf-8"))

    forecast = [
        {
            "weeks": int(horizon[1:]),
            "model": round(result["mae_model"], 2),
            "last": round(result["mae_persist"], 2),
            "n": result["n_oos"],
        }
        for horizon, result in clinical["forecast_skill"].items()
    ]
    flunet = load_flunet()
    lag = json.loads((OUTPUTS / "sewage_forecast.json").read_text(encoding="utf-8"))
    data = {
        "seasons": load_seasons(),
        "sewage": load_sewage(flunet),
        "winters": load_winters(flunet),
        "regions": load_regions(),
        "forecast": forecast,
        "lag": {"raw": lag["lead_lag"], "same": lag["lead_lag_same_mean"], "leftover": lag["leftover"]},
        "scores": json.loads((OUTPUTS / "flu_forecast.json").read_text(encoding="utf-8")),
    }
    lines = [json.dumps({key: value}, ensure_ascii=False, separators=(",", ":"))[1:-1] for key, value in data.items()]
    body = "{\n" + ",\n".join(lines) + "\n}"
    return f"// scripts/build_results_data.py 가 만든 파일. 직접 고치지 않는다.\nwindow.RESULTS = {body};\n"


def main() -> int:
    text = build()
    if "--check" in sys.argv:
        same = TARGET.exists() and TARGET.read_text(encoding="utf-8") == text
        print("같음" if same else "다름: python scripts/build_results_data.py 를 다시 실행하세요")
        return 0 if same else 1
    TARGET.write_text(text, encoding="utf-8")
    print(f"만듦: {TARGET.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
