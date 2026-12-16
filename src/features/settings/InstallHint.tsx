import { setLocal } from '../../db/repo';
import { isIOS, isStandalone } from '../../lib/platform';
import { useLocal } from '../../ui/hooks';

/** iPhone-on, Safariban: rövid útmutató a főképernyőre telepítéshez. Telepítve vagy elrejtve nem látszik. */
export function InstallHint() {
  const dismissed = useLocal<boolean>('installHintDismissed', false);
  if (dismissed || !isIOS() || isStandalone()) return null;
  return (
    <section className="card install-hint" aria-label="Telepítés iPhone-ra">
      <h2>Tedd ki a főképernyőre</h2>
      <ol className="steps small">
        <li>
          Koppints Safariban a <strong>Megosztás</strong> gombra (négyzet felfelé mutató nyíllal).
        </li>
        <li>
          Válaszd a <strong>Hozzáadás a Főképernyőhöz</strong> pontot, majd a Hozzáadás gombot.
        </li>
        <li>Ezután saját ikonnal, teljes képernyőn, internet nélkül is fut, és küldhet emlékeztető-értesítést.</li>
      </ol>
      <p className="muted small">
        A főképernyőre tett app külön tárhelyet kap: ha Safariban már vannak adataid, előtte kapcsold be a szinkront (vagy tölts le exportot), és a telepített appban jelentkezz be ugyanazzal a fiókkal.
      </p>
      <button className="btn btn-ghost btn-small" onClick={() => setLocal('installHintDismissed', true)}>
        Elrejtés
      </button>
    </section>
  );
}
