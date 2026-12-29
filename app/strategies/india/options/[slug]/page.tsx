import Container from "@/components/layout/Container";
import PageHeader from "@/components/common/PageHeader";
import { typography } from "@/lib/typography";
import EquityCurveChart, { type ChartSeries } from "@/components/strategies/EquityCurveChart";
import { createServiceClient } from "@/lib/admin/recommendations";
import { getBenchmark } from "@/lib/strategies/fetch";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getOptionsStrategyMeta } from "@/lib/strategies/options/meta";

export const dynamic = "force-dynamic";

const EXPIRY_FADE_SLUG = "expiry-mean-reversion-paper";

type MonthlyRow = { month: string; pnl: number; returnPct: number };
type DailyRow = { date: string; pnl: number; returnPct: number };

type PerformanceBundle = {
  chartSeries: ChartSeries[];
  latestPnl: number;
  monthlyData: MonthlyRow[];
  dailyData: DailyRow[];
};

function dayBefore(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().split("T")[0];
}

function buildPerformanceFromCumulative(
  rows: { date: string; cumulativePnl: number }[],
  seriesName: string,
  baseCapital: number,
): PerformanceBundle {
  if (rows.length === 0) {
    return { chartSeries: [], latestPnl: 0, monthlyData: [], dailyData: [] };
  }

  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const latestPnl = +(sorted[sorted.length - 1].cumulativePnl).toFixed(2);

  const mappedChart = sorted.map((p) => ({
    date: p.date,
    value: 100 + (p.cumulativePnl / baseCapital) * 100,
  }));
  mappedChart.unshift({ date: dayBefore(sorted[0].date), value: 100 });

  const chartSeries: ChartSeries[] = [
    {
      name: seriesName,
      color: "var(--color-foreground)",
      data: mappedChart,
      emphasis: "primary",
    },
  ];

  // Group by YYYY-MM ascending so month-over-month deltas are computed chronologically.
  const months = Array.from(new Set(sorted.map((p) => p.date.slice(0, 7)))).sort();
  let previousMonthCumulativePnl = 0;
  const monthlyData: MonthlyRow[] = [];

  for (const month of months) {
    const monthRows = sorted.filter((p) => p.date.startsWith(month));
    if (monthRows.length === 0) continue;

    const endOfMonthCumulativePnl = monthRows[monthRows.length - 1].cumulativePnl;
    const pnlThisMonth = +(endOfMonthCumulativePnl - previousMonthCumulativePnl).toFixed(2);

    monthlyData.push({
      month,
      pnl: pnlThisMonth,
      returnPct: (pnlThisMonth / baseCapital) * 100,
    });

    previousMonthCumulativePnl = endOfMonthCumulativePnl;
  }
  monthlyData.reverse();

  let prevCumulativePnl = 0;
  const dailyData: DailyRow[] = sorted.map((p) => {
    const dailyPnl = +(p.cumulativePnl - prevCumulativePnl).toFixed(2);
    prevCumulativePnl = p.cumulativePnl;
    return {
      date: p.date,
      pnl: dailyPnl,
      returnPct: (dailyPnl / baseCapital) * 100,
    };
  });
  dailyData.reverse();

  return { chartSeries, latestPnl, monthlyData, dailyData };
}

async function fetchStoredPerformance(
  admin: ReturnType<typeof createServiceClient>,
  strategyId: string,
  seriesName: string,
  baseCapital: number,
): Promise<PerformanceBundle> {
  try {
    const { data: perfRows } = await admin
      .from("options_performance")
      .select("date, cumulative_pnl")
      .eq("strategy_id", strategyId)
      .order("date", { ascending: true });

    if (!perfRows || perfRows.length === 0) {
      return { chartSeries: [], latestPnl: 0, monthlyData: [], dailyData: [] };
    }

    const normalized = perfRows.map((row) => ({
      date: String(row.date).slice(0, 10),
      cumulativePnl: Number(row.cumulative_pnl),
    }));

    return buildPerformanceFromCumulative(normalized, seriesName, baseCapital);
  } catch (e) {
    console.error("Failed to fetch options_performance", e);
    return { chartSeries: [], latestPnl: 0, monthlyData: [], dailyData: [] };
  }
}

async function fetchNiftyBenchmark(startDate: string): Promise<ChartSeries[]> {
  try {
    const benchRaw = await getBenchmark("NIFTY 50", startDate);
    if (!benchRaw || benchRaw.length === 0) return [];
    const baseClose = benchRaw[0].close;
    return [
      {
        name: "NIFTY 50",
        color: "#b08900",
        data: benchRaw.map((p: { date: string; close: number }) => ({
          date: p.date,
          value: (100 * p.close) / baseClose,
        })),
        emphasis: "secondary",
      },
    ];
  } catch (e) {
    console.error("Failed to fetch benchmark", e);
    return [];
  }
}

export default async function OptionsShowcasePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const admin = createServiceClient();

  const { data: strategy } = await admin
    .from("options_strategies")
    .select("*")
    .eq("slug", slug)
    .single();

  if (!strategy) notFound();

  const meta = getOptionsStrategyMeta(strategy.slug);
  const displayName = meta.displayName ?? strategy.name;

  let chartSeries: ChartSeries[] = [];
  let benchmarkSeries: ChartSeries[] = [];
  let latestPnl = 0;
  let baseCapital = meta.defaultCapital;
  let monthlyData: MonthlyRow[] = [];
  let dailyData: DailyRow[] = [];
  let startDateStr = "";

  if (meta.hasLiveData) {
    try {
      const res = await fetch("http://80.225.214.33:8000/api/options/pnl", {
        next: { revalidate: 0 },
      });

      if (res.ok) {
        const data = await res.json();
        latestPnl = Number(data.realized_pnl) || 0;
        baseCapital = Number(data.current_balance) || meta.defaultCapital;

        if (Array.isArray(data.history) && data.history.length > 0) {
          const sortedHistory = [...data.history]
            .map((p: { date: string; value: number }) => ({
              date: String(p.date).slice(0, 10),
              cumulativePnl: Number(p.value),
            }))
            .sort((a, b) => a.date.localeCompare(b.date));

          startDateStr = sortedHistory[0].date;

          const bundle = buildPerformanceFromCumulative(
            sortedHistory,
            displayName,
            baseCapital,
          );
          chartSeries = bundle.chartSeries;
          monthlyData = bundle.monthlyData;
          dailyData = bundle.dailyData;
        }
      }
    } catch (error) {
      console.error("Failed to connect to VM API", error);
    }

    if (startDateStr) {
      benchmarkSeries = await fetchNiftyBenchmark(startDateStr);
    }
  } else {
    const bundle = await fetchStoredPerformance(
      admin,
      strategy.id,
      displayName,
      baseCapital,
    );
    chartSeries = bundle.chartSeries;
    latestPnl = bundle.latestPnl;
    monthlyData = bundle.monthlyData;
    dailyData = bundle.dailyData;

    const firstDate = bundle.dailyData[bundle.dailyData.length - 1]?.date;
    if (firstDate) {
      benchmarkSeries = await fetchNiftyBenchmark(firstDate);
    }
  }

  // Nested sub-strategy section on nifty-options-alpha using its own options_performance rows.
  const nestedMeta = getOptionsStrategyMeta(EXPIRY_FADE_SLUG);
  const nestedName = nestedMeta.displayName ?? "NIFTY & SENSEX Expiry Fade";
  const nestedCapital = nestedMeta.defaultCapital;
  let nestedPerf: PerformanceBundle | null = null;
  let nestedBenchmarkSeries: ChartSeries[] = [];

  if (slug === "nifty-options-alpha") {
    try {
      const { data: paperStrategy } = await admin
        .from("options_strategies")
        .select("id")
        .eq("slug", EXPIRY_FADE_SLUG)
        .single();

      if (paperStrategy) {
        nestedPerf = await fetchStoredPerformance(
          admin,
          paperStrategy.id,
          nestedName,
          nestedCapital,
        );
        const nestedFirstDate = nestedPerf.dailyData[nestedPerf.dailyData.length - 1]?.date;
        if (nestedFirstDate) {
          nestedBenchmarkSeries = await fetchNiftyBenchmark(nestedFirstDate);
        }
      }
    } catch (e) {
      console.error("Failed to fetch nested expiry fade strategy", e);
    }
  }

  const allChartSeries = [...chartSeries, ...benchmarkSeries];

  const formatMonth = (monthStr: string) => {
    const d = new Date(monthStr + "-01T00:00:00Z");
    return d.toLocaleDateString("en-IN", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr + "T00:00:00Z");
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  };

  return (
    <main>
      <Container className="py-20">
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <PageHeader title={displayName} />
          {meta.badge && (
            <span className="rounded-full bg-amber-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-300">
              {meta.badge}
            </span>
          )}
        </div>

        {/* Intro Text */}
        <div className={`${typography.body} mt-6 space-y-4 text-secondary`}>
          {meta.intro.map((text, i) => (
            <p key={i}>{text}</p>
          ))}
        </div>

        {/* Strategy Specifications */}
        <div className="mt-12">
          <h2 className={`${typography.h3} text-foreground`}>📊 Strategy Specifications</h2>
          <div className="mt-4 overflow-hidden rounded-md border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-hover/50 text-xs uppercase tracking-wider text-tertiary">
                  <th className="px-6 py-3 text-left font-medium">Parameter</th>
                  <th className="px-6 py-3 text-left font-medium">Details</th>
                </tr>
              </thead>
              <tbody>
                {meta.specs.length > 0 ? (
                  meta.specs.map((row) => (
                    <tr key={row.param} className="border-b border-border last:border-0">
                      <td className="px-6 py-3 font-medium text-foreground w-1/3">
                        {row.param}
                      </td>
                      <td className="px-6 py-3 text-secondary">{row.detail}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={2} className="px-6 py-3 text-center text-tertiary">
                      No specifications available
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Chart & Returns Grid */}
        <div className="mt-16 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-md border border-border bg-surface px-6 py-6 flex flex-col justify-between">
            <div className="flex justify-between items-end mb-6">
              <div>
                <h2 className={`${typography.h3} text-foreground`}>Cumulative P&L</h2>
              </div>
              <div className="text-right">
                <p className="text-xs uppercase tracking-wide text-tertiary">
                  Total Realized P&L
                </p>
                <p
                  className={`text-4xl font-sans font-semibold tracking-tight ${latestPnl >= 0 ? "text-accent" : "text-tertiary"}`}
                >
                  {latestPnl >= 0 ? "+" : ""}₹{latestPnl.toLocaleString("en-IN")}
                </p>
              </div>
            </div>

            {allChartSeries.length >= 1 ? (
              <div>
                <EquityCurveChart series={allChartSeries} height={280} />
                <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
                  <span className="flex items-center gap-2 text-foreground">
                    <span
                      aria-hidden
                      className="inline-block h-[3px] w-6 bg-foreground"
                    />
                    <span>{displayName}</span>
                  </span>
                  {benchmarkSeries.length > 0 && (
                    <span className="flex items-center gap-2 text-foreground">
                      <span
                        aria-hidden
                        className="inline-block h-[3px] w-6 border-t-2 border-dashed border-[#b08900]"
                      />
                      <span>NIFTY 50</span>
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-[280px] flex items-center justify-center text-tertiary">
                {meta.hasLiveData
                  ? "Waiting for data from VM..."
                  : "No performance data yet."}
              </div>
            )}
          </div>

          <div className="lg:col-span-1 rounded-md border border-border bg-surface px-6 py-6">
            <h3 className="text-xs font-medium uppercase tracking-wide text-foreground">
              Monthly Returns
            </h3>
            <p className="text-xs text-tertiary mt-1 mb-4">
              Capital Deployed: ₹{baseCapital.toLocaleString("en-IN")}
            </p>
            <div className="mt-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="pb-2 text-left text-xs font-medium text-tertiary">Month</th>
                    <th className="pb-2 text-right text-xs font-medium text-tertiary">Return</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyData.length > 0 ? (
                    <>
                      {monthlyData.map((m) => (
                        <tr key={m.month} className="border-b border-border last:border-0">
                          <td className="py-2.5 text-foreground">{formatMonth(m.month)}</td>
                          <td
                            className={`py-2.5 text-right font-medium ${m.returnPct >= 0 ? "text-accent" : "text-tertiary"}`}
                          >
                            {m.returnPct >= 0 ? "+" : ""}
                            {m.returnPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-surface-hover/50">
                        <td className="py-2.5 font-medium text-foreground">Total</td>
                        <td
                          className={`py-2.5 text-right font-bold ${latestPnl >= 0 ? "text-accent" : "text-tertiary"}`}
                        >
                          {latestPnl >= 0 ? "+" : ""}
                          {((latestPnl / baseCapital) * 100).toFixed(2)}%
                        </td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td colSpan={2} className="py-2.5 text-center text-tertiary">
                        No monthly returns yet
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Day-wise Returns Dropdown */}
        {dailyData.length > 0 && (
          <div className="mt-8">
            <details className="group rounded-md border border-border bg-surface">
              <summary className="cursor-pointer list-none flex items-center justify-between px-6 py-4 text-sm font-medium text-foreground hover:text-accent transition-colors">
                <span className="flex items-center gap-2">
                  <span className="transition-transform group-open:rotate-90">▶</span>
                  View Day-wise Returns
                </span>
              </summary>
              <div className="border-t border-border overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-surface-hover/50 text-xs uppercase tracking-wider text-tertiary">
                      <th className="px-6 py-3 text-left">Date</th>
                      <th className="px-6 py-3 text-right">Daily P&L</th>
                      <th className="px-6 py-3 text-right">Return %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dailyData.map((d, i) => (
                      <tr key={i} className="border-b border-border last:border-0">
                        <td className="px-6 py-3 text-foreground">
                          {formatDate(d.date)}
                        </td>
                        <td
                          className={`px-6 py-3 text-right font-medium ${d.pnl >= 0 ? "text-accent" : "text-tertiary"}`}
                        >
                          {d.pnl >= 0 ? "+" : ""}₹{d.pnl.toLocaleString("en-IN")}
                        </td>
                        <td
                          className={`px-6 py-3 text-right font-medium ${d.returnPct >= 0 ? "text-accent" : "text-tertiary"}`}
                        >
                          {d.returnPct >= 0 ? "+" : ""}
                          {d.returnPct.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        )}

        {/* Nested Sub-Strategy: NIFTY & SENSEX Expiry Fade */}
        {slug === "nifty-options-alpha" && nestedPerf && nestedPerf.dailyData.length > 0 && (
          <section className="mt-16 border-t border-border pt-12">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className={`${typography.h3} text-foreground`}>{nestedName}</h2>
                <p className={`${typography.body} mt-1 text-secondary`}>
                  {nestedMeta.intro[0]}
                </p>
              </div>
              <Link
                href={`/strategies/india/options/${EXPIRY_FADE_SLUG}`}
                className="text-sm font-medium text-foreground hover:text-accent transition-colors shrink-0"
              >
                View full details →
              </Link>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2 rounded-md border border-border bg-surface px-6 py-6 flex flex-col justify-between">
                <div className="flex justify-between items-end mb-6">
                  <div>
                    <h3 className={`${typography.h3} text-foreground`}>Cumulative P&L</h3>
                  </div>
                  <div className="text-right">
                    <p className="text-xs uppercase tracking-wide text-tertiary">
                      Total Realized P&L
                    </p>
                    <p
                      className={`text-4xl font-sans font-semibold tracking-tight ${nestedPerf.latestPnl >= 0 ? "text-accent" : "text-tertiary"}`}
                    >
                      {nestedPerf.latestPnl >= 0 ? "+" : ""}₹
                      {nestedPerf.latestPnl.toLocaleString("en-IN")}
                    </p>
                  </div>
                </div>

                <div>
                  <EquityCurveChart
                    series={[...nestedPerf.chartSeries, ...nestedBenchmarkSeries]}
                    height={240}
                  />
                  <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
                    <span className="flex items-center gap-2 text-foreground">
                      <span
                        aria-hidden
                        className="inline-block h-[3px] w-6 bg-foreground"
                      />
                      <span>{nestedName}</span>
                    </span>
                    {nestedBenchmarkSeries.length > 0 && (
                      <span className="flex items-center gap-2 text-foreground">
                        <span
                          aria-hidden
                          className="inline-block h-[3px] w-6 border-t-2 border-dashed border-[#b08900]"
                        />
                        <span>NIFTY 50</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-1 rounded-md border border-border bg-surface px-6 py-6">
                <h3 className="text-xs font-medium uppercase tracking-wide text-foreground">
                  Monthly Returns
                </h3>
                <p className="text-xs text-tertiary mt-1 mb-4">
                  Capital Deployed: ₹{nestedCapital.toLocaleString("en-IN")}
                </p>
                <div className="mt-4">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="pb-2 text-left text-xs font-medium text-tertiary">Month</th>
                        <th className="pb-2 text-right text-xs font-medium text-tertiary">Return</th>
                      </tr>
                    </thead>
                    <tbody>
                      {nestedPerf.monthlyData.map((m) => (
                        <tr key={m.month} className="border-b border-border last:border-0">
                          <td className="py-2.5 text-foreground">{formatMonth(m.month)}</td>
                          <td
                            className={`py-2.5 text-right font-medium ${m.returnPct >= 0 ? "text-accent" : "text-tertiary"}`}
                          >
                            {m.returnPct >= 0 ? "+" : ""}
                            {m.returnPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-surface-hover/50">
                        <td className="py-2.5 font-medium text-foreground">Total</td>
                        <td
                          className={`py-2.5 text-right font-bold ${nestedPerf.latestPnl >= 0 ? "text-accent" : "text-tertiary"}`}
                        >
                          {nestedPerf.latestPnl >= 0 ? "+" : ""}
                          {((nestedPerf.latestPnl / nestedCapital) * 100).toFixed(2)}%
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="mt-6">
              <details className="group rounded-md border border-border bg-surface">
                <summary className="cursor-pointer list-none flex items-center justify-between px-6 py-4 text-sm font-medium text-foreground hover:text-accent transition-colors">
                  <span className="flex items-center gap-2">
                    <span className="transition-transform group-open:rotate-90">▶</span>
                    View {nestedName} Day-wise Returns
                  </span>
                </summary>
                <div className="border-t border-border overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-surface-hover/50 text-xs uppercase tracking-wider text-tertiary">
                        <th className="px-6 py-3 text-left">Date</th>
                        <th className="px-6 py-3 text-right">Daily P&L</th>
                        <th className="px-6 py-3 text-right">Return %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {nestedPerf.dailyData.map((d, i) => (
                        <tr key={i} className="border-b border-border last:border-0">
                          <td className="px-6 py-3 text-foreground">
                            {formatDate(d.date)}
                          </td>
                          <td
                            className={`px-6 py-3 text-right font-medium ${d.pnl >= 0 ? "text-accent" : "text-tertiary"}`}
                          >
                            {d.pnl >= 0 ? "+" : ""}₹{d.pnl.toLocaleString("en-IN")}
                          </td>
                          <td
                            className={`px-6 py-3 text-right font-medium ${d.returnPct >= 0 ? "text-accent" : "text-tertiary"}`}
                          >
                            {d.returnPct >= 0 ? "+" : ""}
                            {d.returnPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          </section>
        )}

        {/* Subscribe Section */}
        <div className="mt-16 max-w-xl">
          <div className="rounded-md border border-border bg-surface p-8 flex flex-col items-start">
            <h3 className={`${typography.h3} text-foreground`}>Subscribe to Options</h3>
            <p className={`${typography.body} mt-2 text-secondary flex-1`}>
              Get real-time access to our high-probability options setups.
              Reach out to us to discuss allocations and subscription details.
            </p>
            <Link
              href={strategy.contact_url || "/contact"}
              className="mt-6 inline-flex items-center justify-center rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-colors hover:opacity-90"
            >
              Contact Us
            </Link>
          </div>
        </div>

        <p className={`${typography.body} mt-8 text-tertiary text-sm`}>
          Past performance does not indicate future results. Options trading involves
          significant risk.
        </p>
      </Container>
    </main>
  );
}
