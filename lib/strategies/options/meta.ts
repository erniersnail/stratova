export type OptionsStrategyMeta = {
  benchmark: string;
  risk: string;
  badge: string | null;
  hasLiveData: boolean;
  intro: string[];
  specs: { param: string; detail: string }[];
};

export const OPTIONS_STRATEGY_META: Record<string, OptionsStrategyMeta> = {
  niftyOptionsAlpha: {
    benchmark: "NIFTY 50",
    risk: "High risk",
    badge: null,
    hasLiveData: true,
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
  expiryMeanReversionPaper: {
    benchmark: "NIFTY 50 / SENSEX",
    risk: "High risk",
    badge: "Paper Trade",
    hasLiveData: false,
    intro: [
      "The Expiry Mean-Reversion (Paper) strategy is a systematic, paper-traded fade for NIFTY 50 and SENSEX expiry days.",
      "It monitors Tuesday (NIFTY) and Thursday (SENSEX) expiry flows, waits for a 5-minute reversion signal, and fades the opposite 1-ITM option with a 50% stop-loss and a 20-minute maximum hold. All P&L is gross paper P&L and excludes brokerage, STT, slippage, and hedge costs. Live promotion is pending.",
    ],
    specs: [
      { param: "Instrument", detail: "NIFTY 50 & SENSEX Index Options (expiry-day)" },
      { param: "Capital Required", detail: "₹2,00,000 (Recommended per lot, paper mode)" },
      { param: "Max Open Positions", detail: "1 position at a time" },
      { param: "Expected Frequency", detail: "1 trade per expiry day (Tuesday NIFTY / Thursday SENSEX)" },
      { param: "Holding Period", detail: "Intraday Only; max 20 minutes (15:15 IST EOD exit)" },
      { param: "Target Range", detail: "Reversion target after 5-minute pullback; 50% stop loss" },
      { param: "Execution", detail: "Paper mode (signals generated; live promotion pending)" },
    ],
  },
};

export function getOptionsStrategyMeta(slug: string): OptionsStrategyMeta {
  return OPTIONS_STRATEGY_META[slug] ?? {
    benchmark: "NIFTY 50",
    risk: "High risk",
    badge: null,
    hasLiveData: false,
    intro: ["Strategy details are being finalised."],
    specs: [],
  };
}
