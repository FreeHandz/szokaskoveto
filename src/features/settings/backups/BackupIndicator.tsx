import { Link } from 'react-router-dom';
import { indicatorLevel, type BackupStatus } from '../../../backup/autosave';
import { formatAgo } from '../../../lib/format';
import { useBackupStatus } from '../../../ui/hooks';

export function describeStatus(s: BackupStatus): string {
  if (s.blocked) return 'Biztonsági fék: a mentés vár a jóváhagyásodra';
  if (s.lastError) return s.lastError;
  if (s.folderState === 'granted') {
    if (s.saving) return 'Mentés folyamatban…';
    return s.lastSuccessAt ? `Mentve a mappába ${formatAgo(s.lastSuccessAt)}` : 'Mappa aktív';
  }
  if (s.folderState === 'prompt' || s.folderState === 'denied') return 'A mentéshez újra engedély kell';
  if (s.lastExternalBackupAt) return `Utolsó export ${formatAgo(s.lastExternalBackupAt)}`;
  return 'Még nincs külső mentés';
}

/** Fejléc-jelző: zöld = rendben, sárga = figyelmet kér, piros = hiba. */
export function BackupIndicator() {
  const status = useBackupStatus();
  const level = indicatorLevel(status);
  const text = describeStatus(status);
  return (
    <Link to="/beallitasok/mentesek" className={`backup-indicator level-${level}`} title={text} aria-label={`Mentés: ${text}`}>
      <span className="dot" aria-hidden="true" />
      <span className="backup-indicator-text">{level === 'green' ? 'Mentve' : level === 'yellow' ? 'Mentés' : 'Hiba'}</span>
    </Link>
  );
}
