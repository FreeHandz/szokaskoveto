# Google-fiókos szinkron beállítása (egyszeri, kb. 10 perc)

A Google-bejelentkezéshez egy ingyenes Firebase-projekt kell a saját Google-fiókodban.
Ezt csak egyszer kell megcsinálni; utána minden eszközön elég a „Bejelentkezés Google-lel” gomb.

1. Nyisd meg: https://console.firebase.google.com → **Create a project** (pl. `szokaskoveto`).
   A Google Analytics kikapcsolható.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**, majd Save.
3. **Authentication → Settings → Authorized domains → Add domain:** `freehandz.github.io`
   (a `localhost` alapból benne van).
4. **Build → Firestore Database → Create database** → helynek pl. `eur3 (europe-west)` → *Start in production mode*.
5. A Firestore **Rules** fülén cseréld le a szabályokat erre, majd **Publish**:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```

   Így mindenki csak a saját adataihoz fér hozzá.
6. **Project settings (fogaskerék) → General → Your apps → Web (`</>`)** → adj nevet, *Firebase Hosting nem kell* → Register.
   A megjelenő `firebaseConfig = { apiKey: …, authDomain: …, projectId: …, … }` blokkot másold be
   a `src/sync/firebaseConfig.ts` fájlba (vagy küldd el, és beírom). Ezek nem titkos adatok.
7. Deploy után: Beállítások → Szinkron eszközök között → **Google-fiók** → Bejelentkezés Google-lel.
   Minden eszközön ugyanazzal a fiókkal (és ha adtál meg, ugyanazzal a titkosító jelszóval) jelentkezz be.

Az ingyenes (Spark) csomag bőven elég: napi 50 000 olvasás és 20 000 írás.
