"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { I } from "@/components/ui/icons";
import { Panel } from "@/components/ui/panel";
import { RiskPill } from "@/components/ui/risk-pill";
import { KoreaMap } from "@/components/map/korea-map";
import { KoreaMapNaver } from "@/components/map/korea-map-naver";
import { TrendChart } from "@/components/charts/trend-chart";
import { AlertBanner } from "@/components/alert/alert-banner";
import { KpiCard } from "@/components/alert/kpi-card";
import { LayerCard } from "@/components/alert/layer-card";
import { AIReportCard } from "@/components/alert/ai-report-card";
import { AlertTable } from "@/components/alert/alert-table";
import { AnomalyPanel } from "@/components/anomaly/anomaly-panel";
import { ValidationMatrixPanel } from "@/components/alert/validation-matrix-panel";
import { SystemHealthBanner } from "@/components/alert/system-health-banner";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { ChatWidget } from "@/components/chat/chat-widget";

import { KOREA_REGIONS, regionName, regionCodeFromName, type RegionCode } from "@/lib/korea-regions";
import { RISK_META } from "@/lib/risk";
import { DICT, type Lang } from "@/lib/i18n";
import { mockAlerts, mockDistricts, mockSeries, type DistrictData, type AlertRecord } from "@/lib/mock-data";

type AlertRecordLike = AlertRecord;
import { useOtcTrend, useSearchTrend } from "@/hooks/useNaverTrend";
import { useWastewaterSeries, type Pathogen } from "@/hooks/useSignalTimeseries";
import { useRegionAlerts, type RegionAlert } from "@/hooks/useRegionAlerts";
import { useLeadTime, useBacktest17, useTftRegression } from "@/hooks/useAnalysisStats";

// alert_level → 1~4 매핑 (legend·map 색칠 통일)
const LEVEL_TO_RISK: Record<string, 1 | 2 | 3 | 4> = {
  GREEN: 1,
  YELLOW: 2,
  ORANGE: 3,
  RED: 4,
};

function buildDistrictsFromAlerts(alerts: RegionAlert[]): Record<RegionCode, DistrictData> {
  // 기본값: mockDistricts 구조를 시작점으로 (모든 17지역 키 보장)
  const out: Record<RegionCode, DistrictData> = { ...mockDistricts };
  for (const a of alerts) {
    const code = regionCodeFromName(a.region);
    if (!code) continue;
    const risk = LEVEL_TO_RISK[a.alert_level] ?? 1;
    // composite (0~100) 를 cases 칸에 정수로 표시 — 실 confirmed_cases 미연결 (Phase 3)
    out[code] = {
      risk,
      cases: Math.round(a.composite * 10),
      change: Math.round((a.l1 + a.l2 + a.l3) / 3 - 30),
    };
  }
  return out;
}

type DashTab = "surveillance" | "anomaly";
type ReportStatus = "idle" | "loading" | "success" | "error";

/**
 * Urban Immune System — Conservative Dashboard Home
 *
 * Claude Design handoff (2026-04-22, k6f2hag...) Conservative 변형.
 * 전국 17개 시도 · 전라 권역 L4 경보 시나리오.
 * 중간 점검 발표 Golden Path: Alert Banner → AI Report → PDF.
 *
 * Layout:
 *   ┌─────────── top bar (navy) ───────────┐
 *   │rail│sidebar│  hero alert banner      │
 *   │    │       │  KPI × 4                │
 *   │    │       │  Map | 3-Layer cards    │
 *   │    │       │  Trend chart (hero)     │
 *   │    │       │  AI report | Alerts     │
 *   └────┴───────┴─────────────────────────┘
 */
export default function DashboardPage() {
  const [lang, setLang] = useState<Lang>("ko");
  const [selected, setSelected] = useState<RegionCode>("JB");
  const [activeTab, setActiveTab] = useState<DashTab>("surveillance");
  const [pathogen, setPathogen] = useState<Pathogen>("influenza");
  const [reportStatus, setReportStatus] = useState<ReportStatus>("idle");
  // 신호 시계열 차트 기간 — null = 전체 데이터 범위
  const [trendDays, setTrendDays] = useState<number | null>(60);

  const t = DICT[lang];
  const regionAlertsQuery = useRegionAlerts(28);
  const realAlerts = regionAlertsQuery.data?.alerts ?? [];
  const districts = realAlerts.length > 0 ? buildDistrictsFromAlerts(realAlerts) : mockDistricts;
  const atRiskCount = Object.values(districts).filter((d) => d.risk >= 3).length;

  // AlertBanner / KpiCard / AlertTable 모두 실 regionAlerts 기반 (mockAlerts 의존 제거)
  // GREEN 만 있으면 activeAlerts = [] → AlertBanner 자동 숨김
  const activeAlerts: AlertRecordLike[] = realAlerts
    .filter((a) => a.alert_level !== "GREEN")
    .map((a, i) => ({
      id: `RT-${i}`,
      region: a.region,
      regionCode: (regionCodeFromName(a.region) ?? "SL") as RegionCode,
      level: LEVEL_TO_RISK[a.alert_level] ?? 1,
      time: a.latest_time?.slice(0, 16).replace("T", " ") || "",
      summary: `composite ${a.composite.toFixed(1)} · L1 ${a.l1.toFixed(1)} / L2 ${a.l2.toFixed(1)} / L3 ${a.l3.toFixed(1)} (${a.layers_above_30}계층 임계 초과)`,
    }));
  const allGreen = realAlerts.length > 0 && activeAlerts.length === 0;
  // 실제 경보 자료가 없으면 지도와 표가 예시 값으로 채워진다. 진짜 경보로 읽히지 않게 화면에 알린다.
  const showingExample = !regionAlertsQuery.isLoading && realAlerts.length === 0;

  // AlertTable 은 모든 17지역 보여주기 위해 별도로 real 데이터 사용
  const tableAlerts: typeof mockAlerts | NonNullable<typeof regionAlertsQuery.data>["alerts"] =
    realAlerts.length > 0 ? realAlerts : mockAlerts;

  const layerColor = {
    pharmacy: "var(--layer-pharmacy)",
    sewage: "var(--layer-sewage)",
    search: "var(--layer-search)",
  };

  const selectedInfo = districts[selected];
  const selectedRiskMeta = RISK_META[selectedInfo.risk];

  // ── Naver 실데이터 (L1 OTC / L3 검색어) ──────────────────────────
  const otcQuery = useOtcTrend(12);
  const searchQuery = useSearchTrend(12);
  // ── L2 KOWAS 하수 실데이터 (TimescaleDB → /signals/timeseries) ─
  // 지도에서 선택한 region (한국어 이름) + 인플루엔자 단일 병원체로 한정.
  const selectedRegionKo = regionName(selected, "ko");
  const sewageQuery = useWastewaterSeries(selectedRegionKo, 365, pathogen);
  // ── 분석 산출물 (lead time / backtest 17지역 / TFT 회귀) ─────────
  const leadTimeQuery = useLeadTime();
  const backtestQuery = useBacktest17();
  const tftRegressionQuery = useTftRegression();

  const toSparkValues = (values: number[], scale = 100) =>
    values.map((v) => v * scale);

  const calcChange = (values: number[]) => {
    if (values.length < 2) return 0;
    const prev = values[values.length - 2];
    const curr = values[values.length - 1];
    return prev === 0 ? 0 : ((curr - prev) / prev) * 100;
  };

  const otcSeries = otcQuery.data?.series ?? [];
  const searchSeries = searchQuery.data?.series ?? [];
  const sewageSeries = sewageQuery.data?.data ?? [];
  const hasOtc = otcSeries.length > 0;
  const hasSearch = searchSeries.length > 0;
  const hasSewage = sewageSeries.length > 0;

  const otcValues = hasOtc ? toSparkValues(otcSeries.map((p) => p.value)) : mockSeries.pharmacy;
  const otcLatest = hasOtc ? otcValues[otcValues.length - 1] : mockSeries.pharmacy[mockSeries.pharmacy.length - 1];
  const otcChange = hasOtc ? calcChange(otcValues) : 0;

  const searchValues = hasSearch ? toSparkValues(searchSeries.map((p) => p.value)) : mockSeries.search;
  const searchLatest = hasSearch ? searchValues[searchValues.length - 1] : mockSeries.search[mockSeries.search.length - 1];
  const searchChange = hasSearch ? calcChange(searchValues) : 0;

  // KOWAS는 이미 0-100 정규화 완료, scale 1.0
  const sewageValues = hasSewage ? sewageSeries.map((p) => p.value) : mockSeries.sewage;
  const sewageLatest = hasSewage ? sewageValues[sewageValues.length - 1] : mockSeries.sewage[mockSeries.sewage.length - 1];

  const dataSourceLabel = hasOtc || hasSearch || hasSewage ? "실시간 · Naver + KOWAS 연결" : "시뮬레이션 데이터";

  // ── KPI 실값 (lead_time_summary / backtest_17regions) ─────────────
  const leadWeeksComposite = leadTimeQuery.data?.signal_lead_weeks.composite;
  const leadDaysDisplay = leadWeeksComposite !== undefined ? (leadWeeksComposite * 7).toFixed(1) : null;
  const ccfComposite = leadTimeQuery.data?.ccf_max.composite;
  const grangerP = leadTimeQuery.data?.granger_p;
  const backtestRecall = backtestQuery.data?.summary.mean_recall;
  const backtestF1 = backtestQuery.data?.summary.mean_f1;

  // TFT 회귀 검증 (prod ckpt = 2026-05-04, horizon_1week)
  const tftProdEval = tftRegressionQuery.data?.evaluations?.prod_20260504;
  const tftMae1w = tftProdEval?.by_horizon?.horizon_1week?.mae;
  const tftMape1w = tftProdEval?.by_horizon?.horizon_1week?.mape_percent;
  const tftRmse1w = tftProdEval?.by_horizon?.horizon_1week?.rmse;
  const tftN = tftProdEval?.by_horizon?.horizon_1week?.n;
  const dataIssueCount = [
    regionAlertsQuery.error,
    otcQuery.error,
    searchQuery.error,
    sewageQuery.error,
    leadTimeQuery.error,
    backtestQuery.error,
    tftRegressionQuery.error,
  ].filter(Boolean).length;
  const isRefreshing =
    regionAlertsQuery.isFetching ||
    otcQuery.isFetching ||
    searchQuery.isFetching ||
    sewageQuery.isFetching ||
    leadTimeQuery.isFetching ||
    backtestQuery.isFetching ||
    tftRegressionQuery.isFetching;

  const refreshDashboardData = async () => {
    await Promise.allSettled([
      regionAlertsQuery.refetch(),
      otcQuery.refetch(),
      searchQuery.refetch(),
      sewageQuery.refetch(),
      leadTimeQuery.refetch(),
      backtestQuery.refetch(),
      tftRegressionQuery.refetch(),
    ]);
  };

  const downloadRegionReport = async () => {
    setReportStatus("loading");
    const url = `/api/v1/alerts/report-pdf?region=${encodeURIComponent(regionName(selected, "ko"))}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      setReportStatus("error");
      return;
    }
    const blob = await res.blob();
    const a = document.createElement("a");
    const obj = URL.createObjectURL(blob);
    a.href = obj;
    a.download = `UIS_alert_${regionName(selected, "ko")}_${new Date().toISOString().slice(0, 10)}.pdf`;
    a.click();
    URL.revokeObjectURL(obj);
    setReportStatus("success");
  };

  return (
    <div
      style={{
        width: "100%",
        minHeight: "100vh",
        display: "grid",
        gridTemplateColumns: "var(--rail-w) var(--sidebar-w) 1fr",
        gridTemplateRows: "var(--header-h) 1fr",
        background: "var(--bg-sub)",
        color: "var(--text)",
        fontFamily: "var(--font-sans)",
      }}
    >
      {/* ── Top bar ────────────────────────────────────────── */}
      <header
        style={{
          gridColumn: "1 / -1",
          display: "grid",
          gridTemplateColumns: "var(--rail-w) var(--sidebar-w) 1fr auto",
          background: "var(--primary-70)",
          color: "var(--gray-0)",
          borderBottom: "1px solid var(--primary-90)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          <I.Grid size={20} stroke="var(--gray-0)" />
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "0 16px",
            borderRight: "1px solid var(--primary-90)",
          }}
        >
          <div
            style={{
              width: 24,
              height: 24,
              background: "var(--gray-0)",
              color: "var(--primary-70)",
              display: "grid",
              placeItems: "center",
              fontWeight: 700,
              fontSize: 11,
              letterSpacing: 0.5,
            }}
          >
            UIS
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: 0.1 }}>
              {t.brand}
            </div>
            <div style={{ fontSize: 10, opacity: 0.7 }}>
              {lang === "ko" ? "연구용 시제품" : "Research prototype"} · {t.nav_dashboard}
            </div>
          </div>
        </div>
        <nav
          style={{
            display: "flex",
            alignItems: "center",
            paddingLeft: 16,
            gap: 4,
            fontSize: 13,
          }}
        >
          {[
            { label: t.nav_dashboard, tab: "surveillance" as DashTab },
            { label: lang === "ko" ? "🧬 팬데믹 조기탐지" : "🧬 Pandemic Detection", tab: "anomaly" as DashTab },
          ].map(({ label, tab }) => {
            const isActive = tab ? activeTab === tab : false;
            return (
              <button
                key={label}
                type="button"
                onClick={() => tab && setActiveTab(tab)}
                style={{
                  height: "100%",
                  padding: "0 14px",
                  background: isActive ? "var(--primary-90)" : "transparent",
                  color: "var(--gray-0)",
                  border: "none",
                  cursor: "pointer",
                  borderBottom: isActive ? "2px solid var(--gray-0)" : "2px solid transparent",
                  fontWeight: isActive ? 600 : 400,
                }}
              >
                {label}
              </button>
            );
          })}
        </nav>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            paddingRight: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11,
              opacity: 0.85,
              marginRight: 12,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: hasOtc || hasSearch ? "var(--risk-safe)" : "var(--risk-caution)",
                animation: "uis-blink 2s infinite",
              }}
            />
            <span>{dataSourceLabel} · {hasOtc || hasSearch ? "실시간" : t.header_sync}</span>
          </div>
          <a
            href="/slides/index.html"
            target="_blank"
            rel="noopener"
            aria-label={lang === "en" ? "Open midterm presentation slides" : "중간발표 슬라이드 열기"}
            style={{
              ...iconBtnDark,
              width: "auto",
              height: 32,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "0 12px",
              whiteSpace: "nowrap",
              textDecoration: "none",
              fontSize: 12,
              fontWeight: 600,
              border: "1px solid var(--gray-700, rgba(255,255,255,0.18))",
              borderRadius: 6,
            }}
          >
            <span aria-hidden style={{ fontSize: 14 }}>📊</span>
            <span>{lang === "en" ? "Slides" : "발표"}</span>
          </a>
          <button
            type="button"
            aria-label={lang === "en" ? "Toggle language" : "언어 전환"}
            onClick={() => setLang(lang === "ko" ? "en" : "ko")}
            style={iconBtnDark}
          >
            <span style={{ fontSize: 11, fontWeight: 700 }}>{lang.toUpperCase()}</span>
          </button>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              paddingLeft: 12,
              borderLeft: "1px solid var(--primary-90)",
              height: 24,
            }}
          >
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                background: "var(--primary-30)",
                display: "grid",
                placeItems: "center",
                fontSize: 10,
                fontWeight: 600,
              }}
            >
              JP
            </div>
            <div style={{ fontSize: 11 }}>
              <div style={{ fontWeight: 600 }}>{t.user}</div>
              <div style={{ opacity: 0.7, fontSize: 10 }}>
                {t.role.split("·")[1]?.trim()}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ── Rail ─────────────────────────────────────────── */}
      <aside
        style={{
          background: "var(--surface)",
          borderRight: "1px solid var(--border)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "12px 0",
          gap: 4,
        }}
      >
        <button
          type="button"
          aria-current="page"
          style={{
            width: 36,
            height: 36,
            background: "var(--primary-70)",
            color: "var(--gray-0)",
            border: "none",
            display: "grid",
            placeItems: "center",
            cursor: "default",
          }}
        >
          <I.Home size={18} stroke="currentColor" />
        </button>
      </aside>

      {/* ── Sidebar ──────────────────────────────────────── */}
      <aside
        style={{
          background: "var(--surface)",
          borderRight: "1px solid var(--border)",
          padding: "var(--sp-4)",
          display: "flex",
          flexDirection: "column",
          gap: "var(--sp-5)",
          overflow: "hidden",
        }}
      >
        <div>
          <div className="t-label-01" style={sidebarLabel}>
            {lang === "en" ? "Filter" : "필터"}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <FieldRow label={lang === "en" ? "Time window" : "기간 (Phase 2)"}>
              <select
                style={{ ...selectStyle, opacity: 0.5, cursor: "not-allowed" }}
                disabled
                defaultValue="60d"
              >
                <option value="60d">{lang === "en" ? "Last 60 days" : "최근 60일"}</option>
              </select>
            </FieldRow>
            <FieldRow label={lang === "en" ? "Region" : "권역"}>
              <select
                style={selectStyle}
                value={selected}
                onChange={(e) => setSelected(e.target.value as RegionCode)}
              >
                {KOREA_REGIONS.map((d) => (
                  <option key={d.code} value={d.code}>
                    {regionName(d.code, lang)}
                  </option>
                ))}
              </select>
            </FieldRow>
            <FieldRow label={lang === "en" ? "Disease" : "질병"}>
              <select
                style={selectStyle}
                value={pathogen}
                onChange={(e) => setPathogen(e.target.value as Pathogen)}
                aria-label={lang === "en" ? "Pathogen selector" : "병원체 선택"}
              >
                <option value="influenza">
                  {lang === "en" ? "Influenza (full 3-layer)" : "인플루엔자 (3계층 완전)"}
                </option>
                <option value="covid">
                  {lang === "en" ? "COVID-19 (L2+L3, β)" : "COVID-19 (L2+L3, 베타)"}
                </option>
                <option value="norovirus">
                  {lang === "en" ? "Norovirus (L2+L3, β)" : "노로바이러스 (L2+L3, 베타)"}
                </option>
              </select>
            </FieldRow>
            {pathogen !== "influenza" && (
              <div
                style={{
                  marginTop: 6,
                  padding: "6px 10px",
                  background: "rgba(234, 179, 8, 0.08)",
                  border: "1px solid var(--risk-warning)",
                  fontSize: 10,
                  lineHeight: 1.45,
                  color: "var(--text-secondary)",
                }}
              >
                {lang === "ko" ? (
                  <>
                    <strong>β 베타:</strong> L2 KOWAS · L3 검색만 적재됨 (12주). L1 OTC는 인플루엔자
                    전용 카테고리라 제외. 경보 카드(우측 상단)는 인플루엔자 기준 유지 — 백엔드
                    다질병 분리는 다음 단계.
                  </>
                ) : (
                  <>
                    <strong>β beta:</strong> L2 KOWAS · L3 search only (12 weeks). L1 OTC excluded
                    (influenza-only category). Alert card still reflects influenza — backend
                    pathogen split pending.
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="t-label-01" style={{ ...sidebarLabel, display: "flex", alignItems: "center" }}>
            <span>{lang === "en" ? "Active signal layers" : "활성 신호 레이어"}</span>
            <InfoTooltip term="three_layer" />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {[
              { key: "pharmacy", label: t.layer_pharmacy, sub: t.layer_pharmacy_sub, c: layerColor.pharmacy },
              { key: "sewage", label: t.layer_sewage, sub: t.layer_sewage_sub, c: layerColor.sewage },
              { key: "search", label: t.layer_search, sub: t.layer_search_sub, c: layerColor.search },
            ].map((l) => (
              <div
                key={l.key}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: 8,
                  background: "var(--bg-sub)",
                }}
              >
                <span style={{ width: 3, height: 18, background: l.c }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 500 }}>{l.label}</div>
                  <div style={{ fontSize: 10, color: "var(--text-tertiary)" }}>{l.sub}</div>
                </div>
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 600,
                    color: "var(--risk-safe)",
                    letterSpacing: 0.4,
                  }}
                >
                  ON
                </span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="t-label-01" style={{ ...sidebarLabel, display: "flex", alignItems: "center" }}>
            <span>{lang === "en" ? "Alert thresholds (fixed)" : "경보 임계값 (고정)"}</span>
            <InfoTooltip term="composite" />
          </div>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 1.6 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>YELLOW</span>
              <span style={{ fontWeight: 600, color: "var(--text)" }}>composite ≥ 30</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>ORANGE</span>
              <span style={{ fontWeight: 600, color: "var(--text)" }}>≥ 55</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>RED</span>
              <span style={{ fontWeight: 600, color: "var(--text)" }}>≥ 75</span>
            </div>
          </div>
          <div
            style={{
              marginTop: 8,
              fontSize: 10,
              color: "var(--text-tertiary)",
              lineHeight: 1.4,
            }}
          >
            {t.trigger}
          </div>
        </div>

        <div
          style={{
            marginTop: "auto",
            padding: 12,
            background: "var(--bg-sub)",
            fontSize: 10,
            color: "var(--text-tertiary)",
            lineHeight: 1.5,
          }}
        >
          <div style={{ fontWeight: 600, color: "var(--text-secondary)", marginBottom: 4 }}>
            {lang === "en" ? "Research prototype" : "연구용 시제품"}
          </div>
          {lang === "en" ? "Not for diagnosis or public-health decisions." : "진단이나 방역 판단에 쓸 수 없습니다."}
        </div>
      </aside>

      {/* ── Main content ─────────────────────────────────── */}
      <main
        style={{
          padding: "var(--sp-5) var(--sp-6)",
          overflow: "auto",
          display: "flex",
          flexDirection: "column",
          gap: "var(--sp-5)",
        }}
      >
        {/* ── 팬데믹 조기탐지 탭 ───────────────────────── */}
        {activeTab === "anomaly" && (
          <AnomalyPanel lang={lang} />
        )}

        {/* ── 감시 현황 탭 ─────────────────────────────── */}
        {activeTab === "surveillance" && (<>
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11,
              color: "var(--text-tertiary)",
              marginBottom: 6,
            }}
          >
            <span>{t.nav_dashboard}</span>
            <span>/</span>
            <span style={{ color: "var(--text-secondary)" }}>
              {lang === "en" ? "Nationwide overview" : "전국 현황"}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <div>
              <h1 className="t-h-04" style={{ margin: 0, fontWeight: 400 }}>
                {lang === "en" ? "Surveillance overview" : "감시 현황 개요"}
              </h1>
              <div
                style={{
                  fontSize: 13,
                  color: "var(--text-secondary)",
                  marginTop: 4,
                }}
              >
                {t.header_status} ·{" "}
                {realAlerts[0]?.latest_time?.slice(0, 16).replace("T", " ") ||
                  "—"}{" "}
                KST · Δ 7d vs baseline
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={refreshDashboardData}
                disabled={isRefreshing}
                title={lang === "en" ? "Refresh all dashboard data" : "대시보드 데이터 새로고침"}
                style={{
                  ...btnSecondary,
                  opacity: isRefreshing ? 0.65 : 1,
                  cursor: isRefreshing ? "wait" : "pointer",
                }}
              >
                <I.RefreshCw size={14} /> {isRefreshing ? (lang === "en" ? "Refreshing" : "새로고침 중") : (lang === "en" ? "Refresh" : "새로고침")}
              </button>
              <button
                type="button"
                onClick={downloadRegionReport}
                disabled={reportStatus === "loading"}
                title={lang === "en" ? "Download PDF report" : "PDF 리포트 다운로드"}
                style={{
                  ...btnPrimary,
                  opacity: reportStatus === "loading" ? 0.7 : 1,
                  cursor: reportStatus === "loading" ? "wait" : "pointer",
                }}
              >
                <I.Print size={14} /> {reportStatus === "loading" ? (lang === "en" ? "Preparing PDF" : "PDF 준비 중") : (lang === "en" ? "Download PDF" : "PDF 리포트")}
              </button>
            </div>
          </div>
        </div>

        <CxActionPanel
          lang={lang}
          selectedRegion={regionName(selected, lang)}
          selectedRisk={`L${selectedInfo.risk} · ${selectedRiskMeta.label[lang]}`}
          pathogenLabel={
            pathogen === "influenza"
              ? (lang === "en" ? "Influenza" : "인플루엔자")
              : pathogen === "covid"
                ? "COVID-19"
                : (lang === "en" ? "Norovirus" : "노로바이러스")
          }
          reportStatus={reportStatus}
          dataIssueCount={dataIssueCount}
          isRefreshing={isRefreshing}
          onRefresh={refreshDashboardData}
          onDownload={downloadRegionReport}
        />

        {/* 운영 알림 (수집기 freshness) — fail/warn 시에만 표시 */}
        <SystemHealthBanner lang={lang} />

        {/* 경보 알림 (RED/ORANGE) 또는 전국 안전. 예시 값일 때는 경보 대신 안내를 띄운다 */}
        {showingExample ? (
          <div
            role="status"
            style={{
              padding: "12px 16px",
              background: "var(--bg)",
              border: "2px dashed var(--risk-caution)",
              fontSize: 13,
              lineHeight: 1.5,
              color: "var(--text)",
            }}
          >
            <strong>{lang === "ko" ? "예시 화면입니다." : "Example data."}</strong>{" "}
            {lang === "ko"
              ? "서버에서 경보 자료를 받지 못해 지도와 표를 예시 값으로 채웠습니다. 실제 감염 위험이 아닙니다."
              : "No alert data from the server, so the map and table show made-up values. This is not a real risk level."}
          </div>
        ) : allGreen ? (
          <div
            role="status"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 16px",
              background: "var(--risk-safe)",
              color: "#fff",
            }}
          >
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#fff", flexShrink: 0 }} />
            <span style={{ fontWeight: 700, fontSize: 12 }}>
              {lang === "ko" ? "전국 안전 (GREEN)" : "Nationwide safe (GREEN)"}
            </span>
            <span style={{ fontSize: 12, opacity: 0.9 }}>
              {lang === "ko"
                ? "17개 시·도 모두 종합 위험도 30 미만 — 활성 경보 0건"
                : "All 17 regions below composite=30 — 0 active alerts"}
            </span>
            <span style={{ marginLeft: "auto", fontSize: 11, opacity: 0.85 }}>
              {lang === "ko" ? "최신 갱신" : "Updated"} {realAlerts[0]?.latest_time?.slice(0, 10) || "—"}
            </span>
          </div>
        ) : (
          <AlertBanner alerts={activeAlerts} t={t} lang={lang} />
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: "var(--sp-4)",
          }}
        >
          <KpiCard
            label={lang === "ko" ? "활성 경보" : "Active alerts"}
            labelSuffix={<InfoTooltip term="alert_level" />}
            value={showingExample ? "—" : activeAlerts.length}
            delta={
              showingExample
                ? (lang === "ko" ? "경보 자료 없음" : "No alert data")
                : activeAlerts.length === 0
                ? (lang === "ko" ? "전국 안전 (GREEN)" : "All GREEN")
                : `${activeAlerts.filter((a) => a.level >= 3).length} ORANGE+`
            }
            tone={showingExample ? "caution" : activeAlerts.length === 0 ? "safe" : "alert"}
          />
          <KpiCard
            label={lang === "ko" ? "위험 지역" : "At-risk regions"}
            labelSuffix={<InfoTooltip term="composite" />}
            value={showingExample ? "—" : atRiskCount}
            total={17}
            delta={lang === "en" ? "of 17 (composite≥55)" : "composite≥55"}
            tone={atRiskCount > 3 ? "warning" : atRiskCount > 0 ? "caution" : "safe"}
          />
          <KpiCard
            label={lang === "ko" ? "선행 시간" : "Lead time"}
            labelSuffix={<InfoTooltip term="leadtime" />}
            value={leadDaysDisplay ?? "—"}
            unit={lang === "en" ? "days" : "일"}
            delta={leadWeeksComposite !== undefined
              ? `composite ${leadWeeksComposite}주 (KCDC peak 대비)`
              : (lang === "en" ? "loading…" : "로딩 중")}
            tone="safe"
            sparkData={otcValues.slice(-20)}
            sparkColor="var(--layer-pharmacy)"
          />
          <KpiCard
            label={lang === "en" ? "Backtest F1 (Class.)" : "분류 F1 (백테스트)"}
            labelSuffix={<InfoTooltip term="f1" />}
            value={backtestF1 !== undefined ? backtestF1.toFixed(3) : "—"}
            delta={backtestRecall !== undefined
              ? `Recall ${backtestRecall.toFixed(3)} · 17지역 walk-forward`
              : (lang === "en" ? "loading…" : "로딩 중")}
            tone={backtestF1 !== undefined && backtestF1 >= 0.65 ? "safe" : "caution"}
            sparkData={sewageValues.slice(-20)}
            sparkColor="var(--layer-sewage)"
          />
          <KpiCard
            label={lang === "en" ? "Regression MAPE @1w" : "회귀 MAPE (1주 후)"}
            value={tftMape1w !== undefined && tftMape1w !== null ? tftMape1w.toFixed(2) : "—"}
            unit="%"
            delta={tftMae1w !== undefined && tftMae1w !== null
              ? `MAE ${tftMae1w.toFixed(2)} · n=${tftN ?? "—"} · composite 0-100`
              : (lang === "en" ? "loading…" : "로딩 중")}
            tone={tftMape1w !== undefined && tftMape1w !== null && tftMape1w <= 25 ? "safe" : "caution"}
            sparkData={searchValues.slice(-20)}
            sparkColor="var(--layer-search)"
          />
          <KpiCard
            label={lang === "en" ? "Regression RMSE @1w" : "회귀 RMSE (1주 후)"}
            value={tftRmse1w !== undefined && tftRmse1w !== null ? tftRmse1w.toFixed(2) : "—"}
            delta={tftProdEval
              ? `TFT prod ckpt (2026-05-04) · ${tftRegressionQuery.data?.data_summary?.n_regions ?? 17}지역`
              : (lang === "en" ? "loading…" : "로딩 중")}
            tone="safe"
            sparkData={otcValues.slice(-20)}
            sparkColor="var(--layer-pharmacy)"
          />
        </div>

        <ValidationMatrixPanel lang={lang} pathogen={pathogen} />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1.45fr 1fr",
            gap: "var(--sp-4)",
          }}
        >
          <Panel
            title={t.map_title}
            sub={t.map_sub}
            actions={
              <div style={{ display: "flex", gap: 4 }}>
                <button type="button" style={tabBtn(true)}>
                  L4-L1
                </button>
                <button
                  type="button"
                  disabled
                  title={lang === "en" ? "Phase 2" : "Phase 2 예정"}
                  style={{ ...tabBtn(false), opacity: 0.4, cursor: "not-allowed" }}
                >
                  {lang === "en" ? "Cases" : "건수"}
                </button>
                <button
                  type="button"
                  disabled
                  title={lang === "en" ? "Phase 2" : "Phase 2 예정"}
                  style={{ ...tabBtn(false), opacity: 0.4, cursor: "not-allowed" }}
                >
                  Δ 7d
                </button>
              </div>
            }
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 200px",
                gap: 16,
                alignItems: "stretch",
              }}
            >
              {(process.env.NEXT_PUBLIC_NAVER_MAPS_KEY_ID || process.env.NEXT_PUBLIC_NAVER_MAPS_CLIENT_ID) ? (
                <KoreaMapNaver
                  data={districts}
                  lang={lang}
                  selected={selected}
                  onSelect={setSelected}
                  height={520}
                />
              ) : (
                <KoreaMap
                  data={districts}
                  lang={lang}
                  selected={selected}
                  onSelect={setSelected}
                  size={520}
                />
              )}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  borderLeft: "1px solid var(--border)",
                  paddingLeft: 16,
                }}
              >
                <div className="t-label-01" style={sidebarLabel}>
                  {lang === "en" ? "Legend" : "범례"}
                </div>
                {([4, 3, 2, 1] as const).map((level) => {
                  const meta = RISK_META[level];
                  const count = Object.values(districts).filter(
                    (x) => x.risk === level,
                  ).length;
                  return (
                    <div
                      key={level}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        fontSize: 12,
                        padding: "4px 0",
                      }}
                    >
                      <span
                        style={{
                          width: 14,
                          height: 14,
                          background: `var(--risk-${meta.token})`,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#fff",
                          fontSize: 9,
                          fontWeight: 700,
                          backgroundImage: meta.hatch
                            ? "repeating-linear-gradient(45deg, transparent 0 3px, rgba(0,0,0,0.25) 3px 4px)"
                            : "none",
                        }}
                      >
                        {meta.icon}
                      </span>
                      <span style={{ flex: 1, fontWeight: 500 }}>
                        L{level} · {meta.label[lang]}
                      </span>
                      <span className="t-num-sm" style={{ color: "var(--text-tertiary)" }}>
                        {count}
                      </span>
                    </div>
                  );
                })}
                <div
                  style={{
                    marginTop: 12,
                    padding: 10,
                    background: "var(--bg-sub)",
                    fontSize: 11,
                    color: "var(--text-secondary)",
                    lineHeight: 1.5,
                  }}
                >
                  <div
                    style={{
                      fontWeight: 600,
                      color: "var(--text)",
                      marginBottom: 4,
                    }}
                  >
                    {regionName(selected, lang)}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>{lang === "en" ? "Level" : "단계"}</span>
                    <RiskPill level={selectedInfo.risk} lang={lang} />
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginTop: 4,
                    }}
                  >
                    <span>{lang === "en" ? "Risk score" : "위험점수"}</span>
                    <span className="t-num-sm">{selectedInfo.cases}</span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginTop: 4,
                    }}
                  >
                    <span>Δ 7d</span>
                    <span
                      className="t-num-sm"
                      style={{ color: selectedInfo.change >= 0 ? "var(--risk-warning)" : "var(--risk-safe)" }}
                    >
                      {selectedInfo.change >= 0 ? "+" : ""}{selectedInfo.change}%
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </Panel>

          <div
            style={{ display: "flex", flexDirection: "column", gap: "var(--sp-4)" }}
          >
            <LayerCard
              title={t.layer_pharmacy}
              sub={hasOtc ? "Naver 쇼핑인사이트 실시간" : t.layer_pharmacy_sub}
              data={otcValues.slice(-30)}
              value={otcLatest}
              change={otcChange}
              color="var(--layer-pharmacy)"
              icon={<I.Pharmacy size={14} />}
              caveatLabel={lang === "ko" ? "전국 단일값" : "Nationwide only"}
              caveatTooltip={{
                title: lang === "ko" ? "L1 OTC — 전국 단일값" : "L1 OTC — nationwide only",
                body:
                  lang === "ko"
                    ? "네이버 쇼핑인사이트 API 정책상 전국 통합 지표만 제공. 17지역에 동일값으로 표시됩니다. 진짜 시·도 차등 신호는 HIRA OpenAPI(시·군·구 의약품 청구) 연결 후 (Phase 2, 6월)."
                    : "Naver shopping insight API only exposes a single nationwide value. Real per-region L1 signal will land after HIRA OpenAPI integration in Phase 2.",
              }}
            />
            <LayerCard
              title={t.layer_sewage}
              sub={hasSewage ? "KOWAS (환경부·질병관리청) 자동 수집 952건" : t.layer_sewage_sub}
              data={sewageValues.slice(-30)}
              value={sewageLatest}
              change={hasSewage ? calcChange(sewageValues) : 22.8}
              color="var(--layer-sewage)"
              icon={<I.Water size={14} />}
            />
            <LayerCard
              title={t.layer_search}
              sub={hasSearch ? "Naver 데이터랩 실시간" : t.layer_search_sub}
              data={searchValues.slice(-30)}
              value={searchLatest}
              change={searchChange}
              color="var(--layer-search)"
              icon={<I.Search size={14} />}
              caveatLabel={lang === "ko" ? "전국 단일값" : "Nationwide only"}
              caveatTooltip={{
                title: lang === "ko" ? "L3 검색 — 전국 단일값" : "L3 search — nationwide only",
                body:
                  lang === "ko"
                    ? "네이버 데이터랩 검색 트렌드 API도 전국 통합 지표만 제공. 17지역에 동일값. 시·도/시·군·구 차등은 통신3사·카드 데이터 연계로 Phase 3 예정."
                    : "Naver datalab search trends API exposes nationwide value only.",
              }}
            />
          </div>
        </div>

        <Panel
          title={t.trend_title}
          sub={t.trend_sub}
          actions={
            <div style={{ display: "flex", gap: 4 }}>
              {([
                { lbl: "7d",  days: 7 },
                { lbl: "30d", days: 30 },
                { lbl: "60d", days: 60 },
                { lbl: lang === "en" ? "All" : "전체", days: null },
              ] as const).map(({ lbl, days }) => {
                const active = trendDays === days;
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setTrendDays(days)}
                    style={{
                      ...tabBtn(active),
                      cursor: active ? "default" : "pointer",
                    }}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          }
        >
          <TrendChart
            series={{
              pharmacy: hasOtc
                ? (trendDays === null ? otcValues : otcValues.slice(-trendDays))
                : mockSeries.pharmacy,
              sewage: hasSewage
                ? (trendDays === null ? sewageValues : sewageValues.slice(-trendDays))
                : mockSeries.sewage,
              search: hasSearch
                ? (trendDays === null ? searchValues : searchValues.slice(-trendDays))
                : mockSeries.search,
            }}
            t={t}
            height={280}
          />
          <div
            style={{
              marginTop: 12,
              padding: "10px 12px",
              background: "var(--bg-sub)",
              fontSize: 12,
              color: "var(--text-secondary)",
              display: "flex",
              gap: 16,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontWeight: 600, color: "var(--text)", display: "inline-flex", alignItems: "center" }}>
              {t.granger}
              <InfoTooltip term="granger" />
            </span>
            {grangerP ? (
              <>
                <span>
                  OTC → {lang === "en" ? "Clinical" : "임상"}: p = {grangerP.l1_otc.toFixed(3)} (lead {leadTimeQuery.data?.signal_lead_weeks.l1_otc}주)
                </span>
                <span style={{ color: "var(--border-strong)" }}>|</span>
                <span>
                  {lang === "en" ? "Sewage" : "하수"} → p = {grangerP.l2_wastewater.toFixed(3)} (lead {leadTimeQuery.data?.signal_lead_weeks.l2_wastewater}주)
                </span>
                <span style={{ color: "var(--border-strong)" }}>|</span>
                <span>
                  {lang === "en" ? "Search" : "검색"} → p = {grangerP.l3_search.toFixed(3)} (lead {leadTimeQuery.data?.signal_lead_weeks.l3_search}주)
                </span>
                {ccfComposite !== undefined && (
                  <>
                    <span style={{ color: "var(--border-strong)" }}>|</span>
                    <span>CCF (composite) = {ccfComposite.toFixed(3)}</span>
                  </>
                )}
              </>
            ) : (
              <span>{lang === "en" ? "loading…" : "분석 산출물 로딩 중"}</span>
            )}
          </div>
        </Panel>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1.3fr 1fr",
            gap: "var(--sp-4)",
          }}
        >
          <AIReportCard t={t} lang={lang} region={regionName(selected, "ko")} />
          <AlertTable alerts={tableAlerts} t={t} lang={lang} />
        </div>

        <footer
          style={{
            textAlign: "center",
            fontSize: 11,
            color: "var(--text-tertiary)",
            padding: "8px 0",
            borderTop: "1px solid var(--border)",
            marginTop: 8,
            lineHeight: 1.6,
          }}
        >
          <div>{t.footer} · WCAG 2.2 AA · ISMS-P</div>
          <div style={{ marginTop: 4, fontSize: 10 }}>
            {lang === "ko" ? (
              <>
                데이터 출처: 네이버 쇼핑인사이트·DataLab API · KOWAS (환경부·질병관리청 공동 운영) · 기상청 KMA ·
                질병관리청 KCDC ILINet 표본감시. 본 시스템은 의료기기법 제2조의 의료기기에 해당하지 않으며 임상 진단·치료 목적이 아닙니다.
              </>
            ) : (
              <>
                Data sources: Naver Shopping Insight·DataLab API · KOWAS (Ministry of Environment·KDCA joint operation) ·
                KMA Weather · KDCA ILINet. This system is not a medical device under the Medical Devices Act §2 and is not intended for clinical diagnosis or treatment.
              </>
            )}
          </div>
        </footer>
        </>)}
      </main>

      {/* ── 챗봇 floating 위젯 (우하단 고정) ─────────────── */}
      <ChatWidget lang={lang} />
    </div>
  );
}


function CxActionPanel({
  lang,
  selectedRegion,
  selectedRisk,
  pathogenLabel,
  reportStatus,
  dataIssueCount,
  isRefreshing,
  onRefresh,
  onDownload,
}: {
  lang: Lang;
  selectedRegion: string;
  selectedRisk: string;
  pathogenLabel: string;
  reportStatus: ReportStatus;
  dataIssueCount: number;
  isRefreshing: boolean;
  onRefresh: () => void;
  onDownload: () => void;
}) {
  const hasIssue = dataIssueCount > 0;
  const reportCopy: Record<ReportStatus, { tone: "muted" | "safe" | "warn"; text: string }> = {
    idle: {
      tone: "muted",
      text: lang === "en" ? "Choose a region, review signals, then export the brief." : "권역을 선택하고 신호를 확인한 뒤 브리핑을 내려받으세요.",
    },
    loading: {
      tone: "warn",
      text: lang === "en" ? "Preparing the regional PDF brief." : "선택 권역의 PDF 브리핑을 준비하고 있습니다.",
    },
    success: {
      tone: "safe",
      text: lang === "en" ? "PDF brief downloaded. Continue with the alert table or AI report." : "PDF 브리핑을 내려받았습니다. 경보 표나 AI 리포트로 이어서 확인하세요.",
    },
    error: {
      tone: "warn",
      text: lang === "en" ? "PDF generation failed. Refresh data and try again." : "PDF 생성에 실패했습니다. 데이터를 새로고침한 뒤 다시 시도하세요.",
    },
  };

  const steps = [
    {
      label: lang === "en" ? "1. Set context" : "1. 조건 선택",
      value: `${selectedRegion} · ${pathogenLabel}`,
      state: "done" as const,
    },
    {
      label: lang === "en" ? "2. Review risk" : "2. 위험 확인",
      value: selectedRisk,
      state: hasIssue ? ("warn" as const) : ("done" as const),
    },
    {
      label: lang === "en" ? "3. Take action" : "3. 조치 실행",
      value: reportStatus === "success" ? (lang === "en" ? "Brief ready" : "브리핑 완료") : (lang === "en" ? "Export brief" : "브리핑 내보내기"),
      state: reportStatus === "success" ? ("done" as const) : reportStatus === "error" ? ("warn" as const) : ("active" as const),
    },
  ];

  return (
    <section
      aria-label={lang === "en" ? "Guided dashboard workflow" : "대시보드 안내 흐름"}
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
        gap: 16,
        alignItems: "stretch",
        padding: 16,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 6 }}>
        <div className="t-label-01" style={{ color: "var(--text-tertiary)" }}>
          {lang === "en" ? "Recommended next step" : "추천 다음 행동"}
        </div>
        <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text)", lineHeight: 1.35 }}>
          {lang === "en" ? `Review ${selectedRegion} and export the response brief` : `${selectedRegion} 위험도를 확인하고 대응 브리핑을 생성하세요`}
        </div>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.55 }}>
          {lang === "en"
            ? "This keeps the main task visible: select context, verify signals, and hand off a clear report."
            : "조건 선택, 신호 확인, 보고서 전달까지 한 흐름으로 완료할 수 있게 구성했습니다."}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
        {steps.map((step) => (
          <div
            key={step.label}
            style={{
              border: `1px solid ${step.state === "active" ? "var(--primary-70)" : step.state === "warn" ? "var(--risk-warning)" : "var(--border)"}`,
              background: step.state === "active" ? "rgba(30, 58, 138, 0.06)" : step.state === "warn" ? "rgba(234, 159, 0, 0.08)" : "var(--bg-sub)",
              padding: "10px 12px",
              minHeight: 78,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)" }}>{step.label}</span>
              <span
                aria-hidden
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: step.state === "warn" ? "var(--risk-warning)" : step.state === "active" ? "var(--primary-70)" : "var(--risk-safe)",
                }}
              />
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", lineHeight: 1.35 }}>{step.value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 8, minWidth: 190 }}>
        <button
          type="button"
          onClick={onDownload}
          disabled={reportStatus === "loading"}
          style={{
            ...btnPrimary,
            justifyContent: "center",
            width: "100%",
            minHeight: 36,
            opacity: reportStatus === "loading" ? 0.7 : 1,
          }}
        >
          <I.Print size={14} /> {reportStatus === "loading" ? (lang === "en" ? "Preparing" : "준비 중") : (lang === "en" ? "Export brief" : "브리핑 생성")}
        </button>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          style={{
            ...btnSecondary,
            justifyContent: "center",
            width: "100%",
            minHeight: 34,
            opacity: isRefreshing ? 0.65 : 1,
          }}
        >
          <I.RefreshCw size={14} /> {isRefreshing ? (lang === "en" ? "Refreshing" : "새로고침 중") : (lang === "en" ? "Refresh data" : "데이터 새로고침")}
        </button>
        <StatusText tone={hasIssue ? "warn" : reportCopy[reportStatus].tone}>
          {hasIssue
            ? (lang === "en" ? `${dataIssueCount} data source needs attention. Mock fallback remains visible.` : `${dataIssueCount}개 데이터 소스 확인이 필요합니다. 대체 데이터로 화면은 계속 볼 수 있습니다.`)
            : reportCopy[reportStatus].text}
        </StatusText>
      </div>
    </section>
  );
}

function StatusText({ tone, children }: { tone: "muted" | "safe" | "warn"; children: ReactNode }) {
  const color = tone === "safe" ? "var(--risk-safe)" : tone === "warn" ? "var(--risk-warning)" : "var(--text-tertiary)";
  return (
    <div role="status" aria-live="polite" style={{ fontSize: 11, color, lineHeight: 1.45, textAlign: "center" }}>
      {children}
    </div>
  );
}

/* ── 공통 style tokens (페이지 전용) ─────────────────────── */

const sidebarLabel: CSSProperties = {
  color: "var(--text-tertiary)",
  textTransform: "uppercase",
  letterSpacing: 0.48,
  marginBottom: 8,
};

const selectStyle: CSSProperties = {
  width: "100%",
  padding: "6px 10px",
  fontSize: 12,
  fontFamily: "inherit",
  background: "var(--bg-sub)",
  border: "none",
  borderBottom: "1px solid var(--text-tertiary)",
  color: "var(--text)",
  cursor: "pointer",
};

const iconBtnDark: CSSProperties = {
  width: 40,
  height: 40,
  background: "transparent",
  border: "none",
  color: "var(--gray-0)",
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
  position: "relative",
};

const btnPrimary: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "7px 14px",
  fontSize: 12,
  fontWeight: 500,
  background: "var(--primary-70)",
  color: "var(--gray-0)",
  border: "none",
  cursor: "pointer",
  fontFamily: "inherit",
};

const btnSecondary: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "7px 12px",
  fontSize: 12,
  fontWeight: 500,
  background: "var(--surface)",
  color: "var(--primary-70)",
  border: "1px solid var(--border-strong)",
  cursor: "pointer",
  fontFamily: "inherit",
};

function tabBtn(active: boolean): CSSProperties {
  return {
    padding: "4px 10px",
    fontSize: 11,
    fontWeight: 500,
    fontFamily: "inherit",
    background: active ? "var(--primary-70)" : "transparent",
    color: active ? "var(--gray-0)" : "var(--text-secondary)",
    border: `1px solid ${active ? "var(--primary-70)" : "var(--border-strong)"}`,
    cursor: "pointer",
  };
}

function FieldRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span className="t-label-02" style={{ color: "var(--text-secondary)" }}>
        {label}
      </span>
      {children}
    </label>
  );
}
