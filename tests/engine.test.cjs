// Run with node --test tests/engine.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const Market = require('../engine.js');

function near(a, b, tolerance = 1e-7) {
  assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);
}

function seeded(seed) {
  let s = seed;
  return () => ((s = (1664525 * s + 1013904223) >>> 0) / 4294967296);
}

function step(m, seconds) {
  for (let t = 0; t < seconds; t += Market.TICK_DT) m.tick();
}

test('opening inventory is free and marks use actual opening prices', () => {
  for (let i = 0; i < 5; i++) {
    const m = new Market(i, 'quick', seeded(233));
    assert.equal(m.cash, 300);
    assert.equal(m.items[i].avgCost, 0);
    assert.equal(m.items[i].qty, 2);
    assert.equal(m.initialNetWorth, 300 + 2 * m.price(i));
    const p = m.items[i];
    near(m.price(i), p.basePrice * (50 / p.poolStock) ** p.volatility);
    near(m.price(i, 0), 4 * p.basePrice);
    near(m.price(i, 1e6), 0.25 * p.basePrice);
  }
});

test('player output dilutes average cost and AI inventory enters in pairs', () => {
  const m = new Market(0, 'sandbox', () => 0.5);
  const basis = m.trade(0, 'buy', 1).total;
  near(m.items[0].avgCost, basis / 3);
  step(m, 2.5);
  assert.equal(m.items[1].aiStock, 1);
  near(m.items[1].poolStock, 49);
  step(m, 2.5);
  assert.equal(m.items[1].aiStock, 0);
  near(m.items[1].poolStock, 50);
  step(m, 1);
  assert.equal(m.items[0].qty, 4);
  near(m.items[0].avgCost, basis / 4);
  near(m.items[0].poolStock, 49 - 6 * 0.17);
  near(m.rates(0).net, -0.17);
  near(m.rates(1).net, 0);
});

test('sequential slippage quotes equal split fills, round trips earn no free cash', () => {
  for (let seed = 1; seed <= 10; seed++) {
    for (let i = 0; i < 5; i++) {
      const a = new Market((i+1)%5, 'quick', seeded(seed));
      const b = new Market((i+1)%5, 'quick', seeded(seed));
      const qty = a.quote(i, 'buy', 'max').qty;
      const stock = a.items[i].poolStock;
      const first = a.quote(i, 'buy', 1).avg;
      const bulk = a.quote(i, 'buy', 'max');
      assert.ok(bulk.avg > first);
      assert.equal(a.trade(i, 'buy', 'max').total, bulk.total);
      near(a.items[i].poolStock, stock - qty);
      assert.equal(a.items[i].history.at(-1).t, 0);
      assert.equal(a.quote(i, 'buy', 1).ok, false);
      for (let k = 0; k < qty; k++) assert.equal(b.trade(i, 'buy', 1).ok, true);
      assert.equal(a.cash, b.cash);
      near(a.items[i].avgCost, b.items[i].avgCost);
      const sale = a.trade(i, 'sell', 'all');
      near(sale.profit, 0);
      assert.equal(a.cash, 300);
      near(a.items[i].poolStock, stock);
      assert.equal(a.items[i].avgCost, 0);
    }
  }
});

test('reserve, affordability and ownership are enforced without partial fills', () => {
  const m = new Market(0, 'sandbox', () => 0.5);
  const snapshot = JSON.stringify(m.items);
  assert.equal(m.trade(3, 'sell', 'all').reason, 'inventory');
  assert.equal(m.trade(0, 'sell', 5).ok, false);
  assert.equal(m.trade(1, 'buy', -5).ok, false);
  assert.equal(m.trade(4, 'buy', 5).reason, 'cash');
  assert.equal(JSON.stringify(m.items), snapshot);
  m.items[1].poolStock = Market.MIN_STOCK + 1.25;
  assert.equal(m.trade(1, 'buy', 5).reason, 'pool');
  assert.equal(m.trade(1, 'buy', 'max').qty, 1);
  assert.equal(m.trade(1, 'buy', 1).ok, false);
  step(m, 1);
  near(m.items[1].poolStock, Market.MIN_STOCK);
});

test('manual sandbox controls are immediate and both events last exactly 48 ticks', () => {
  const m = new Market(1, 'sandbox', () => 0.5);
  m.trigger(1, 'surplus');
  near(m.rates(1).production, 0.8);
  near(m.rates(1).sink, 0.24);
  step(m, 11.75);
  near(m.activeEvent.remaining, 0.25);
  m.tick();
  assert.equal(m.activeEvent, null);
  assert.equal(m.produced, 9);
  near(m.items[1].poolStock, 50 - 12 * 0.24);
  m.trigger(1, 'craving');
  near(m.rates(1).sink, 0.88);
  step(m, 12);
  near(m.items[1].poolStock, 50 - 12 * (0.24 + 0.88));
  assert.equal(m.activeEvent, null);
  m.sinkMultiplier = 0;
  const stock = m.items[1].poolStock;
  step(m, 4);
  near(m.items[1].poolStock, stock);
  m.volMultiplier = 1.5;
  near(m.price(1), 12 * (50 / stock) ** (0.85 * 1.5));
  near(m.items[1].history.at(-1).price, m.price(1));
  const timed = new Market(1);
  assert.equal(timed.trigger(), false);
  timed.volMultiplier = 2;
  assert.equal(timed.volMultiplier, 1);
});

test('forecast is accurate, waves never truncate, end marks freeze for every vendor', () => {
  for (const mode of ['quick', 'full']) {
    for (let i = 0; i < 5; i++) {
      const m = new Market(i, mode, seeded(157 * i));
      const first = m.forecast;
      assert.equal(m.nextEventIn, 14);
      step(m, 14);
      assert.equal(m.activeEvent.i, first.i);
      assert.equal(m.activeEvent.type, first.type);
      let waves = 0;
      let activeTicks = 0;
      while (!m.ended) {
        if (m.activeEvent) activeTicks++;
        if (m.activeEvent?.remaining === 12) waves++;
        m.tick();
      }
      assert.equal(m.time, mode === 'quick' ? 180 : 300);
      assert.ok(mode === 'quick' ? waves === 3 || waves === 4 : waves === 6 || waves === 7);
      assert.equal(activeTicks, waves * 48);
      assert.equal(m.activeEvent, null);
      assert.equal(m.settlement.rank, 'B');
      assert.equal(m.settlement.bestTrade, null);
      assert.equal(m.settlement.netWorth, m.netWorth());
      near(m.settlement.pnl, m.netWorth() - m.initialNetWorth);
      near(m.settlement.pct, m.settlement.pnl / m.initialNetWorth * 100);
      const snapshot = JSON.stringify(m);
      step(m, 1);
      assert.equal(m.trade(i, 'sell', 'all').reason, 'closed');
      assert.equal(JSON.stringify(m), snapshot);
    }
  }
});

test('strong timed sales earn S, best sale survives log eviction, cash and positions roll forward', () => {
  const m = new Market(1, 'quick', () => 0.5);
  assert.equal(m.nextDay(), false);
  m.trade(0, 'buy', 1);
  let best = -Infinity;
  while (!m.ended) {
    if (m.price(1) > 2.5 * m.items[1].basePrice) {
      const sale = m.trade(1, 'sell', 1);
      if (sale.ok) best = Math.max(best, sale.profit);
    }
    m.tick();
  }
  assert.equal(m.settlement.rank, 'S');
  assert.equal(m.settlement.bestTrade.profit, best);
  assert.equal(m.log.length, 10);
  const worth = m.netWorth();
  const cash = m.cash;
  const basis = m.items[0].avgCost;
  assert.equal(m.nextDay(), true);
  assert.equal(m.day, 2);
  assert.equal(m.time, 0);
  assert.equal(m.cash, cash);
  near(m.initialNetWorth, worth);
  assert.equal(m.items[0].qty, 1);
  assert.equal(m.items[0].avgCost, basis);
  assert.equal(m.trades, 0);
  assert.equal(m.items[1].history.length, 1);
  assert.equal(m.settlement, null);
  assert.equal(m.bestTrade, null);
});

test('upgrades run only at settlement and charge once per new day', () => {
  const m = new Market(4, 'quick', () => 0.5);
  for (let level = 1; level <= Market.MAX_LEVEL; level++) {
    step(m, 179);
    m.trade(4, 'sell', 'all');
    step(m, 1);
    const before = m.cash;
    assert.equal(m.canUpgrade, true);
    assert.equal(m.nextDay(true), true);
    assert.equal(m.canUpgrade, false);
    near(m.cash, before - Market.UPGRADE_COST);
    near(m.rates(4).production, (1 + 0.1 * level) / 8.5);
    assert.equal(m.nextDay(true), false);
  }
  step(m, m.duration);
  assert.equal(m.canUpgrade, false);
  assert.equal(m.nextDay(true), false);
  assert.equal(m.nextDay(), true);
});

test('endless chart preserves opening and recent ticks while bounding storage', () => {
  const m = new Market(4, 'sandbox', seeded(25));
  const first = m.items[0].history[0];
  step(m, 3000);
  const history = m.items[0].history;
  assert.equal(m.ended, false);
  assert.ok(history.length <= 4800);
  assert.equal(history[0], first);
  near(history.at(-481).t, m.time - 120);
  near(history.at(-1).price, m.price(0));
});
