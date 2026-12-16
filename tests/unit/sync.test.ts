import { beforeEach, describe, expect, it } from 'vitest';
import { AppDB } from '../../src/db/db';
import { SCHEMA_VERSIONS } from '../../src/db/schema';
import { decryptText, encryptText, WrongPassphraseError } from '../../src/sync/crypto';
import { ConflictError, githubStore, parseRepo, type RemoteFile, type RemoteStore } from '../../src/sync/github';
import { syncOnce } from '../../src/sync/sync';
import { docStore, PART_CHARS, splitParts, type DocBackend, type Meta } from '../../src/sync/firestoreStore';
import { entry, habit } from './helpers';

/** Memóriában futó tároló, sha-ellenőrzéssel (mint a GitHub). */
class MemStore implements RemoteStore {
  file: RemoteFile | null = null;
  puts = 0;
  /** Egyszer szimulál egy közbeírást a következő put előtt. */
  interleave: (() => void) | null = null;
  async get() {
    return this.file ? { ...this.file } : null;
  }
  async put(text: string, sha: string | null, _message = ""): Promise<string> {
    if (this.interleave) {
      const f = this.interleave;
      this.interleave = null;
      f();
    }
    if ((this.file?.sha ?? null) !== sha) throw new ConflictError();
    this.puts++;
    this.file = { text, sha: `sha${this.puts}` };
    return this.file.sha;
  }
}

let n = 0;
async function device(): Promise<AppDB> {
  const db = new AppDB(`sync-${Date.now()}-${n++}`, SCHEMA_VERSIONS);
  await db.open();
  return db;
}

const PASS = 'nagyon-titkos-jelszo';
const opts = (device: string, joined = true) => ({ passphrase: PASS, device, joined });

describe('titkosítás', () => {
  it('oda-vissza, hibás jelszóra érthető hiba', async () => {
    const blob = await encryptText('árvíztűrő tükörfúrógép', PASS);
    expect(blob.ct).not.toContain('tükör');
    expect(await decryptText(blob, PASS)).toBe('árvíztűrő tükörfúrógép');
    await expect(decryptText(blob, 'rossz-jelszo')).rejects.toBeInstanceOf(WrongPassphraseError);
  });
});

describe('szinkron két eszköz között', () => {
  let a: AppDB;
  let b: AppDB;
  let store: MemStore;
  beforeEach(async () => {
    a = await device();
    b = await device();
    store = new MemStore();
  });

  it('az első eszköz feltölt, a második letölt és egyesít; mindkét irányban átmennek a módosítások és a törlés', async () => {
    const h = habit({ id: 'h1', name: 'Edzés' });
    await a.habits.add(h);
    await a.habitEntries.add(entry('h1', '2026-12-15'));
    expect(await syncOnce(a, store, opts('A'))).toMatchObject({ pushed: true, created: true });
    expect(store.file!.text).not.toContain('Edzés'); // titkosítva

    await b.habitEntries.add(entry('h1', '2026-12-16'));
    const rb = await syncOnce(b, store, opts('B', false));
    expect(rb.merged).toMatchObject({ added: 2 });
    expect(rb.pushed).toBe(true);
    expect(await b.habits.get('h1')).toMatchObject({ name: 'Edzés' });
    expect(await b.snapshots.count()).toBe(1); // első csatlakozás előtti pillanatkép

    // B átnevez és töröl egy bejegyzést (soft delete), A átveszi.
    const later = new Date(Date.now() + 1000).toISOString();
    await b.habits.update('h1', { name: 'Edzés (konditerem)', updatedAt: later });
    const e15 = (await b.habitEntries.where('date').equals('2026-12-15').first())!;
    await b.habitEntries.update(e15.id, { deletedAt: later, updatedAt: later });
    await syncOnce(b, store, opts('B'));
    await syncOnce(a, store, opts('A'));
    expect((await a.habits.get('h1'))!.name).toBe('Edzés (konditerem)');
    expect((await a.habitEntries.toArray()).map((e) => [e.date, !!e.deletedAt]).sort()).toEqual([
      ['2026-12-15', true],
      ['2026-12-16', false],
    ]);

    // Nincs változás: nincs új feltöltés.
    const puts = store.puts;
    expect(await syncOnce(a, store, opts('A'))).toMatchObject({ pushed: false });
    expect(store.puts).toBe(puts);
  });

  it('ütközésnél (közben másik eszköz írt) újra letölt, egyesít, és egyik módosítás sem vész el', async () => {
    await a.habits.add(habit({ id: 'h1', name: 'Edzés' }));
    await syncOnce(a, store, opts('A'));
    await syncOnce(b, store, opts('B', false));
    await a.habits.add(habit({ id: 'h2', name: 'Olvasás' }));
    await b.habits.add(habit({ id: 'h3', name: 'Séta' }));
    // B közbeír, mielőtt A feltöltene: A put-ja ütközik, ezért újra letölt és egyesít.
    const originalPut = store.put.bind(store);
    let interleaved: Promise<unknown> | null = null;
    store.put = async (text: string, sha: string | null, msg = "") => {
      if (!interleaved) {
        interleaved = syncOnce(b, store, opts('B'));
        await interleaved;
      }
      return originalPut(text, sha, msg);
    };
    await syncOnce(a, store, opts('A'));
    store.put = originalPut;
    await syncOnce(b, store, opts('B'));
    const names = async (db: AppDB) => (await db.habits.toArray()).map((h) => h.name).sort();
    expect(await names(a)).toEqual(['Edzés', 'Olvasás', 'Séta']);
    expect(await names(b)).toEqual(['Edzés', 'Olvasás', 'Séta']);
  });

  it('hibás jelszóval nem módosít semmit', async () => {
    await a.habits.add(habit({ id: 'h1' }));
    await syncOnce(a, store, opts('A'));
    await b.habits.add(habit({ id: 'h9' }));
    await expect(syncOnce(b, store, { passphrase: 'masik-jelszo', device: 'B', joined: false })).rejects.toThrow(/jelszó/);
    expect((await b.habits.toArray()).map((h) => h.id)).toEqual(['h9']);
    expect(store.puts).toBe(1);
  });

  it('mintaadat nem kerül fel', async () => {
    await a.habits.add(habit({ id: 'h1', sample: true, name: 'Minta' }));
    await a.habits.add(habit({ id: 'h2', name: 'Valódi' }));
    await syncOnce(a, store, { passphrase: null, device: 'A', joined: true });
    expect(store.file!.text).toContain('Valódi');
    expect(store.file!.text).not.toContain('Minta');
  });
});

describe('GitHub-tároló', () => {
  it('tároló megadása, lekérés, feltöltés, ütközés és érthető hibák', async () => {
    expect(parseRepo('https://github.com/FreeHandz/adatok.git')).toBe('FreeHandz/adatok');
    expect(parseRepo('rossz')).toBeNull();
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    let stored: { content: string; sha: string } | null = null;
    const fake = (async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      calls.push({ url, method, body: init.body as string | undefined });
      if (url.endsWith('/repos/me/data')) return new Response('{}', { status: 200 });
      if (method === 'GET') return stored ? Response.json({ sha: stored.sha, content: stored.content, encoding: 'base64' }) : new Response('', { status: 404 });
      const body = JSON.parse(init.body as string);
      if ((stored?.sha ?? undefined) !== body.sha) return new Response('', { status: 409 });
      stored = { content: body.content, sha: 'x' + calls.length };
      return Response.json({ content: { sha: stored.sha } });
    }) as typeof fetch;
    const s = githubStore({ repo: 'me/data', token: 'tok' }, fake);
    expect(await s.get()).toBeNull();
    const sha = await s.put('héj ✓', null, 'm');
    expect(await s.get()).toEqual({ text: 'héj ✓', sha });
    await expect(s.put('x', null, 'm')).rejects.toBeInstanceOf(ConflictError);

    const unauthorized = githubStore({ repo: 'me/data', token: 'tok' }, (async () => new Response('', { status: 401 })) as typeof fetch);
    await expect(unauthorized.get()).rejects.toThrow(/token/);
  });
});

describe('Firestore-tároló (Google-fiók)', () => {
  /** Memóriás háttér, a Firestore tranzakció rev-ellenőrzésével. */
  function memBackend() {
    const state = { meta: null as Meta | null, parts: [] as string[], writes: 0 };
    const backend: DocBackend = {
      async readAll() {
        return { meta: state.meta && { ...state.meta }, parts: state.parts.slice(0, state.meta?.parts ?? 0) };
      },
      async write(expected, parts) {
        if ((state.meta?.rev ?? null) !== expected) return false;
        state.parts = parts.slice();
        state.meta = { rev: (state.meta?.rev ?? 0) + 1, parts: parts.length };
        state.writes++;
        return true;
      },
    };
    return { state, backend };
  }

  it('darabolás: összefűzve visszaadja az eredetit', () => {
    expect(splitParts('abcdefg', 3)).toEqual(['abc', 'def', 'g']);
    expect(splitParts('')).toEqual(['']);
  });

  it('két eszköz szinkronja darabolt, titkosított fájllal; ütközésnél a régi rev-re írás elutasítva', async () => {
    const { state, backend } = memBackend();
    const store = docStore(backend, () => 'teszt');
    const a = await device();
    const b = await device();
    const long = Array.from({ length: PART_CHARS / 6 }, () => Math.random().toString(36).slice(2, 10)).join('');
    await a.habits.add(habit({ id: 'h1', name: 'Edzés', why: long }));
    await syncOnce(a, store, opts('A'));
    expect(state.meta!.parts).toBeGreaterThan(1);
    await b.habits.add(habit({ id: 'h2', name: 'Olvasás' }));
    await syncOnce(b, store, opts('B', false));
    await syncOnce(a, store, opts('A'));
    for (const db of [a, b]) expect((await db.habits.toArray()).map((h) => h.name).sort()).toEqual(['Edzés', 'Olvasás']);
    expect((await a.habits.get('h1'))!.why).toBe(long);
    await expect(store.put('x', '0', 'm')).rejects.toBeInstanceOf(ConflictError);
  });
});
