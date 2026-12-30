// Integer ratios keep concentration conversions and volume balances exact.
// Rounding is applied only when formatting a result.
function fail(code, details) {
  throw Object.assign(new RangeError(code), { code }, details);
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

class Ratio {
  constructor(n, d = 1n) {
    if (d <= 0n) fail('positive');
    const divisor = gcd(n < 0n ? -n : n, d);
    this.n = n / divisor;
    this.d = d / divisor;
    Object.freeze(this);
  }
  add(b) { return new Ratio(this.n * b.d + this.d * b.n, this.d * b.d); }
  sub(b) { return new Ratio(this.n * b.d - this.d * b.n, this.d * b.d); }
  mul(b) { return new Ratio(this.n * b.n, this.d * b.d); }
  div(b) { return new Ratio(this.n * b.d, this.d * b.n); }
  toString() { return this.d === 1n ? String(this.n) : format(this, 30); }
  toJSON() { return this.toString(); }
}

const ZERO = new Ratio(0n);
const ONE = new Ratio(1n);
const MAX_ROWS = 96;
const pow10 = exp => 10n ** BigInt(exp);

// No digit grouping or partially parsed values. German and French fields also
// accept a decimal comma. Machine values and exports use a decimal point.
export function parse(value, locale = 'en') {
  if (value instanceof Ratio) {
    if (value.n < 0n) fail('number');
    return value;
  }
  if (typeof value !== 'number' && typeof value !== 'string') fail('number');
  let text = String(value).trim();
  if (text.length > 64) fail('number');
  if (/^(de|fr)(-|$)/i.test(locale)) text = text.replace(',', '.');
  const match = /^(\d*\.?\d+)(?:[eE]([+-]?\d{1,3}))?$/.exec(text);
  if (!match || Math.abs(Number(match[2] || 0)) > 100) fail('number');
  const [whole, fraction = ''] = match[1].split('.');
  const scale = fraction.length - Number(match[2] || 0);
  const n = BigInt(whole + fraction);
  return scale < 0 ? new Ratio(n * pow10(-scale)) : new Ratio(n, pow10(scale));
}

function positive(value) {
  const x = parse(value);
  if (!x.n) fail('positive');
  return x;
}

function integer(value) {
  const x = positive(value);
  if (x.d !== 1n) fail('integer');
  return x;
}

export function compare(a, b) {
  const x = a instanceof Ratio ? a : parse(a);
  const y = b instanceof Ratio ? b : parse(b);
  const diff = x.n * y.d - y.n * x.d;
  return diff < 0n ? -1 : diff > 0n ? 1 : 0;
}

// Round once, half up at the requested significant digit. Scientific notation
// avoids displaying tiny, nonzero quantities as zero.
export function format(value, digits = 10) {
  if (!Number.isInteger(digits) || digits < 1 || digits > 30) fail('integer');
  const { n, d } = value instanceof Ratio ? value : parse(value);
  if (n === 0n) return '0';
  if (n < 0n) return '-' + format(new Ratio(-n, d), digits);
  let exp = String(n).length - String(d).length;
  if (n * pow10(Math.max(0, -exp)) < d * pow10(Math.max(0, exp))) exp--;
  const places = digits - 1 - exp;
  const scaled = n * pow10(Math.max(0, places));
  const divisor = d * pow10(Math.max(0, -places));
  let text = String((2n * scaled + divisor) / (2n * divisor));
  if (text.length > digits) exp++;
  text = text.replace(/0+$/, '');
  if (exp < -6 || exp > 20) {
    const mantissa = text.length > 1 ? text[0] + '.' + text.slice(1) : text;
    return mantissa + 'e' + exp;
  }
  if (exp < 0) return '0.' + '0'.repeat(-1 - exp) + text;
  if (text.length <= exp + 1) return text.padEnd(exp + 1, '0');
  return text.slice(0, exp + 1) + '.' + text.slice(exp + 1);
}

// Canonical units are mg, mL, g/L and mol/L. Neither HPLC area nor a mass
// spectrum's m/z is a conversion factor between the two concentration scales.
const units = {
  mg: ['mass', ONE], 'µg': ['mass', parse('1e-3')],
  mL: ['volume', ONE], 'µL': ['volume', parse('1e-3')],
  'mg/mL': ['g/L', ONE], 'µg/mL': ['g/L', parse('1e-3')], 'g/L': ['g/L', ONE],
  M: ['mol/L', ONE], mM: ['mol/L', parse('1e-3')],
  'µM': ['mol/L', parse('1e-6')], nM: ['mol/L', parse('1e-9')],
};

function unit(value) {
  const key = String(value).replace(/^(μ|u|mc(?=g))/, 'µ');
  if (!Object.hasOwn(units, key)) fail('unit');
  return units[key];
}

export function convert(value, from, to, mw) {
  const [source, fromScale] = unit(from);
  const [target, toScale] = unit(to);
  let amount = parse(value).mul(fromScale);
  if (source !== target) {
    if (!source.endsWith('/L') || !target.endsWith('/L')) fail('unit');
    if (mw == null || mw === '') fail('mw');
    const molarMass = positive(mw);
    amount = source === 'mol/L' ? amount.mul(molarMass) : amount.div(molarMass);
  }
  return amount.div(toScale);
}

/** Supply exactly two of mass (mg), volume (mL), concentration (mg/mL). */
export function solve({ mass, volume, concentration }) {
  if ([mass, volume, concentration].filter(x => x != null).length !== 2) fail('inputs');
  const m = mass == null ? null : positive(mass);
  const v = volume == null ? null : positive(volume);
  const c = concentration == null ? null : positive(concentration);
  return { mass: m ?? v.mul(c), volume: v ?? m.div(c), concentration: c ?? m.div(v) };
}

export function factorTargets(start, factor, count) {
  const rows = integer(count);
  if (rows.n > MAX_ROWS) fail('integer');
  const divisor = positive(factor);
  if (compare(divisor, ONE) <= 0) fail('factor');
  const targets = [positive(start)];
  // A long fractional factor raised to 95 powers can create thousand-digit
  // ratios. Bound the work in the interactive form, never round the factor.
  const limit = pow10(1024);
  while (targets.length < rows.n) {
    const next = targets.at(-1).div(divisor);
    if (next.n >= limit || next.d >= limit) fail('number');
    targets.push(next);
  }
  return targets;
}

function checkTransfer(row, position, minimum, increment) {
  for (const volume of [row.draw, row.add]) {
    if (volume.n && minimum && compare(volume, minimum) < 0) fail('minimum', { row: position });
  }
  if (!increment) return;
  // A measurement increment is a separate constraint from a minimum amount.
  // Diagnose the first affected row without propagating a rounded target.
  const steps = row.draw.div(increment);
  if (steps.d === 1n && row.add.div(increment).d === 1n) return;
  const nearest = new Ratio((2n * steps.n + steps.d) / (2n * steps.d));
  const rounded = nearest.mul(increment);
  if (compare(rounded, row.volume) > 0 || row.volume.div(increment).d !== 1n) {
    fail('minimum', { row: position });
  }
  const actual = row.source.mul(rounded).div(row.volume);
  fail('minimum', { row: position, actual, deviation: actual.sub(row.target) });
}

/**
 * Concentrations share a unit, as do all volumes. volume is the amount to
 * retain at each level after downstream transfers, either uniform or per row.
 * used and remaining refer only to the original stock.
 */
export function gradient({ stock, targets, volume, mode = 'parallel', available, minimum, increment }) {
  if (mode !== 'parallel' && mode !== 'serial') fail('inputs');
  if (!Array.isArray(targets) || !targets.length || targets.length > MAX_ROWS) fail('integer');
  if (Array.isArray(volume) && volume.length !== targets.length) fail('inputs');
  const initial = positive(stock);
  const inventory = available == null ? null : parse(available);
  const limit = minimum == null ? null : parse(minimum);
  const step = increment == null ? null : positive(increment);
  const rows = Array.from(targets, (value, i) => ({
    target: positive(value), retained: positive(Array.isArray(volume) ? volume[i] : volume),
  }));
  rows.forEach((row, i) => {
    row.source = mode === 'serial' && i ? rows[i - 1].target : initial;
    if (compare(row.target, row.source) > 0) fail('target', { row: i + 1 });
  });

  // Work backwards so a transfer is included once in its source volume.
  let forward = ZERO;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    row.forward = forward;
    row.volume = row.retained.add(forward);
    row.draw = row.volume.mul(row.target).div(row.source);
    row.add = row.volume.sub(row.draw);
    if (mode === 'serial') forward = row.draw;
  }

  let required = ZERO;
  let firstShort;
  rows.forEach((row, i) => {
    checkTransfer(row, i + 1, limit, step);
    if (mode === 'parallel' || i === 0) required = required.add(row.draw);
    row.used = required;
    row.remaining = inventory?.sub(required) ?? null;
    if (row.remaining?.n < 0n) firstShort ??= i + 1;
  });
  if (firstShort) fail('stock', { row: firstShort, shortfall: required.sub(inventory) });
  return { rows, required, remaining: inventory?.sub(required) ?? null };
}
