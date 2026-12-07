import { round2, round3 } from './format';
import { rateShare } from './rates';

/**
 * One ornament line of an estimate/bill.
 * Payable = net weight × 24K rate (for the basis) × purity% × (1 − margin%). 24K counts as 100% of the rate set.
 * Confirm this formula against the production system once its code is available.
 */
export function computeLine(input, rates) {
  const gross = Number(input.gross) || 0;
  const stone = Number(input.stone) || 0;
  const dust = Number(input.dust) || 0;
  const purity = Number(input.purity) || 0;
  const marginPct = Number(input.marginPct) || 0;
  const net = round3(Math.max(0, gross - stone - dust));
  const rate = input.basis === 'imps' ? rates.imps : rates.cash;
  const payable = round2(net * rate * (rateShare(purity) / 100) * (1 - marginPct / 100));
  return {
    ornament: input.ornament,
    basis: input.basis,
    pcs: Number(input.pcs) || 1,
    gross,
    stone,
    dust,
    purity,
    marginPct,
    rate,
    net,
    payable: Math.max(0, payable),
  };
}

export function totals(items = []) {
  return {
    gross: round3(items.reduce((s, i) => s + i.gross, 0)),
    net: round3(items.reduce((s, i) => s + i.net, 0)),
    payable: round2(items.reduce((s, i) => s + i.payable, 0)),
  };
}
