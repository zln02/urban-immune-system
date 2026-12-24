"""같은 자료와 같은 채점 방법으로 예측 방법 네 가지를 겨룬다. flu_forecast.py 의 모델을 고른 근거다.

    python analysis/flu_model_compare.py
"""

from __future__ import annotations

import json

import numpy as np
from sklearn.ensemble import ExtraTreesRegressor, HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from analysis.flu_forecast import (
    COVID,
    FIRST_SEASON,
    HORIZONS,
    LEAF,
    OUTPUTS,
    SEED,
    TREES,
    from_logit,
    read_series,
    usable,
)

METHODS = {
    "ridge": lambda: make_pipeline(StandardScaler(), Ridge(10)),
    "boosting": lambda: HistGradientBoostingRegressor(
        max_iter=120, learning_rate=0.05, max_leaf_nodes=8, min_samples_leaf=15, l2_regularization=5, random_state=SEED
    ),
    "extra_trees": lambda: ExtraTreesRegressor(TREES, min_samples_leaf=LEAF, random_state=SEED, n_jobs=-1),
}


def main() -> None:
    s = read_series()
    seasons = [y for y in np.unique(s.season) if y >= FIRST_SEASON and y not in COVID]
    result: dict[str, dict[str, float]] = {}
    for h in HORIZONS:
        rows = usable(s, h)
        errors: dict[str, list[np.ndarray]] = {name: [] for name in ("last_value", *METHODS)}
        for season in seasons:
            test = rows[s.season[rows] == season]
            train = rows[rows + h < np.where(s.season == season)[0][0]]
            actual = s.pct[test + h]
            errors["last_value"].append(np.abs(s.pct[test] - actual))
            for name, make in METHODS.items():
                model = make().fit(s.x[train], s.z[train + h] - s.z[train])
                errors[name].append(np.abs(from_logit(s.z[test] + model.predict(s.x[test])) - actual))
        result[str(h)] = {name: round(float(np.concatenate(e).mean()), 2) for name, e in errors.items()}
        print(f"{h}주 뒤", result[str(h)])
    (OUTPUTS / "flu_model_compare.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
