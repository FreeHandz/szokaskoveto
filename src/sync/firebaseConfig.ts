// A Firebase-projekt webes konfigurációja (Firebase console → Projektbeállítások → Saját appok → Web).
// Ezek nem titkos adatok: minden webes Firebase-app a böngészőnek adja őket. Az adatokat a
// Firestore biztonsági szabályai védik (mindenki csak a saját users/{uid} ágát érheti el).
// Ha null, a Google-bejelentkezés nem elérhető az appban.
import type { FirebaseOptions } from 'firebase/app';

export const FIREBASE_CONFIG: FirebaseOptions | null = {
  apiKey: 'AIzaSyA1c2cTP0zTmpN4wPBBXL5OLkG01o7hjh8',
  authDomain: 'szokas-e099a.firebaseapp.com',
  projectId: 'szokas-e099a',
  storageBucket: 'szokas-e099a.firebasestorage.app',
  messagingSenderId: '117967687974',
  appId: '1:117967687974:web:ff1998dd27792f09e0f1e7',
};
