import { closeDb, openAppDatabase, type AppDB } from '../../src/db/db';
import { baseFields } from '../../src/db/repo';
import type { HabitEntry, Habit, Todo } from '../../src/db/types';

let counter = 0;
export async function freshDb(): Promise<AppDB> {
  closeDb();
  counter++;
  return openAppDatabase(`test-${Date.now()}-${counter}`);
}

export function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    ...baseFields(),
    name: 'Edzés',
    type: 'binary',
    polarity: 'build',
    unit: null,
    step: null,
    target: null,
    targetPeriod: 'day',
    schedule: { kind: 'daily' },
    timeOfDay: 'anytime',
    color: '#2f6f5e',
    icon: null,
    order: 0,
    archivedAt: null,
    ...overrides,
  };
}

export function entry(habitId: string, date: string, value = 1, overrides: Partial<HabitEntry> = {}): HabitEntry {
  return { ...baseFields(), habitId, date, value, note: null, ...overrides };
}

export function todo(title: string, overrides: Partial<Todo> = {}): Todo {
  return {
    ...baseFields(),
    title,
    status: 'open',
    bucket: 'today',
    dueDate: null,
    priority: 'normal',
    order: 0,
    completedAt: null,
    ...overrides,
  };
}

/** Néhány rekord több táblába. */
export async function fillSample(db: AppDB, days = 10) {
  const h1 = habit({ name: 'Edzés' });
  const h2 = habit({ name: 'Víz', type: 'quantity', unit: 'l', step: 0.25, target: 2 });
  await db.habits.bulkAdd([h1, h2]);
  for (let i = 1; i <= days; i++) {
    const date = `2026-11-${String(i).padStart(2, '0')}`;
    await db.habitEntries.add(entry(h1.id, date, i % 2));
    await db.habitEntries.add(entry(h2.id, date, 1.25 + i / 10));
  }
  await db.todos.bulkAdd([todo('Bevásárlás'), todo('Számla', { status: 'done', completedAt: new Date().toISOString() })]);
  await db.settings.put({ ...baseFields(), id: 'dayBoundary', key: 'dayBoundary', value: '04:00' });
  return { h1, h2 };
}

/** Memóriában futó FileSystemDirectoryHandle-utánzat a mappába mentés teszteléséhez. */
export class MemDir {
  kind = 'directory' as const;
  files = new Map<string, string>();
  dirs = new Map<string, MemDir>();
  permission: PermissionState = 'granted';
  failWritesOn: string | null = null;
  constructor(public name = 'Mentes') {}

  async getFileHandle(name: string, opts: { create?: boolean } = {}) {
    if (!this.files.has(name)) {
      if (!opts.create) throw new DOMException('nincs', 'NotFoundError');
      this.files.set(name, '');
    }
    const self = this;
    return {
      kind: 'file' as const,
      name,
      async getFile() {
        const text = self.files.get(name);
        if (text === undefined) throw new DOMException('nincs', 'NotFoundError');
        return { text: async () => text };
      },
      async createWritable() {
        let buffer = '';
        return {
          async write(chunk: string) {
            if (self.failWritesOn === name) throw new Error('Írási hiba (szimulált)');
            buffer += chunk;
          },
          async close() {
            self.files.set(name, buffer);
          },
          async abort() {},
        };
      },
    };
  }

  async getDirectoryHandle(name: string, opts: { create?: boolean } = {}) {
    let d = this.dirs.get(name);
    if (!d) {
      if (!opts.create) throw new DOMException('nincs', 'NotFoundError');
      d = new MemDir(name);
      this.dirs.set(name, d);
    }
    return d;
  }

  async removeEntry(name: string) {
    if (!this.files.delete(name) && !this.dirs.delete(name)) throw new DOMException('nincs', 'NotFoundError');
  }

  async *entries(): AsyncGenerator<[string, { kind: 'file' | 'directory' }]> {
    for (const name of this.files.keys()) yield [name, { kind: 'file' }];
    for (const [name, d] of this.dirs) yield [name, d];
  }

  async queryPermission() {
    return this.permission;
  }
  async requestPermission() {
    this.permission = 'granted';
    return this.permission;
  }

  asHandle(): FileSystemDirectoryHandle {
    return this as unknown as FileSystemDirectoryHandle;
  }
}

type PermissionState = 'granted' | 'prompt' | 'denied';
