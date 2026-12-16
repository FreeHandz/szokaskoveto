// Szabadnap / beteg nap: a sorozatokat nem szakítja meg, és kimarad az elemzésből.
import type { DayOffKind } from './types';
import { getSetting, setSetting } from './repo';

export type DayOffs = Record<string, DayOffKind>;

export const DAY_OFF_LABELS: Record<DayOffKind, string> = {
  sick: 'Beteg nap',
  travel: 'Utazás',
  vacation: 'Szabadság',
  rest: 'Pihenőnap',
};

export async function setDayOff(date: string, kind: DayOffKind | null): Promise<() => Promise<void>> {
  const all = await getSetting<DayOffs>('dayOffs', {});
  const before = all[date] ?? null;
  const next = { ...all };
  if (kind) next[date] = kind;
  else delete next[date];
  await setSetting('dayOffs', next);
  return async () => {
    const cur = { ...(await getSetting<DayOffs>('dayOffs', {})) };
    if (before) cur[date] = before;
    else delete cur[date];
    await setSetting('dayOffs', cur);
  };
}

export function offSet(offs: DayOffs | undefined): Set<string> {
  return new Set(Object.keys(offs ?? {}));
}
