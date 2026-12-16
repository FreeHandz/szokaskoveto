// Kulcsszavak a szabad szövegből: mely szavak gyakoribbak a jó, illetve a rossz napokon.
// Egyszerű szógyakoriság, gépi tanulás nélkül.

const STOPWORDS = new Set(
  (
    'a az és is nem de hogy meg ma még már csak egy volt van lesz lett mert ha akkor aztán után előtt mint vagy sem ' +
    'én te ő mi ti ők engem nekem velem nagyon kicsit egész elég sok kevés jó rossz most itt ott ez azt ezt amit ami ' +
    'kell lehet tudtam tudok voltam vagyok lettem sikerült nap napot napom este reggel délután délelőtt utána így úgy ' +
    'fel le ki be el át vissza össze rá oda ide hát igen persze aki ahol amikor mikor miért mert pedig viszont'
  ).split(/\s+/),
);

export function tokenize(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
  return [...new Set(words)]; // naponta egyszer számít
}

export interface KeywordStat {
  word: string;
  /** Hány jó / rossz / összes napon fordult elő. */
  good: number;
  bad: number;
  total: number;
  /** A jó napok aránya mínusz a rossz napok aránya, százalékpontban. */
  diff: number;
}

export interface KeywordResult {
  goodWords: KeywordStat[];
  badWords: KeywordStat[];
  goodDays: number;
  badDays: number;
  textDays: number;
}

/**
 * @param texts dátum → a nap szövege
 * @param scores dátum → a nap pontszáma (jó/rossz: felső és alsó harmad)
 */
export function keywordStats(texts: Map<string, string>, scores: Map<string, number>, minDays = 3): KeywordResult {
  const days = [...texts.keys()].filter((d) => scores.has(d) && texts.get(d)!.trim());
  const sorted = days.map((d) => scores.get(d)!).sort((a, b) => a - b);
  const empty = { goodWords: [], badWords: [], goodDays: 0, badDays: 0, textDays: days.length };
  if (days.length < 9) return empty;
  const lowCut = sorted[Math.floor(sorted.length / 3) - 1];
  const highCut = sorted[Math.ceil((sorted.length * 2) / 3)];
  const good = days.filter((d) => scores.get(d)! >= highCut && scores.get(d)! > lowCut);
  const bad = days.filter((d) => scores.get(d)! <= lowCut && scores.get(d)! < highCut);
  if (!good.length || !bad.length) return empty;
  const goodSet = new Set(good);
  const badSet = new Set(bad);
  const counts = new Map<string, { good: number; bad: number; total: number }>();
  for (const d of days) {
    for (const w of tokenize(texts.get(d)!)) {
      const c = counts.get(w) ?? { good: 0, bad: 0, total: 0 };
      c.total++;
      if (goodSet.has(d)) c.good++;
      if (badSet.has(d)) c.bad++;
      counts.set(w, c);
    }
  }
  const stats: KeywordStat[] = [];
  for (const [word, c] of counts) {
    if (c.total < minDays) continue;
    const diff = Math.round((c.good / good.length - c.bad / bad.length) * 100);
    stats.push({ word, ...c, diff });
  }
  return {
    goodWords: stats.filter((s) => s.diff > 0 && s.good >= 2).sort((a, b) => b.diff - a.diff || b.total - a.total).slice(0, 12),
    badWords: stats.filter((s) => s.diff < 0 && s.bad >= 2).sort((a, b) => a.diff - b.diff || b.total - a.total).slice(0, 12),
    goodDays: good.length,
    badDays: bad.length,
    textDays: days.length,
  };
}
