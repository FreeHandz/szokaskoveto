// A Firebase-projekt webes konfigurációja (Firebase console → Projektbeállítások → Saját appok → Web).
// Ezek nem titkos adatok: minden webes Firebase-app a böngészőnek adja őket. Az adatokat a
// Firestore biztonsági szabályai védik (mindenki csak a saját users/{uid} ágát érheti el).
// Amíg null, a Google-bejelentkezés nem elérhető az appban.
import type { FirebaseOptions } from 'firebase/app';

export const FIREBASE_CONFIG: FirebaseOptions | null = null;
