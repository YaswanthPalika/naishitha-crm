// Live gold & silver reference rates from a public API.
// Spot (INR per troy ounce) → INR per gram → + import duty = Indian market estimate.

import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { MARKET } from '../config';

const TROY_OUNCE_GRAMS = 31.1034768;
const HISTORY_KEY = 'ngcrm:market-history';

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Rate service returned ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function readHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) ?? {};
  } catch {
    return {};
  }
}

/** Remembers the latest 24K rate per day so we can show the change since the previous day. */
function rememberAndCompare(k24) {
  const today = dayjs().format('YYYY-MM-DD');
  const history = readHistory();
  const previousDay = Object.keys(history)
    .filter((d) => d < today)
    .sort()
    .at(-1);
  history[today] = k24;
  // keep the last 10 days only
  const trimmed = Object.fromEntries(Object.entries(history).sort().slice(-10));
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore */
  }
  return previousDay ? { previous: history[previousDay], previousDay } : null;
}

async function fetchMarket() {
  const [gold, silver] = await Promise.all([getJson(MARKET.apiGold), getJson(MARKET.apiSilver).catch(() => null)]);
  if (!(gold?.price > 0)) throw new Error('Gold price not available');
  const duty = 1 + MARKET.importDutyPct / 100;
  const spot24 = gold.price / TROY_OUNCE_GRAMS;
  const k24 = spot24 * duty;
  const rates = Object.fromEntries(MARKET.karats.map((k) => [k.key, k24 * k.factor]));
  const cmp = rememberAndCompare(k24);
  return {
    ...rates,
    spot24,
    silverPerGram: silver?.price > 0 ? (silver.price / TROY_OUNCE_GRAMS) * duty : null,
    usdInr: gold.exchangeRate,
    spotUsdOz: gold.exchangeRate ? gold.price / gold.exchangeRate : null,
    updatedAt: gold.updatedAt,
    fetchedAt: new Date().toISOString(),
    change: cmp ? { abs: k24 - cmp.previous, pct: ((k24 - cmp.previous) / cmp.previous) * 100, since: cmp.previousDay } : null,
  };
}

export const MARKET_QUERY_KEY = 'market-rates';

export function useMarketRates() {
  return useQuery({
    queryKey: [MARKET_QUERY_KEY],
    queryFn: fetchMarket,
    staleTime: (MARKET.refreshMinutes - 1) * 60_000,
    refetchInterval: MARKET.refreshMinutes * 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: 2,
  });
}
