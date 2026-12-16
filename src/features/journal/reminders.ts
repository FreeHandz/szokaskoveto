import { useEffect } from 'react';
import { getDb } from '../../db/db';
import { getLocal, setLocal } from '../../db/repo';
import { DEFAULT_DAY_BOUNDARY, logicalDate, parseHHmm, wallClock } from '../../lib/day';
import { useNow, useSetting } from '../../ui/hooks';
import { activeMetrics, ratedCount } from './useJournal';

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * Böngészőértesítés az esti és reggeli időpontban, ha az app nyitva van és a bejegyzés még nincs kitöltve.
 * Naponta egyszer szól (a localState-ben jegyzi meg).
 */
export function useReminderNotifications() {
  const enabled = useSetting('notificationsEnabled', false);
  const evening = useSetting('eveningReminder', '20:00');
  const morning = useSetting('morningReminder', '08:00');
  const boundary = useSetting('dayBoundary', DEFAULT_DAY_BOUNDARY);
  const now = useNow(60_000);

  useEffect(() => {
    if (!enabled || !notificationsSupported() || Notification.permission !== 'granted') return;
    const minutes = wallClock(now).minutes;
    const date = logicalDate(now, boundary);
    const check = async (kind: 'evening' | 'morning', time: string, title: string, body: string) => {
      const at = parseHHmm(time);
      if (at === null || minutes < at) return;
      if (kind === 'morning' && minutes >= 12 * 60) return;
      const key = `notified-${kind}`;
      if ((await getLocal<string | null>(key, null)) === date) return;
      const entry = await getDb().journalEntries.where('[date+kind]').equals([date, kind]).first();
      const metrics = await activeMetrics(kind);
      if (ratedCount(metrics, entry?.deletedAt ? undefined : entry) === metrics.length) return;
      await setLocal(key, date);
      const n = new Notification(title, { body, icon: './icon-192.png', tag: key });
      n.onclick = () => {
        window.focus();
        location.hash = kind === 'evening' ? '#/naplo/esti' : '#/';
      };
    };
    void check('evening', evening, 'Esti napló', 'Kb. egy perc: hogy telt a nap?');
    void check('morning', morning, 'Reggeli check-in', 'Hogy aludtál?');
  }, [enabled, evening, morning, boundary, now]);
}
