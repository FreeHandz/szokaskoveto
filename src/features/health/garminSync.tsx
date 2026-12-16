import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { garminNeedsAttention, syncGarminFolder, type GarminStatus } from '../../backup/garminFolder';
import { autoSaver } from '../../backup/autosave';
import { setLocal } from '../../db/repo';
import { formatAgo, formatTimestamp } from '../../lib/format';
import { useBackupStatus, useLocal } from '../../ui/hooks';

const HOUR = 3_600_000;

export async function runGarminSync(): Promise<GarminStatus | null> {
  const dir = autoSaver.getFolder();
  if (!dir) return null;
  try {
    const s = await syncGarminFolder(dir);
    await setLocal('garminStatus', s);
    return s;
  } catch (e) {
    // A mappa olvasási hibája sem akadályozhatja az appot.
    console.warn('Garmin-mappa beolvasása sikertelen', e);
    return null;
  }
}

/** Induláskor (amint a mentési mappa elérhető) és óránként beolvassa a garmin/ mappát. */
export function useGarminSync() {
  const backup = useBackupStatus();
  const granted = backup.folderState === 'granted';
  useEffect(() => {
    if (!granted) return;
    void runGarminSync();
    const id = setInterval(() => void runGarminSync(), HOUR);
    return () => clearInterval(id);
  }, [granted]);
}

export function GarminBanner() {
  const s = useLocal<GarminStatus | null>('garminStatus', null);
  if (!garminNeedsAttention(s)) return null;
  return (
    <div className="banner banner-yellow" role="status">
      <span>
        Garmin-szinkron: {s!.lastSuccessAt ? `utoljára ${formatAgo(s!.lastSuccessAt)} futott sikeresen` : 'még nem futott sikeresen'}
        {s!.error ? ` · hiba: ${s!.error}` : ''}. Az app ettől függetlenül működik; addig kézzel is beviheted az adatokat.
      </span>
      <Link className="btn btn-small" to="/naplo?nezet=egeszseg">
        Bevitel kézzel
      </Link>
    </div>
  );
}

export function GarminStatusInfo() {
  const s = useLocal<GarminStatus | null>('garminStatus', null);
  const backup = useBackupStatus();
  if (backup.folderState !== 'granted') return <p className="muted small">A garmin/ mappát az app a mentési mappában keresi; ehhez be kell állítani a mappába mentést.</p>;
  if (!s?.present)
    return (
      <p className="muted small">
        Nincs garmin/ mappa a mentési mappában, így az automatikus szinkron nincs használatban. Beállítása: <code>tools/garmin_sync/README.md</code>.
      </p>
    );
  return (
    <dl className="kv small">
      <dt>Utolsó sikeres futás</dt>
      <dd>{s.lastSuccessAt ? formatTimestamp(s.lastSuccessAt) : 'még nem volt'}</dd>
      <dt>Szkript hibája</dt>
      <dd>{s.error ?? 'nincs'}</dd>
      <dt>Az app utolsó beolvasása</dt>
      <dd>
        {formatTimestamp(s.checkedAt)}
        {s.importedDays ? ` (${s.importedDays} nap frissült)` : ''}
      </dd>
      {s.badFiles.length > 0 && (
        <>
          <dt>Hibás fájlok</dt>
          <dd>{s.badFiles.join(', ')}</dd>
        </>
      )}
    </dl>
  );
}
