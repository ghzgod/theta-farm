import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normCdf, daysTo, chanceItm, trade, pickDefaultStrike, niceStep, xRange, fmtUsd, fmtPct, fmtStrike,
} from '../site/lib/options.js';

const snap = JSON.parse(readFileSync(new URL('../guide/aapl_2026-12-04.json', import.meta.url)));
const NOW = new Date(2026, 11, 4);
const EXP = '2027-01-15';
const chain = snap.expirations.find((e) => e.date === EXP);
const days = daysTo(EXP, NOW);
const row = (rows, k) => rows.find((r) => r[0] === k);
const base = { spot: snap.spot, rate: snap.rate, divYield: snap.divYield, days };

test('normCdf', () => {
  assert.ok(Math.abs(normCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normCdf(1.96) - 0.9750021) < 1e-6);
  assert.ok(Math.abs(normCdf(-1) - 0.1586553) < 1e-6);
});

test('daysTo', () => {
  assert.equal(days, 42);
  assert.equal(daysTo('2026-12-04', NOW), 0);
});

test('chanceItm', () => {
  const c = row(chain.calls, 365);
  const p = row(chain.puts, 330);
  assert.equal(Math.round(100 * chanceItm({ ...base, strike: 365, iv: c[4], side: 'call' })), 27);
  assert.equal(Math.round(100 * chanceItm({ ...base, strike: 330, iv: p[4], side: 'put' })), 25);
  assert.equal(chanceItm({ ...base, strike: 365, iv: null, side: 'call' }), null);
  assert.equal(chanceItm({ ...base, strike: 365, iv: 0, side: 'call' }), null);
});

test('covered call', () => {
  const t = trade({ side: 'call', own: true, basis: 348.34, spot: snap.spot, strike: 365, bid: 4.25, days });
  assert.equal(Math.round(t.premium), 425);
  assert.equal(t.breakEven.toFixed(2), '344.09');
  assert.equal(Math.round(t.plAt(380)), 2091);
  assert.equal(Math.round(t.plAt(320)), -2409);
  assert.equal(Math.round(t.best.value), 2091);
  assert.equal(t.capital, snap.spot * 100);
  const o = t.outcomeAt(380);
  assert.equal(o.assigned, true);
  assert.equal(o.resultLabel, 'Total profit');
  assert.equal(o.pctText, '+6.0%');
});

test('cash-secured put', () => {
  const t = trade({ side: 'put', spot: snap.spot, strike: 330, bid: 4.2, days });
  assert.equal(Math.round(t.plAt(315)), -1080);
  assert.equal(Math.round(t.plAt(370)), 420);
  assert.equal(t.breakEven.toFixed(2), '325.80');
  assert.equal(t.cashHeld, 33000);
  assert.equal(t.outcomeAt(315).resultLabel, 'Paper loss');
  assert.equal(t.outcomeAt(315).pctText, '−3.3%');
});

test('naked call', () => {
  const t = trade({ side: 'call', own: false, spot: snap.spot, strike: 365, bid: 4.25, days });
  assert.equal(Math.round(t.plAt(400)), -3075);
  assert.equal(t.worst.value, Infinity);
  assert.equal(t.breakEven, 369.25);
  assert.equal(t.outcomeAt(400).pctText, '7.2x the premium');
  assert.equal(t.capital, null);
});

test('pickDefaultStrike is out of the money', () => {
  const f = (side) => (r) => chanceItm({ ...base, strike: r[0], iv: r[4], side });
  const kc = pickDefaultStrike(chain.calls, 'call', snap.spot, f('call'));
  const kp = pickDefaultStrike(chain.puts, 'put', snap.spot, f('put'));
  assert.ok(kc > snap.spot);
  assert.ok(kp < snap.spot);
  const c = f('call')(row(chain.calls, kc));
  assert.ok(Math.abs(c - 0.25) < 0.1);
});

test('formatting', () => {
  assert.equal(fmtUsd(-34409), '−$34,409');
  assert.equal(fmtUsd(2091, { sign: true }), '+$2,091');
  assert.equal(fmtUsd(4.2), '$4.20');
  assert.equal(fmtUsd(330, { cents: true }), '$330.00');
  assert.equal(fmtUsd(0), '$0');
  assert.equal(fmtStrike(365), '$365');
  assert.equal(fmtStrike(12.5), '$12.50');
  assert.equal(fmtPct(0.0122, { digits: 2 }), '1.22%');
});

test('niceStep and xRange', () => {
  assert.equal(niceStep(100, 5), 20);
  assert.equal(niceStep(12000, 5), 2500);
  assert.equal(niceStep(180, 4), 50);
  assert.equal(niceStep(0.9, 5), 0.2);
  const [lo, hi] = xRange(100);
  assert.equal(lo, 75);
  assert.equal(hi, 125);
});
