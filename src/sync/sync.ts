// Szinkron az eszközök között: letöltés → rekordszintű egyesítés (az újabb módosítás nyer,
// a törlés is szinkronizálódik) → feltöltés, ha a helyi állapot eltér a távolitól.
// Ütközésnél (közben másik eszköz írt) elölről kezdi. Adatot soha nem töröl: az első
// csatlakozás előtt pillanatkép készül, és a GitHub-tároló története minden állapotot megőriz.
import { buildBackupFile, checksumOf, serializeBackup, stripSampleData } from '../backup/format';
import { mergeData, type MergeStats } from '../backup/restore';
import { collectData, takeSnapshot } from '../backup/snapshots';
import { parseBackupText } from '../backup/validate';
import type { AppDB } from '../db/db';
import { CURRENT_SCHEMA_VERSION } from '../db/schema';
import type { BackupData } from '../db/types';
import { decryptText, encryptText, type EncryptedBlob } from './crypto';
import { ConflictError, type RemoteStore } from './github';

export const SYNC_FORMAT = 'szokaskoveto-sync';

interface SyncEnvelope {
  format: typeof SYNC_FORMAT;
  version: 1;
  schemaVersion: number;
  updatedAt: string;
  device: string;
  encrypted: boolean;
  /** Titkosítva: EncryptedBlob; különben a mentésfájl szövege. */
  payload: EncryptedBlob | string;
}

export interface SyncOptions {
  passphrase: string | null;
  device: string;
  /** Csatlakozott-e már ez az eszköz (az első egyesítés előtt pillanatkép készül). */
  joined: boolean;
  now?: () => Date;
}

export interface SyncResult {
  merged: MergeStats | null;
  pushed: boolean;
  /** Távoli fájl még nem volt: ez az eszköz hozta létre. */
  created: boolean;
}

export class SyncError extends Error {}

async function decodeRemote(text: string, passphrase: string | null): Promise<{ data: BackupData; env: SyncEnvelope }> {
  let env: SyncEnvelope;
  try {
    env = JSON.parse(text) as SyncEnvelope;
  } catch {
    throw new SyncError('A szinkronfájl sérült (nem JSON). A GitHub-tároló előzményeiből visszaállítható.');
  }
  if (env.format !== SYNC_FORMAT) throw new SyncError('A tárolóban lévő fájl nem a Szokáskövető szinkronfájlja.');
  if (env.schemaVersion > CURRENT_SCHEMA_VERSION) throw new SyncError('A szinkronfájlt egy újabb appverzió írta. Frissítsd az appot ezen az eszközön (töltsd újra az oldalt).');
  let backupText: string;
  if (env.encrypted) {
    if (!passphrase) throw new SyncError('A szinkronfájl titkosított: add meg a titkosító jelszót a Szinkron beállításainál.');
    backupText = await decryptText(env.payload as EncryptedBlob, passphrase);
  } else backupText = env.payload as string;
  const parsed = await parseBackupText(backupText);
  if (!parsed.ok) throw new SyncError(`A szinkronfájl nem tölthető be: ${parsed.error}`);
  return { data: parsed.file.data, env };
}

async function encode(data: BackupData, opts: SyncOptions, now: Date, salt?: string): Promise<string> {
  const text = serializeBackup(await buildBackupFile(data, now));
  const env: SyncEnvelope = {
    format: SYNC_FORMAT,
    version: 1,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: now.toISOString(),
    device: opts.device,
    encrypted: !!opts.passphrase,
    payload: opts.passphrase ? await encryptText(text, opts.passphrase, salt) : text,
  };
  return JSON.stringify(env);
}

export async function syncOnce(db: AppDB, remote: RemoteStore, opts: SyncOptions): Promise<SyncResult> {
  const now = opts.now ?? (() => new Date());
  for (let attempt = 0; attempt < 4; attempt++) {
    const file = await remote.get();
    let merged: MergeStats | null = null;
    let remoteSum: string | null = null;
    let salt: string | undefined;
    if (file) {
      const { data, env } = await decodeRemote(file.text, opts.passphrase);
      if (env.encrypted && opts.passphrase) salt = (env.payload as EncryptedBlob).salt;
      // Első csatlakozáskor pillanatkép a helyi adatokról, mielőtt bármi beolvad.
      if (!opts.joined && attempt === 0) await takeSnapshot(db, 'before-import', now());
      merged = await mergeData(db, data);
      remoteSum = env.encrypted === !!opts.passphrase ? await checksumOf(data) : null;
    }
    const local = stripSampleData(await collectData(db));
    if (remoteSum && remoteSum === (await checksumOf(local))) return { merged, pushed: false, created: false };
    try {
      await remote.put(await encode(local, opts, now(), salt), file?.sha ?? null, `Szinkron: ${opts.device}`);
      return { merged, pushed: true, created: !file };
    } catch (e) {
      if (e instanceof ConflictError) continue;
      throw e;
    }
  }
  throw new SyncError('Több eszköz szinkronizált egyszerre; hamarosan újra próbálom.');
}
