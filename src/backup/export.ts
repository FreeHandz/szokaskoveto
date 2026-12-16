import type { AppDB } from '../db/db';
import { logicalDate } from '../lib/day';
import { autoSaver } from './autosave';
import { buildBackupFile, serializeBackup } from './format';
import { collectData } from './snapshots';

export function downloadText(filename: string, text: string, type = 'application/json') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Teljes JSON-export letöltése. */
export async function downloadExport(db: AppDB): Promise<void> {
  const now = new Date();
  const file = await buildBackupFile(await collectData(db), now);
  downloadText(`szokaskoveto-export-${logicalDate(now)}.json`, serializeBackup(file));
  await autoSaver.recordExport();
}
