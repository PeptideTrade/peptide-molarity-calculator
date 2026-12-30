# Peptide Molarity & Dilution Calculator

[Open the web calculator](https://peptidetrade.net/tools/molarity-calculator) · v1.0.0 · Developed and maintained by [peptidetrade.net](https://peptidetrade.net/)

This dependency-free JavaScript module converts between mass concentration and molarity. It also solves mass–volume equations and checks the stock volume required to retain a given volume at each level of a dilution series.

## Reproduce a calculation

Save this example as `example.mjs` beside `index.mjs` and run `node example.mjs` with Node.js 22 or later. The values are fictional.

```js
import { convert, factorTargets, format, gradient } from './index.mjs';

const stock = convert('0.5', 'mg/mL', 'µM', '1250');
console.log(format(stock)); // 400
console.log(format(convert(stock, 'µM', 'nM'))); // 400000

const series = gradient({
  stock, targets: factorTargets('200', '2', 2), volume: '1', mode: 'serial'
});
console.log(format(series.required));       // 0.75
console.log(format(series.rows[0].volume)); // 1.5
```

Here, 0.5 mg/mL equals 0.5 g/L. Dividing by 1250 g/mol gives 0.0004 mol/L, or 400 µM. For the two targets, the original stock balance in µM and mL is `400 × 0.75 = 200 × 1 + 100 × 1`. The first serial level accounts for 1 mL retained plus 0.5 mL passed forward.

## Inputs and limits

- `convert(value, from, to, mw)` accepts mg and µg, mL and µL, mg/mL, µg/mL, g/L, M, mM, µM and nM. Only conversion between mass concentration and molarity requires the **average molar mass in g/mol** of the chemical form represented by the mass. A mass spectrum's m/z cannot supply that value.
- `solve({ mass, volume, concentration })` takes exactly two positive values in mg, final mL and mg/mL.
- `factorTargets(start, factor, count)` generates 1–96 positive targets by successive division. The factor must exceed one.
- `gradient` accepts 1–96 targets. Keep all concentrations in one unit and all volumes in one unit. Input `volume` is the amount retained per level, either a single value or a list. The default `parallel` mode uses the original stock for every row. The `serial` mode accounts for onward transfers. Each target must be at most its source concentration. The calculation assumes conserved solute and additive volumes.
- Optional `available`, `minimum` and `increment` values test inventory and measurement constraints. Infeasible inputs raise a `RangeError` with a `code` and, where applicable, a one-based `row`.

Use decimal strings to avoid prior floating-point rounding. Pass the exact ratios between functions and use `format` for display. Run `node --test index.test.mjs` to check conversions, conservation and input limits.

## Reference

[BIPM, The International System of Units (SI)](https://www.bipm.org/en/publications/si-brochure) defines the measurement units and prefixes. The [reference cases](https://peptidetrade.net/tools/lab-calculator-checks.csv) for this module are labelled `molarity`.

## Citation and license

peptidetrade.net. (2026). *Peptide Molarity & Dilution Calculator* (Version 1.0.0) [Computer software]. Zenodo. [https://doi.org/10.5281/zenodo.25795206](https://doi.org/10.5281/zenodo.25795206)

[GitHub release](https://github.com/PeptideTrade/peptide-molarity-calculator/releases/tag/v1.0.0) · [Citation metadata](CITATION.cff)

The [MIT License](LICENSE) covers the source, tests and documentation in this repository. PeptideTrade retains its trademark and logo rights. Linked websites and third-party material remain subject to their own terms.
