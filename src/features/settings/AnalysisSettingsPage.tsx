import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { DEFAULT_THRESHOLDS, type Thresholds } from '../../analysis/analyze';
import { SAMPLE_EFFECTS } from '../../analysis/sampleData';
import { useDate } from '../../app/DateContext';
import { PageHeader } from '../../app/PageHeader';
import { getDb } from '../../db/db';
import { countSample, insertSample, removeSample } from '../../db/sample';
import { setLocal, setSetting } from '../../db/repo';
import { useLocal, useSetting } from '../../ui/hooks';
import { useToast } from '../../ui/Toast';

const FIELDS: Array<[keyof Thresholds, string, 'int' | 'num']> = [
  ['strongMinN', 'Erős: legalább ennyi nap mindkét csoportban', 'int'],
  ['strongD', 'Erős: |d| legalább', 'num'],
  ['strongR', 'Erős: |r| legalább', 'num'],
  ['strongP', 'Erős: korrigált p kisebb, mint', 'num'],
  ['mediumMinN', 'Közepes: legalább ennyi nap', 'int'],
  ['mediumD', 'Közepes: |d| legalább', 'num'],
  ['mediumR', 'Közepes: |r| legalább', 'num'],
  ['mediumP', 'Közepes: korrigált p kisebb, mint', 'num'],
  ['watchMinN', 'Érdemes figyelni: legalább ennyi nap', 'int'],
  ['watchD', 'Érdemes figyelni: |d| legalább', 'num'],
];

export function AnalysisSettingsPage() {
  const stored = useSetting<Thresholds>('analysisThresholds', DEFAULT_THRESHOLDS);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const toast = useToast();
  useEffect(() => setDraft(Object.fromEntries(FIELDS.map(([k]) => [k, String({ ...DEFAULT_THRESHOLDS, ...stored }[k]).replace('.', ',')]))), [stored]);

  const save = async () => {
    const next = { ...DEFAULT_THRESHOLDS };
    for (const [k, , kind] of FIELDS) {
      const v = Number((draft[k] ?? '').replace(',', '.'));
      if (!Number.isFinite(v) || v < 0 || (kind === 'int' && !Number.isInteger(v))) {
        toast.show(`Hibás érték: ${FIELDS.find((f) => f[0] === k)![1]}`, { tone: 'error' });
        return;
      }
      next[k] = v;
    }
    await setSetting('analysisThresholds', next);
    toast.show('Küszöbök mentve.');
  };

  return (
    <div className="page">
      <PageHeader title="Elemzés beállításai" back="/beallitasok" />
      <DayScoreSection />
      <section className="card">
        <p className="muted small">
          Ezek döntik el, mi jelenik meg találatként. Lazább küszöbökkel több, de megbízhatatlanabb találat lesz. A d a két csoport különbsége szórásegységben, az r a rangkorreláció.
        </p>
        <div className="threshold-grid">
          {FIELDS.map(([k, label]) => (
            <label key={k} className="field">
              <span>{label}</span>
              <input className="narrow" inputMode="decimal" value={draft[k] ?? ''} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <div className="row">
          <button className="btn btn-primary" onClick={save}>
            Mentés
          </button>
          <button className="btn btn-ghost" onClick={() => setSetting('analysisThresholds', DEFAULT_THRESHOLDS)}>
            Alapértelmezés visszaállítása
          </button>
        </div>
      </section>
      <DevTools />
    </div>
  );
}

/** Fejlesztői mód: 90 nap mintaadat beépített összefüggésekkel, egy gombbal eltávolítható. */
function DevTools() {
  const dev = useLocal('devMode', false);
  const { today } = useDate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const sampleCount = useLiveQuery(() => countSample(), [], 0);
  return (
    <section className="card">
      <h2>Fejlesztői mód</h2>
      <label className="check-row">
        <input type="checkbox" checked={dev} onChange={(e) => setLocal('devMode', e.target.checked)} />
        <span>Fejlesztői eszközök megjelenítése</span>
      </label>
      {dev && (
        <>
          <p className="muted small">
            90 nap realisztikus mintaadat, hogy az elemzés azonnal kipróbálható legyen. A mintaadat soha nem kerül a mentésbe, és a valódi adatot nem írja felül (ahol
            már van bejegyzés, ott kimarad). Beépített összefüggések:
          </p>
          <ul className="small">
            {SAMPLE_EFFECTS.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          <div className="row">
            <button
              className="btn"
              disabled={busy || sampleCount > 0}
              onClick={async () => {
                setBusy(true);
                try {
                  const n = await insertSample(today);
                  toast.show(`${n} minta rekord létrehozva.`);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Mintaadat generálása (90 nap)
            </button>
            <button
              className="btn btn-danger"
              disabled={busy || sampleCount === 0}
              onClick={async () => {
                setBusy(true);
                try {
                  const n = await removeSample();
                  toast.show(`${n} minta rekord eltávolítva.`);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Mintaadat eltávolítása{sampleCount ? ` (${sampleCount})` : ''}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Saját napi pontszám: a kiválasztott skálák normált átlaga, külön eredményváltozóként. */
function DayScoreSection() {
  const chosen = useSetting<string[]>('dayScoreMetrics', []);
  const metrics = useLiveQuery(async () => (await getDb().journalMetrics.orderBy('order').toArray()).filter((m) => !m.deletedAt && !m.archivedAt)) ?? [];
  if (!metrics.length) return null;
  const toggle = (id: string) => setSetting('dayScoreMetrics', chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <section className="card">
      <h2>Saját napi pontszám</h2>
      <p className="muted small">
        Válaszd ki, mi alkot egy jó napot. Az elemzés ezek 0–100-ra számolt átlagára is keres összefüggést, és ez az alapja a kulcsszavas nézetnek. A fordított skálák (pl. stressz) automatikusan megfordulnak.
      </p>
      <div className="check-grid">
        {metrics.map((m) => (
          <label key={m.id} className="check-row">
            <input type="checkbox" checked={chosen.includes(m.id)} onChange={() => toggle(m.id)} />
            <span>
              {m.name} <span className="muted small">({m.kind === 'morning' ? 'reggel' : 'este'})</span>
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}
