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
  
  let paperDailyRows: { date: string; dailyPnl: number; cumulativePnl: number }[] = [];
  let paperMonthlyData: { month: string; returnPnl: number; returnPct: number }[] = [];
  let paperDailyData: { date: string; dailyPnl: number; returnPct: number }[] = [];
  let paperChartSeries: ChartSeries[] = [];

  if (slug === 'nifty-options-alpha') {
    try {
      const { data: paperStrategy } = await admin
        .from('options_strategies')
        .select('*')
        .eq('slug', 'expiry-mean-reversion-paper')
        .single();
      if (paperStrategy) {
        const { data: perfRows } = await admin
          .from('options_performance')
          .select('*')
          .eq('strategy_id', paperStrategy.id)
          .order('date', { ascending: true });
        if (perfRows && perfRows.length > 0) {
          const dailyRows = perfRows.map((row, idx, arr) => {
            const cumulative = Number(row.cumulative_pnl);
            const prev = idx > 0 ? Number(arr[idx - 1].cumulative_pnl) : 0;
            return {
              date: row.date,
              dailyPnl: +(cumulative - prev).toFixed(2),
              cumulativePnl: +cumulative.toFixed(2),
            };
          });
          paperDailyRows = dailyRows;
          
          const monthlyMap = new Map<string, { first: number; last: number }>();
          dailyRows.forEach((d) => {
            const monthKey = d.date.slice(0, 7);
            if (!monthlyMap.has(monthKey)) {
              monthlyMap.set(monthKey, { first: d.cumulativePnl, last: d.cumulativePnl });
            } else {
              const existing = monthlyMap.get(monthKey)!;
              existing.last = d.cumulativePnl;
            }
          });
          const sortedMonths = Array.from(monthlyMap.keys()).sort().reverse();
          let prevMonthCumulative = 0;
          paperMonthlyData = sortedMonths.map((month) => {
            const data = monthlyMap.get(month)!;
            const pnlThisMonth = data.last - prevMonthCumulative;
            const returnPct = (pnlThisMonth / 200000) * 100;
            prevMonthCumulative = data.last;
            return { month, returnPnl: pnlThisMonth, returnPct: +returnPct.toFixed(2) };
          });
          
          paperDailyData = dailyRows.map((d) => ({
            date: d.date,
            dailyPnl: d.dailyPnl,
            returnPct: +((d.dailyPnl / 200000) * 100).toFixed(2),
          }));
          
          paperChartSeries = [
            {
              name: paperStrategy.name,
              color: "var(--color-foreground)",
              data: paperDailyRows.map(d => ({ date: d.date, value: d.cumulativePnl })),
              emphasis: "primary",
            },
          ];
        }
      }
    } catch (e) {
      console.error("Failed to fetch paper performance", e);
    }
  }

  let chartSeries: ChartSeries[] = [];
  let benchmarkSeries: ChartSeries[] = [];
  let latestPnl = 0;
  let baseCapital = 500000;
  let monthlyData: { month: string; pnl: number; returnPct: number }[] = [];
  let dailyData: { date: string; pnl: number; returnPct: number }[] = [];
  let startDateStr = "";

  if (meta.hasLiveData) {
    try {
      const res = await fetch("http://80.225.214.33:8000/api/options/pnl", {
        next: { revalidate: 0 },
      });

      if (res.ok) {
        const data = await res.json();
        latestPnl = data.realized_pnl || 0;
        baseCapital = data.current_balance || 500000;

        if (data.history && data.history.length > 0) {
          startDateStr = data.history[0].date;

          let mappedChart = data.history.map((p: any) => ({
            date: p.date,
            value: 100 + ((p.value / baseCapital) * 100),
          }));

          const firstDate = new Date(startDateStr);
          firstDate.setDate(firstDate.getDate() - 1);
          const startDate = firstDate.toISOString().split("T")[0];
          mappedChart.unshift({ date: startDate, value: 100 });

          chartSeries = [
            {
              name: strategy.name,
              color: "var(--color-foreground)",
              data: mappedChart,
              emphasis: "primary",
            },
          ];

          const sortedHistory = [...data.history].sort(
            (a: any, b: any) => a.date.localeCompare(b.date)
          );
          const months = Array.from(
            new Set(sortedHistory.map((p: any) => p.date.slice(0, 9)))
          ).sort();

          let previousMonthCumulativePnl = 0;
          months.forEach((month: any) => {
            const monthData = sortedHistory.filter(
              (p: any) => p.date.startsWith(month)
            );
            if (monthData.length === 0) return;

            const endOfMonthCumulativePnl = monthData[
              monthData.length - 1
            ].value;
            const pnlThisMonth = endOfMonthCumulativePnl - previousMonthCumulativePnl;

            monthlyData.push({
              month,
              pnl: pnlThisMonth,
              returnPct: (pnlThisMonth / baseCapital) * 100,
            });

            previousMonthCumulativePnl = endOfMonthCumulativePnl;
          });
          monthlyData.reverse();

          let prevCumulativePnl = 0;
          data.history.forEach((p: any) => {
            const dailyPnl = p.value - prevCumulativePnl;
            dailyData.push({
              date: p.date,
              pnl: dailyPnl,
              returnPct: (dailyPnl / baseCapital) * 100,
            });
            prevCumulativePnl = p.value;
          });
          dailyData.reverse();
        }
      }
    } catch (error) {
      console.error("Failed to connect to VM API", error);
    }
  }

  if (startDateStr && meta.hasLiveData) {
    try {
      const benchRaw = await getBenchmark("NIFTY 50", startDateStr);
      if (benchRaw && benchRaw.length > 0) {
        const baseClose = benchRaw[0].close;
        benchmarkSeries = [
          {
            name: "NIFTY 50",
            color: "#b08900",
            data: benchRaw.map((p: any) => ({
              date: p.date,
              value: (100 * p.close) / baseClose,
            })),
            emphasis: "secondary",
          },
        ];
      }
    } catch (e) {
      console.error("Failed to fetch benchmark", e);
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
          <PageHeader title={strategy.name} />
          {meta.badge && (
            <span
              className="rounded-full bg-amber-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-300"
            >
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
                    <span>{strategy.name}</span>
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
              <div
                className="h-[280px] flex items-center justify-center text-tertiary"
              >
                {meta.hasLiveData
                  ? "Waiting for data from VM..."
                  : "Paper trade — no live P&L data yet."}
              </div>
            )}
          </div>

          {true ? (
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
                      monthlyData.map((m) => (
                        <tr key={m.month} className="border-b border-border last:border-0">
                          <td className="py-2.5 text-foreground">{formatMonth(m.month)}</td>
                          <td
                            className={`py-2.5 text-right font-medium ${m.returnPct >= 0 ? "text-accent" : "text-tertiary"}`}
                          >
                            {m.returnPct >= 0 ? "+" : ""}{m.returnPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))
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
          ) : (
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
                    <tr>
                      <td colSpan={2} className="py-2.5 text-center text-tertiary">
                        No monthly returns yet
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="mt-8">
            <details className="group rounded-md border border-border bg-surface">
              <summary
                className="cursor-pointer list-none flex items-center justify-between px-6 py-4 text-sm font-medium text-foreground hover:text-accent transition-colors"
              >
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
                    {dailyData.length > 0 ? (
                      dailyData.map((d, i) => (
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
                            {d.returnPct >= 0 ? "+" : ""}{d.returnPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={3} className="py-4 text-center text-tertiary">
                          No daily returns yet
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </details>
          </div>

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

          </div>

          <p className={`${typography.body} mt-8 text-tertiary text-sm`}>
            Past performance does not indicate future results. Options trading involves
            significant risk.
          </p>
        </Container>
      </main>
  );
}
