"""하수 농도를 넣으면 독감 양성률을 더 잘 맞히는지 확인한다.

매주 그때까지의 자료로만 새로 학습해 1~4주 뒤를 예측하고 실제 값과 비교한다(미래 자료를 쓰지 않음).
비교 상대는 "이번 주 값이 그대로 이어진다"고 보는 방법이다.
하수 값은 3주 평균이라, 양성률도 3주 평균으로 맞춰 앞뒤 관계를 한 번 더 잰다. flu_forecast.py 를 먼저 실행해야 한다.

    python analysis/sewage_forecast.py
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

import numpy as np

OUTPUTS = Path(__file__).resolve().parent / "outputs"
FIRST_TEST = 44  # 이만큼(44주) 모은 뒤부터 예측을 시작한다
LAGS = 3  # 이번 주와 지난 두 주를 본다
HORIZONS = (1, 2, 3, 4)
ALPHA = 1.0
DETECTION_FLOOR = 430  # 그래프에서 막대 높이 1픽셀에 해당하는 농도


def load() -> tuple[list[str], np.ndarray, np.ndarray]:
    with (OUTPUTS / "who_flunet_kor.csv").open(encoding="utf-8") as f:
        flu = {r["week_start"]: int(r["flu_positive"]) / max(int(r["flu_tested"]), 1) * 100 for r in csv.DictReader(f)}
    with (OUTPUTS / "kowas_national_influenza.csv").open(encoding="utf-8") as f:
        sewage = {r["week_start"]: float(r["copies_per_ml"]) for r in csv.DictReader(f)}
    weeks = sorted(flu.keys() & sewage.keys())
    return weeks, np.array([flu[w] for w in weeks]), np.array([sewage[w] for w in weeks])


def to_logit(p: np.ndarray) -> np.ndarray:
    return np.log((p + 1) / (101 - p))


def from_logit(z: float) -> float:
    return float(101 / (1 + np.exp(-z)) - 1)


def ridge_predict(x: np.ndarray, y: np.ndarray, query: np.ndarray) -> float:
    mean, scale = x.mean(axis=0), x.std(axis=0) + 1e-9
    z = (x - mean) / scale
    weights = np.linalg.solve(z.T @ z + ALPHA * np.eye(z.shape[1]), z.T @ (y - y.mean()))
    return float(y.mean() + ((query - mean) / scale) @ weights)


def forecast(flu: np.ndarray, sewage: np.ndarray, t: int, horizon: int, use_sewage: bool) -> float:
    """t번째 주까지의 자료만으로 학습해 horizon주 뒤 양성률(%)을 예측한다."""
    z, s = to_logit(flu), np.log10(sewage + DETECTION_FLOOR)

    def features(i: int) -> list[float]:
        row = [z[i - k] for k in range(LAGS)]
        return row + [s[i - k] for k in range(LAGS)] if use_sewage else row

    rows = range(LAGS - 1, t - horizon + 1)
    x = np.array([features(i) for i in rows])
    y = np.array([z[i + horizon] - z[i] for i in rows])
    return from_logit(z[t] + ridge_predict(x, y, np.array(features(t))))


def lead_lag(flu: np.ndarray, sewage: np.ndarray, span: int = 4) -> list[list[float]]:
    """하수를 k주 앞당겨 겹쳤을 때의 상관. k가 양수면 하수가 먼저 움직인 것이다."""
    s, n = np.log10(sewage + DETECTION_FLOOR), len(flu)
    return [
        [k, round(float(np.corrcoef(s[max(0, -k) : n - max(0, k)], flu[max(0, k) : n - max(0, -k)])[0, 1]), 3)]
        for k in range(-span, span + 1)
    ]


def three_week_mean(weeks: list[str]) -> np.ndarray:
    """하수 값은 최근 3주 평균이다. 양성률도 같은 방식으로 평균 내어 조건을 맞춘다."""
    with (OUTPUTS / "who_flunet_kor.csv").open(encoding="utf-8") as f:
        flu = {r["week_start"]: int(r["flu_positive"]) / max(int(r["flu_tested"]), 1) * 100 for r in csv.DictReader(f)}
    days = sorted(flu)
    return np.array([np.mean([flu[d] for d in days[days.index(w) - 2 : days.index(w) + 1]]) for w in weeks])


def leftover(weeks: list[str], sewage: np.ndarray) -> list[list[float]]:
    """16년 모델(flu_forecast)이 틀린 만큼과 하수 증가량의 상관. 0에 가까우면 하수가 새로 알려 주는 것이 없다."""
    replay = json.loads((OUTPUTS / "flu_forecast.json").read_text(encoding="utf-8"))["replay"]
    at = {row[0]: i for i, row in enumerate(replay)}
    s, out = np.log10(sewage + DETECTION_FLOOR), []
    for h in HORIZONS:
        pairs = []
        for k in range(1, len(weeks)):
            i = at.get(weeks[k])
            if i is None or i + h >= len(replay) or not replay[i][2] or replay[i + h][1] is None:
                continue
            miss = to_logit(np.array(replay[i + h][1])) - to_logit(np.array(replay[i][2][h - 1][0]))
            pairs.append((s[k] - s[k - 1], miss))
        out.append([h, len(pairs), round(float(np.corrcoef(np.array(pairs).T)[0, 1]), 2)])
    return out


def main() -> None:
    weeks, flu, sewage = load()
    n = len(weeks)
    result: dict = {
        "period": [weeks[0], weeks[-1]],
        "n_weeks": n,
        "lead_lag": lead_lag(flu, sewage),
        "lead_lag_same_mean": lead_lag(three_week_mean(weeks), sewage),
        "leftover": leftover(weeks, sewage),
        "horizons": {},
    }
    for h in HORIZONS:
        tests = range(FIRST_TEST, n - h)
        actual = np.array([flu[t + h] for t in tests])
        errors = {
            "last_value": np.abs(np.array([flu[t] for t in tests]) - actual),
            "flu_only": np.abs(np.array([forecast(flu, sewage, t, h, False) for t in tests]) - actual),
            "flu_and_sewage": np.abs(np.array([forecast(flu, sewage, t, h, True) for t in tests]) - actual),
        }
        result["horizons"][str(h)] = {
            "n": len(tests),
            **{name: round(float(e.mean()), 3) for name, e in errors.items()},
        }
    result["next"] = {
        "from_week": weeks[-1],
        "last_value": round(float(flu[-1]), 2),
        "flu_and_sewage": [round(forecast(flu, sewage, n - 1, h, True), 2) for h in HORIZONS],
    }
    path = OUTPUTS / "sewage_forecast.json"
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
