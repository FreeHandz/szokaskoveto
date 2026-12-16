import { Link } from 'react-router-dom';
import { EMPTY_STATUS, type SyncConfig, type SyncStatus } from '../../sync/controller';
import { useLocal } from '../../ui/hooks';

/** Csak tartós hibánál jelez (pl. lejárt token, hibás jelszó); offline állapotban nem zavar. */
export function SyncBanner() {
  const cfg = useLocal<SyncConfig | null>('syncConfig', null);
  const s = useLocal<SyncStatus>('syncStatus', EMPTY_STATUS);
  if (!cfg || !s.lastError || /internetkapcsolat|átmenetileg|egyszerre/.test(s.lastError)) return null;
  return (
    <div className="banner banner-yellow" role="status">
      <span>Szinkron: {s.lastError}</span>
      <Link className="btn btn-small" to="/beallitasok/szinkron">
        Beállítás
      </Link>
    </div>
  );
}
