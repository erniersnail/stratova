import Container from "@/components/layout/Container";
import PageHeader from "@/components/common/PageHeader";
import { createServiceClient } from "@/lib/admin/recommendations";
import { typography } from "@/lib/typography";
import EquityCurveChart, { type ChartSeries } from "@/components/strategies/EquityCurveChart";
import { getStrategyBySlug, getBenchmark } from "@/lib/strategies/fetch";

export const dynamic = "force-dynamic";
export const metadata = { title: "Free Research Picks — Simplicial Capital" };

const WINDOW_START = "2026-08-03";

type TradeSide = "BUY" | "SELL";

function normalizeSide(side: unknown): TradeSide {
  return String(side ?? "BUY").trim().toUpperCase() === "SELL" ? "SELL" : "BUY";
}

function normalizeSymbolKey(symbol: unknown): string {
  return String(symbol ?? "").trim().toUpperCase().replace(/\.NS$/i, "");
}

function toPositivePrice(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function computeUnrealizedPnlPct(
  side: unknown,
  entryPrice: unknown,
  currentPrice: number | null,
): number | null {
  const entry = toPositivePrice(entryPrice);
  if (entry === null || currentPrice === null || currentPrice <= 0) return null;
  const normalizedSide = normalizeSide(side);
  return normalizedSide === "SELL"
    ? ((entry - currentPrice) / entry) * 100
    : ((currentPrice - entry) / entry) * 100;
}

function SideBadge({ side }: { side: unknown }) {
  const normalized = normalizeSide(side);
  const isSell = normalized === "SELL";

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium tracking-wide ${
        isSell
          ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
          : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
      }`}
    >
      {normalized}
    </span>
  );
}

export default async function FreeManualStrategyPage() {
  const admin = createServiceClient();
  const { data: trades } = await admin.from("manual_trades").select("*").order("entry_date", { ascending: false });

  const openTrades = trades?.filter(t => t.status === "OPEN") || [];
  const closedTrades = trades?.filter(t => t.status !== "OPEN") || [];

  // Fallback to latest active recommendations.current_price (same column used by
  // /strategies/[region]/[slug] and /dashboard) when manual_trades.current_price is absent.
  const recPriceBySymbol = new Map<string, number>();
  const symbolsNeedingPrice = Array.from(
    new Set(
      openTrades
        .filter((t) => toPositivePrice(t.current_price) === null && t.symbol)
        .map((t) => normalizeSymbolKey(t.symbol)),
    ),
  );

  if (symbolsNeedingPrice.length > 0) {
    const querySymbols = Array.from(
      new Set(symbolsNeedingPrice.flatMap((sym) => [sym, `${sym}.NS`])),
    );
    const { data: recPrices } = await admin
      .from("recommendations")
      .select("symbol, current_price, as_of")
      .in("symbol", querySymbols)
      .is("removed_at", null)
      .not("current_price", "is", null)
      .order("as_of", { ascending: false });

    for (const row of recPrices ?? []) {
      const key = normalizeSymbolKey(row.symbol);
      const price = toPositivePrice(row.current_price);
      if (key && price !== null && !recPriceBySymbol.has(key)) {
        recPriceBySymbol.set(key, price);
      }
    }
  }

  const totalClosed = closedTrades.length;
  const wins = closedTrades.filter(t => t.status === "CLOSED_TARGET").length;
  const winRate = totalClosed > 0 ? ((wins / totalClosed) * 100).toFixed(1) : "0.0";

  const strategy = await getStrategyBySlug("free-manual");
  let chartSeries: ChartSeries[] = [];

  if (strategy) {
    // 1. Fetch every dated portfolio point chronologically
    const { data: perf } = await admin
      .from("strategy_performance")
      .select("date, total_value")
      .eq("strategy_id", strategy.id)
      .order("date", { ascending: true });

    const normalizedPerf = (perf ?? [])
      .filter((p) => typeof p?.date === "string" && p.date.length >= 10)
      .map((p) => ({
        date: String(p.date).slice(0, 10),
        total_value: Number(p.total_value),
      }))
      .filter((p) => Number.isFinite(p.total_value) && p.total_value > 0)
      .sort((a, b) => a.date.localeCompare(b.date));

    // Deduplicate same-date rows (keep latest value if multiple exist)
    const perfByDate = new Map<string, number>();
    for (const p of normalizedPerf) {
      perfByDate.set(p.date, p.total_value);
    }
    const portfolioRows = Array.from(perfByDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, total_value]) => ({ date, total_value }));

    // 2. Align and rebase the benchmark to the portfolio's own start date
    //    (instead of hardcoded WINDOW_START when the portfolio starts later)
    const chartStartDate = portfolioRows[0]?.date ?? WINDOW_START;
    const benchRaw =
      portfolioRows.length >= 2 && strategy.benchmark
        ? await getBenchmark(strategy.benchmark, chartStartDate)
        : [];

    // 3. Process Portfolio Series
    const strategySeries = (() => {
      if (portfolioRows.length < 2 || portfolioRows[0].total_value <= 0) return [];
      const base = portfolioRows[0].total_value;
      return portfolioRows.map((p) => ({
        date: p.date,
        value: (100 * p.total_value) / base,
      }));
    })();

    // 4. Process Benchmark Series (sliced & rebased to chartStartDate)
    const benchmarkSeries = (() => {
      const filtered = benchRaw
        .filter((p) => p.date >= chartStartDate && Number.isFinite(p.close) && p.close > 0)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (filtered.length < 2) return [];
      const base = filtered[0].close;
      return filtered.map((p) => ({
        date: p.date,
        value: (100 * p.close) / base,
      }));
    })();

    // 5. Build Chart Series
    if (strategySeries.length >= 2) {
      chartSeries.push({
        name: "₹1L Portfolio",
        color: "var(--color-foreground)",
        data: strategySeries,
        emphasis: "primary",
      });
      if (benchmarkSeries.length >= 2 && strategy.benchmark) {
        chartSeries.push({
          name: strategy.benchmark,
          color: "#b08900",
          data: benchmarkSeries,
          emphasis: "secondary",
        });
      }
    }
  }

  const hasBenchmarkSeries = chartSeries.some((s) => s.emphasis === "secondary");

  return (
    <main>
      <Container className="py-20">
        <PageHeader title="Free Research Picks" description="High-conviction ideas with absolute targets and strict stop losses." />

        <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-3">
          <div className="rounded-md border border-border bg-surface p-5">
            <p className="text-xs uppercase tracking-wide text-tertiary">Win Rate</p>
            <p className="mt-1 text-3xl font-serif text-foreground">{winRate}%</p>
          </div>
          <div className="rounded-md border border-border bg-surface p-5">
            <p className="text-xs uppercase tracking-wide text-tertiary">Total Closed</p>
            <p className="mt-1 text-3xl font-serif text-foreground">{totalClosed}</p>
          </div>
          <div className="rounded-md border border-border bg-surface p-5">
            <p className="text-xs uppercase tracking-wide text-tertiary">Open Trades</p>
            <p className="mt-1 text-3xl font-serif text-foreground">{openTrades.length}</p>
          </div>
        </div>

        {chartSeries.length >= 1 && (
          <div className="mt-12 rounded-md border border-border bg-surface px-6 py-6">
            <h2 className={`${typography.h3} text-foreground mb-6`}>₹1,00,000 Portfolio Performance</h2>
            <EquityCurveChart series={chartSeries} height={280} />

            {/* Legend matching the generic page */}
            <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
              <span className="flex items-center gap-2 text-foreground">
                <span aria-hidden className="inline-block h-[3px] w-6 bg-foreground" />
                <span>₹1L Portfolio</span>
              </span>
              {hasBenchmarkSeries && strategy?.benchmark && (
                <span className="flex items-center gap-2 text-foreground">
                  <span aria-hidden className="inline-block h-[3px] w-6 border-t-2 border-dashed border-[#b08900]" />
                  <span>{strategy.benchmark}</span>
                </span>
              )}
            </div>
          </div>
        )}

        <div className="mt-16">
          <h2 className={`${typography.h3} text-foreground`}>Open Positions</h2>
          <div className="mt-4 overflow-hidden rounded-md border border-border bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wider text-tertiary">
                  <th className="px-4 py-3 text-left">Symbol</th>
                  <th className="px-4 py-3 text-left">Side</th>
                  <th className="px-4 py-3 text-left">Entry Date</th>
                  <th className="px-4 py-3 text-left">Entry Price</th>
                  <th className="px-4 py-3 text-left">Current Price</th>
                  <th className="px-4 py-3 text-left">Target</th>
                  <th className="px-4 py-3 text-left">Stop Loss</th>
                  <th className="px-4 py-3 text-right">P&L %</th>
                </tr>
              </thead>
              <tbody>
                {openTrades.map((t) => {
                  const currentPrice =
                    toPositivePrice(t.current_price) ??
                    recPriceBySymbol.get(normalizeSymbolKey(t.symbol)) ??
                    null;
                  const pnlPct = computeUnrealizedPnlPct(t.side, t.entry_price, currentPrice);

                  return (
                    <tr key={t.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-3 font-medium text-foreground">{t.symbol}</td>
                      <td className="px-4 py-3">
                        <SideBadge side={t.side} />
                      </td>
                      <td className="px-4 py-3 text-secondary">{t.entry_date}</td>
                      <td className="px-4 py-3 text-secondary">₹{Number(t.entry_price).toFixed(2)}</td>
                      <td className="px-4 py-3 text-foreground">
                        {currentPrice !== null ? `₹${currentPrice.toFixed(2)}` : "—"}
                      </td>
                      <td className="px-4 py-3 text-accent font-medium">₹{Number(t.target_price).toFixed(2)}</td>
                      <td className="px-4 py-3 text-tertiary font-medium">₹{Number(t.stop_loss_price).toFixed(2)}</td>
                      <td
                        className={`px-4 py-3 text-right font-medium ${
                          pnlPct === null
                            ? "text-tertiary"
                            : pnlPct >= 0
                              ? "text-accent"
                              : "text-tertiary"
                        }`}
                      >
                        {pnlPct === null ? "—" : `${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(2)}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-16">
          <h2 className={`${typography.h3} text-foreground`}>Closed Positions</h2>
          <div className="mt-4 overflow-hidden rounded-md border border-border bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wider text-tertiary">
                  <th className="px-4 py-3 text-left">Symbol</th>
                  <th className="px-4 py-3 text-left">Side</th>
                  <th className="px-4 py-3 text-left">Entry</th>
                  <th className="px-4 py-3 text-left">Exit</th>
                  <th className="px-4 py-3 text-left">Result</th>
                  <th className="px-4 py-3 text-right">P&L %</th>
                </tr>
              </thead>
              <tbody>
                {closedTrades.map((t) => (
                  <tr key={t.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-3 font-medium text-foreground">{t.symbol}</td>
                    <td className="px-4 py-3">
                      <SideBadge side={t.side} />
                    </td>
                    <td className="px-4 py-3 text-secondary">₹{Number(t.entry_price).toFixed(2)}</td>
                    <td className="px-4 py-3 text-secondary">₹{Number(t.exit_price).toFixed(2)}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-medium ${t.status === "CLOSED_TARGET" ? "text-accent" : "text-tertiary"}`}>
                        {t.status === "CLOSED_TARGET" ? "Target Hit" : "Stop Loss"}
                      </span>
                    </td>
                    <td className={`px-4 py-3 text-right font-medium ${Number(t.pnl_percent) >= 0 ? "text-accent" : "text-tertiary"}`}>
                      {Number(t.pnl_percent) >= 0 ? "+" : ""}{Number(t.pnl_percent).toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Container>
    </main>
  );
}