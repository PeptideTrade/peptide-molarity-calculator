import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, convert, factorTargets, format, gradient, parse, solve } from './index.mjs';

const equal = (actual, expected) => assert.equal(compare(actual, expected), 0, String(actual));
const values = record => JSON.parse(JSON.stringify(record));

test('decimal input uses the active language and never strips grouping separators', () => {
  equal(parse(' 0,005 ', 'de-DE'), '.005');
  equal(parse('5,1e-3', 'fr'), '.0051');
  equal(parse('0.02', 'fr'), '2e-2');
  equal(parse(12.345), '12.345');
  for (const bad of ['', ' ', null, undefined, [], false, NaN, Infinity, '1e-101', '1e999',
    '2e2e2', '1 000', '1\u202f234', '1,250', '2.', '-4', '1mg', '0x12', '=100', '1'.repeat(65)]) {
    assert.throws(() => parse(bad), { code: 'number' }, String(bad));
  }
  for (const bad of ['1,2,3', '1,251.8', '5.567,8', '1 ,23']) {
    assert.throws(() => parse(bad, 'de'), { code: 'number' });
  }
});

test('display rounds the final result once, retains tiny values and preserves exact counts', () => {
  assert.equal(format(0), '0');
  assert.equal(format('.009999', 3), '0.01');
  assert.equal(format(9.9999, 2), '10');
  assert.equal(format(100.999, 2), '100');
  assert.equal(format(99.99, 3), '100');
  assert.equal(format('1.2345', 4), '1.235');
  assert.equal(format('1.0049e-38', 4), '1.005e-38');
  assert.equal(format('1.5e55', 1), '2e55');
  assert.equal(format(solve({ mass: 2, volume: 3 }).concentration, 6), '0.666667');
  assert.equal(String(parse('123456789012345678901')), '123456789012345678901');
  assert.throws(() => format(1, 0), { code: 'integer' });
});

test('same-dimension conversions never need a molar mass and support both Unicode micro symbols', () => {
  equal(convert(1, 'g/L', 'mg/mL'), 1);
  equal(convert(1, 'mg/mL', 'μg/mL'), 1000);
  equal(convert(400, 'µM', 'nM'), 400000);
  equal(convert(1000, 'μL', 'mL'), 1);
  equal(convert(1, 'mL', 'uL'), 1000);
  equal(convert(1, 'mg', 'mcg'), 1000);
  equal(convert(1000, 'µg', 'mg'), 1);
  equal(convert(0, 'μM', 'nM'), 0);
  for (const [from, to] of [['mg', 'mL'], ['g/L', 'µL'], ['M', 'mg'], ['µL', 'uM'],
    ['toString', 'µg'], ['nM', 'mol'], ['mg/mL', 'm/z']]) {
    assert.throws(() => convert(1, from, to, 1000), { code: 'unit' });
  }
});

test('mass and molar conversions require compatible dimensions and positive molar mass', () => {
  equal(convert(0.5, 'mg/mL', 'µM', 1250), 400);
  equal(convert(400000, 'nM', 'mg/mL', 1250), '0.5');
  equal(convert(0.002, 'M', 'g/L', 1250), 2.5);
  equal(convert(100, 'µg/mL', 'mM', 1000), '0.1');
  assert.throws(() => convert(1, 'mg/mL', 'µM'), { code: 'mw' });
  assert.throws(() => convert(1, 'µM', 'g/L', 0), { code: 'positive' });
  for (const input of ['1e-32', '99.999', '1e25']) {
    const mw = '146.14450';
    const molar = convert(input, 'mg/mL', 'nM', mw);
    equal(convert(molar, 'nM', 'mg/mL', mw), input);
  }
});

test('mass, final volume and concentration require exactly two known positive quantities', () => {
  for (const pair of [{ mass: 6, volume: 12 }, { mass: 6, concentration: 0.5 }, { volume: 12, concentration: 0.5 }]) {
    assert.deepEqual(values(solve(pair)), { mass: '6', volume: '12', concentration: '0.5' });
  }
  assert.throws(() => solve({ mass: 1 }), { code: 'inputs' });
  assert.throws(() => solve({ mass: 6, volume: 12, concentration: 0.5 }), { code: 'inputs' });
  assert.throws(() => solve({ mass: 6, concentration: 0 }), { code: 'positive' });
  assert.throws(() => solve({ mass: 6, volume: 0 }), { code: 'positive' });
});

test('geometric targets have finite row limits and factors greater than one', () => {
  assert.deepEqual(factorTargets(200, 2, 3).map(String), ['200', '100', '50']);
  equal(factorTargets(9, 3, 3)[2], 1);
  assert.equal(factorTargets(1, 2, 96).length, 96);
  assert.throws(() => factorTargets(1, '1.1892071150027210667', 96), { code: 'number' });
  for (const count of [1.1, 97, 1e50]) assert.throws(() => factorTargets(1, 2, count), { code: 'integer' });
  assert.throws(() => factorTargets(1, 1, 3), { code: 'factor' });
  assert.throws(() => gradient({ stock: 10, volume: 1, targets: [] }), { code: 'integer' });
});

test('serial calculation reserves outgoing volumes, parallel rows use the same stock', () => {
  const data = { stock: 400, targets: [200, 100], volume: 1, available: 1 };
  const parallel = gradient(data);
  const serial = gradient({ ...data, mode: 'serial' });
  for (const result of [parallel, serial]) {
    equal(result.required, 0.75);
    equal(result.remaining, 0.25);
  }
  assert.deepEqual(values(parallel.rows[1]), {
    source: '400', target: '100', volume: '1', draw: '0.25', add: '0.75',
    retained: '1', forward: '0', used: '0.75', remaining: '0.25',
  });
  assert.deepEqual(values(serial.rows[0]), {
    source: '400', target: '200', volume: '1.5', draw: '0.75', add: '0.75',
    retained: '1', forward: '0.5', used: '0.75', remaining: '0.25',
  });
  equal(serial.rows[1].source, 200);
  equal(serial.rows[1].draw, 0.5);
});

test('conservation holds across uneven retained volumes and nonterminating ratios', () => {
  const options = { stock: 13, targets: [11, 7, 3], volume: [1, 2, 3] };
  const a = gradient(options);
  const b = gradient({ ...options, mode: 'serial' });
  // Total retained amount = 11 × 1 + 7 × 2 + 3 × 3 = 34.
  for (const result of [a, b]) {
    equal(result.required.mul(parse(13)), 34);
    for (const row of result.rows) {
      equal(row.draw.add(row.add), row.volume);
      equal(row.volume.sub(row.forward), row.retained);
      equal(row.source.mul(row.draw), row.target.mul(row.volume));
    }
  }
  equal(b.rows[0].forward, b.rows[1].draw);
  equal(b.rows[1].forward, b.rows[2].draw);
  equal(a.required, b.required);
  assert.equal(a.remaining, null);
});

test('invalid gradient rows fail with the row number and total shortfall when relevant', () => {
  const base = { stock: 400, targets: [200, 100], volume: 1 };
  const noStock = { ...base, available: 0.6 };
  assert.throws(() => gradient(noStock), { code: 'stock', row: 2, shortfall: parse('0.15') });
  assert.throws(() => gradient({ ...noStock, mode: 'serial' }), { code: 'stock', row: 1, shortfall: parse('0.15') });
  assert.throws(() => gradient({ ...base, targets: [401] }), { code: 'target', row: 1 });
  assert.throws(() => gradient({ ...base, mode: 'serial', targets: [100, 150] }), { code: 'target', row: 2 });
  assert.throws(() => gradient({ ...base, volume: [1] }), { code: 'inputs' });
  equal(gradient({ ...base, targets: [400], minimum: 0.1 }).rows[0].add, 0);
  assert.throws(() => gradient({ ...base, minimum: 0.3 }), { code: 'minimum', row: 2 });
  assert.throws(() => gradient({ ...base, targets: [399], minimum: 0.1 }), { code: 'minimum', row: 1 });
});

test('precision conflicts report the hypothetical rounded value without changing targets', () => {
  const values = { stock: 1, targets: [0.3, 0.25], volume: 1, increment: 0.1 };
  assert.throws(() => gradient(values), { code: 'minimum', row: 2, actual: parse('0.3'), deviation: parse('.05') });
  assert.throws(() => gradient({ ...values, targets: [0.24] }), error =>
    error.code === 'minimum' && String(error.actual) === '0.2' && String(error.deviation) === '-0.04');
  assert.throws(() => gradient({ ...values, volume: 0.55 }), { code: 'minimum', row: 1 });
  equal(gradient({ ...values, increment: 0.05 }).required, 0.55);
});
