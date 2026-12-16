import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import { PageHeader } from '../../app/PageHeader';
import { getDb } from '../../db/db';
import { writeHealth, type ImportSummary } from '../../db/healthImport';
import { setSetting } from '../../db/repo';
import { formatDayLong } from '../../lib/format';
import { useSetting } from '../../ui/hooks';
import { useToast } from '../../ui/Toast';
import { buildPreview, cellKey, guessMapping, headerKey, parseCsv, type Mapping, type ParsedCsv, type Preview, type Target } from './csv';
import { formatHealthValue, HEALTH_FIELDS } from './fields';

interface CsvPreset {
  name: string;
  key: string;
  mapping: Mapping;
}

const TARGET_LABELS: Array<[Target, string]> = [
  ['ignore', '— kihagyás —'],
  ['date', 'Dátum'],
  ...HEALTH_FIELDS.map((f) => [f.key, f.label] as [Target, string]),
];

const fieldDef = (k: string) => HEALTH_FIELDS.find((f) => f.key === k)!;

export function CsvImportPage() {
  const { today } = useDate();
  const toast = useToast();
  const presets = useSetting<CsvPreset[]>('csvPresets', []);
  const [fileName, setFileName] = useState('');
  const [csv, setCsv] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<Mapping>([]);
  const [presetName, setPresetName] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [overwrite, setOverwrite] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const preset = csv ? presets.find((p) => p.key === headerKey(csv.headers)) : undefined;

  const load = async (file: File) => {
    setError(null);
    setPreview(null);
    setResult(null);
    const text = await file.text();
    const parsed = parseCsv(text);
    if (parsed.headers.length < 2 || parsed.rows.length === 0) {
      setError('A fájl nem tűnik CSV-táblázatnak (legalább egy fejléc és egy adatsor kell).');
      setCsv(null);
      return;
    }
    setFileName(file.name);
    setCsv(parsed);
    const p = presets.find((x) => x.key === headerKey(parsed.headers));
    setMapping(p && p.mapping.length === parsed.headers.length ? p.mapping : guessMapping(parsed.headers));
  };

  const makePreview = async () => {
    if (!csv) return;
    if (!mapping.includes('date')) {
      setError('Jelöld ki, melyik oszlop a dátum.');
      return;
    }
    setError(null);
    const existing = await getDb().healthDaily.toArray();
    setPreview(buildPreview(csv, mapping, existing, today));
    setOverwrite(new Set());
  };

  const doImport = async () => {
    if (!preview) return;
    const writes = preview.rows.map((r) => ({ date: r.date, values: Object.fromEntries(r.cells.map((c) => [c.field, c.value])) }));
    const r = await writeHealth(writes, 'csv', overwrite);
    setResult(r);
    toast.show(`Import kész: ${r.days} nap, ${r.fields} érték.`);
  };

  const savePreset = async () => {
    if (!csv || !presetName.trim()) return;
    const next = presets.filter((p) => p.key !== headerKey(csv.headers)).concat({ name: presetName.trim(), key: headerKey(csv.headers), mapping });
    await setSetting('csvPresets', next);
    setPresetName('');
    toast.show('Előbeállítás mentve. Legközelebb ennél a fejlécnél magától betöltődik.');
  };

  const allConflicts = preview?.rows.flatMap((r) => r.cells.filter((c) => c.manualConflict).map((c) => cellKey(r.date, c.field))) ?? [];

  return (
    <div className="page">
      <PageHeader title="Egészségadatok CSV-ből" back="/beallitasok/naplo" />
      <section className="card">
        <h2>1. Fájl kiválasztása</h2>
        <p className="muted small">
          Bármilyen CSV működik, például a Garmin Connect webes jelentéseiből letöltött fájl. Az elválasztót (pontosvessző, vessző, tab), a dátum- és
          számformátumot (tizedesvessző is) az app felismeri.
        </p>
        <input type="file" accept=".csv,text/csv,.txt" aria-label="CSV-fájl" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {csv && (
        <section className="card">
          <h2>2. Oszlopok hozzárendelése</h2>
          <p className="muted small">
            {fileName}: {csv.rows.length} sor.{' '}
            {preset ? (
              <strong>Előbeállítás betöltve: {preset.name}</strong>
            ) : (
              'A hozzárendelést az oszlopnevek alapján kitaláltam; ellenőrizd.'
            )}
          </p>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Oszlop</th>
                  <th scope="col">Példa</th>
                  <th scope="col">Mező</th>
                </tr>
              </thead>
              <tbody>
                {csv.headers.map((h, i) => (
                  <tr key={i}>
                    <th scope="row">{h}</th>
                    <td className="muted">{csv.rows.slice(0, 2).map((r) => r[i]).filter(Boolean).join(' · ')}</td>
                    <td>
                      <select
                        value={mapping[i] ?? 'ignore'}
                        aria-label={`${h} oszlop mezője`}
                        onChange={(e) => {
                          const next = [...mapping];
                          const t = e.target.value as Target;
                          // Egy mező csak egy oszlophoz tartozhat.
                          if (t !== 'ignore') next.forEach((x, j) => x === t && (next[j] = 'ignore'));
                          next[i] = t;
                          setMapping(next);
                          setPreview(null);
                        }}
                      >
                        {TARGET_LABELS.map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button className="btn btn-primary" onClick={makePreview}>
              Előnézet
            </button>
            <input value={presetName} placeholder="Előbeállítás neve" aria-label="Előbeállítás neve" maxLength={40} onChange={(e) => setPresetName(e.target.value)} />
            <button className="btn" disabled={!presetName.trim()} onClick={savePreset}>
              Hozzárendelés mentése
            </button>
          </div>
        </section>
      )}

      {preview && !result && (
        <section className="card">
          <h2>3. Előnézet</h2>
          <p className="muted small">
            {preview.rows.length} nap új vagy eltérő adattal
            {preview.badDates.length ? `, ${preview.badDates.length} sor kimarad (nem értelmezhető vagy jövőbeli dátum: ${preview.badDates.slice(0, 3).map((b) => b.text || 'üres').join(', ')}${preview.badDates.length > 3 ? '…' : ''})` : ''}.
            {preview.conflicts > 0 && ` ${preview.conflicts} kézzel bevitt értéket a fájl máshogy tartalmaz: ezeket alapból nem írom felül, de egyenként vagy egyszerre bejelölheted.`}
          </p>
          {preview.conflicts > 0 && (
            <label className="check-row">
              <input
                type="checkbox"
                checked={overwrite.size === allConflicts.length}
                onChange={(e) => setOverwrite(e.target.checked ? new Set(allConflicts) : new Set())}
              />
              <span>Minden ütköző kézi érték felülírása</span>
            </label>
          )}
          {preview.rows.length === 0 ? (
            <p>Nincs mit importálni: minden érték megegyezik a meglévővel.</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Nap</th>
                    <th scope="col">Értékek</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 200).map((r) => (
                    <tr key={r.date}>
                      <th scope="row">{formatDayLong(r.date).split(',')[0]}</th>
                      <td className="preview-cells">
                        {r.cells.map((c) => {
                          const def = fieldDef(c.field);
                          const k = cellKey(r.date, c.field);
                          return c.manualConflict ? (
                            <label key={c.field} className="preview-cell conflict">
                              <input
                                type="checkbox"
                                checked={overwrite.has(k)}
                                aria-label={`${r.date} ${def.label} felülírása`}
                                onChange={(e) => {
                                  const s = new Set(overwrite);
                                  if (e.target.checked) s.add(k);
                                  else s.delete(k);
                                  setOverwrite(s);
                                }}
                              />
                              {def.label}: {formatHealthValue(def, c.value)} <span className="muted">(kézi: {formatHealthValue(def, c.existing)})</span>
                            </label>
                          ) : (
                            <span key={c.field} className="preview-cell">
                              {def.label}: {formatHealthValue(def, c.value)}
                              {c.existing !== undefined && <span className="muted"> (volt: {formatHealthValue(def, c.existing)})</span>}
                            </span>
                          );
                        })}
                        {r.invalid.map((x) => (
                          <span key={x.field} className="preview-cell invalid">
                            {fieldDef(x.field).label}: „{x.text}” nem értelmezhető
                          </span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="row">
            <button className="btn btn-primary" disabled={preview.rows.length === 0} onClick={doImport}>
              Import
            </button>
          </div>
        </section>
      )}

      {result && (
        <section className="card" role="status">
          <h2>Import kész</h2>
          <p>
            {result.days} nap, {result.fields} érték került be.
            {result.skippedManual ? ` ${result.skippedManual} kézzel bevitt érték változatlan maradt.` : ''}
          </p>
          <Link to="/naplo?nezet=egeszseg" className="btn">
            Egészségadatok megtekintése
          </Link>
        </section>
      )}
    </div>
  );
}
