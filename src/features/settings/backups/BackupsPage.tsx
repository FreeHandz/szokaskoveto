import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { autoSaver, indicatorLevel } from '../../../backup/autosave';
import { downloadExport, downloadText } from '../../../backup/export';
import { listFolderBackups, readFolderBackup, type FolderBackupEntry } from '../../../backup/folder';
import { buildBackupFile, serializeBackup } from '../../../backup/format';
import { importBackup, restoreSnapshot, type ImportMode } from '../../../backup/restore';
import { listSnapshots, SNAPSHOT_REASON_LABELS, takeSnapshot } from '../../../backup/snapshots';
import { parseBackupText, type ParseResult } from '../../../backup/validate';
import { getDb } from '../../../db/db';
import { formatDayFull, formatTimestamp } from '../../../lib/format';
import { useBackupStatus } from '../../../ui/hooks';
import { Icon } from '../../../ui/Icon';
import { Modal } from '../../../ui/Modal';
import { useToast } from '../../../ui/Toast';
import { BackupPreviewView } from './BackupPreviewView';
import { describeStatus } from './BackupIndicator';
import { PageHeader } from '../../../app/PageHeader';

interface PendingImport {
  source: string;
  result: ParseResult;
  /** Visszaállításnál csak csere, fájlimportnál csere vagy egyesítés. */
  allowMerge: boolean;
}

export function BackupsPage() {
  const status = useBackupStatus();
  const toast = useToast();
  const db = getDb();
  const snapshots = useLiveQuery(() => listSnapshots(db), [], []);
  const [folderBackups, setFolderBackups] = useState<FolderBackupEntry[] | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [confirmSnapshot, setConfirmSnapshot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const refreshFolder = useCallback(async () => {
    const dir = autoSaver.getFolder();
    setFolderBackups(dir ? await listFolderBackups(dir).catch(() => []) : null);
  }, []);

  useEffect(() => {
    void refreshFolder();
  }, [refreshFolder, status.folderState, status.lastSuccessAt]);

  const afterRestore = (snapshotId: string, message: string) => {
    toast.show(message, {
      undo: async () => {
        await restoreSnapshot(db, snapshotId);
        toast.show('Visszavonva: az előző állapot visszaállt.');
      },
    });
  };

  const applyPending = async (mode: ImportMode) => {
    if (!pending?.result.ok) return;
    setBusy(true);
    try {
      const res = await importBackup(db, pending.result.file, mode, pending.allowMerge ? 'before-import' : 'before-restore');
      setPending(null);
      afterRestore(
        res.snapshotId,
        mode === 'merge' && res.merge
          ? `Egyesítve: ${res.merge.added} új, ${res.merge.updated} frissített rekord.`
          : 'Az adatok visszaállítva. Előtte pillanatkép készült.',
      );
    } catch (e) {
      toast.show((e as Error).message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const onPickFolder = async () => {
    try {
      const latest = await autoSaver.pickFolder();
      await autoSaver.flush();
      toast.show(latest?.ok ? 'Mappa kiválasztva. A mappában korábbi mentés is van.' : 'Mappa kiválasztva, az első mentés elkészült.');
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') toast.show(`A mappa nem választható: ${(e as Error).message}`, { tone: 'error' });
    }
  };

  const onImportFile = async (file: File) => {
    const result = await parseBackupText(await file.text());
    setPending({ source: file.name, result, allowMerge: true });
  };

  const level = indicatorLevel(status);

  return (
    <div className="page">
      <PageHeader title="Mentések" back="/beallitasok" />

      <section className="card">
        <h2>
          <span className={`dot level-${level}`} aria-hidden="true" /> Mentési állapot
        </h2>
        <p>{describeStatus(status)}</p>
        {status.folderState === 'unsupported' ? (
          <p className="muted">
            Ez a böngésző nem tud automatikusan mappába menteni (ehhez asztali Chrome vagy Edge kell). Tölts le rendszeresen exportot;
            7 nap után az app emlékeztet.
          </p>
        ) : (
          <>
            {status.folderName && (
              <p>
                Mentési mappa: <strong>{status.folderName}</strong>
              </p>
            )}
            <p className="muted">
              Tipp: válassz egy mappát a Google Drive, Dropbox, OneDrive vagy iCloud Drive szinkronmappáján belül, így felhős másolat is
              lesz – az app maga nem kommunikál a felhővel.
            </p>
            <div className="row">
              <button className="btn btn-primary" onClick={onPickFolder}>
                <Icon name="folder" size={18} /> {status.folderName ? 'Másik mappa' : 'Mappa kiválasztása'}
              </button>
              {status.folderState === 'granted' && (
                <button
                  className="btn"
                  disabled={status.saving}
                  onClick={async () => {
                    await autoSaver.flush();
                    toast.show('Mentés kész.');
                  }}
                >
                  Mentés most
                </button>
              )}
              {status.folderName && (
                <button className="btn btn-ghost" onClick={() => autoSaver.forgetFolder()}>
                  Mappa leválasztása
                </button>
              )}
            </div>
          </>
        )}
      </section>

      <section className="card">
        <h2>Export és import</h2>
        <div className="row">
          <button
            className="btn"
            onClick={async () => {
              await downloadExport(db);
              toast.show('Export letöltve.');
            }}
          >
            <Icon name="download" size={18} /> Teljes export (JSON)
          </button>
          <button className="btn" onClick={() => fileInput.current?.click()}>
            <Icon name="upload" size={18} /> Import fájlból…
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void onImportFile(f);
            }}
          />
        </div>
        <p className="muted">Import előtt az app mindig pillanatképet készít, így egy rossz import is visszavonható.</p>
      </section>

      {folderBackups && (
        <section className="card">
          <h2>Mentések a mappában</h2>
          {folderBackups.length === 0 ? (
            <p className="muted">Még nincs mentés a mappában.</p>
          ) : (
            <ul className="list">
              {folderBackups.slice(0, 40).map((b) => (
                <li key={b.path} className="list-row">
                  <span>
                    {b.date ? `Napi mentés – ${formatDayFull(b.date)}` : 'Legfrissebb (latest.json)'}
                    <span className="muted small"> {b.path}</span>
                  </span>
                  <button
                    className="btn btn-small"
                    onClick={async () => {
                      const dir = autoSaver.getFolder();
                      if (!dir) return;
                      setPending({ source: b.path, result: await readFolderBackup(dir, b.path), allowMerge: false });
                    }}
                  >
                    Visszaállítás…
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card">
        <h2>Belső pillanatképek</h2>
        <p className="muted">
          Naponta az első megnyitáskor, valamint minden import és visszaállítás előtt készül egy, a böngésző adatbázisában. Az utolsó 30
          marad meg.
        </p>
        <div className="row">
          <button
            className="btn"
            onClick={async () => {
              await takeSnapshot(db, 'manual');
              toast.show('Pillanatkép elkészült.');
            }}
          >
            Pillanatkép most
          </button>
        </div>
        {snapshots.length === 0 ? (
          <p className="muted">Még nincs pillanatkép.</p>
        ) : (
          <ul className="list">
            {snapshots.map((s) => (
              <li key={s.id} className="list-row">
                <span>
                  {formatTimestamp(s.takenAt)} <span className="badge">{SNAPSHOT_REASON_LABELS[s.reason]}</span>
                  <span className="muted small"> {s.total} rekord</span>
                </span>
                <span className="row-tight">
                  <button
                    className="btn btn-small btn-ghost"
                    aria-label="Pillanatkép letöltése"
                    title="Letöltés fájlként"
                    onClick={async () => {
                      const snap = await db.snapshots.get(s.id);
                      if (!snap) return;
                      const file = await buildBackupFile(snap.data, new Date(snap.takenAt));
                      downloadText(`szokaskoveto-pillanatkep-${snap.takenAt.slice(0, 10)}.json`, serializeBackup(file));
                    }}
                  >
                    <Icon name="download" size={18} />
                  </button>
                  <button className="btn btn-small" onClick={() => setConfirmSnapshot(s.id)}>
                    Visszaállítás…
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        title={pending?.allowMerge ? 'Import' : 'Visszaállítás'}
        open={!!pending}
        onClose={() => !busy && setPending(null)}
        actions={
          pending?.result.ok ? (
            <>
              <button className="btn" onClick={() => setPending(null)} disabled={busy}>
                Mégse
              </button>
              {pending.allowMerge && (
                <button className="btn" onClick={() => applyPending('merge')} disabled={busy}>
                  Egyesítés
                </button>
              )}
              <button className="btn btn-danger" onClick={() => applyPending('replace')} disabled={busy}>
                {pending.allowMerge ? 'Csere' : 'Visszaállítás'}
              </button>
            </>
          ) : (
            <button className="btn" onClick={() => setPending(null)}>
              Bezárás
            </button>
          )
        }
      >
        <p className="muted small">{pending?.source}</p>
        {pending?.result.ok ? (
          <>
            <BackupPreviewView preview={pending.result.preview} />
            <p>
              {pending.allowMerge ? (
                <>
                  <strong>Csere:</strong> a jelenlegi adatok helyére ez kerül. <strong>Egyesítés:</strong> rekordonként a frissebb
                  változat marad meg.
                </>
              ) : (
                'A jelenlegi adatok helyére ez a mentés kerül.'
              )}{' '}
              Előtte pillanatkép készül, így visszavonható.
            </p>
          </>
        ) : (
          <p className="error" role="alert">
            {pending && !pending.result.ok && pending.result.error} Semmi nem változott.
          </p>
        )}
      </Modal>

      <Modal
        title="Pillanatkép visszaállítása"
        open={!!confirmSnapshot}
        onClose={() => setConfirmSnapshot(null)}
        actions={
          <>
            <button className="btn" onClick={() => setConfirmSnapshot(null)}>
              Mégse
            </button>
            <button
              className="btn btn-danger"
              onClick={async () => {
                const id = confirmSnapshot!;
                setConfirmSnapshot(null);
                try {
                  const res = await restoreSnapshot(db, id);
                  afterRestore(res.snapshotId, 'A pillanatkép visszaállítva. Előtte újabb pillanatkép készült.');
                } catch (e) {
                  toast.show((e as Error).message, { tone: 'error' });
                }
              }}
            >
              Visszaállítás
            </button>
          </>
        }
      >
        <p>A jelenlegi adatok helyére a pillanatkép tartalma kerül. Előtte a mostani állapotról is pillanatkép készül.</p>
      </Modal>
    </div>
  );
}
