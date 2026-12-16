// Statisztikai alapfüggvények: átlag, szórás, Cohen-féle d, Welch-próba, Benjamini–Hochberg, Spearman.
// Külső könyvtár nélkül, hogy a Web Workerben is kicsi és gyors legyen.

export function mean(xs: number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Korrigált (n − 1) minta-variancia. */
export function variance(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) ** 2;
  return s / (xs.length - 1);
}

/** Cohen-féle d közös (pooled) szórással. */
export function cohenD(a: number[], b: number[]): number {
  const n1 = a.length;
  const n0 = b.length;
  if (n1 < 2 || n0 < 2) return 0;
  const sp = Math.sqrt(((n1 - 1) * variance(a) + (n0 - 1) * variance(b)) / (n1 + n0 - 2));
  if (sp === 0) return 0;
  return (mean(a) - mean(b)) / sp;
}

// ---- t-eloszlás a regularizált nem teljes béta-függvénnyel (Numerical Recipes) ----

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const ci of c) ser += ci / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betaCf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularizált nem teljes béta-függvény, I_x(a, b). */
export function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betaCf(a, b, x)) / a : 1 - (bt * betaCf(b, a, 1 - x)) / b;
}

/** Kétoldali p-érték t statisztikához df szabadságfokkal. */
export function tTwoSidedP(t: number, df: number): number {
  if (!Number.isFinite(t)) return 0;
  if (df <= 0) return 1;
  return incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

export interface WelchResult {
  t: number;
  df: number;
  p: number;
}

export function welchTest(a: number[], b: number[]): WelchResult {
  const n1 = a.length;
  const n0 = b.length;
  if (n1 < 2 || n0 < 2) return { t: 0, df: 0, p: 1 };
  const v1 = variance(a) / n1;
  const v0 = variance(b) / n0;
  const se = Math.sqrt(v1 + v0);
  const diff = mean(a) - mean(b);
  if (se === 0) return { t: diff === 0 ? 0 : Infinity, df: n1 + n0 - 2, p: diff === 0 ? 1 : 0 };
  const t = diff / se;
  const df = (v1 + v0) ** 2 / (v1 ** 2 / (n1 - 1) + v0 ** 2 / (n0 - 1));
  return { t, df, p: tTwoSidedP(t, df) };
}

/** Benjamini–Hochberg-korrekció: a bemeneti sorrendben adja vissza a korrigált p-értékeket (q). */
export function benjaminiHochberg(ps: number[]): number[] {
  const m = ps.length;
  const order = ps.map((p, i) => [p, i] as const).sort((x, y) => x[0] - y[0]);
  const q = new Array<number>(m);
  let min = 1;
  for (let k = m - 1; k >= 0; k--) {
    const [p, i] = order[k];
    min = Math.min(min, (p * m) / (k + 1));
    q[i] = min;
  }
  return q;
}

/** Rangok, holtversenynél átlagranggal (1-től). */
export function ranks(xs: number[]): number[] {
  const idx = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
    i = j + 1;
  }
  return r;
}

export function pearson(x: number[], y: number[]): number {
  const n = x.length;
  if (n < 3) return 0;
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return 0;
  return sxy / Math.sqrt(sxx * syy);
}

export interface CorrResult {
  r: number;
  n: number;
  p: number;
}

/** Spearman-féle rangkorreláció, p-érték t-közelítéssel. */
export function spearman(x: number[], y: number[]): CorrResult {
  const n = x.length;
  if (n < 4) return { r: 0, n, p: 1 };
  const r = pearson(ranks(x), ranks(y));
  if (Math.abs(r) >= 1) return { r, n, p: 0 };
  const t = r * Math.sqrt((n - 2) / (1 - r * r));
  return { r, n, p: tTwoSidedP(t, n - 2) };
}

/** Harmadokra (tercilisekre) bontás: a változó értéke szerint három egyenlő csoport, mindegyikben az eredmény átlaga. */
export function terciles(x: number[], y: number[]): Array<{ from: number; to: number; mean: number; n: number }> {
  const pairs = x.map((v, i) => [v, y[i]] as const).sort((a, b) => a[0] - b[0]);
  const n = pairs.length;
  if (n < 6) return [];
  const out = [];
  for (let g = 0; g < 3; g++) {
    const part = pairs.slice(Math.round((g * n) / 3), Math.round(((g + 1) * n) / 3));
    out.push({ from: part[0][0], to: part[part.length - 1][0], mean: mean(part.map((p) => p[1])), n: part.length });
  }
  return out;
}
