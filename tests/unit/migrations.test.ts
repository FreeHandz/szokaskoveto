import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { closeDb, openAppDatabase } from '../../src/db/db';
import { CURRENT_SCHEMA_VERSION, SCHEMA_VERSIONS, type SchemaVersion } from '../../src/db/schema';
import { listSnapshots } from '../../src/backup/snapshots';
import { habit, todo } from './helpers';

/**
 * Minden sémaverzióhoz: az előző verzió minta-adatbázisát megnyitja a jelenlegi
 * sémával, és ellenőrzi, hogy az adatok megmaradtak és pillanatkép készült.
 * Új verzió felvételekor ide kell egy célzott teszt az átalakításra is.
 */
describe('sémamigrációk', () => {
  it('a sémaverziók növekvő sorrendben vannak', () => {
    const versions = SCHEMA_VERSIONS.map((v) => v.version);
    expect([...versions].sort((a, b) => a - b)).toEqual(versions);
    expect(CURRENT_SCHEMA_VERSION).toBe(versions[versions.length - 1]);
  });

  it('régebbi verziójú adatbázis megnyitásakor migráció előtt pillanatkép készül', async () => {
    closeDb();
    const name = `migr-${Date.now()}`;
    // Szimulált „előző” verzió: ugyanazok a táblák, alacsonyabb verziószám, egy index nélkül.
    const legacyStores = { ...SCHEMA_VERSIONS[0].stores, todos: 'id, status, deletedAt' };
    const legacy = new Dexie(name);
    legacy.version(0.5).stores(legacyStores);
    await legacy.open();
    const h = habit();
    await legacy.table('habits').add(h);
    await legacy.table('todos').add(todo('Régi teendő'));
    legacy.close();

    const current: SchemaVersion[] = [{ version: 0.5, stores: legacyStores }, ...SCHEMA_VERSIONS];
    const db = await openAppDatabase(name, current);
    expect(db.verno).toBe(CURRENT_SCHEMA_VERSION);
    expect(await db.habits.get(h.id)).toEqual(h);
    expect((await db.todos.where('bucket').equals('today').toArray()).map((t) => t.title)).toEqual(['Régi teendő']);
    const snaps = await listSnapshots(db);
    expect(snaps).toHaveLength(1);
    expect(snaps[0].reason).toBe('before-migration');
    expect(snaps[0].counts.habits).toBe(1);
    closeDb();
  });

  it('azonos verziónál nem készül migrációs pillanatkép', async () => {
    closeDb();
    const name = `same-${Date.now()}`;
    let db = await openAppDatabase(name);
    await db.habits.add(habit());
    closeDb();
    db = await openAppDatabase(name);
    expect(await listSnapshots(db)).toHaveLength(0);
    closeDb();
  });
});
