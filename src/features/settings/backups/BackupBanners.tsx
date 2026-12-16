import { useState } from 'react';
import { autoSaver, isStale } from '../../../backup/autosave';
import { downloadExport } from '../../../backup/export';
import { getDb } from '../../../db/db';
import { useBackupStatus } from '../../../ui/hooks';
import { Modal } from '../../../ui/Modal';
import { useToast } from '../../../ui/Toast';

/** A fejléc alatti figyelmeztető sávok: engedély, régi export, biztonsági fék. */
export function BackupBanners() {
  const s = useBackupStatus();
  const toast = useToast();
  const [confirmBrake, setConfirmBrake] = useState(false);

  if (s.blocked) {
    return (
      <div className="banner banner-red" role="alert">
        <span>
          Biztonsági fék: az adatbázisban sokkal kevesebb rekord van ({s.blocked.newTotal}), mint a legutóbbi mentésben (
          {s.blocked.previousTotal}). A latest.json nem íródott felül; az új állapot a(z) <code>{s.blocked.savedAs}</code> fájlba került.
        </span>
        <button className="btn btn-small" onClick={() => setConfirmBrake(true)}>
          Döntés…
        </button>
        <Modal
          title="Felülírod a mentést?"
          open={confirmBrake}
          onClose={() => setConfirmBrake(false)}
          actions={
            <>
              <button className="btn" onClick={() => setConfirmBrake(false)}>
                Mégse
              </button>
              <button
                className="btn btn-danger"
                onClick={async () => {
                  setConfirmBrake(false);
                  await autoSaver.overrideBrake();
                  toast.show('A mentés felülírva a jelenlegi állapottal.');
                }}
              >
                Igen, felülírom
              </button>
            </>
          }
        >
          <p>
            Ha szándékosan töröltél sok adatot, felülírhatod a latest.json-t a jelenlegi állapottal. Ha nem tudod, miért lett
            kevesebb az adat, inkább állítsd vissza a legutóbbi mentést a Mentések oldalon.
          </p>
          <p>A régi latest.json tartalma a napi mentésekben akkor is megmarad.</p>
        </Modal>
      </div>
    );
  }

  if (s.folderState === 'prompt' || s.folderState === 'denied') {
    return (
      <div className="banner banner-yellow">
        <span>A böngésző újra engedélyt kér a mentési mappához ({s.folderName}).</span>
        <button
          className="btn btn-small btn-primary"
          onClick={async () => {
            const ok = await autoSaver.resumePermission().catch(() => false);
            toast.show(ok ? 'A mentés folytatódik.' : 'Az engedély nélkül a mappába mentés szünetel.', { tone: ok ? 'info' : 'error' });
          }}
        >
          Mentés folytatása
        </button>
      </div>
    );
  }

  if ((s.folderState === 'unsupported' || s.folderState === 'none') && isStale(s.lastExternalBackupAt)) {
    return (
      <div className="banner banner-yellow">
        <span>
          {s.lastExternalBackupAt ? 'Az utolsó külső mentés 7 napnál régebbi.' : 'Még nem készült külső mentés.'}
          {s.folderState === 'none' && ' Válassz mentési mappát a Beállításokban, vagy tölts le egy exportot.'}
        </span>
        <button
          className="btn btn-small btn-primary"
          onClick={async () => {
            await downloadExport(getDb());
            toast.show('Export letöltve.');
          }}
        >
          Export letöltése
        </button>
      </div>
    );
  }
  return null;
}
