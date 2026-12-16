// Végponttól végpontig titkosítás a szinkronfájlhoz: PBKDF2 (SHA-256) kulcsképzés, AES-GCM 256.
// A jelszó csak az eszközökön van; a tárolóban (GitHub) csak a titkosított, tömörített adat.

export interface EncryptedBlob {
  alg: 'AES-GCM-256';
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  /** Tömörítve titkosítva (gzip), ha a böngésző támogatja. */
  gzip: boolean;
  ct: string;
}

const ITERATIONS = 250_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64.replace(/\s/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

const canGzip = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

const keyCache = new Map<string, Promise<CryptoKey>>();

function deriveKey(passphrase: string, salt: Uint8Array, iter: number): Promise<CryptoKey> {
  const id = `${iter}|${toBase64(salt)}|${passphrase}`;
  let p = keyCache.get(id);
  if (!p) {
    p = (async () => {
      const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
      return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]);
    })();
    keyCache.set(id, p);
  }
  return p;
}

/** @param salt az előző fájl sója (hogy a kulcsot ne kelljen minden alkalommal újra képezni) */
export async function encryptText(text: string, passphrase: string, salt?: string): Promise<EncryptedBlob> {
  const saltBytes = salt ? fromBase64(salt) : crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, saltBytes, ITERATIONS);
  const gzip = canGzip();
  const plain = gzip ? await pipe(enc.encode(text), new CompressionStream('gzip')) : enc.encode(text);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain as BufferSource));
  return { alg: 'AES-GCM-256', kdf: 'PBKDF2-SHA256', iter: ITERATIONS, salt: toBase64(saltBytes), iv: toBase64(iv), gzip, ct: toBase64(ct) };
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('A titkosító jelszó nem egyezik azzal, amellyel a szinkronfájl készült.');
  }
}

export async function decryptText(blob: EncryptedBlob, passphrase: string): Promise<string> {
  const key = await deriveKey(passphrase, fromBase64(blob.salt), blob.iter);
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(blob.iv) as BufferSource }, key, fromBase64(blob.ct) as BufferSource));
  } catch {
    throw new WrongPassphraseError();
  }
  if (blob.gzip) {
    if (!canGzip()) throw new Error('Ez a böngésző nem tudja kitömöríteni a szinkronfájlt.');
    plain = await pipe(plain, new DecompressionStream('gzip'));
  }
  return dec.decode(plain);
}
