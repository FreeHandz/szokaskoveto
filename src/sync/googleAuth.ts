// Google-bejelentkezés Firebase Authentication-nel. A bejelentkezés megmarad az eszközön
// (a Firebase frissíti a munkamenetet), így a szinkron utána magától fut.
import type { Auth, User } from 'firebase/auth';
import { FIREBASE_CONFIG } from './firebaseConfig';

export const googleAvailable = () => FIREBASE_CONFIG !== null;

let authPromise: Promise<Auth> | null = null;

async function auth(): Promise<Auth> {
  if (!FIREBASE_CONFIG) throw new Error('A Google-bejelentkezés még nincs beállítva ebben az appban.');
  if (!authPromise) {
    authPromise = (async () => {
      const { initializeApp, getApps } = await import('firebase/app');
      const { getAuth } = await import('firebase/auth');
      const app = getApps()[0] ?? initializeApp(FIREBASE_CONFIG!);
      const a = getAuth(app);
      a.languageCode = 'hu';
      return a;
    })();
  }
  return authPromise;
}

export interface GoogleUser {
  uid: string;
  email: string | null;
}

const toUser = (u: User): GoogleUser => ({ uid: u.uid, email: u.email });

/** A jelenleg bejelentkezett felhasználó (a tárolt munkamenet betöltése után). */
export async function currentGoogleUser(): Promise<GoogleUser | null> {
  const a = await auth();
  await a.authStateReady();
  return a.currentUser ? toUser(a.currentUser) : null;
}

export async function signInWithGoogle(): Promise<GoogleUser> {
  const a = await auth();
  const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    return toUser((await signInWithPopup(a, provider)).user);
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') throw new Error('A bejelentkezés megszakadt.');
    if (code === 'auth/popup-blocked') throw new Error('A böngésző letiltotta a bejelentkező ablakot. Engedélyezd a felugró ablakokat ennél az oldalnál.');
    if (code === 'auth/unauthorized-domain') throw new Error('Ez a webcím nincs engedélyezve a Firebase-projektben (Authentication → Settings → Authorized domains).');
    if (code === 'auth/network-request-failed') throw new Error('Nincs internetkapcsolat.');
    throw new Error(`A Google-bejelentkezés nem sikerült (${code || (e as Error).message}).`);
  }
}

export async function signOutGoogle(): Promise<void> {
  const { signOut } = await import('firebase/auth');
  await signOut(await auth());
}
