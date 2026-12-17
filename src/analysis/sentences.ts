// Magyar mondatok a találatokhoz.
import type { VariableDef } from './buildDailyTable';
import type { CorrResult, GroupResult, Result } from './analyze';
import { TIER_LABELS } from './analyze';

const nf = (x: number, d = 1) => new Intl.NumberFormat('hu-HU', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(x);

/** Névelő: „az” magánhangzóval kezdődő szó előtt, különben „a”. */
export function article(word: string): string {
  return /^[aáeéiíoóöőuúüű]/i.test(word.trim()) ? 'az' : 'a';
}

function lc(label: string): string {
  // Rövidítést (HRV) és többszavas nevet nagybetűs szóval (Body Battery) meghagyunk.
  if (/^[A-ZÁÉÍÓÖŐÚÜŰ]{2,}/.test(label) || /\s[A-ZÁÉÍÓÖŐÚÜŰ]/.test(label)) return label;
  return label.charAt(0).toLowerCase() + label.slice(1);
}

export function outcomePhrase(o: VariableDef): string {
  const l = lc(o.label);
  return `${article(l)} ${l}`;
}

function antecedentClause(a: VariableDef): string {
  if (a.id === 'computed:weekend') return 'hétvége volt';
  if (a.group === 'tag') return `a naplóban szerepelt: ${a.label}`;
  if (a.group === 'event') return `esemény volt: ${a.label}`;
  if (a.avoid) return `előfordult: ${a.label}`;
  return `megvolt: ${a.label}`;
}

export function lagWord(lag: number): string {
  return lag === 0 ? '' : lag === 1 ? 'előző nap ' : 'két nappal korábban ';
}

export function lagLabel(lag: number): string {
  return lag === 0 ? 'ugyanaznap' : lag === 1 ? '1 nappal később' : '2 nappal később';
}

function unitWord(o: VariableDef): string {
  if (o.unit === 'pont') return 'ponttal';
  if (o.unit === 'óra') return 'órával';
  if (o.unit === 'perc') return 'perccel';
  if (o.unit === 'bpm') return 'bpm-mel';
  if (o.unit === 'ms') return 'ms-mal';
  if (o.unit === 'db') return 'darabbal';
  if (o.unit === 'lépés') return 'lépéssel';
  return '';
}

/** Jobb vagy rosszabb-e a különbség (fordított skálánál a nagyobb a rosszabb). */
export function verdict(o: VariableDef, diff: number): 'jobb' | 'rosszabb' | null {
  if (o.group === 'computed' && o.id !== 'computed:todosDone') return null;
  if (diff === 0) return null;
  const higherIsBetter = !o.invert;
  return diff > 0 === higherIsBetter ? 'jobb' : 'rosszabb';
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** 0/1 eredmény (pl. tünet): hány százalékában fordult elő a két csoportban. */
function binaryGroupSentence(r: GroupResult, a: VariableDef, o: VariableDef): string {
  const when = r.lag === 0 ? '' : r.lag === 1 ? 'másnap ' : 'két nappal később ';
  return (
    `Azokon a napokon, amikor ${antecedentClause(a)}, ${when}„${o.label}” a napok ${pct(r.mean1)}-ában fordult elő, a többi napon ${pct(r.mean0)}-ában` +
    ` (${r.n1} vs. ${r.n0} nap).`
  );
}

export function groupSentence(r: GroupResult, a: VariableDef, o: VariableDef): string {
  if (o.kind === 'binary') return binaryGroupSentence(r, a, o);
  const dir = r.diff > 0 ? 'magasabb' : 'alacsonyabb';
  const v = verdict(o, r.diff);
  const digits = o.unit === 'lépés' ? 0 : 1;
  return (
    `Azokon a napokon, amikor ${lagWord(r.lag)}${antecedentClause(a)}, ${outcomePhrase(o)} átlagosan ${nf(Math.abs(r.diff), digits)} ${unitWord(o)} ${dir}` +
    ` (${nf(r.mean1, digits)} vs. ${nf(r.mean0, digits)}; ${r.n1} vs. ${r.n0} nap)` +
    (v && o.invert ? ` – ez ${v} állapot.` : '.')
  );
}

export function corrSentence(r: CorrResult, a: VariableDef, o: VariableDef): string {
  const al = lc(a.label);
  const dir = r.r > 0 ? 'magasabb' : 'alacsonyabb';
  const when = r.lag === 0 ? 'aznap' : r.lag === 1 ? 'másnap' : 'két nap múlva';
  const v = verdict(o, r.r);
  if (o.kind === 'binary') return `Minél nagyobb ${article(al)} ${al}${a.unit ? ` (${a.unit})` : ''}, annál ${r.r > 0 ? 'gyakoribb' : 'ritkább'} „${o.label}” ${when} (r = ${nf(r.r, 2)}; ${r.n} nap).`;
  return `Minél nagyobb ${article(al)} ${al}${a.unit ? ` (${a.unit})` : ''}, annál ${dir} ${outcomePhrase(o)} ${when} (r = ${nf(r.r, 2)}; ${r.n} nap)${v && o.invert ? ` – ez ${v} állapot.` : '.'}`;
}

export function resultSentence(r: Result, vars: Map<string, VariableDef>, withTier = true): string {
  const a = vars.get(r.antecedent)!;
  const o = vars.get(r.outcome)!;
  const s = r.type === 'group' ? groupSentence(r, a, o) : corrSentence(r, a, o);
  return r.tier === 'none' || !withTier ? s : `${s} ${TIER_LABELS[r.tier]}.`;
}
