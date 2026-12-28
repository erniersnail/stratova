import Link from "next/link";
import Sparkline from "@/components/strategies/Sparkline";

type OptionsStrategyCardProps = {
  name: string;
  description: string;
  href: string;
  returnPct: number | null;
  sparkline: number[];
  benchmark: string;
  risk: string;
  investors: number;
  badge?: string | null;
};

export default function OptionsStrategyCard({
  name,
  description,
  href,
  returnPct,
  sparkline,
  benchmark,
  risk,
  investors,
  badge,
}: OptionsStrategyCardProps) {
  const hasReturn = returnPct !== null && Number.isFinite(returnPct);
  const positive = hasReturn && returnPct >= 0;

  return (
    <Link href={href} className="group flex h-full flex-col justify-between rounded-lg border border-border bg-surface p-6 transition-colors hover:border-foreground">
      <div>
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-xl font-semibold tracking-tight text-foreground mt-1">
            {name}
          </h2>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {badge && (
              <span
                className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300"
              >
                {badge}
              </span>
            )}
            {hasReturn ? (
              <>
                <p
                  className={`text-sm font-medium ${positive ? "text-accent" : "text-tertiary"}`}
                >
                  {positive ? "+" : ""}{returnPct.toFixed(2)}%
                </p>
                <Sparkline values={sparkline} className={positive ? "text-accent" : "text-tertiary"} />
                <p
                  className="text-[10px] font-medium uppercase tracking-wider text-foreground"
                >
                  Since inception
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-tertiary">Paper</p>
                <div className="my-1 h-8 w-20" />
                <p
                  className="text-[10px] font-medium uppercase tracking-wider text-foreground"
                >
                  No live track record
                </p>
              </>
            )}
          </div>
        </div>
        <p className="mt-4 text-sm text-secondary">{description}</p>
      </div>
      <dl className="mt-6 space-y-2 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-white font-medium">Benchmark</dt>
          <dd className="text-white font-medium">{benchmark}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-white font-medium">Risk</dt>
          <dd className="text-white font-medium">{risk}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-white font-medium">Investors</dt>
          <dd className="text-white font-medium">{investors}</dd>
        </div>
      </dl>
    </Link>
  );
}
