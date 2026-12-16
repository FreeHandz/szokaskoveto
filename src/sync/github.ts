// Szinkrontároló: egyetlen fájl egy privát GitHub-tárolóban, a Contents API-n keresztül.
// Minden feltöltés egy commit, így a tároló története egyben a korábbi állapotok mentése is.
import { fromBase64, toBase64 } from './crypto';

export interface RemoteFile {
  text: string;
  /** A fájl verziója; feltöltéskor ezzel ellenőrizzük, hogy közben más eszköz nem írt-e bele. */
  sha: string;
}

export interface RemoteStore {
  get(): Promise<RemoteFile | null>;
  /** Új sha-t ad; ütközésnél ConflictError. */
  put(text: string, sha: string | null, message: string): Promise<string>;
}

export class ConflictError extends Error {
  constructor() {
    super('Közben egy másik eszköz is szinkronizált.');
  }
}

export class RemoteError extends Error {}

export interface GitHubConfig {
  /** „felhasználó/tároló” */
  repo: string;
  token: string;
  path?: string;
}

const API = 'https://api.github.com';
export const DEFAULT_PATH = 'szokaskoveto-sync.json';

export function parseRepo(input: string): string | null {
  const t = input.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
  return /^[\w.-]+\/[\w.-]+$/.test(t) ? t : null;
}

const utf8ToB64 = (text: string) => toBase64(new TextEncoder().encode(text));
const b64ToUtf8 = (b64: string) => new TextDecoder().decode(fromBase64(b64));

export function githubStore(cfg: GitHubConfig, fetchImpl: typeof fetch = fetch.bind(globalThis)): RemoteStore {
  const path = cfg.path ?? DEFAULT_PATH;
  const url = `${API}/repos/${cfg.repo}/contents/${encodeURIComponent(path)}`;
  const headers = (accept = 'application/vnd.github+json') => ({
    Authorization: `Bearer ${cfg.token.trim()}`,
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
  });

  const fail = async (res: Response): Promise<never> => {
    if (res.status === 401) throw new RemoteError('A GitHub-token érvénytelen vagy lejárt. Adj meg újat a Szinkron beállításainál.');
    if (res.status === 403) {
      const limited = res.headers.get('x-ratelimit-remaining') === '0';
      throw new RemoteError(limited ? 'A GitHub átmenetileg korlátozza a kéréseket; később újra próbálom.' : 'A tokennek nincs írási joga a tárolóhoz (Contents: Read and write kell).');
    }
    if (res.status === 404) throw new RemoteError(`A „${cfg.repo}” tároló nem található, vagy a token nem fér hozzá.`);
    throw new RemoteError(`GitHub-hiba (${res.status}).`);
  };

  return {
    async get() {
      const res = await fetchImpl(url, { headers: headers(), cache: 'no-store' });
      if (res.status === 404) {
        // A fájl még nem létezik – vagy a tároló sem: ezt külön ellenőrizzük, hogy érthető legyen a hiba.
        const repoRes = await fetchImpl(`${API}/repos/${cfg.repo}`, { headers: headers(), cache: 'no-store' });
        if (!repoRes.ok) return fail(repoRes);
        return null;
      }
      if (!res.ok) return fail(res);
      const json = (await res.json()) as { sha: string; content?: string; encoding?: string };
      if (json.content && json.encoding === 'base64') return { text: b64ToUtf8(json.content), sha: json.sha };
      // 1 MB fölött a tartalom külön, nyers formában kérhető le.
      const raw = await fetchImpl(url, { headers: headers('application/vnd.github.raw+json'), cache: 'no-store' });
      if (!raw.ok) return fail(raw);
      return { text: await raw.text(), sha: json.sha };
    },
    async put(text, sha, message) {
      const res = await fetchImpl(url, {
        method: 'PUT',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, content: utf8ToB64(text), ...(sha ? { sha } : {}) }),
      });
      if (res.status === 409 || res.status === 422) throw new ConflictError();
      if (!res.ok) return fail(res);
      const json = (await res.json()) as { content: { sha: string } };
      return json.content.sha;
    },
  };
}
