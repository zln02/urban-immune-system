"""질병관리청 하수 주간 보고서 PDF의 그래프를 숫자로 바꾼다.

보고서는 값을 표로 주지 않고 그래프 그림으로만 준다. 전국 그래프(2쪽)에는 세로 눈금이
있으므로, 막대 높이를 눈금 간격과 비교해 실제 농도(copies/mL)로 바꾼다. 지역 그래프(5~6쪽)는
"지역 간 결과 비교는 불가능함"이라는 보고서 안내에 따라 각 지역의 26주 최고값 대비 비율만 낸다.

준비: 보고서 네 부를 받아 kowas_2025_w24.pdf 처럼 이름을 바꿔 한 폴더에 둔다.
      https://dportal.kdca.go.kr/pot/bbs/BD_selectBbsList.do?q_bbsSn=1010&q_clsfNo=4
실행: python analysis/extract_kowas_charts.py <폴더>
"""

from __future__ import annotations

import csv
import sys
from datetime import date, timedelta
from io import BytesIO
from pathlib import Path

import numpy as np
import pdfplumber
from PIL import Image

OUTPUTS = Path(__file__).resolve().parent / "outputs"
WEEKS = 26  # 보고서 한 부의 그래프에 실린 주 수
NATIONAL_COLOR = (197, 90, 17)
REGION_COLOR = (244, 177, 132)
REGIONS = "서울 부산 대구 인천 광주 대전 울산 세종 경기 강원 충북 충남 전북 전남 경북 경남 제주".split()

# 보고서(연도, 주) → 눈금 한 칸의 값. 그래프마다 세로축이 달라 눈으로 확인해 적었다.
TICK = {(2025, 24): 50_000, (2025, 50): 20_000, (2026, 24): 20_000, (2026, 50): 20_000}


def chart_images(pdf: pdfplumber.PDF, page_index: int) -> list[np.ndarray]:
    """한 쪽에 있는 그래프 그림을 위에서 아래, 왼쪽에서 오른쪽 순서로 꺼낸다."""
    page = pdf.pages[page_index]
    images = [im for im in page.images if im["srcsize"][0] > 1000]
    images.sort(key=lambda im: (round(im["top"] / 20), im["x0"]))
    return [np.array(decode(im)).astype(int) for im in images]


def decode(image: dict) -> Image.Image:
    width, height = image["srcsize"]
    data = image["stream"].get_data()
    if len(data) == width * height * 3:
        return Image.frombytes("RGB", (width, height), data)
    return Image.open(BytesIO(data)).convert("RGB")  # JPEG으로 들어 있는 그림


def color_mask(a: np.ndarray, color: tuple[int, int, int], tolerance: int = 24) -> np.ndarray:
    return (np.abs(a - np.array(color)).max(axis=2)) <= tolerance


def bar_centers(mask: np.ndarray, anchor_last: bool) -> list[float]:
    """막대 26개의 가운데 위치. 높이가 0에 가까워 안 보이는 막대는 간격으로 채운다."""
    cols = mask.sum(axis=0) >= 2
    edges = np.flatnonzero(np.diff(np.concatenate([[0], cols.astype(int), [0]])))
    segments = [(s, e - 1) for s, e in zip(edges[::2], edges[1::2], strict=True) if e - s > 15]
    centers = [(s + e) / 2 for s, e in segments]
    step = float(np.median(np.diff(centers)))
    step = (centers[-1] - centers[0]) / round((centers[-1] - centers[0]) / step)
    if anchor_last:
        return [centers[-1] - (WEEKS - 1 - k) * step for k in range(WEEKS)]
    return [centers[0] + k * step for k in range(WEEKS)]


def bar_top(mask: np.ndarray, center: float) -> float | None:
    band = mask[:, int(center - 6) : int(center + 7)]
    tops = [np.flatnonzero(band[:, j])[0] for j in range(band.shape[1]) if band[:, j].any()]
    return float(np.median(tops)) if len(tops) >= 5 else None


def tick_rows(a: np.ndarray) -> list[float]:
    """세로 눈금(또는 가로 격자선)의 행 위치."""
    gray = (np.abs(a - 217).max(axis=2) < 14).mean(axis=1) > 0.45
    if gray.sum() >= 5:
        rows = np.flatnonzero(gray)
    else:
        axis = next(x for x in range(118, 160) if a[60:400, x].sum(axis=1).mean() < 450)
        rows = np.flatnonzero(a[:, axis - 3].sum(axis=1) < 600)
    groups: list[list[int]] = []
    for y in rows:
        if groups and y - groups[-1][-1] <= 2:
            groups[-1].append(int(y))
        else:
            groups.append([int(y)])
    return [float(np.mean(g)) for g in groups]


def national_levels(a: np.ndarray, tick: int, anchor_last: bool) -> list[int]:
    mask = color_mask(a, NATIONAL_COLOR, 30)
    mask[int(a.shape[0] * 0.93) :] = False  # 아래쪽 범례 제외
    ticks = tick_rows(a)
    spacing = (ticks[-1] - ticks[0]) / round((ticks[-1] - ticks[0]) / float(np.median(np.diff(ticks))))
    tallest = np.argsort(mask.sum(axis=0))[-8:]
    bottom = max(int(np.flatnonzero(mask[:, x])[-1]) for x in tallest)
    zero = ticks[-1] if abs(ticks[-1] - bottom) < 5 else ticks[-1] + spacing
    levels = []
    for center in bar_centers(mask, anchor_last):
        top = bar_top(mask, center)
        levels.append(0 if top is None else max(0, round((zero - top) / spacing * tick)))
    return levels


def region_shares(a: np.ndarray) -> list[int]:
    mask = color_mask(a, REGION_COLOR, 18)
    tallest = np.argsort(mask.sum(axis=0))[-8:]
    bottom = max(int(np.flatnonzero(mask[:, x])[-1]) for x in tallest)
    heights = []
    for center in bar_centers(mask, anchor_last=True):
        top = bar_top(mask, center)
        heights.append(0 if top is None else bottom - top + 1)
    return [round(h / max(heights) * 100) for h in heights]


def main(folder: Path) -> None:
    national: dict[date, int] = {}
    for (year, week), tick in TICK.items():
        with pdfplumber.open(folder / f"kowas_{year}_w{week}.pdf") as pdf:
            levels = national_levels(chart_images(pdf, 1)[1], tick, anchor_last=week == 50)
            last = date.fromisocalendar(year, week, 1)
            for k, level in enumerate(levels):
                national[last - timedelta(weeks=WEEKS - 1 - k)] = level
            if (year, week) == max(TICK):
                charts = chart_images(pdf, 4) + chart_images(pdf, 5)
                shares = {name: region_shares(a) for name, a in zip(REGIONS, charts, strict=True)}
                region_weeks = [last - timedelta(weeks=WEEKS - 1 - k) for k in range(WEEKS)]

    with (OUTPUTS / "kowas_national_influenza.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["week_start", "copies_per_ml"])
        writer.writerows([day.isoformat(), national[day]] for day in sorted(national))
    with (OUTPUTS / "kowas_regions_latest.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["week_start", *REGIONS])
        writer.writerows([day.isoformat(), *(shares[r][k] for r in REGIONS)] for k, day in enumerate(region_weeks))
    print(f"전국 {len(national)}주, 지역 {len(shares)}곳")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
