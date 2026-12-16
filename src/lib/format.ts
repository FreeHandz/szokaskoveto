import { format, formatDistanceToNowStrict } from 'date-fns';
import { hu } from 'date-fns/locale';
import { toLocalNoon } from './day';

/** „dec. 16., szerda” */
export function formatDayLong(date: string): string {
  return format(toLocalNoon(date), 'MMM d., EEEE', { locale: hu });
}

/** „2026. dec. 16.” */
export function formatDayFull(date: string): string {
  return format(toLocalNoon(date), 'yyyy. MMM d.', { locale: hu });
}

/** ISO időbélyeg → „2026. dec. 16. 14:05” */
export function formatTimestamp(iso: string): string {
  return format(new Date(iso), 'yyyy. MMM d. HH:mm', { locale: hu });
}

/** ISO időbélyeg → „3 perce” */
export function formatAgo(iso: string): string {
  return `${formatDistanceToNowStrict(new Date(iso), { locale: hu })} ezelőtt`;
}

const numberFormatter = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 });
export function formatNumber(n: number): string {
  return numberFormatter.format(n);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${formatNumber(bytes / 1024)} kB`;
  return `${formatNumber(bytes / 1024 / 1024)} MB`;
}
