export type OptionsStrategyMeta = {
  displayName?: string;
  benchmark: string;
  risk: string;
  badge: string | null;
  hasLiveData: boolean;
  defaultCapital: number;
  intro: string[];
  specs: { param: string; detail: string }[];
};

export const OPTIONS_STRATEGY_META: Record<string, OptionsStrategyMeta> = {
  "nifty-options-alpha": {
    displayName: "Simplicial Nifty Directional",
    benchmark: "NIFTY 50",
    risk: "High risk",
    badge: null,
    hasLiveData: true,
    defaultCapital: 200000,
    intro: [
      "The Simplicial Nifty Directional strategy is a fully systematic, intraday model designed to capture high-conviction momentum moves. By filtering out low-probability market noise, the engine executes rules-based directional trades, completely removing human emotion from the process.",
      "This strategy is designed for clients seeking aggressive, short-term capital appreciation with strict, automated risk management.",
    ],
    specs: [
      { param: "Instrument", detail: "NIFTY 50 Index Options" },
      { param: "Capital Required", detail: "₹2,00,000 (Recommended per lot)" },
      { param: "Max Open Positions", detail: "1 position at a time" },
      { param: "Expected Frequency", detail: "1 to 3 trades per day (dependent on volatility)" },
      { param: "Holding Period", detail: "Intraday Only (Zero overnight risk)" },
      { param: "Target Range", detail: "20% to 40% return on premium per trade" },
      { param: "Execution", detail: "Fully automated (Entry, Exits, and 15:15 Force-Close)" },
    ],
  },
  "expiry-mean-reversion-paper": {
    displayName: "NIFTY & SENSEX Expiry Fade",
    benchmark: "NIFTY 50 / SENSEX",
    risk: "High risk",
    badge: null,
    hasLiveData: false,
    defaultCapital: 200000,
    intro: [
      "Systematic Tuesday (NIFTY) & Thursday (SENSEX) expiry-day mean-reversion fade.",
    ],
    specs: [
      { param: "Instrument", detail: "NIFTY 50 & SENSEX Index Options (expiry-day)" },
      { param: "Capital Required", detail: "₹2,00,000 (Recommended per lot)" },
      { param: "Max Open Positions", detail: "1 position at a time" },
      { param: "Expected Frequency", detail: "1 trade per expiry day (Tuesday NIFTY / Thursday SENSEX)" },
      { param: "Holding Period", detail: "Intraday Only; max 20 minutes (15:15 IST EOD exit)" },
      { param: "Target Range", detail: "Reversion target after 5-minute pullback; 50% stop loss" },
      { param: "Execution", detail: "Signals generated; live promotion pending" },
    ],
  },
};

export function getOptionsStrategyMeta(slug: string): OptionsStrategyMeta {
  return OPTIONS_STRATEGY_META[slug] ?? {
    benchmark: "NIFTY 50",
    risk: "High risk",
    badge: null,
    hasLiveData: false,
    defaultCapital: 200000,
    intro: ["Strategy details are being finalised."],
    specs: [],
  };
}
