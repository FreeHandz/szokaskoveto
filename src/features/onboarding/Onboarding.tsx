import { useState } from 'react';
import { autoSaver } from '../../backup/autosave';
import { isFolderBackupSupported } from '../../backup/folder';
import { importBackup } from '../../backup/restore';
import type { ParseResult } from '../../backup/validate';
import { getDb } from '../../db/db';
import { seedDefaults } from '../../db/defaults';
import { setSetting } from '../../db/repo';
import { SuggestionPicker } from '../habits/SuggestionPicker';
import { BackupPreviewView } from '../settings/backups/BackupPreviewView';
import { RemindersSection } from '../settings/JournalSettingsPage';

type Step = 'welcome' | 'folder' | 'restore' | 'habits' | 'reminders';

/** Első indítás: üdvözlés → mentési mappa → korábbi mentés visszaállítása, ha van → szokásjavaslatok → emlékeztetők. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>('welcome');
  const [found, setFound] = useState<ParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const supported = isFolderBackupSupported();

  const finish = async (restored: boolean) => {
    if (!restored) {
      await seedDefaults();
      setStep('habits');
      return;
    }
    await complete();
  };

  const complete = async () => {
    setBusy(true);
    try {
      await setSetting('onboardingDone', true);
      await autoSaver.flush();
      onDone();
    } finally {
      setBusy(false);
    }
  };

  const pickFolder = async () => {
    setError(null);
    try {
      const latest = await autoSaver.pickFolder();
      if (latest) {
        setFound(latest);
        setStep('restore');
      } else {
        await finish(false);
      }
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') setError(`A mappa nem választható: ${(e as Error).message}`);
    }
  };

  const restore = async () => {
    if (!found?.ok) return;
    setBusy(true);
    try {
      await importBackup(getDb(), found.file, 'replace', 'before-restore');
      await finish(true);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="onboarding">
      <div className="onboarding-card card">
        {step === 'welcome' && (
          <>
            <h1>Szia!</h1>
            <p className="lead">
              Ez az app a napi szokásaidat, az esti állapotodat és a teendőidet követi, hogy kiderüljön, mi jár együtt a jó és a rossz
              napjaiddal. Minden adat a saját gépeden marad.
            </p>
            <button className="btn btn-primary btn-large" onClick={() => setStep('folder')}>
              Kezdjük
            </button>
          </>
        )}

        {step === 'folder' && (
          <>
            <h1>Mentési mappa</h1>
            {supported ? (
              <>
                <p>
                  Válassz egy mappát, ahová az app minden változás után automatikusan ment. Ha a mappa a Google Drive, Dropbox, OneDrive
                  vagy iCloud Drive szinkronmappájában van, felhős másolatod is lesz.
                </p>
                <p className="muted">Ha korábban már használtad az appot, válaszd ugyanazt a mappát: a mentést egy lépésben visszaállíthatod.</p>
                <div className="stack">
                  <button className="btn btn-primary btn-large" onClick={pickFolder} disabled={busy}>
                    Mappa kiválasztása
                  </button>
                  <button className="btn btn-ghost" onClick={() => finish(false)} disabled={busy}>
                    Most kihagyom
                  </button>
                </div>
                <p className="muted small">Kihagyás esetén a mentésjelző sárga marad, amíg nem választasz mappát vagy nem exportálsz.</p>
              </>
            ) : (
              <>
                <p>
                  Ez a böngésző nem tud automatikusan mappába menteni (ehhez asztali Chrome vagy Edge kell). Az app emlékeztetni fog, ha 7
                  napja nem töltöttél le exportot; a Beállítások → Mentések oldalon bármikor letöltheted vagy betöltheted.
                </p>
                <button className="btn btn-primary btn-large" onClick={() => finish(false)} disabled={busy}>
                  Rendben
                </button>
              </>
            )}
          </>
        )}

        {step === 'restore' && found && (
          <>
            <h1>Korábbi mentés</h1>
            {found.ok ? (
              <>
                <p>A mappában van egy korábbi mentés. Visszaállítod?</p>
                <BackupPreviewView preview={found.preview} />
                <div className="stack">
                  <button className="btn btn-primary btn-large" onClick={restore} disabled={busy}>
                    Visszaállítás
                  </button>
                  <button className="btn btn-ghost" onClick={() => finish(false)} disabled={busy}>
                    Új kezdés (a mentés a mappában marad)
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="error">A mappában lévő mentés nem olvasható: {found.error}</p>
                <p className="muted">A fájlhoz az app nem nyúl. Kezdhetsz újat, vagy később a Mentések oldalon egy napi mentést tölthetsz be.</p>
                <button className="btn btn-primary" onClick={() => finish(false)} disabled={busy}>
                  Új kezdés
                </button>
              </>
            )}
          </>
        )}

        {step === 'habits' && (
          <>
            <h1>Szokások</h1>
            <p>Válassz néhányat a javaslatok közül – egy koppintással kijelölheted őket. Később bármikor felvehetsz sajátot is.</p>
            <SuggestionPicker onDone={() => setStep('reminders')} doneLabel="Felvétel és tovább" skipLabel="Most nem, majd később" />
          </>
        )}

        {step === 'reminders' && (
          <>
            <h1>Emlékeztetők</h1>
            <p>Mikor kérjen az app esti naplót és reggeli check-int? Később a Beállításokban módosíthatod.</p>
            <RemindersSection embedded />
            <div className="row">
              <button className="btn btn-primary" disabled={busy} onClick={() => complete()}>
                Kezdés
              </button>
            </div>
          </>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
