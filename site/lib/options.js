// Pure option math and formatting for Theta Farm. No DOM.

const MINUS = '−';

/** Standard normal CDF. Abramowitz-Stegun 7.1.26 erf, abs error about 1.5e-7. */
export function normCdf(x) {
  const sign = x < 0 ? -1 : 1;
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const erf = 1 - poly * Math.exp(-z * z);
  return 0.5 * (1 + sign * erf);
}

/** Whole calendar days from the local date of `now` to the expiration date. */
export function daysTo(dateStr, now = new Date()) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const a = Date.UTC(y, m - 1, d);
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 864e5);
}

/** Black-Scholes chance of finishing in the money: N(d2) for calls, N(-d2) for puts. */
export function chanceItm({ spot, strike, iv, days, rate = 0, divYield = 0, side }) {
  if (iv == null || !(iv > 0) || !(days > 0) || !(spot > 0) || !(strike > 0)) return null;
  const T = days / 365;
  const d2 = (Math.log(spot / strike) + (rate - divYield - (iv * iv) / 2) * T) / (iv * Math.sqrt(T));
  return side === 'put' ? normCdf(-d2) : normCdf(d2);
}

/** "$1,234", "$12.50", "+$425", "−$34,409". Whole dollars at >= 100 unless cents is set. */
export function fmtUsd(v, { sign = false, cents = false } = {}) {
  if (v === Infinity) return 'No limit';
  const r = Math.round(Math.abs(v) * 100) / 100;
  const whole = !cents && (r >= 100 || Number.isInteger(r));
  const body = '$' + r.toLocaleString('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
  if (r === 0) return body;
  if (v < 0) return MINUS + body;
  return sign ? '+' + body : body;
}

/** Strike prices: "$365" or "$12.50". */
export function fmtStrike(v) {
  return Number.isInteger(v) ? '$' + v.toLocaleString('en-US') : fmtUsd(v, { cents: true });
}

/** Fraction to percent text: 0.06 -> "6.0%", with optional sign and digit count. */
export function fmtPct(f, { sign = false, digits = 1 } = {}) {
  const v = Math.round(f * 100 * 10 ** digits) / 10 ** digits;
  const body = Math.abs(v).toFixed(digits) + '%';
  if (v === 0) return body;
  if (v < 0) return MINUS + body;
  return sign ? '+' + body : body;
}

/** Strikes: the OTM row whose chance of assignment is closest to 25%. chanceFn(row) -> 0..1 or null. */
export function pickDefaultStrike(rows, side, spot, chanceFn) {
  const otm = rows.filter((r) => {
    const bid = r[1];
    if (!(bid > 0)) return false;
    return side === 'put' ? r[0] < spot : r[0] > spot;
  });
  let best = null;
  let bestGap = Infinity;
  for (const r of otm) {
    const c = chanceFn(r);
    if (c == null) continue;
    const gap = Math.abs(c - 0.25);
    if (gap < bestGap) {
      bestGap = gap;
      best = r[0];
    }
  }
  if (best != null) return best;
  if (!otm.length) return null;
  // No usable implied vol: take the OTM strike nearest the money.
  otm.sort((a, b) => Math.abs(a[0] - spot) - Math.abs(b[0] - spot));
  return otm[0][0];
}

/** Round tick step from 1, 2, 2.5, 5 x 10^n, closest to range / targetTicks. */
export function niceStep(range, targetTicks = 5) {
  if (!(range > 0)) return 1;
  const raw = range / targetTicks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  let best = 1;
  let bestGap = Infinity;
  for (const m of [1, 2, 2.5, 5, 10]) {
    const gap = Math.abs(Math.log((m * mag) / raw));
    if (gap < bestGap) {
      bestGap = gap;
      best = m;
    }
  }
  return best * mag;
}

export function xRange(spot) {
  return [spot * 0.75, spot * 1.25];
}

/** Price snapping used by the chart handle and keyboard steps. */
export function priceStep(spot) {
  return spot < 50 ? 0.01 : spot < 200 ? 0.25 : 1;
}

export function snapPrice(p, spot) {
  const s = priceStep(spot);
  return Math.round(Math.round(p / s) * s * 100) / 100;
}

/**
 * One trade, 1 contract (100 shares).
 * inputs: side, own (calls), basis (calls, per share), spot, strike, bid, days,
 *         ticker, expShort (e.g. "Jan 15") for wording.
 */
export function trade(params) {
  const { side, own = false, basis, spot, strike: K, bid, days, ticker = 'TICK', expShort = '' } = params;
  const T = ticker;
  const premium = bid * 100;
  const kind = side === 'put' ? 'put' : own ? 'cc' : 'nc';

  const breakEven = kind === 'cc' ? basis - bid : kind === 'nc' ? K + bid : K - bid;
  const cashHeld = kind === 'put' ? K * 100 : null;
  const capital = kind === 'cc' ? spot * 100 : kind === 'put' ? K * 100 : null;
  const returnPct = kind === 'cc' ? bid / spot : kind === 'put' ? bid / K : null;
  const annualPct = returnPct == null ? null : (returnPct * 365) / days;
  const base = kind === 'cc' ? basis * 100 : kind === 'put' ? K * 100 : null;

  const plAt = (p) => {
    if (kind === 'cc') return (Math.min(p, K) - basis) * 100 + premium;
    if (kind === 'nc') return premium - Math.max(p - K, 0) * 100;
    return premium - Math.max(K - p, 0) * 100;
  };
  const pctOf = (pl) => (base ? pl / base : null);

  const bestPl = kind === 'cc' ? plAt(K) : premium;
  const best = {
    label: kind === 'cc' ? 'If called away' : kind === 'put' ? 'If it expires worthless' : 'Best case',
    value: bestPl,
    pl: bestPl,
    pct: pctOf(bestPl),
  };
  const worstPl = kind === 'nc' ? Infinity : plAt(0);
  const worst = {
    label: kind === 'nc' ? 'Worst case' : `If ${T} goes to $0`,
    value: worstPl,
    pl: worstPl,
    pct: kind === 'nc' ? null : pctOf(worstPl),
  };

  const usd = (v) => fmtUsd(v, { cents: true });

  function outcomeAt(price) {
    const pl = plAt(price);
    const P = usd(price);
    const Ks = fmtStrike(K);
    const today = { when: 'Today', amount: premium, text: 'Premium lands in your account' };
    const pct = pctOf(pl);
    let assigned;
    let headline;
    let ledger;
    let note = '';
    let resultLabel;
    let pctText = pct == null ? '' : fmtPct(pct, { sign: true });

    if (kind === 'cc') {
      assigned = price > K;
      if (assigned) {
        headline = `The buyer exercises, because ${P} is above the ${Ks} strike. Your 100 shares are sold at ${Ks}.`;
        ledger = [today, { when: expShort, amount: K * 100, text: `100 ${T} shares leave at ${Ks}` }];
        note = `Gains above ${Ks} go to the buyer: you miss ${fmtUsd((price - K) * 100)} of the rise.`;
      } else {
        headline = 'The call expires worthless. You keep the premium and your 100 shares.';
        ledger = [today, { when: expShort, amount: (price - basis) * 100, text: `Your 100 shares are now worth ${fmtUsd(price * 100)}` }];
        if (pl < 0) note = `The premium cut your loss by ${fmtUsd(premium)}.`;
      }
      resultLabel = pl < 0 ? 'Total loss' : 'Total profit';
    } else if (kind === 'put') {
      assigned = price < K;
      if (assigned) {
        headline = `The buyer exercises, because ${P} is below the ${Ks} strike. You buy 100 shares at ${Ks}.`;
        ledger = [today, { when: expShort, amount: -K * 100, text: `100 ${T} shares arrive at ${Ks}` }];
        note = `You now own ${T} at a real cost of ${usd(K - bid)} a share, worth ${P} today.`;
        resultLabel = pl < 0 ? 'Paper loss' : 'Paper profit';
      } else {
        headline = `The put expires worthless. Your ${fmtUsd(K * 100)} is free again and the premium is yours.`;
        ledger = [today, { when: expShort, amount: 0, text: 'Nothing happens to your cash' }];
        resultLabel = 'Total profit';
      }
    } else {
      assigned = price > K;
      if (assigned) {
        headline = `The buyer exercises. You have no shares, so you must buy 100 at ${P} and sell them at ${Ks}.`;
        ledger = [today, { when: expShort, amount: -(price - K) * 100, text: `Buy at ${P}, deliver at ${Ks}` }];
        note = `Every $1 ${T} rises above ${usd(breakEven)} costs you another $100.`;
        resultLabel = pl < 0 ? 'Loss' : 'Profit';
        pctText = pl < 0 ? `${(-pl / premium).toFixed(1)}x the premium` : '';
      } else {
        headline = 'The call expires worthless. You keep the premium and owe nothing.';
        ledger = [today, { when: expShort, amount: 0, text: 'Nothing to deliver' }];
        resultLabel = 'Total profit';
        pctText = '';
      }
    }
    return { assigned, pl, ledger, headline, note, resultLabel, pct, pctText };
  }

  return {
    kind, side, own, premium, breakEven, cashHeld, capital, returnPct, annualPct,
    plAt, best, worst, outcomeAt, days,
  };
}
