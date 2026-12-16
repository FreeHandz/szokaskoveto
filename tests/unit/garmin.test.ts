import { beforeEach, describe, expect, it } from 'vitest';
import { garminNeedsAttention, syncGarminFolder } from '../../src/backup/garminFolder';
import type { AppDB } from '../../src/db/db';
import { writeHealth } from '../../src/db/healthImport';
import { setHealthField } from '../../src/db/journal';
import {
  buildPreview,
  detectDateOrder,
  guessMapping,
  parseCsv,
  parseDate,
  parseDuration,
  parseNumber,
  parseTime,
} from '../../src/features/health/csv';
import { freshDb, MemDir } from './helpers';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});

describe('CSV elemzés és formátumok', () => {
  it('elválasztó, idézőjel, BOM', () => {
    const p = parseCsv('﻿Dátum;Lépések;"Megjegyzés; idézőjellel"\r\n2026.12.15.;"12 345";"azt mondta ""jó"""\r\n\r\n');
    expect(p.delimiter).toBe(';');
    expect(p.headers).toEqual(['Dátum', 'Lépések', 'Megjegyzés; idézőjellel']);
    expect(p.rows).toEqual([['2026.12.15.', '12 345', 'azt mondta "jó"']]);
    expect(parseCsv('Date,Steps\n2026-12-15,"8,123"').rows).toEqual([['2026-12-15', '8,123']]);
  });

  it('oszlopok felismerése magyar és angol Garmin-nevekből', () => {
    expect(guessMapping(['Dátum', 'Alvási pontszám', 'Alvás időtartama', 'Nyugalmi pulzus', 'Éjszakai HRV-átlag', 'Átlagos stresszszint', 'Body Battery max', 'Lépések', 'Egyéb'])).toEqual([
      'date',
      'sleepScore',
      'sleepMinutes',
      'restingHr',
      'hrv',
      'avgStress',
      'bodyBatteryMax',
      'steps',
      'ignore',
    ]);
    expect(guessMapping(['Date', 'Sleep Score', 'Sleep Duration', 'Bedtime', 'Wake Time', 'Resting Heart Rate', 'Steps'])).toEqual([
      'date',
      'sleepScore',
      'sleepMinutes',
      'bedTime',
      'wakeTime',
      'restingHr',
      'steps',
    ]);
  });

  it('dátumformátumok', () => {
    expect(parseDate('2026-12-16')).toBe('2026-12-16');
    expect(parseDate('2026. 12. 16.')).toBe('2026-12-16');
    expect(parseDate('2026. dec. 16.')).toBe('2026-12-16');
    expect(parseDate('16.12.2026')).toBe('2026-12-16');
    expect(parseDate('12/16/2026', 'mdy')).toBe('2026-12-16');
    expect(parseDate('Dec 16, 2026')).toBe('2026-12-16');
    expect(parseDate('Dec 16', 'dmy', 2026)).toBe('2026-12-16');
    expect(parseDate('2026-02-30')).toBeNull();
    expect(parseDate('valami')).toBeNull();
    expect(detectDateOrder(['03/04/2026', '12/25/2026'])).toBe('mdy');
    expect(detectDateOrder(['25/12/2026'])).toBe('dmy');
  });

  it('számok, időtartam, időpont', () => {
    expect(parseNumber('12 345')).toBe(12345);
    expect(parseNumber('8,123')).toBe(8123);
    expect(parseNumber('7,5')).toBe(7.5);
    expect(parseNumber('1.234,5')).toBe(1234.5);
    expect(parseNumber('1,234.5')).toBe(1234.5);
    expect(parseNumber('52 bpm')).toBe(52);
    expect(parseNumber('--')).toBeNull();
    expect(parseDuration('7:32')).toBe(452);
    expect(parseDuration('7h 32m')).toBe(452);
    expect(parseDuration('7 ó 32 p')).toBe(452);
    expect(parseDuration('7,5')).toBe(450);
    expect(parseDuration('452')).toBe(452);
    expect(parseTime('23:15')).toBe('23:15');
    expect(parseTime('11:15 PM')).toBe('23:15');
    expect(parseTime('12:05 am')).toBe('00:05');
    expect(parseTime('2026-12-16 06:40:00')).toBe('06:40');
  });
});

describe('előnézet és import', () => {
  it('kézi értéket alapból nem ír felül; az ütközés látszik és egyenként felülírható', async () => {
    await setHealthField('2026-12-15', 'restingHr', 50); // kézi
    const csv = parseCsv('Date;Resting Heart Rate;Steps;HRV\n2026-12-15;54;9000;abc\n2026-12-14;52;7000;45\n2099-01-01;50;1;1\nrossz;1;1;1');
    const mapping = guessMapping(csv.headers);
    const existing = await db.healthDaily.toArray();
    const p = buildPreview(csv, mapping, existing, '2026-12-16');
    expect(p.rows.map((r) => r.date)).toEqual(['2026-12-15', '2026-12-14']);
    expect(p.badDates.map((b) => b.text)).toEqual(['2099-01-01', 'rossz']);
    expect(p.conflicts).toBe(1);
    expect(p.rows[0].invalid).toEqual([{ field: 'hrv', text: 'abc' }]);
    const writes = p.rows.map((r) => ({ date: r.date, values: Object.fromEntries(r.cells.map((c) => [c.field, c.value])) }));

    const s = await writeHealth(writes, 'csv');
    expect(s.skippedManual).toBe(1);
    let row = await db.healthDaily.where('date').equals('2026-12-15').first();
    expect(row).toMatchObject({ restingHr: 50, steps: 9000, sources: { restingHr: 'manual', steps: 'csv' } });

    await writeHealth(writes, 'csv', new Set(['2026-12-15|restingHr']));
    row = await db.healthDaily.where('date').equals('2026-12-15').first();
    expect(row).toMatchObject({ restingHr: 54, sources: { restingHr: 'csv' } });
  });
});

describe('garmin/ mappa', () => {
  it('nincs mappa: nincs figyelmeztetés', async () => {
    const s = await syncGarminFolder(new MemDir() as unknown as FileSystemDirectoryHandle);
    expect(s.present).toBe(false);
    expect(garminNeedsAttention(s)).toBe(false);
  });

  it('napi fájlok auto forrásként, csak az új vagy változott fájl, kézi érték megmarad, hibás fájl jelezve', async () => {
    await setHealthField('2026-12-15', 'sleepScore', 70); // kézi
    const root = new MemDir();
    const g = await root.getDirectoryHandle('garmin', { create: true });
    g.files.set('2026-12-15.json', JSON.stringify({ date: '2026-12-15', fetchedAt: '2026-12-15T09:00:00Z', sleepMinutes: 440, sleepScore: 81, bedTime: '23:10', restingHr: 51, steps: 999999 }));
    g.files.set('2026-12-14.json', JSON.stringify({ date: '2026-12-14', fetchedAt: '2026-12-15T09:00:00Z', hrv: 47 }));
    g.files.set('2026-12-13.json', '{ csonka');
    g.files.set('_status.json', JSON.stringify({ lastSuccessAt: '2026-12-15T09:00:00Z', lastAttemptAt: '2026-12-15T09:00:00Z', error: null }));
    const now = new Date('2026-12-16T10:00:00Z');
    const s = await syncGarminFolder(root as unknown as FileSystemDirectoryHandle, now);
    expect(s).toMatchObject({ present: true, importedDays: 2, badFiles: ['2026-12-13.json'], error: null });
    const row = await db.healthDaily.where('date').equals('2026-12-15').first();
    expect(row).toMatchObject({ sleepMinutes: 440, sleepScore: 70, bedTime: '23:10', restingHr: 51, steps: null });
    expect(row?.sources).toMatchObject({ sleepMinutes: 'auto', sleepScore: 'manual' });
    expect(garminNeedsAttention(s, now)).toBe(false);

    // Másodszor: semmi új.
    const again = await syncGarminFolder(root as unknown as FileSystemDirectoryHandle, now);
    expect(again.importedDays).toBe(0);

    // A szkript hibát jelez, és 3 napja nem futott sikeresen → figyelmeztetés.
    g.files.set('_status.json', JSON.stringify({ lastSuccessAt: '2026-12-13T09:00:00Z', lastAttemptAt: '2026-12-16T09:00:00Z', error: 'Bejelentkezés sikertelen' }));
    const bad = await syncGarminFolder(root as unknown as FileSystemDirectoryHandle, now);
    expect(bad.error).toBe('Bejelentkezés sikertelen');
    expect(garminNeedsAttention(bad, now)).toBe(true);
    expect(garminNeedsAttention({ ...bad, error: null }, now)).toBe(true);
  });
});
