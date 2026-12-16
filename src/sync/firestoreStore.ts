// Szinkrontároló a Firestore-ban, a bejelentkezett Google-fiókhoz kötve:
//   users/{uid}/sync/meta        { rev, parts, updatedAt, device }
//   users/{uid}/syncParts/{i}    { data }   – a szinkronfájl darabjai (egy dokumentum max. 1 MiB)
// A feltöltés tranzakció: ha közben más eszköz írt (rev változott), ConflictError.
import { ConflictError, type RemoteFile, type RemoteStore } from './github';

/** Darabméret karakterben; UTF-8-ban is bőven 1 MiB alatt marad. */
export const PART_CHARS = 300_000;

export function splitParts(text: string, size = PART_CHARS): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out.length ? out : [''];
}

export interface Meta {
  rev: number;
  parts: number;
}

/** A Firestore-műveletek, amelyekre a tárolónak szüksége van (tesztben memóriás változat). */
export interface DocBackend {
  readAll(): Promise<{ meta: Meta | null; parts: string[] }>;
  /** Tranzakció: csak akkor ír, ha a meta.rev még expectedRev (null: még nincs fájl); különben false. */
  write(expectedRev: number | null, parts: string[], extra: Record<string, unknown>): Promise<boolean>;
}

export function docStore(backend: DocBackend, device: () => string): RemoteStore {
  return {
    async get(): Promise<RemoteFile | null> {
      const { meta, parts } = await backend.readAll();
      if (!meta) return null;
      return { text: parts.join(''), sha: String(meta.rev) };
    },
    async put(text, sha) {
      const expected = sha === null ? null : Number(sha);
      const ok = await backend.write(expected, splitParts(text), { updatedAt: new Date().toISOString(), device: device() });
      if (!ok) throw new ConflictError();
      return String((expected ?? 0) + 1);
    },
  };
}

/** Valódi Firestore-háttér (firebase/firestore/lite, csak szükség esetén töltődik be). */
export async function firestoreBackend(uid: string): Promise<DocBackend> {
  const { getApp } = await import('firebase/app');
  const fs = await import('firebase/firestore/lite');
  const db = fs.getFirestore(getApp());
  const metaRef = fs.doc(db, 'users', uid, 'sync', 'meta');
  const partRef = (i: number) => fs.doc(db, 'users', uid, 'syncParts', String(i));
  return {
    async readAll() {
      const m = await fs.getDoc(metaRef);
      if (!m.exists()) return { meta: null, parts: [] };
      const meta = m.data() as Meta;
      const parts = await Promise.all(Array.from({ length: meta.parts }, async (_, i) => ((await fs.getDoc(partRef(i))).data()?.data as string) ?? ''));
      return { meta, parts };
    },
    async write(expectedRev, parts, extra) {
      return fs.runTransaction(db, async (tx) => {
        const m = await tx.get(metaRef);
        const cur = m.exists() ? (m.data() as Meta) : null;
        if ((cur?.rev ?? null) !== expectedRev) return false;
        parts.forEach((data, i) => tx.set(partRef(i), { data }));
        for (let i = parts.length; i < (cur?.parts ?? 0); i++) tx.delete(partRef(i));
        tx.set(metaRef, { rev: (cur?.rev ?? 0) + 1, parts: parts.length, ...extra });
        return true;
      });
    },
  };
}
