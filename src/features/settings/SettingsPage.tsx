import { InstallHint } from './InstallHint';
import { formatAgo } from '../../lib/format';
import { EMPTY_STATUS, type SyncConfig, type SyncStatus } from '../../sync/controller';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { autoSaver, indicatorLevel } from '../../backup/autosave';
import { APP_VERSION } from '../../backup/format';
import { setSetting } from '../../db/repo';
import { CURRENT_SCHEMA_VERSION } from '../../db/schema';
import { DEFAULT_DAY_BOUNDARY, parseHHmm } from '../../lib/day';
import { formatBytes } from '../../lib/format';
import { requestPersistence, storageEstimate, type PersistState } from '../../lib/storage';
import { useBackupStatus, useLocal, useSetting } from '../../ui/hooks';
import { Icon } from '../../ui/Icon';
import { useToast } from '../../ui/Toast';
import { describeStatus } from './backups/BackupIndicator';

export type ThemeSetting = 'system' | 'light' | 'dark';

export function SettingsPage() {
  const status = useBackupStatus();
  const boundary = useSetting('dayBoundary', DEFAULT_DAY_BOUNDARY);
  const theme = useSetting<ThemeSetting>('theme', 'system');
  const persist = useLocal<PersistState | null>('persistState', null);
  const toast = useToast();
  const [boundaryDraft, setBoundaryDraft] = useState(boundary);
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null);

  useEffect(() => setBoundaryDraft(boundary), [boundary]);
  useEffect(() => {
    void storageEstimate().then(setEstimate);
  }, []);

  const saveBoundary = async (value: string) => {
    const minutes = parseHHmm(value);
    if (minutes === null || minutes > 12 * 60) {
      toast.show('A nap határa 00:00 és 12:00 közötti időpont lehet.', { tone: 'error' });
      setBoundaryDraft(boundary);
      return;
    }
    if (value !== boundary) {
      await setSetting('dayBoundary', value);
      autoSaver.setDayBoundary(value);
      toast.show(`A nap mostantól ${value}-kor ér véget.`);
    }
  };

  const syncCfg = useLocal<SyncConfig | null>('syncConfig', null);
  const syncStatus = useLocal<SyncStatus>('syncStatus', EMPTY_STATUS);

  return (
    <div className="page">
      <div className="page-header">
        <h1>Beállítások</h1>
      </div>

      <InstallHint />

      <nav className="card settings-links" aria-label="Beállítások">
        <Link to="/beallitasok/mentesek" className="settings-link">
          <Icon name="shield" />
          <span>
            <strong>Mentések</strong>
            <span className="muted small">
              <span className={`dot level-${indicatorLevel(status)}`} aria-hidden="true" /> {describeStatus(status)}
            </span>
          </span>
          <Icon name="chevron" className="chev" />
        </Link>
        <Link to="/beallitasok/szinkron" className="settings-link">
          <Icon name="shield" />
          <span>
            <strong>Szinkron eszközök között</strong>
            <span className="muted small">{syncCfg ? (syncStatus.lastError ? 'Hiba: ' + syncStatus.lastError : syncStatus.lastSyncAt ? `Bekapcsolva · utoljára ${formatAgo(syncStatus.lastSyncAt)}` : 'Bekapcsolva') : 'Telefon és gép ugyanazokkal az adatokkal, titkosítva'}</span>
          </span>
          <Icon name="chevron" className="chev" />
        </Link>
        <Link to="/beallitasok/szokasok" className="settings-link">
          <Icon name="today" />
          <span>
            <strong>Szokások</strong>
            <span className="muted small">Felvétel, szerkesztés, sorrend, archiválás</span>
          </span>
          <Icon name="chevron" className="chev" />
        </Link>
        <Link to="/beallitasok/naplo" className="settings-link">
          <Icon name="journal" />
          <span>
            <strong>Napló és egészségadatok</strong>
            <span className="muted small">Skálák, címkék, automatikus szokások, Garmin-mezők, emlékeztetők</span>
          </span>
          <Icon name="chevron" className="chev" />
        </Link>
        <Link to="/beallitasok/elemzes" className="settings-link">
          <Icon name="insights" />
          <span>
            <strong>Elemzés: napi pontszám, küszöbök</strong>
            <span className="muted small">Mi számít találatnak; fejlesztői mód és mintaadat</span>
          </span>
          <Icon name="chevron" className="chev" />
        </Link>
        <Link to="/beallitasok/kuka" className="settings-link">
          <Icon name="trash" />
          <span>
            <strong>Kuka</strong>
            <span className="muted small">Törölt elemek visszaállítása 30 napig</span>
          </span>
          <Icon name="chevron" className="chev" />
        </Link>
      </nav>

      {persist === 'denied' && (
        <div className="banner banner-yellow" role="alert">
          <span>
            A böngésző nem engedélyezte a tartós tárhelyet, így szűkös helynél törölheti az adatokat. Telepítsd az appot (PWA), vagy
            engedélyezd a webhelynek a tárhelyet, és tarts bekapcsolva a mappába mentést.
          </span>
          <button
            className="btn btn-small"
            onClick={async () => {
              const r = await requestPersistence();
              toast.show(r === 'persisted' ? 'Tartós tárhely engedélyezve.' : 'A böngésző továbbra sem engedélyezte.');
            }}
          >
            Újrapróbálás
          </button>
        </div>
      )}

      <section className="card">
        <h2>Nap határa</h2>
        <p className="muted">Az ennél korábban (éjfél után) bevitt adatok még az előző naphoz tartoznak.</p>
        <label className="field">
          <span>A nap vége</span>
          <input
            type="time"
            value={boundaryDraft}
            onChange={(e) => setBoundaryDraft(e.target.value)}
            onBlur={(e) => saveBoundary(e.target.value)}
          />
        </label>
      </section>

      <section className="card">
        <h2>Téma</h2>
        <div className="segmented" role="radiogroup" aria-label="Téma">
          {(
            [
              ['system', 'Rendszer'],
              ['light', 'Világos'],
              ['dark', 'Sötét'],
            ] as const
          ).map(([value, label]) => (
            <button key={value} role="radio" aria-checked={theme === value} className={theme === value ? 'active' : ''} onClick={() => setSetting('theme', value)}>
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Névjegy</h2>
        <dl className="kv">
          <dt>Verzió</dt>
          <dd>
            {APP_VERSION} (adatséma: {CURRENT_SCHEMA_VERSION})
          </dd>
          <dt>Tartós tárhely</dt>
          <dd>{persist === 'persisted' ? 'engedélyezve' : persist === 'denied' ? 'nincs engedélyezve' : 'nem támogatott'}</dd>
          {estimate && (
            <>
              <dt>Foglalt hely</dt>
              <dd>
                {formatBytes(estimate.usage)} / {formatBytes(estimate.quota)}
              </dd>
            </>
          )}
        </dl>
      </section>
    </div>
  );
}
