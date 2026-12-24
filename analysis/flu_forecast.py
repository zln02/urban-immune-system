"""한국 독감 양성률을 1~4주 앞서 예측하고, 지난 겨울들로 채점한다.

자료는 WHO FluNet 한국 주간 검사 수와 양성 수(2011년부터)다. 채점할 때는 그 겨울이 시작되기 전 자료로만 학습한다.
비교 상대는 "이번 주 값이 그대로 이어진다"고 보는 방법이다.

    python analysis/flu_forecast.py                 # 지난 겨울 채점과 이번 예보를 다시 만든다
    python analysis/flu_forecast.py --weekly 폴더   # 새 자료를 받아 예보를 남기고, 지난 예보를 채점한다

--weekly 는 폴더 안의 forecast_log.csv 에 예보를 덧붙이기만 한다. 한 번 남긴 예보는 고치지 않는다.
"""

from __future__ import annotations

import csv
import io
import json
import sys
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

OUTPUTS = Path(__file__).resolve().parent / "outputs"
SERIES = OUTPUTS / "who_flunet_kor.csv"
RESULT = OUTPUTS / "flu_forecast.json"
LOG = OUTPUTS / "forecast_log.csv"
LIVE = OUTPUTS.parent.parent / "docs" / "flu-live.js"
LOG_FIELDS = ("made_on", "data_week", "weeks_ahead", "target_week", "forecast", "low", "high", "last_value")
API = "https://xmart-api-public.who.int/FLUMART/VIW_FNT"

HORIZONS = (1, 2, 3, 4)
MIN_TESTED = 20  # 검사가 이보다 적은 주는 비율이 크게 흔들려 쓰지 않는다
COVID = (2020, 2021)  # 독감이 거의 사라졌던 두 겨울은 학습과 채점에서 뺀다
FIRST_SEASON = 2014
TREES = 40  # 100개와 오차 차이가 0.02%p 이내이고, 브라우저로 보내기에 가볍다
LEAF = 5
SEED = 0
BAND = (10, 90)  # 80% 범위
NEIGHBOURS = 120  # 범위를 정할 때 참고하는, 예측값이 비슷했던 지난 사례 수
ONSET = 10.0  # 유행 시작으로 보는 양성률(%). 이 프로젝트가 정한 값이며 공식 기준이 아니다


def to_logit(p: np.ndarray | float) -> np.ndarray:
    return np.log((np.asarray(p) + 1) / (101 - np.asarray(p)))


def from_logit(z: np.ndarray | float) -> np.ndarray:
    return np.clip(101 / (1 + np.exp(-np.asarray(z))) - 1, 0, 100)


class Series:
    """빈 주를 포함해 한 주 간격으로 늘어놓은 양성률."""

    def __init__(self, rows: list[tuple[date, int, int]]) -> None:
        start, end = rows[0][0], rows[-1][0]
        n = (end - start).days // 7 + 1
        self.days = [start + timedelta(weeks=i) for i in range(n)]
        self.pct = np.full(n, np.nan)
        for day, tested, positive in rows:
            if tested >= MIN_TESTED:
                self.pct[(day - start).days // 7] = positive / tested * 100
        self.season = np.array([d.year if d.month >= 7 else d.year - 1 for d in self.days])
        self.z = to_logit(self.pct)
        # 한 주만 비면 앞 주 값으로 메운다. 뒤의 값은 쓰지 않는다
        self.filled = self.z.copy()
        for i in range(1, n):
            if np.isnan(self.filled[i]) and not np.isnan(self.z[i - 1]):
                self.filled[i] = self.z[i - 1]
        self.x = np.array([features(self.filled, self.days, i) for i in range(n)])
        self.ready = ~np.isnan(self.x).any(axis=1) & ~np.isnan(self.z)

    def __len__(self) -> int:
        return len(self.days)


def features(z: np.ndarray, days: list[date], i: int) -> list[float]:
    """i번째 주까지만 보고 만든 입력 10개. docs/forecast.js 의 features 와 같아야 한다."""
    if i < 5 or np.isnan(z[i - 5 : i + 1]).any():
        return [np.nan] * 10
    angle = days[i].timetuple().tm_yday / 365.25 * 2 * np.pi
    recent = z[max(0, i - 26) : i + 1]
    return [
        z[i], z[i - 1], z[i - 2], z[i - 3],
        np.sin(angle), np.cos(angle), np.sin(2 * angle), np.cos(2 * angle),
        float(np.nanmax(recent)) - z[i],
        z[i] - z[i - 4],
    ]  # fmt: skip


def usable(s: Series, h: int) -> np.ndarray:
    """h주 뒤 답을 알고 있어 학습이나 채점에 쓸 수 있는 주."""
    target = np.full(len(s), np.nan)
    target[: len(s) - h] = s.z[h:]
    return np.where(s.ready & ~np.isnan(target) & ~np.isin(s.season, COVID))[0]


def fit(s: Series, rows: np.ndarray, h: int) -> ExtraTreesRegressor:
    model = ExtraTreesRegressor(TREES, min_samples_leaf=LEAF, random_state=SEED, n_jobs=-1)
    return model.fit(s.x[rows], s.z[rows + h] - s.z[rows])


def band(point: np.ndarray, past_point: np.ndarray, past_error: np.ndarray) -> np.ndarray:
    """예측값이 비슷했던 지난 사례의 오차로 80% 범위를 정한다."""
    out = []
    for p in np.atleast_1d(point):
        near = np.argsort(np.abs(past_point - p), kind="stable")[:NEIGHBOURS]
        out.append(p + np.percentile(past_error[near], BAND))
    return np.array(out)


def held_out(s: Series, rows: np.ndarray, h: int) -> tuple[np.ndarray, np.ndarray]:
    """겨울을 하나씩 빼고 학습해, 본 적 없는 겨울에서 얼마나 틀리는지 잰다."""
    point = np.empty(len(rows))
    for season in np.unique(s.season[rows]):
        out = s.season[rows] == season
        point[out] = s.z[rows[out]] + fit(s, rows[~out], h).predict(s.x[rows[out]])
    return point, s.z[rows + h] - point


def onset_labels(s: Series, within: int = 4) -> np.ndarray:
    """지금 10% 미만인 주에서, 앞으로 within 주 안에 10%를 넘었는가."""
    label = np.full(len(s), np.nan)
    for i in range(len(s) - within):
        ahead = s.pct[i + 1 : i + within + 1]
        if s.ready[i] and s.pct[i] < ONSET and not np.isnan(ahead).any() and s.season[i] not in COVID:
            label[i] = float((ahead >= ONSET).any())
    return label


def onset_model(s: Series, rows: np.ndarray, label: np.ndarray):
    model = make_pipeline(StandardScaler(), LogisticRegression(C=0.3))
    return model.fit(s.x[rows], label[rows])


def backtest(s: Series) -> dict:
    seasons = [int(y) for y in np.unique(s.season) if y >= FIRST_SEASON and y not in COVID]
    n = len(s)
    point, low, high = (np.full((n, len(HORIZONS)), np.nan) for _ in range(3))
    summary = {}
    for k, h in enumerate(HORIZONS):
        rows = usable(s, h)
        for season in seasons:
            test = np.where(s.ready & (s.season == season))[0]
            train = rows[rows + h < test[0]]
            predicted = s.z[test] + fit(s, train, h).predict(s.x[test])
            point[test, k] = from_logit(predicted)
            edges = from_logit(band(predicted, *held_out(s, train, h)))
            low[test, k], high[test, k] = edges[:, 0], edges[:, 1]
        scored = rows[~np.isnan(point[rows, k])]
        actual, now = s.pct[scored + h], s.pct[scored]
        model_error, last_error = np.abs(point[scored, k] - actual), np.abs(now - actual)
        by_season = {
            y: [round(float(e[s.season[scored] == y].mean()), 1) for e in (model_error, last_error)] for y in seasons
        }
        summary[h] = {
            "n": len(scored),
            "model": round(float(model_error.mean()), 2),
            "last": round(float(last_error.mean()), 2),
            "in_band": round(float(((actual >= low[scored, k]) & (actual <= high[scored, k])).mean() * 100), 1),
            "wins": sum(a < b for a, b in by_season.values()),
            "seasons": by_season,
        }

    label, chance = onset_labels(s), np.full(n, np.nan)
    for season in seasons:
        test = np.where(s.ready & (s.season == season) & (s.pct < ONSET))[0]
        known = np.where(~np.isnan(label))[0]
        chance[test] = onset_model(s, known[known + 4 < test[0]], label).predict_proba(s.x[test])[:, 1]
    onset = []
    for season in seasons:
        weeks = np.where(s.season == season)[0]
        crossed = [int(i) for i in weeks if s.pct[i] >= ONSET]
        if not crossed:
            continue
        first = crossed[0]
        # 4주 안에 정말 10%를 넘은 경우만 맞힌 경보로 센다. 더 일찍 울린 것은 헛경보다
        rang = [int(i) for i in weeks if i < first and chance[i] >= 0.5 and label[i] == 1]
        false = [int(i) for i in weeks if chance[i] >= 0.5 and label[i] == 0]
        onset.append(
            {
                "season": season,
                "crossed": s.days[first].isoformat(),
                "alarm": s.days[rang[0]].isoformat() if rang else None,
                "lead": first - rang[0] if rang else 0,
                "false_weeks": len(false),
            }
        )

    replay = []
    for i in range(n):
        if s.season[i] < FIRST_SEASON or s.season[i] in COVID:
            continue
        ahead = [[round(float(v[i, k]), 1) for v in (point, low, high)] for k in range(4)] if s.ready[i] else None
        value = None if np.isnan(s.pct[i]) else round(float(s.pct[i]), 1)
        replay.append([s.days[i].isoformat(), value, ahead])
    return {"horizons": summary, "onset": onset, "replay": replay}


def export_tree(tree) -> list[list[float]]:
    """브라우저가 읽을 수 있게 나무 하나를 목록으로 바꾼다.

    잎은 [값], 갈림은 [항목, 기준값, 오른쪽 자리]이고 왼쪽은 바로 다음 칸이다.
    """
    out: list[list[float]] = []

    def walk(node: int) -> None:
        at = len(out)
        if tree.children_left[node] == -1:
            out.append([round(float(tree.value[node].ravel()[0]), 3)])
            return
        out.append([int(tree.feature[node]), round(float(tree.threshold[node]), 3), 0])
        walk(tree.children_left[node])
        out[at][2] = len(out)
        walk(tree.children_right[node])

    walk(0)
    return out


def predict_exported(trees: list[list[list[float]]], x: list[float]) -> float:
    total = 0.0
    for tree in trees:
        at = 0
        while len(tree[at]) == 3:
            at = at + 1 if x[int(tree[at][0])] <= tree[at][1] else int(tree[at][2])
        total += tree[at][0]
    return total / len(trees)


def latest(s: Series) -> dict:
    """가장 최근 주에서 본 앞으로 4주. 지금까지의 자료를 모두 학습에 쓴다."""
    i = int(np.where(s.ready)[0][-1])
    ahead, trees, errors = [], [], []
    for h in HORIZONS:
        rows = usable(s, h)
        model = fit(s, rows, h)
        exported = [export_tree(t.tree_) for t in model.estimators_]
        point = s.z[i] + predict_exported(exported, s.x[i].tolist())
        past = np.round(np.array(held_out(s, rows, h)), 3)
        past = past[:, np.argsort(past[0], kind="stable")]
        edges = from_logit(band(np.array([point]), past[0], past[1]))[0]
        target = s.days[i] + timedelta(weeks=h)
        ahead.append([target.isoformat(), *(round(float(v), 1) for v in (from_logit(point), *edges))])
        trees.append(exported)
        errors.append(past.T.tolist())
    begin = max(0, i - 26)
    history = [
        [s.days[j].isoformat(), None if np.isnan(s.pct[j]) else round(float(s.pct[j]), 4)] for j in range(begin, i + 1)
    ]
    label = onset_labels(s)
    known = np.where(~np.isnan(label))[0]
    chance = None
    if s.pct[i] < ONSET:
        chance = round(float(onset_model(s, known, label).predict_proba(s.x[[i]])[0, 1]) * 100)
    return {"week": s.days[i].isoformat(), "history": history, "ahead": ahead, "onset_chance": chance,
            "model": {"trees": trees, "errors": errors, "neighbours": NEIGHBOURS}}  # fmt: skip


def read_series(path: Path = SERIES) -> Series:
    with path.open(encoding="utf-8") as f:
        rows = [
            (date.fromisoformat(r["week_start"]), int(r["flu_tested"]), int(r["flu_positive"]))
            for r in csv.DictReader(f)
        ]
    return Series(rows)


def fetch(path: Path = SERIES) -> int:
    """WHO FluNet 에서 한국 자료를 받아 저장한다. 값이 줄어들면 잘못 받은 것으로 보고 멈춘다."""
    query = urllib.parse.urlencode(
        {
            "$filter": "COUNTRY_CODE eq 'KOR' and ISO_YEAR ge 2011",
            "$select": "ISO_WEEKSTARTDATE,SPEC_PROCESSED_NB,INF_ALL",
            "$orderby": "ISO_WEEKSTARTDATE",
            "$format": "csv",
        }
    )
    with urllib.request.urlopen(f"{API}?{query}", timeout=60) as response:  # noqa: S310
        text = response.read().decode("utf-8-sig")
    rows: dict[str, tuple[int, int]] = {}
    for r in csv.DictReader(io.StringIO(text)):
        if r["SPEC_PROCESSED_NB"] and r["INF_ALL"]:
            rows[r["ISO_WEEKSTARTDATE"][:10]] = (int(float(r["SPEC_PROCESSED_NB"])), int(float(r["INF_ALL"])))
    with path.open(encoding="utf-8") as f:
        before = sum(1 for _ in f) - 1
    if len(rows) < before:
        raise RuntimeError(f"받은 주({len(rows)})가 가진 주({before})보다 적어 저장하지 않았습니다")
    with path.open("w", encoding="utf-8", newline="") as f:
        f.write("week_start,flu_tested,flu_positive\n")
        f.writelines(f"{d},{a},{b}\n" for d, (a, b) in sorted(rows.items()))
    return len(rows) - before


def add_to_log(path: Path, live: dict, today: date) -> None:
    """이번 예보를 기록에 덧붙인다. 같은 주의 예보가 이미 있으면 그대로 둔다."""
    old = read_log(path)
    if any(r["data_week"] == live["week"] for r in old):
        return
    made, now = today.isoformat(), round(live["history"][-1][1], 1)
    new = [
        dict(zip(LOG_FIELDS, (made, live["week"], h, target, point, low, high, now), strict=True))
        for h, (target, point, low, high) in zip(HORIZONS, live["ahead"], strict=True)
    ]
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, LOG_FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows([*old, *new])


def read_log(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def score_log(path: Path, s: Series) -> list[list]:
    """남긴 예보에 실제 값을 붙인다. [만든 날, 본 주, 몇 주 뒤, 대상 주, 예보, 아래, 위, 그때 값, 실제 값]."""
    actual = {d.isoformat(): (None if np.isnan(v) else round(float(v), 1)) for d, v in zip(s.days, s.pct, strict=True)}
    return [
        [r["made_on"], r["data_week"], int(r["weeks_ahead"]), r["target_week"],
         *(float(r[k]) for k in ("forecast", "low", "high", "last_value")), actual.get(r["target_week"])]
        for r in read_log(path)
    ]  # fmt: skip


def live_payload(s: Series, log: Path, today: date) -> dict:
    live = latest(s)
    add_to_log(log, live, today)
    return {**live, "log": score_log(log, s)}


def weekly(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    series = folder / SERIES.name
    if not series.exists():
        series.write_text(SERIES.read_text(encoding="utf-8"), encoding="utf-8")
    log = folder / LOG.name
    if not log.exists() and LOG.exists():
        log.write_text(LOG.read_text(encoding="utf-8"), encoding="utf-8")
    print("새로 받은 주:", fetch(series))
    live = live_payload(read_series(series), log, date.today())
    (folder / "latest.json").write_text(json.dumps(live, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("이번 예보", live["week"], live["ahead"])


def main() -> None:
    if "--weekly" in sys.argv:
        weekly(Path(sys.argv[sys.argv.index("--weekly") + 1]))
        return
    s = read_series()
    scores = backtest(s)
    RESULT.write_text(json.dumps(scores, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    live = live_payload(s, LOG, date.today())
    body = json.dumps(live, ensure_ascii=False, separators=(",", ":"))
    head = "// analysis/flu_forecast.py 가 만든 파일. 직접 고치지 않는다."
    LIVE.write_text(f"{head}\nwindow.FLU_LIVE={body};\n", encoding="utf-8")
    for h, r in scores["horizons"].items():
        print(
            f"{h}주 뒤: 모델 {r['model']} / 그대로 {r['last']} (%p, {r['n']}번)",
            f"이긴 겨울 {r['wins']}/{len(r['seasons'])}, 80% 범위에 든 비율 {r['in_band']}%",
        )
    print("이번 예보", live["week"], live["ahead"])


if __name__ == "__main__":
    main()
