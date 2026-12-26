> 2026년 12월까지 저장소 첫 화면에 있던 자세한 기록입니다. 짧은 소개는 [README](../README.md)에 있습니다.

<div align="center">

# 🦠 감염병 조기경보 실험 — Urban Immune System

**감기약 관련 쇼핑 지표, 하수 검사 결과, 검색량이 독감 검사 양성률보다 먼저 움직일까?**

[![Python 3.11](https://img.shields.io/badge/python-3.11-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Next.js%2016-000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](../LICENSE)

🏆 **제1회 데이터로 미래를 그리는 AI 아이디어 공모전 대상** (한국능률협회, 2026.03)

**[직접 경보 울려 보기](https://zln02.github.io/urban-immune-system/)** · [한눈에 보기](#-한눈에-보기) · [검증 결과](#-검증-결과) · [한계](#️-한계와-정직성) · [실행 방법](#-quick-start) · [용어 풀이](#-용어-풀이)

</div>

---

## 👀 한눈에 보기

세계보건기구(WHO)의 한국 독감 검사 자료와 대조하니 **감기약 관련 쇼핑 지표만 양성률보다 먼저 움직였습니다.** 이 신호를 예측에 쓸 수 있는지도 확인했습니다. 1주부터 4주 뒤까지 모든 기간에서 모델의 평균 오차가 최근 양성률을 그대로 사용하는 방법보다 컸습니다. [비교 결과 원본](outputs/clinical_validation_real.json)

| 구분 | 확인한 범위 |
|:--|:--|
| **팀이 구현한 경보** | 종합 점수가 지역 기준 이상이고 개별 신호도 두 개 이상이 각각 기준을 충족해야 경보를 내립니다. 17개 시·도의 결과를 지도에 표시합니다. |
| **담당 업무** | 박진영은 3인 팀의 진행과 시스템 설계, 모델 비교 실험과 검증 설계를 맡았습니다. **경보 점수를 계산하고 경보 여부를 결정하는 코드는 팀원이 작성했습니다.** |
| **수치의 의미** | F1 0.907은 실험용 기준으로 평가한 팀의 경보 규칙 점수입니다. 독감 검사 양성률을 예측한 결과와는 평가 대상이 다릅니다. |
| **따라 해 보기** | [실제 겨울 세 번을 다시 보며 경보 울려 보기](https://zln02.github.io/urban-immune-system/) · [합성 자료로 데모 실행](../demo/README.md) · [지역별 경보 평가](outputs/backtest_17regions.json) · [개발 환경 설치](#설치) |

<p align="center">
  <img src="outputs/clinical_validation_real.png" alt="WHO FluNet 한국 독감 검사 양성률과 세 가지 신호의 시차 비교" width="92%">
  <br><sub>WHO FluNet 자료와 비교한 결과입니다. 쇼핑과 검색은 전국 단위 지표여서 이 비교로는 지역별 예측력을 판단할 수 없습니다.</sub>
</p>

> **[종합 점수와 개별 신호를 함께 확인하는 이유](../pipeline/scorer.py#L183-L222)**　검색량 같은 한 가지 신호가 일시적으로 늘어도 경보가 나가는 상황을 줄이려는 설계입니다. 경보 조건의 효과를 따로 확인하려면 유행 기간을 같은 기준으로 정해 비교해야 합니다.

### 쓰는 데이터 3가지

| 신호 | 데이터 출처 | 임시 기준보다 앞선 기간 | 통계적 유의성 (Granger p) |
|-------|------------|----------|-----------|
| 💊 감기약 관련 쇼핑 지표 (L1) | 네이버 쇼핑인사이트 | 8주 | 0.103 |
| 🚰 하수 바이러스 검사 (L2) | 질병관리청 하수감시(KOWAS) | 2주 | 0.267 |
| 🔍 감기 관련 검색량 (L3) | 네이버 데이터랩 | 3주 | 0.007 |
| **세 신호 합산** | (가중 합) | **3주** | **0.021** |

<sub>위 표는 실험용 임시 기준과 비교한 값입니다. WHO 자료와 비교한 결과는 위 그래프와 [한계](#️-한계와-정직성)에 정리했습니다.</sub>

## 📊 검증 결과

<!-- METRIC_SOURCE: analysis/outputs/backtest_17regions.json (canonical) -->
<!-- V11 baseline: 2026-05-14 — DO NOT manually edit, run sync_metrics.py -->

> **17개 시·도별 경보 규칙 평가** · 2025년 40주차~2026년 8주차
> [지역별 결과와 평균](outputs/backtest_17regions.json) · [평가 기준에 사용한 데이터 설명](outputs/clinical_validation_real.json)
>
> **F1 0.907**은 팀의 경보 규칙을 평가한 17개 시·도 평균 점수입니다. 실험용으로 생성한 확진 건수로 유행 기간을 임시로 정했기 때문에 이 점수로 실제 유행 예측력을 판단할 수 없습니다. XGBoost는 별도 예측 실험에 사용했습니다.

| 지표 | 결과 | 기준선 |
|---|---|---|
| **F1-Score** | **0.907** | ≥ 0.80 ✅ |
| **Precision** | **0.940** | ≥ 0.90 ✅ |
| **Recall** | **0.882** | ≥ 0.75 ✅ |
| **False Alarm Rate (gate ON)** | **0.250** | < 0.30 ✅ |
| **Lead Time (첫 경보부터 실험용 확진 건수의 정점까지 평균)** | **6.76주** | ≥ 4주 |
| **MCC** | **0.610** | — |
| **Balanced Accuracy** | **0.816** | — |
| **AUPRC** | **0.973** | — |
| **Granger 인과 (composite)** | **p=0.021** | < 0.05 ✅ |

**오경보율을 비교할 때 주의할 점**

[경보 조건을 적용한 평가](backtest_2025_flu.py)에서는 정점을 지난 뒤에도 확진 건수가 정점의 30% 이상인 주를 유행 기간에 포함했습니다. [조건을 뺀 평가](backtest_2025_flu_multi_17regions.py)에서는 정점까지만 포함했습니다. 두 평가의 오경보율(각각 0.250, 0.602) 차이만으로는 경보 조건의 효과를 판단할 수 없습니다.

**결과 재현**

```bash
python -m analysis.backtest_2025_flu_multi_17regions
cat analysis/outputs/backtest_17regions.json | jq '.summary'
```

## 🏗 아키텍처

그림은 Kafka를 포함한 목표 구조입니다. 실제 실험에서는 예약 작업으로 수집한 데이터를 데이터베이스에 직접 저장했습니다. [현재 연결 범위](#알려진-한계-phase-5-이월)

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
| **Frontend** | [Next.js 16 · React 19](../frontend/package.json) · TypeScript · 직접 만든 SVG 지도와 그래프 |
| **Backend** | FastAPI · SQLAlchemy 2.0 (async) · Pydantic Settings · ReportLab |
| **Pipeline** | APScheduler · httpx · pdfplumber · Kafka KRaft (no ZooKeeper) |
| **경보·ML** | **경보 점수: 3계층 가중치 규칙** (쇼핑 0.35 · 하수 0.40 · 검색 0.25, 종합 점수와 개별 신호 두 개 이상의 기준 적용, `pipeline/scorer.py`) · 보조 모델: 그래디언트 부스팅 (scikit-learn, walk-forward CV) · XGBoost·LightGBM 예측 실험 (`ml/forecast`) · TFT (attention 해석) · Autoencoder (이상탐지) |
| **LLM / RAG** | Claude Haiku · RAG (Qdrant) · multilingual MiniLM 임베딩 |
| **Data** | TimescaleDB (PG 16) · 하이퍼테이블 weekly partition |
| **Infra** | Docker Compose · Kubernetes (GKE) · GitHub Actions · pre-commit |
| **Quality** | pytest (596 ✅ · 6 skip · `[all]` 설치 기준) · ruff · mypy --strict · detect-private-key |

## 🚀 Quick Start

**화면을 먼저 보려면** 저장소를 내려받은 뒤 [데모 폴더](../demo/)에서 다음 명령을 실행하세요. Python 환경이 필요하며, 별도 데이터베이스나 외부 API 키 없이 실행됩니다.

```bash
cd demo
pip install -r requirements.txt
streamlit run app.py
```

데모는 고정된 합성 데이터로 세 가지 신호, 복수 신호를 확인하는 조건(Gate B), 17개 시·도의 위험도 표시를 보여 줍니다. `pipeline/`, `ml/`, `backend/`를 불러오지 않는 독립 앱입니다. 데모 수치는 방역이나 의료 판단에 사용할 수 없습니다. [데모 실행 안내](../demo/README.md)

**평가를 재현하려면** 저장소 최상위 폴더에서 아래 [설치](#설치) 절차로 개발 환경을 준비하세요. 전체 구성은 Python·Node·Docker와 외부 서비스 설정이 필요합니다. 네이버 쇼핑인사이트·데이터랩, 질병관리청 하수감시 자료와 실험용 자료를 구분하고, 두 대시보드의 출력은 [검증 결과](#-검증-결과)와 비교하세요.

<!-- DEMO-LINK:START -->
> 설치 없이 보려면 [결과 페이지](https://zln02.github.io/urban-immune-system/)를 열어 보세요. 원본 자료는 [WHO 자료와 비교한 결과](outputs/clinical_validation_real.json)와 [17개 시·도 경보 평가](outputs/backtest_17regions.json)에 있습니다.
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
├── frontend/         Next.js 16 dashboard (Phase 2, canonical)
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

- 17개 지역의 비교 기준을 계산했습니다. 결과는 [검증 결과](#-검증-결과)에 있습니다.
- TFT 모델을 다시 학습했습니다. 입력 길이는 12, 예측 길이는 2이며 모델이 어느 시점에 주목했는지 확인할 수 있습니다.
- FastAPI 서버(포트 8001)의 요청 경로, CORS와 보안 미들웨어를 점검했습니다.
- Streamlit 대시보드 5개 탭과 Next.js 대시보드를 함께 실행했습니다.
- Docker Compose 서비스 5개의 연동 상태를 점검했습니다.
- pytest 실행 결과는 [검증](#검증)에 설치 환경별로 기록했습니다. 기존 테스트 커버리지 기록은 74%입니다.

### 알려진 한계 (Phase 5 이월)

- **실 데이터 경로는 cron + 직접 DB INSERT** — Kafka Producer는 구현됐으나 Consumer 미연결(향후 KRaft 확장). 아키텍처 다이어그램의 Kafka는 목표 구조.
- HIRA OpenAPI L1은 전국 단일값 broadcast (지역 분리 미적용)
- ISMS-P 전체 통제항목 풀 점검 미완료

## ⚠️ 한계와 정직성

실험마다 비교 기준이 다릅니다. 운영 환경과 관련된 제약은 [알려진 한계](#알려진-한계-phase-5-이월)에 정리했습니다.

- **표본 한계**: 시즌 단위 분석 — Granger 검정 통계적 유의성 제한적, 다음 시즌 데이터 누적 필수
- **하수 신호와 질병관리청 자료의 일치도**를 별도로 확인했습니다. 하수 신호로 정한 임시 유행 여부와 질병관리청의 독감 의심 환자 비율로 정한 유행 여부가 61주 중 18주(29.5%) 일치했습니다. 우연히 일치할 가능성을 고려한 일치도는 낮았습니다(κ 0.058). F1 0.907과는 별개의 실험입니다. [판정 방식](backtest_label_validation.py) · [주차별 판정 집계](outputs/label_validation_influenza.json)
- **실제 통계로 다시 학습**하는 작업은 마무리하지 못했습니다.
- **질병별 점수**는 모두 임시 기준을 사용했습니다. 인플루엔자(F1 0.907)는 팀의 경보 규칙으로, 코로나19(F1 0.667)와 노로바이러스(F1 0.756)는 그래디언트 부스팅 분류기로 평가해 직접 비교하기 어렵습니다.
- **L2 약함**: 하수 신호 Granger p=0.267로 단독 유의성 부족 → 가중치 0.30으로 축소 검토 중
- **경보 규칙과 예측 모델**을 구분해 실험했습니다. 경보 점수는 [`pipeline/scorer.py`](../pipeline/scorer.py)의 가중치 규칙으로 계산했습니다. `ml/xgboost/`에는 scikit-learn의 GradientBoosting을 사용한 보조 모델이 있습니다. `ml/forecast/`에서는 XGBoost와 LightGBM을 시험했고 TFT는 모델이 주목한 시점을 해석하는 데 활용했습니다.
- **L2 자동화**: KOWAS PDF 자동 다운로더 구현됐으나 일부 주차 carry-forward 적용 (`backtest_17regions.json` 참조)
- **데이터 출처**: KCDC 확진 카운트는 내장 아카이브 기반(실시간 KCDC API 미연동)

공모전 수상 아이디어를 연구용 시제품으로 확장했습니다. 이 평가만으로 실제 운영 중인 감염병 감시 시스템과 성능을 비교할 수 없습니다.


## 📖 용어 풀이

| 용어 | 쉬운 뜻 |
|---|---|
| **F1 점수** | 경보를 얼마나 놓치지 않고, 또 얼마나 헛울리지 않았는지를 합친 점수 (1에 가까울수록 좋음) |
| **대리 정답 (proxy label)** | 실제 유행 여부를 대신해 실험에서 정한 임시 판정 기준 |
| **κ (카파, Cohen's kappa)** | 두 판정이 우연 이상으로 얼마나 일치하는지. 0이면 우연 수준, 1이면 완전 일치 |
| **walk-forward 검증** | 과거 데이터로만 학습하고 그다음 기간으로 시험하는 방식. 미래 정보가 섞이지 않게 함 |
| **persistence 기준** | 가장 최근 관측값이 앞으로도 그대로 유지된다고 가정하는 단순한 예측 방법 |
| **Granger p** | 한 신호가 다른 신호를 앞서 설명하는지 보는 통계 검정. 0.05보다 작으면 의미 있다고 봄 |
| **오경보율** | 유행 기간에서 제외한 주 가운데 경보가 울린 주의 비율 |

## 👥 Team

> 🏆 제1회 데이터로 미래를 그리는 AI 아이디어 공모전 **대상** 수상팀 (한국능률협회, 2026.03)

| 이름 | 역할 | 담당 |
|------|------|------|
| 박진영 | PM / ML Lead | 프로젝트 진행 · 시스템 구조 설계 · 모델 비교 실험 · 검증 설계 · `ml/` · `infra/` · `.github/` · `docs/business/` |
| 팀원 A | Data Engineer / Backend | `pipeline/` · `backend/` |
| 팀원 B | Frontend | `frontend/` (Phase 2) · `src/` (Phase 1) |

## 🤝 Contributing

브랜치 전략: `main` (배포) ← `develop` (통합) ← `feature/*` · `hotfix/*`
**main/develop 직접 push 금지** — 반드시 PR. 자세한 컨벤션은 [`CLAUDE.md`](../CLAUDE.md).

## 📜 License

MIT — see [LICENSE](../LICENSE).

## 🙏 Acknowledgements

- KDCA 감염병포털 (KOWAS 하수감시) · 네이버 검색·쇼핑 데이터랩 · 기상청 공공 API
- 선행연구: [Deng et al. 2-Layer EWS](https://www.frontiersin.org/journals/public-health/articles/10.3389/fpubh.2025.1609615/full) · [Lee et al. 2023 — OTC × Wastewater](https://www.nature.com/articles/s41370-023-00613-2)
- Inspiration: [BlueDot](https://bluedot.global/) · [CDC NWSS](https://www.cdc.gov/nwss/)
