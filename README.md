<div align="center">

# 🦠 감염병 조기경보 실험 — Urban Immune System

**약국 판매 · 하수 검사 · 검색량으로 감염병 유행을 미리 알리려 한 조기경보 실험**

[![Python 3.11](https://img.shields.io/badge/python-3.11-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Next.js%2015-000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

🏆 **제1회 데이터로 미래를 그리는 AI 아이디어 공모전 대상** (한국능률협회, 2026.03)

[한눈에 보기](#-한눈에-보기) · [검증 결과](#-검증-결과) · [한계](#️-한계와-정직성) · [실행 방법](#-quick-start) · [용어 풀이](#-용어-풀이)

</div>

---

## 👀 한눈에 보기

| | |
|:--|:--|
| **문제** | 감염병은 병원 통계가 나올 때쯤이면 이미 퍼진 뒤입니다. 감기약 판매 같은 **생활 데이터로 더 빨리 알 수 있을까?** |
| **만든 것** | 17개 시·도의 약국 감기약 판매, 하수 속 바이러스 검사, 감기 관련 검색량을 매주 모아 점수로 바꾸고, **두 가지 이상이 같이 오를 때만 경보**하는 시스템 |
| **결과** | 실험 점수(F1 0.907)는 높았지만, 그 "정답"이 입력 데이터로 만든 **대리 정답**이었습니다. 질병관리청 실제 통계와 61주를 비교하니 **거의 일치하지 않았고**(κ 0.058), 이 한계를 그대로 공개했습니다. 모델과 무관한 WHO 자료로 다시 확인했을 때 실제로 먼저 움직인 신호는 **약국 판매 하나**였습니다. |
| **역할** | 3인 팀 · 박진영 PM 겸 ML 리드 (모델·아키텍처·인프라·CI) |

<p align="center">
  <img src="analysis/outputs/clinical_validation_real.png" alt="실제 환자 통계(WHO FluNet)와 신호를 비교한 검증 그래프" width="92%">
  <br><sub>실제 환자 통계(WHO FluNet 한국 양성률)를 정답으로 둔 검증 — 약국 신호만 앞서 움직였습니다</sub>
</p>

> **왜 두 가지 이상일 때만 경보하나?** 검색량 하나만 보고 독감을 예측하던 Google Flu Trends는 크게 빗나간 적이 있습니다. 그래서 신호 하나만 오를 때는 경보하지 않게 했습니다.

### 쓰는 데이터 3가지

| 신호 | 데이터 출처 | 혼자서 앞서는 정도 | 통계적 유의성 (Granger p) |
|-------|------------|----------|-----------|
| 💊 약국 감기약 판매 (L1) | 네이버 쇼핑인사이트 | 8주 | 0.103 |
| 🚰 하수 바이러스 검사 (L2) | 질병관리청 하수감시(KOWAS) | 2주 | 0.267 |
| 🔍 감기 관련 검색량 (L3) | 네이버 데이터랩 | 3주 | 0.007 |
| **세 신호 합산** | (가중 합) | **3주** | **0.021** |

<sub>※ 위 "앞서는 정도"는 대리 정답 기준입니다. 실제 환자 통계 기준 결과는 위 그래프와 [한계](#️-한계와-정직성)를 보세요.</sub>

## 📊 검증 결과

<!-- METRIC_SOURCE: analysis/outputs/backtest_17regions.json (canonical) -->
<!-- V11 baseline: 2026-05-14 — DO NOT manually edit, run sync_metrics.py -->

> 17개 시·도 walk-forward 백테스트 · gap = 4주 · 5-fold (2025-2026 인플루엔자 시즌)
> 산출물: [`analysis/outputs/backtest_17regions.json`](analysis/outputs/backtest_17regions.json) — 재현 가능
>
> ⚠️ **아래 점수는 "대리 정답" 기준입니다.** 대리 정답은 약국 판매 데이터에서 만든 값이라, 모델이 자기 입력과 비슷한 것을 맞힌 셈입니다. 질병관리청 실제 통계(ILI)와 비교한 일치도는 κ=0.058로 거의 없습니다. 즉 이 점수는 **"신호를 잘 잡았다"는 뜻이지 "실제 유행을 맞혔다"는 뜻이 아닙니다.**

| Metric | Value | 기준선 |
|---|---|---|
| **F1-Score** | **0.907** | ≥ 0.80 ✅ |
| **Precision** | **0.940** | ≥ 0.90 ✅ |
| **Recall** | **0.882** | ≥ 0.75 ✅ |
| **False Alarm Rate (gate ON)** | **0.250** | < 0.30 ✅ (gate OFF: 0.602) |
| **Lead Time (avg, 대리 정답 기준)** | **6.76주** | ≥ 4주 |
| **MCC** | **0.610** | — |
| **Balanced Accuracy** | **0.816** | — |
| **AUPRC** | **0.973** | — |
| **Granger 인과 (composite)** | **p=0.021** | < 0.05 ✅ |

재현:

```bash
python -m analysis.backtest_2025_flu_multi_17regions
cat analysis/outputs/backtest_17regions.json | jq '.summary'
```

## 🏗 아키텍처

```mermaid
graph LR
    subgraph Sources["데이터 수집"]
        L1["💊 L1<br/>네이버 쇼핑"]
        L2["🚰 L2<br/>KOWAS PDF"]
        L3["🔍 L3<br/>네이버 데이터랩"]
        AUX["🌡 KMA<br/>기상"]
    end
    subgraph Pipeline["파이프라인 · APScheduler"]
        KAFKA[("Kafka KRaft<br/>topic per layer")]
        NORM["Min-Max<br/>정규화 0-100"]
        TSDB[("TimescaleDB<br/>hypertable")]
    end
    subgraph Engine["AI 엔진"]
        SCORER["Scorer<br/>2-layer gate"]
        XGB["그래디언트 부스팅<br/>walk-forward"]
        AE["Autoencoder<br/>이상탐지"]
        TFT["TFT<br/>(attention 해석)"]
    end
    subgraph Service["서비스 계층"]
        API["FastAPI :8001<br/>SSE streaming"]
        RAG["RAG-LLM<br/>Qdrant + Claude"]
        UI["Next.js Dashboard<br/>17 시·도 KoreaMap"]
    end
    L1 & L2 & L3 & AUX --> KAFKA --> NORM --> TSDB
    TSDB --> SCORER --> API
    TSDB --> XGB & AE -.-> API
    API --> RAG --> UI
```

## 🛠 Built With

| Layer | Stack |
|---|---|
| **Frontend** | Next.js 15 · React 19 · Deck.gl · Tailwind · TypeScript |
| **Backend** | FastAPI · SQLAlchemy 2.0 (async) · Pydantic Settings · ReportLab |
| **Pipeline** | APScheduler · httpx · pdfplumber · Kafka KRaft (no ZooKeeper) |
| **경보·ML** | **경보 점수: 3계층 가중치 규칙** (약국 0.35 · 하수 0.40 · 검색 0.25, 2개 이상 계층이 함께 오를 때만 경보, `pipeline/scorer.py`) · 보조 모델: 그래디언트 부스팅 (scikit-learn, walk-forward CV) · XGBoost·LightGBM 예측 실험 (`ml/forecast`) · TFT (attention 해석) · Autoencoder (이상탐지) |
| **LLM / RAG** | Claude Haiku · RAG (Qdrant) · multilingual MiniLM 임베딩 |
| **Data** | TimescaleDB (PG 16) · 하이퍼테이블 weekly partition |
| **Infra** | Docker Compose · Kubernetes (GKE) · GitHub Actions · pre-commit |
| **Quality** | pytest (596 ✅ · 6 skip · `[all]` 설치 기준) · ruff · mypy --strict · detect-private-key |

## 🚀 Quick Start

이 저장소는 **둘 중 무엇을 하려는지에 따라 경로가 갈린다.**

| | 라이브 데모 (합성 데이터) | 전체 재현 (실데이터) |
|---|---|---|
| **목적** | 동작 방식을 3분 안에 확인 | 검증 결과 재현·개발 |
| **필요한 것** | 없음 — 브라우저만 | Python·Node·Docker·API 키 4종 |
| **보이는 것** | 3계층 신호, Gate B 교차검증, 17개 시·도 위험도 | 전체 파이프라인, 백테스트, 대시보드 2종 |
| **데이터** | 고정 시드 합성 곡선 | 네이버 쇼핑인사이트·데이터랩, KDCA KOWAS 등 |
| **성능 수치** | **주장하지 않음** | [검증 결과](#-검증-결과) 참조 |
| **경로** | [`demo/`](demo/) — `streamlit run app.py` | 아래 [설치](#설치) 절 |

> ⚠️ **데모의 수치는 전부 합성이다.** 실제 감염병 위험도가 아니며 방역·의료
> 판단에 쓸 수 없다. 데모는 저장소의 운영 코드(`pipeline/`·`ml/`·`backend/`)를
> import 하지 않고, DB·외부 API에도 접근하지 않는 독립 앱이다.
> 자세한 건 [`demo/README.md`](demo/README.md) 참조.

<!-- DEMO-LINK:START -->
> 🌐 **라이브 데모**: 배포 후 이 자리에 링크가 들어갑니다.
<!-- DEMO-LINK:END -->

### 사전 요구사항
- Python 3.11+, Node.js 20+, Docker 24+
- API 키: `NAVER_CLIENT_ID/SECRET` (쇼핑인사이트+데이터랩 공용), `ANTHROPIC_API_KEY`, `KMA_API_KEY`
- 환경변수: `DB_PASSWORD` (TimescaleDB), `NEXT_PUBLIC_NAVER_MAPS_KEY_ID` (지도, 옵셔널)
- 원격 데모 시: `export UIS_HOST=<your-host>` (없으면 `localhost` 기본)

### 설치

```bash
git clone https://github.com/zln02/urban-immune-system.git
cd urban-immune-system
cp .env.example .env       # API 키 입력

# 인프라 (Kafka + TimescaleDB + Qdrant)
docker compose up -d

# Python
python -m venv .venv && source .venv/bin/activate
pip install -e ".[all]"
pre-commit install
```

### 실행

```bash
# Backend (FastAPI :8001, SSE 포함)
uvicorn backend.app.main:app --reload --port 8001

# Streamlit MVP (Phase 1, fallback)
streamlit run src/app.py --server.port 8501

# Next.js Dashboard (Phase 2, canonical)
cd frontend && npm install && npm run dev
```

브라우저: `http://${UIS_HOST:-localhost}:3000/dashboard` (Next.js) · `http://${UIS_HOST:-localhost}:8501` (Streamlit)

### 검증

```bash
pytest                                      # 596 passed · 6 skipped
ruff check src/ backend/ pipeline/ ml/ tests/
mypy src/ backend/
python -m tests.benchmark_xgboost           # 공모전 검증 목표값 PASS/FAIL
```

> 위 수치는 `pip install -e ".[all]"` 로 **선택 의존성까지 설치한 환경** 기준이다
> (2026-08-16 실측, 전체 602개 수집).
> **최소 의존성 환경에선 542 passed · 13 skipped** 로 나온다 — `pytorch-forecasting`
> 미설치 시 `tests/test_ml_serve.py` 28개, `sentence-transformers` 미설치 시
> `tests/test_rag_vectordb.py` 21개가 모듈 단위 `pytest.importorskip` 으로
> 통째로 수집되지 않기 때문이다(합 49개).

## 📂 Repository Layout

```text
urban-immune-system/
├── demo/             합성 데이터 데모 (독립 실행 · 운영 코드 import 0건)
├── frontend/         Next.js 15 dashboard (Phase 2, canonical)
├── src/              Streamlit MVP (Phase 1 fallback)
├── backend/          FastAPI · SSE alerts · ReportLab PDF
├── pipeline/         APScheduler 수집기 + Kafka producer + scorer
├── ml/               그래디언트 부스팅 · XGBoost/LightGBM 예측 실험 · TFT · Autoencoder · RAG (Qdrant)
├── analysis/         공모전·재검증 백테스트 스크립트 + outputs/
├── infra/            K8s 매니페스트 · TimescaleDB init.sql
├── tests/            602 pytest 수집 (Mock LLM · monkeypatch env)
└── docs/             architecture · data-sources · business/
```

## 🗺 구현 현황

- 17지역 baseline 산출 완료 (위 검증 결과 참조)
- TFT 재학습 완료 (encoder=12, pred=2, attention 해석 가능)
- FastAPI backend (port 8001) 라우트/CORS/보안 미들웨어 동작
- Streamlit 대시보드 5탭 + Next.js 14 대시보드 동시 운영
- docker compose 5서비스 e2e 헬스체크 통과
- pytest 569개 통과 (coverage 74%)

### 알려진 한계 (Phase 5 이월)

- **실 데이터 경로는 cron + 직접 DB INSERT** — Kafka Producer는 구현됐으나 Consumer 미연결(향후 KRaft 확장). 아키텍처 다이어그램의 Kafka는 목표 구조.
- HIRA OpenAPI L1은 전국 단일값 broadcast (지역 분리 미적용)
- ISMS-P 전체 통제항목 풀 점검 미완료

## ⚠️ 한계와 정직성

전문가 운영 시스템 대비 **솔직한 격차**를 명시한다. (운영 인프라 한계는 위 "알려진 한계" 참조)

- **표본 한계**: 시즌 단위 분석 — Granger 검정 통계적 유의성 제한적, 다음 시즌 데이터 누적 필수
- **대리 정답 문제**: 인플루엔자 F1=0.907 은 OTC z-score 기반 self-target proxy 라벨. KDCA 4급 ILI ground truth 대비 Cohen κ=0.058, agreement 29.5% (n=61) — `analysis/outputs/label_validation_influenza.json`. 실제 통계로 정답을 바꿔 다시 학습하는 작업은 마무리하지 못했습니다.
- **다질병 신호 편차**: 인플루엔자 F1=0.907 (3계층 가중치 규칙 점수), COVID F1=0.667 · 노로 F1=0.756 (그래디언트 부스팅 분류기) — 두 숫자는 계산 방식이 달라 직접 비교할 수 없고, 모두 대리 라벨 기준입니다.
- **L2 약함**: 하수 신호 Granger p=0.267로 단독 유의성 부족 → 가중치 0.30으로 축소 검토 중
- **모델 위치**: 대표 지표 F1 0.907은 ML 모델이 아니라 **3계층 가중치 규칙 점수**(`pipeline/scorer.py`)로 낸 결과입니다. `ml/xgboost/` 폴더는 이름과 달리 scikit-learn GradientBoosting을 쓰는 보조 모델이고, 실제 XGBoost·LightGBM 라이브러리는 `ml/forecast/` 예측 실험에서 썼습니다. TFT는 attention 기반 해석 보조입니다.
- **L2 자동화**: KOWAS PDF 자동 다운로더 구현됐으나 일부 주차 carry-forward 적용 (`backtest_17regions.json` 참조)
- **데이터 출처**: KCDC 확진 카운트는 내장 아카이브 기반(실시간 KCDC API 미연동)

본 수치는 공모전 대상 수상작(연구 프로토타입) 산출물이며, BlueDot/CDC NWSS 같은 운영 시스템과 직접 비교 불가.


## 📖 용어 풀이

| 용어 | 쉬운 뜻 |
|---|---|
| **F1 점수** | 경보를 얼마나 놓치지 않고, 또 얼마나 헛울리지 않았는지를 합친 점수 (1에 가까울수록 좋음) |
| **대리 정답 (proxy label)** | 실제 정답 대신 쓴 값. 여기서는 약국 판매 데이터로 만들어서 입력과 겹침 |
| **κ (카파, Cohen's kappa)** | 두 판정이 우연 이상으로 얼마나 일치하는지. 0이면 우연 수준, 1이면 완전 일치 |
| **walk-forward 검증** | 과거 데이터로만 학습하고 그다음 기간으로 시험하는 방식. 미래 정보가 섞이지 않게 함 |
| **persistence 기준** | "지난주 값이 이번 주에도 그대로"라고 보는 가장 단순한 예측. 모델은 최소한 이것보다 나아야 함 |
| **Granger p** | 한 신호가 다른 신호를 앞서 설명하는지 보는 통계 검정. 0.05보다 작으면 의미 있다고 봄 |
| **오경보율** | 경보가 울렸는데 실제로는 유행이 아니었던 비율 |

## 👥 Team

> 🏆 제1회 데이터로 미래를 그리는 AI 아이디어 공모전 **대상** 수상팀 (한국능률협회, 2026.03)

| 이름 | 역할 | 담당 |
|------|------|------|
| 박진영 | PM / ML Lead | `ml/` · 전체 아키텍처 · `infra/` · `.github/` · `docs/business/` |
| 윤재영 | Data Engineer / Backend | `pipeline/` · `backend/` |
| 정욱현 | Frontend | `frontend/` (Phase 2) · `src/` (Phase 1) |

## 🤝 Contributing

브랜치 전략: `main` (배포) ← `develop` (통합) ← `feature/*` · `hotfix/*`
**main/develop 직접 push 금지** — 반드시 PR. 자세한 컨벤션은 [`CLAUDE.md`](CLAUDE.md).

## 📜 License

MIT — see [LICENSE](LICENSE).

## 🙏 Acknowledgements

- KDCA 감염병포털 (KOWAS 하수감시) · 네이버 검색·쇼핑 데이터랩 · 기상청 공공 API
- 선행연구: [Deng et al. 2-Layer EWS](https://www.frontiersin.org/journals/public-health/articles/10.3389/fpubh.2025.1609615/full) · [Lee et al. 2023 — OTC × Wastewater](https://www.nature.com/articles/s41370-023-00613-2)
- Inspiration: [BlueDot](https://bluedot.global/) · [CDC NWSS](https://www.cdc.gov/nwss/)
