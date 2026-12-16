# Kézi tesztek – adatbiztonság

A mappába mentés natív mappaválasztót és böngészőengedélyt használ, ezeket a Playwright nem tudja kezelni. A logikát egységtesztek fedik (`tests/unit/folder.test.ts`, memóriában futó mappával); ez a lista a valódi böngészőben való ellenőrzésre szolgál. Asztali Chrome-ban vagy Edge-ben, `npm run preview` után (http://localhost:5181).

Az automatikusan ellenőrzött pontok a táblázat végén.

## 1. Mappa kiválasztása és automatikus mentés

1. Nyiss egy új, üres mappát (pl. `Dokumentumok\SzokasMentes-teszt`).
2. Első indításkor: Kezdjük → Mappa kiválasztása → a teszt mappa → engedélyezés.
3. Elvárt: a mappában megjelenik a `latest.json` és a `daily/backup-<mai nap>.json`; a fejléc jelzője zöld, „Mentve”.
4. Beállítások → Téma → Sötét. Várj 5 másodpercet.
5. Elvárt: a `latest.json` módosítási ideje frissül.

## 2. Helyreállítás törölt böngészőadatok után

1. Az 1. pont után: Mentések → Pillanatkép most (hogy legyen több rekord), majd várj 5 mp-et.
2. Böngésző: F12 → Application → Storage → **Clear site data** (vagy a webhely adatainak törlése a beállításokban).
3. Töltsd újra az oldalt. Elvárt: újra az üdvözlő képernyő.
4. Kezdjük → Mappa kiválasztása → **ugyanaz** a mappa.
5. Elvárt: „Korábbi mentés” előnézet a rekordszámokkal → Visszaállítás → az app a korábbi beállításokkal (pl. sötét téma) indul.

## 3. Engedély újrakérése

1. Zárd be a böngészőt teljesen, majd nyisd meg újra az appot.
2. Elvárt: ha a böngésző újra engedélyt kér, sárga sáv „Mentés folytatása” gombbal; a jelző sárga.
3. Kattints a gombra, engedélyezd. Elvárt: a sáv eltűnik, a jelző zöld.

## 4. Biztonsági fék

1. Legyen a mappában egy `latest.json` legalább ~20 rekorddal (a 2. mérföldkőtől szokásbejegyzésekkel könnyű; addig: Import egy nagyobb exportfájlból, „Egyesítés”).
2. Mentések → Import egy kis fájlból (pl. egyetlen teendőt tartalmazó export) → **Csere**.
3. Elvárt: piros jelző és sáv „Biztonsági fék…” szöveggel; a `latest.json` NEM változik, a `blokkolt/` mappában új fájl van.
4. Döntés… → Mégse: semmi nem változik. Döntés… → Igen, felülírom: a `latest.json` felülíródik, a jelző zöld.
5. Az import utáni „Visszavonás” (vagy a „Import előtt” pillanatkép visszaállítása) visszahozza a korábbi adatokat.

## 5. Megszakadt írás

1. Mentés közben (pl. a Mentés most gomb után azonnal) zárd be a lapot.
2. Elvárt: a `latest.json` vagy a régi, vagy az új, érvényes tartalmat tartalmazza; ha `latest.tmp.json` is maradt, a következő induláskor az app a kettő közül az érvényeset használja.

## 6. Más böngésző (Firefox / Safari)

1. Nyisd meg az appot Firefoxban.
2. Elvárt: az első indításkor a mappaválasztás helyett tájékoztatás; a fejléc alatt sárga sáv „Még nem készült külső mentés” és „Export letöltése” gomb.
3. Export után a sáv eltűnik, és 7 nap múlva jelenik meg újra.

## Automatikusan ellenőrzött elfogadási kritériumok

| Kritérium | Hol |
|---|---|
| A böngészőadatok törlése után a mappából egy lépésben helyreáll | `folder.test.ts` › „böngészőadatok törlése után…” + kézi 2. pont |
| Sérült, csonka vagy ismeretlen sémaverziójú fájl importja semmit nem módosít | `backup.test.ts` › „hibás fájlok importja…”, `foundation.spec.ts` |
| Import és visszaállítás előtt pillanatkép készül, és visszatölthető | `backup.test.ts` › „import előtt pillanatkép készül…”, `foundation.spec.ts` |
| Jelentősen kisebb adatbázis nem írja felül a latest.json-t | `folder.test.ts` › „biztonsági fék…” + kézi 4. pont |
| Export → üres adatbázis → import után rekordról rekordra azonos | `backup.test.ts` › „körkörös teszt”, `foundation.spec.ts` |
| Minden sémamigrációt teszt ellenőriz | `migrations.test.ts` |
| Egy szokás bejelölése után azonnali újratöltéskor a bejelölés megvan | `habits.spec.ts` › „igen/nem szokás…” |
| Futó stopper újratöltés után helyes idővel fut tovább | `habits.spec.ts` › „futó stopper…”, `habitsDb.test.ts` |
| Igen/nem bejelölés 1 koppintás, 1 mp-en belül | `habits.spec.ts` |
| A Garmin-szkript hibája nem akadályozza az appot, és a hibát az app jelzi | `garmin.test.ts` › „garmin/ mappa…” + kézi 7. pont |
| Az esti napló telefonon görgetés nélkül kitölthető 6 skálával | `journal.spec.ts` › „…görgetés nélkül…” (375×812, a mentésre figyelmeztető sáv nélkül) + kézi 5. pont |

## 5. Esti napló valódi telefonon

1. Nyisd meg az appot a telefonon (pl. `npm run preview -- --host`, majd a gép IP-címe és az 5181-es port).
2. Este, vagy a `J` billentyűvel / a Ma képernyő kártyájával nyisd meg az esti naplót.
3. Elvárt: mind a 6 skála, a címkék, a szövegmező és a „Kész” gomb görgetés nélkül látszik. Ha fent látszik a sárga „nincs külső mentés” sáv, az külön sor; beállított mentési mappánál nem jelenik meg.

## 6. Teendők érintőképernyőn

1. Telefonon nyisd meg a Teendők fület, és vegyél fel két feladatot.
2. A ⋮⋮ fogantyúval húzz egyet a Később csoportba. Elvárt: a lap nem görget el, a kék vonal mutatja a helyet, elengedéskor „Áthelyezve: Később”.
3. Egy feladatot húzz balra kb. 2 cm-t. Elvárt: piros „Törlés” háttér, elengedve „Kukába téve” és Visszavonás gomb.

## 7. Garmin-szinkron valódi fiókkal

1. Kövesd a [tools/garmin_sync/README.md](../tools/garmin_sync/README.md) lépéseit, és futtasd: `python garmin_sync.py --selftest`, majd `--folder <mentési mappa>`.
2. Elvárt: a `garmin/` mappában napi JSON-fájlok és `_status.json`; az appban (Chrome/Edge, mentési mappa beállítva) újratöltés után a Napló → Egészség táblázatban megjelennek az értékek, a Beállítások → Napló és egészségadatok alatt az utolsó sikeres futás.
3. Hibapróba: írd át a `_status.json`-ban az `error` mezőt egy szövegre, töltsd újra az appot. Elvárt: sárga „Garmin-szinkron … hiba” sáv „Bevitel kézzel” gombbal, az app minden más része működik.

## 8. Telefonos bevitel és új funkciók

1. Telefonon a Napló → Egészség → Adatok bevitele oldalon az Elalvás mezőbe írd: 2315. Elvárt: számbillentyűzet, a mezőben „23:15”.
2. Kerülendő szokás bejelölése után megjelenik a „mi előzte meg?” ablak; az okok a szokás részletes oldalán, a Minták kártyán összesítve látszanak.
3. Az „Energia most” gombokkal pár nap alatt rögzíts 2–3 mérést naponta; az Elemzés → Trendek → Napi energiagörbe mutatja a legjobb sávot.
