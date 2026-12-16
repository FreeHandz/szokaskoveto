# Szokáskövető

Offline-first személyes webapp: szokáskövető esti naplóval, TODO lista és összefüggés-elemzés. Minden adat a saját gépeden marad (IndexedDB + választott mentési mappa). A teljes specifikáció: [SPEC.md](SPEC.md).

## Állapot

| Mérföldkő | Tartalom | Állapot |
|---|---|---|
| 1. Alapok és mentés | projektváz, Dexie-séma és migrációk, navigáció, nap határa, tartós tárhely, pillanatképek, mappába mentés, export/import, visszaállítás, mentésjelző, Kuka | kész |
| 2. Szokások | felvétel és szerkesztés, bejelölés mindhárom típussal, stopper (fejlécben is), kerülendő szokások, ütemezés, pótlás, visszavonás, részletes nézet hőtérképpel, sorozattal és statisztikával, szokásjavaslatok | kész |
| 3. Napló és egészségadatok | esti napló (skálák, címkék, szöveg, szokás-összegző sáv), reggeli check-in, Garmin-mezők kézi bevitele, Napló nézet (lista, keresés, trendek 7 napos átlaggal, egészségtáblázat), automatikusan számolt alvásszokások, skálák/címkék kezelése, emlékeztetők | kész |
| 4. TODO | gyors bevitel (N), Ma / Később / Kész, kipipálás visszavonással, határidő (lejárt pirossal, mai a Ma csoportban), kiemelés, helyben szerkesztés, húzás csoporton belül és között, balra húzással törlés, Ma kártya | kész |
| 5. Elemzés | napi táblázat (CSV-export), X-es vs. nem X-es napok (Cohen-féle d, Welch-próba, Benjamini–Hochberg), Spearman-korreláció harmadokkal, 0–2 napos késleltetés, hétvége-ellenőrzés, találatkártyák magyar mondattal, szűrés, trendek, Web Worker gyorsítótárral, állítható küszöbök, fejlesztői mintaadat | kész |
| 6. Garmin-import | általános CSV-importáló (oszlop-felismerés, dátum- és számformátumok, előnézet, kézi érték védelme, előbeállítások), `tools/garmin_sync` Python-szkript README-vel, a `garmin/` mappa beolvasása induláskor és óránként, figyelmeztetés hibánál | kész |

## Indítás

Node.js 20 kell.

```powershell
npm install
npm run dev        # http://localhost:5180
```

Éles build és helyi futtatás (PWA-ként telepíthető):

```powershell
npm run build
npm run preview    # http://localhost:5181
```

Az automatikus mappába mentés csak asztali **Chrome-ban vagy Edge-ben** működik. Más böngészőben az app exportra emlékeztet.

## Tesztek

```powershell
npm test           # Vitest egységtesztek (logika, mentés, migrációk)
npm run test:e2e   # Playwright fő folyamatok a telepített Edge-dzsel (build + preview)
npm run typecheck
```

A mappába mentés kézi ellenőrzése: [docs/KEZI-TESZTEK.md](docs/KEZI-TESZTEK.md).

## Szerkezet

- `src/db/habits.ts` – szokások, bejegyzések és stopperek; minden módosítás visszavonó függvényt ad.
- `src/db/` – Dexie-séma (`schema.ts`, számozott verziók), megnyitás migráció előtti pillanatképpel (`db.ts`), adatelérés (`repo.ts`), alapadatok (`defaults.ts`). A UI csak ezeken keresztül ír.
- `src/backup/` – mentésfájl formátuma és SHA-256 (`format.ts`), Zod-ellenőrzés (`validate.ts`), pillanatképek (`snapshots.ts`), import/visszaállítás (`restore.ts`), mappa (`folder.ts`), automatikus mentés (`autosave.ts`), export (`export.ts`).
- `src/analysis/` – elemzés: napi táblázat (`buildDailyTable.ts`), statisztika (`stats.ts`), összevetés és besorolás (`analyze.ts`), mondatok (`sentences.ts`), Web Worker (`worker.ts`), mintaadat (`sampleData.ts`).
- `src/lib/` – nap határa és dátumok (`day.ts`, Europe/Budapest), formázás, tartós tárhely.
- `src/app/` – indítás, útvonalak, elrendezés, dátumváltó.
- `src/db/todos.ts` – teendők; minden módosítás visszavonó függvényt ad.
- `src/db/journal.ts` – napló, skálák, címkék és egészségadatok írása.
- `src/features/` – modulonként a felület: `habits/` (logika a `logic.ts`-ben, automatikus szokások az `auto.ts`-ben, UI nélkül tesztelve), `journal/`, `health/`, `todos/` (csoportosítás és napi elvégzett szám a `logic.ts`-ben), `today/`, `settings/`, `onboarding/`.
- `tests/unit/`, `tests/e2e/` – tesztek.

## Bővítések a 6 mérföldkő után

- **Szokások:** a bejelölés időpontja (stoppernél az indításé), kihagyás oka egy koppintással, kiváltó okok a kerülendőknél, minimum és ideális cél, „Miért csinálom?” mondat gyengébb napokon, szokásláncolás, mérföldkövek (napok és órák), mérés típusú mennyiség (pl. testsúly), testsúly- és fehérjesablon.
- **Nap:** szabadnap / beteg nap / utazás / szabadság (a sorozat nem szakad meg, a nap kimarad az elemzésből), napközbeni gyors energiamérés 1–5.
- **Elemzés:** „X este (18 után)” változó, napközbeni energia, saját napi pontszám, energiagörbe, kulcsszavak a szabad szövegből, havi és éves visszatekintés.
- **Teendők:** ismétlődő (hetente, havonta), legfeljebb 3 fő feladat kiemelve, energiaigény (alacsony energiánál a könnyűek előre).

## Élő változat

https://freehandz.github.io/szokaskoveto/ – minden `main`-re pusholt változat a GitHub Actions workflow-val (`.github/workflows/deploy.yml`: típusellenőrzés, egységtesztek, build) kerül ki. Az adatok ott is csak a böngésződben és a választott mentési mappában vannak.

## Garmin-szinkron

Opcionális helyi szkript: [tools/garmin_sync/README.md](tools/garmin_sync/README.md).

## Adatbiztonság röviden

1. Minden módosítás azonnal, tranzakcióban kerül az IndexedDB-be.
2. Első indításkor tartós tárhely kérése (`navigator.storage.persist()`).
3. Napi belső pillanatkép, valamint minden import, visszaállítás és sémamigráció előtt; az utolsó 30 marad.
4. Mappába mentés: változás után ≤5 mp-cel `latest.json` (tmp-fájlon át, visszaolvasással ellenőrizve), naponta `daily/backup-YYYY-MM-DD.json` (90 nap, utána havonta egy).
5. Biztonsági fék: >20%-kal kevesebb rekord esetén a `latest.json` nem íródik felül, az új állapot a `blokkolt/` mappába kerül, és az app rákérdez.
6. Soft delete: semmi nem törlődik azonnal, a Kukából 30 napig visszaállítható.

## Új sémaverzió felvétele

1. Új elem a `SCHEMA_VERSIONS` lista végén (`src/db/schema.ts`), szükség esetén `upgrade` függvénnyel.
2. Ha a mentésfájl adatait is át kell alakítani: lépés a `migrateBackupData` függvényben (`src/backup/validate.ts`).
3. Teszt a `tests/unit/migrations.test.ts`-be az előző verzió minta-adatbázisával.
