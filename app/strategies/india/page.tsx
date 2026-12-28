import type { Metadata } from "next";
import PageHeader from "@/components/common/PageHeader";
import Container from "@/components/layout/Container";
import StrategyCard from "@/components/strategies/StrategyCard";
import Link from "next/link";
import { createServiceClient } from "@/lib/admin/recommendations";
import OptionsStrategyCard from "@/components/strategies/OptionsStrategyCard";
import { getOptionsStrategyMeta } from "@/lib/strategies/options/meta";
import {
  getPublicStrategiesByRegion,
  getStrategyPerformance,
  getSubscriberCounts,
  type PerformancePoint,
} from "@/lib/strategies/fetch";

export const metadata: Metadata = {
  title: "India Strategies — Simplicial Capital",
  description: "Systematic quantitative strategies for NSE-listed equities.",
};

export const dynamic = "force-dynamic";

// Lightweight SVG Sparkline component
function Sparkline({ data }: { data: { date: string, value: number }[] }) {
  if (!data || data.length < 2) return null;
  
  const min = Math.min(...data.map(d => d.value));
  const max = Math.max(...data.map(d => d.value));
  const range = max - min || 1;
  
  const points = data.map((d, i) => {
    const x = (i / (data.length - 1)) * 100;
    const y = 100 - ((d.value - min) / range) * 100;
    return `${x},${y}`;
  }).join(" ");

  return (
    <svg viewBox="0 0 100 100" className="h-8 w-20" preserveAspectRatio="none">
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        className="text-accent"
      />
    </svg>
  );
}

export default async function IndiaStrategiesPage() {
  const admin = createServiceClient();
  const { data: optionsStrategies } = await admin.from("options_strategies").select("*");

  const strategies = await getPublicStrategiesByRegion("india");

  const [perfEntries, subscriberCounts] = await Promise.all([
    Promise.all(
      strategies.map(async (s) => {
        const perf = await getStrategyPerformance(s.id);
        return [s.id, perf] as const;
      })
    ),
    getSubscriberCounts(),
  ]);
  
  const perfMap = new Map<string, PerformancePoint[]>(perfEntries);

  // Fetch live return and sparkline data for the options strategy
  let optionsReturn = 0;
  let optionsSparkline: { date: string, value: number }[] = [];
  
  try {
    const res = await fetch("http://80.225.214.33:8000/api/options/pnl", { next: { revalidate: 0 } });
    if (res.ok) {
      const data = await res.json();
      optionsReturn = (data.realized_pnl / 500000) * 100;
      
      if (data.history && data.history.length > 0) {
        const INITIAL_CAPITAL = 500000;
        optionsSparkline = data.history.map((p: any) => ({
          date: p.date,
          value: 100 + ((p.value / INITIAL_CAPITAL) * 100)
        }));
      }
    }
  } catch (e) {
    // Ignore fetch errors for the card
  }

  return (
    <main>
      <Container className="py-20">
        <PageHeader
          title="India Strategies"
          description="Systematic quantitative strategies for NSE-listed equities."
        />

        <div className="mt-12">
          {strategies.length === 0 ? (
            <div className="rounded-md border border-border bg-surface px-6 py-8">
              <p className="text-sm text-secondary">
                Strategy catalog is being finalised.
              </p>
            </div>
          ) : (
            <ul className="grid gap-6 sm:grid-cols-2">
              {/* Regular Equity Strategies */}
              {strategies.map((strategy) => (
                <li key={strategy.id} className="h-full">
                  <StrategyCard
                    strategy={strategy}
                    region="india"
                    performance={perfMap.get(strategy.id) ?? []}
                    subscribers={subscriberCounts[strategy.id] ?? 0}
                    badge={strategy.slug === "free-manual" ? "Free" : undefined}
                  />
                </li>
              ))}

              {/* Options Strategies */}
              {optionsStrategies?.filter((opt) => opt.slug !== 'expiry-mean-reversion-paper')?.map((opt) => {
                const meta = getOptionsStrategyMeta(opt.slug);
                const hasLiveData = opt.slug === "nifty-options-alpha" && optionsSparkline.length > 0;
                return (
                  <li key={opt.id} className="h-full">
                    <OptionsStrategyCard
                      name={opt.name}
                      description={opt.description}
                      href={`/strategies/india/options/${opt.slug}`}
                      returnPct={hasLiveData ? optionsReturn : null}
                      sparkline={hasLiveData ? optionsSparkline.map((p) => p.value) : []}
                      benchmark={meta.benchmark}
                      risk={meta.risk}
                      investors={0}
                      badge={meta.badge}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Container>
    </main>
  );
}
