# Szokáskövető és TODO app – specifikáció

2026. dec. 16.

## Áttekintés és célok

Egy böngészőben futó, offline-first személyes app két modullal: szokáskövető esti naplóval és TODO lista. A fő cél, hogy a napi szokásokból és a napi állapotból rejtett összefüggések derüljenek ki, például: „az előző esti alkohol után másnap átlagosan 0,8 ponttal kisebb az energiám”.

A felület nyelve magyar. Egyetlen felhasználó van, nincs szerver és nincs bejelentkezés. Minden adat a felhasználó gépén marad.

**Nem alku tárgya: nem lehet adatvesztés.** Ezért a mentés az első mérföldkő része, nem utólagos funkció (lásd: Adatbiztonság és mentés).

## Tervezési elvek

- **Gyors bevitel:** egy szokás bejelölése 1 koppintás, az esti napló kitöltése legfeljebb 60 másodperc.
- **Állandó mérés:** a naplókérdések és skálák stabilak, mert csak így lehet a napokat összevetni.
- **Őszinte elemzés:** az app mindig mutatja, hány napon alapul egy állítás, és nem jelez véletlen különbséget összefüggésként.
- **Mobilbarát:** reszponzív, telepíthető webapp (PWA), hogy telefonon is használható legyen.

## Hatókör: v1

- Szokások három mérési típussal (igen/nem, mennyiség, idő), építendő és kerülendő szokások.
- Esti napló (6 skála, címkék, szöveg) és reggeli mini check-in.
- Garmin-adatok manuális bevitele és CSV-importja; opcionálisan automatikus szinkron egy helyi segédszkripttel.
- TODO lista (Ma / Később / Kész).
- Elemzés: „X-es napok vs. nem X-es napok” és késleltetett (másnapi) hatás.
- Többszintű, automatikus mentés és visszaállítás.

A v2 elemei a dokumentum végén szerepelnek.

## Technológia és architektúra

Az app statikus kliensoldali webapp: build után bármilyen statikus tárhelyről vagy helyben (`npm run preview`) futtatható. Elsődleges böngésző: asztali Chrome vagy Edge, mert csak ezek tudnak automatikusan fájlba menteni egy választott mappába.

| Réteg | Választás | Miért |
|---|---|---|
| Keretrendszer | React + TypeScript, Vite | Gyors fejlesztés, típusbiztonság az adatmodellhez |
| Helyi adatbázis | IndexedDB a Dexie.js könyvtárral | Tartós, tranzakciós, nagy adatmennyiséget is bír; a localStorage nem elég megbízható |
| Fájlmentés | File System Access API (showDirectoryPicker) | Automatikus mentés egy választott mappába |
| Offline és telepítés | vite-plugin-pwa (service worker + manifest) | Internet nélkül is fut, telefonon kezdőképernyőre tehető |
| Grafikonok | Recharts | Egyszerű vonal-, oszlop- és szórásdiagram |
| Dátumkezelés | date-fns, magyar locale | Hét hétfővel kezdődik, magyar dátumformátum |
| Validáció | Zod | Az import és a mentett fájlok sémaellenőrzése |
| Tesztek | Vitest (logika), Playwright (fő folyamatok) | Az elemzés és a mentés hibái csendesek, ezért tesztelni kell őket |

### Kódszerkezet

- `src/db/` – Dexie séma, migrációk, adatelérési függvények. A UI soha nem ír közvetlenül az adatbázisba, csak ezeken keresztül.
- `src/backup/` – pillanatképek, mappába mentés, export/import, visszaállítás.
- `src/features/habits, journal, health, todo, insights, settings` – modulonként komponensek és logika.
- `src/analysis/` – tiszta függvények (napi táblázat építése, statisztika), UI nélkül, teljes tesztlefedettséggel.
- `tools/garmin_sync/` – opcionális Python segédszkript (lásd: Garmin-adatok).

### Nap határa

A „nap” beállítható időpontban ér véget, alapértelmezés szerint hajnali 4:00-kor. Így az éjfél után kitöltött napló vagy bejelölt szokás még az előző naphoz tartozik. Minden bejegyzés dátuma `YYYY-MM-DD` szöveg a helyi időzóna szerint (Europe/Budapest), nem időbélyeg.

## Adatbiztonság és mentés

Az adat egyszerre három helyen létezik: a böngésző adatbázisában, egy helyi mentési mappában és, ha a mappa egy felhős szinkronmappában van, a felhőben is. Ha bármelyik elvész, a másik kettőből visszaállítható. Javasolt beállítás: a mentési mappa a Google Drive, Dropbox, OneDrive vagy iCloud Drive asztali szinkronmappájában legyen, így az app maga nem kommunikál semmilyen felhővel, mégis lesz felhős másolat.

Az app a mappába ment és onnan importál; a felhőbe a felhőszolgáltató saját kliense másol, a Garmin-adat pedig ugyanebbe a mappába érkezik.

### Védelmi szintek

1. **Azonnali írás.** Minden módosítás azonnal, tranzakcióban kerül az IndexedDB-be. Nincs „Mentés” gomb és nincs memóriában várakozó változás. A futó stopperek állapota (`startedAt`) is az adatbázisban van, így egy újratöltés nem nullázza le őket.
2. **Tartós tárhely kérése.** Első indításkor az app meghívja a `navigator.storage.persist()` függvényt, hogy a böngésző ne törölje automatikusan az adatokat. Ha a kérést elutasítja, a Beállításokban figyelmeztetés jelenik meg.
3. **Belső pillanatképek.** Naponta az első megnyitáskor, valamint minden import és visszaállítás előtt teljes pillanatkép készül egy külön IndexedDB-táblába. Az utolsó 30 marad meg. Ez a véletlen törlés vagy rossz import ellen véd.
4. **Automatikus mentés mappába (Chrome/Edge).** A felhasználó egyszer kiválaszt egy mappát. Az app minden változás után legfeljebb 5 másodperccel felülírja a `latest.json` fájlt, és naponta egyszer létrehoz egy `daily/backup-YYYY-MM-DD.json` fájlt. A napi fájlokból az utolsó 90 marad meg, utána havonta egy.
5. **Export és emlékeztető más böngészőkben.** Safariban, Firefoxban és iPhone-on nincs mappába mentés. Ott egy sáv jelzi, ha az utolsó külső mentés 7 napnál régebbi, és egy gombbal letölthető a teljes JSON-export.

### Biztonságos fájlírás

- A `latest.json` írása előbb egy `latest.tmp.json` fájlba történik, és csak sikeres írás és visszaolvasás után váltja le az előzőt. Így egy megszakadt írás nem rontja el a mentést.
- Minden mentésfájl tartalmazza: `schemaVersion`, `appVersion`, `exportedAt`, rekordszámok táblánként, és SHA-256 ellenőrzőösszeg a tartalomról.
- **Biztonsági fék:** ha az új mentés rekordszáma több mint 20%-kal kisebb az előzőnél, az app nem írja felül a `latest.json`-t, hanem külön fájlba menti, és rákérdez. Ez véd az ellen, hogy egy üres vagy sérült adatbázis felülírja a jó mentést.
- A mappa engedélyét (`FileSystemDirectoryHandle`) az app az IndexedDB-ben tárolja. Indításkor ellenőrzi; ha a böngésző újra engedélyt kér, egy sáv jelenik meg „Mentés folytatása” gombbal (a böngésző ezt csak kattintásra engedi).

### Visszaállítás és import

- Első indítás üres adatbázissal: ha a kiválasztott mappában van `latest.json`, az app felajánlja a visszaállítást. Így egy törölt böngésző vagy új gép egy lépésben helyreáll.
- Import: fájl kiválasztása → Zod-validáció és ellenőrzőösszeg → előnézet (rekordszámok, dátumtartomány) → „Csere” vagy „Egyesítés”. Egyesítésnél rekordonként az `updatedAt` szerinti újabb nyer. Import előtt mindig pillanatkép készül.
- Sérült vagy ismeretlen sémaverziójú fájl esetén az app nem módosít semmit, és érthető hibaüzenetet ad.
- A Beállítások → Mentések oldalon listázható minden belső pillanatkép és mappában lévő mentés, bármelyik visszaállítható.

### Véletlen törlés elleni védelem

- Semmi nem törlődik véglegesen: minden rekordnak van `deletedAt` mezője (soft delete). A Kukából 30 napig visszaállítható.
- Szokást törölni nem, csak archiválni lehet, hogy az elemzéshez a régi adatok megmaradjanak.
- Az adatbázis-séma minden változása számozott Dexie-migráció. Migráció előtt automatikus pillanatkép készül.

### Mentési állapot a felületen

A fejlécben egy kis jelző mutatja: zöld = mappa aktív, utolsó mentés ideje; sárga = engedély kell vagy 7 napnál régebbi a külső mentés; piros = az utolsó mentési kísérlet sikertelen. Kattintásra a Mentések oldal nyílik.

## Adatmodell

Minden rekordnak van `id` (UUID), `createdAt`, `updatedAt` és `deletedAt` (null, ha él) mezője; ezeket a táblázatok nem ismétlik. Az időpontok ISO 8601 szövegek, a napok `YYYY-MM-DD` szövegek.

| Tábla | Fő mezők | Megjegyzés |
|---|---|---|
| habits | name, type (binary / quantity / duration), polarity (build / avoid), unit, step, target, targetPeriod (day / week), schedule, timeOfDay (morning / day / evening / anytime), color, icon, order, archivedAt | schedule: `{kind: 'daily' \| 'days' \| 'timesPerWeek', days?: number[], timesPerWeek?: number}` |
| habitEntries | habitId, date, value, note | Egyedi kulcs: [habitId+date]. value: igen/nem = 1 vagy 0, mennyiség = szám, idő = másodperc |
| timers | habitId, date, startedAt | Futó stopper; leállításkor hozzáadódik a napi értékhez, és a rekord törlődik |
| journalMetrics | name, kind (evening / morning), min, max, lowLabel, highLabel, invert, order, archivedAt | invert: true a stressznél: nagyobb érték = rosszabb |
| journalEntries | date, kind (evening / morning), ratings ({metricId: number}), tagIds, text, bedTime, wakeTime | Egyedi kulcs: [date+kind]. bedTime / wakeTime HH:mm, a reggeli bejegyzésben |
| tags | name, group, archivedAt | Csoportok pl. Testi, Társas, Munka, Környezet |
| healthDaily | date, sleepMinutes, sleepScore, bedTime, wakeTime, restingHr, hrv, avgStress, bodyBatteryMax, steps, sources | Egyedi kulcs: date. sources: mezőnként manual / csv / auto |
| todos | title, status (open / done), bucket (today / later), dueDate, priority (normal / high), order, completedAt | |
| snapshots | takenAt, reason, data, checksum | Belső pillanatképek, legfeljebb 30 |
| settings | kulcs–érték párok | Nap határa, mentési mappa, elemzési küszöbök, utolsó külső mentés ideje |

### Alapértelmezett adatok első indításkor

- **Esti skálák (1–5):** Hangulat, Energia, Fizikai állapot, Stressz (fordított), Fókusz, Elégedettség a nappal.
- **Reggeli skálák (1–5):** Alvás minősége (érzet), Energia ébredéskor.
- **Címkék:** Fejfájás, Betegség, Veszekedés, Társasági program, Utazás, Fellépés/stúdió, Rossz idő, Késő képernyőhasználat, Nagy munkanap.
- Szokások nincsenek előre felvéve; az első indításkor egy rövid varázsló ajánl néhányat (alvás időben, edzés, zongoragyakorlás percben, víz literben, alkohol és dohányzás kerülendőként), amelyeket egy koppintással fel lehet venni.

Skálát és címkét lehet átnevezni, archiválni és újat felvenni, de az app figyelmeztet, hogy egy skála jelentésének megváltoztatása rontja a régi adatokkal való összevethetőséget.

## Szokások modul

A Ma képernyő fő része a mai szokások listája, napszak szerint csoportosítva (Reggel / Napközben / Este / Bármikor). Csak azok a szokások jelennek meg, amelyek az ütemezés szerint ma esedékesek; a többi egy összecsukható „Nem mai” csoportban van.

### Szokás felvétele és szerkesztése

Űrlap mezői: név, mérési típus, építendő vagy kerülendő, mértékegység és lépésköz (mennyiségnél), cél és célidőszak, ütemezés, napszak, szín és ikon. Kötelező csak a név és a típus; a többi értelmes alapértéket kap. A sorrend húzással módosítható.

### Bejelölés típusonként

| Típus | Kártya a Ma listán | Interakció |
|---|---|---|
| Igen/nem | Név + pipa kör | Egy koppintás = kész, újabb koppintás = visszavonás |
| Mennyiség | Név, „1,25 / 2 l”, haladási sáv | + és − gomb a lépésközzel; hosszú nyomásra vagy a számra koppintva pontos érték írható be |
| Idő | Név, „35 / 45 perc”, haladási sáv | Start/stop gomb stopperrel; a szám koppintására kézi bevitel („45”, „1:30”) |
| Kerülendő | Név + „12 napja nem” számláló | Alapból „nem csináltam”; egy koppintás jelzi, hogy ma megtörtént (igen/nem vagy mennyiség, pl. 3 cigaretta) |

- Egyszerre több stopper is futhat. A futó stopper a fejlécben is látszik, onnan leállítható.
- Elért cél esetén a kártya zöld lesz; mennyiségnél a cél túlléphető.
- Minden bejegyzéshez opcionális rövid megjegyzés fűzhető (hosszú nyomás vagy jobb klikk).
- Pótlás: a dátumváltóval (◀ ma ▶) korábbi napok is szerkeszthetők. Jövőbeli nap nem szerkeszthető.
- A visszavonás minden módosításnál elérhető egy 5 másodperces „Visszavonás” üzenetből.

### Heti cél és ütemezés

- `daily`: minden nap esedékes.
- `days`: kiválasztott napokon (pl. hétfő, szerda, péntek).
- `timesPerWeek`: heti N alkalom; minden nap megjelenik, „2 / 3 ezen a héten” kijelzéssel, amíg a heti cél nincs meg.

### Szokás részletes nézete

- Naptár-hőtérkép az elmúlt 12 hónapról; a szín erőssége a célhoz viszonyított teljesítést mutatja.
- Sorozat (streak): jelenlegi és leghosszabb. Ütemezett szokásnál csak az esedékes napok számítanak; kerülendőnél a sorozat az utolsó előfordulás óta eltelt napok száma, és látszik a pontos dátum is („utoljára: dec. 4.”).
- Statisztika: teljesítési arány az elmúlt 7 / 30 / 90 napban; mennyiségnél és időnél heti átlag oszlopdiagramon.
- Gyors link az Elemzésre: „Mivel függ össze ez a szokás?”

### Automatikusan számolt szokások

Néhány szokást az app maga tölt ki, nem kell bejelölni (a felhasználó bekapcsolhatja őket):

- **Lefekvés időben:** a lefekvési idő az előző 14 nap mediánjához képest ±30 percen belül van-e.
- **Ébredés időben:** ugyanígy az ébredési időre.
- **Alvás legalább X óra:** a `healthDaily.sleepMinutes` alapján, X beállítható.

Az időpontok forrása elsősorban a Garmin-adat, ha nincs, a reggeli check-in.

## Esti napló és reggeli check-in

A napló az elemzés „eredményoldala”: a szokások a bemenetek, a napló skálái az állapot. Mindkettő egyetlen képernyő, görgetés nélkül kitölthető telefonon is.

### Esti napló

1. **Skálák:** skálánként öt nagy gomb (1–5), a két végén rövid felirat (pl. „nagyon rossz” – „nagyon jó”). Nincs előre kiválasztott érték, hogy a lusta „hagyom, ahogy van” ne torzítsa az adatot.
2. **Címkék:** csoportosított chipek, egy koppintással ki-be kapcsolhatók. A lista alján „+ új címke”.
3. **Szabad szöveg:** egy opcionális mező „Mi történt ma?” felirattal.
4. **Összegző sáv:** a mai szokások állapota kompaktan (pl. 6/8 kész), hogy a hiányzókat ott helyben be lehessen jelölni.

- Mentés minden érintésre azonnal (nincs külön Mentés gomb), a lap alján „Kész” gomb csak bezárja a nézetet.
- A napló részben kitöltve is érvényes; az elemzés a hiányzó értékeket kihagyja, nem nullának veszi.
- Este 20:00 után (beállítható) a Ma képernyő tetején „Esti napló” kártya jelenik meg, amíg nincs kitöltve.
- Ha nyitva van az app, böngészőértesítés is kérhető a beállított időpontban. Bezárt böngészőnél ez nem működik megbízhatóan, ezért v1-ben nem ígérünk többet.

### Reggeli check-in

Reggel 4:00 és dél között a Ma képernyő tetején egy kis kártya kéri:

- Alvás minősége (érzet, 1–5) és Energia ébredéskor (1–5).
- Lefekvés és ébredés ideje (HH:mm) – előre kitöltve a Garmin-adatból, ha már van.
- Egy „Garmin-adatok” sor, amely kinyitva a manuális bevitel mezőit mutatja (lásd: Garmin-adatok).

A reggeli bejegyzés az aznapi dátumot kapja, de az elemzés tudja, hogy az előző éjszakáról szól: az előző nap szokásai és a reggeli állapot között 1 napos késleltetéssel keres összefüggést.

### Napló nézet

- Időrendi lista visszafelé: dátum, skálák mini oszlopokkal, címkék, a szöveg első sora.
- Szűrés címkére és szövegkeresés.
- Skálánként vonaldiagram a napi értékekkel és 7 napos mozgóátlaggal.

## Garmin-adatok

A Garmin-adatok három úton kerülhetnek be, és mindhárom ugyanabba a `healthDaily` táblába ír. A manuális bevitel mindig elérhető tartalék marad, mert az automatikus út nem hivatalos, és bármikor elromolhat.

### Mezők

| Mező | Egység | Garmin-megnevezés |
|---|---|---|
| sleepMinutes | perc (bevitel h:mm) | Alvás időtartama |
| sleepScore | 0–100 | Alvási pontszám |
| bedTime, wakeTime | HH:mm | Elalvás, ébredés |
| restingHr | bpm | Nyugalmi pulzus |
| hrv | ms | Éjszakai HRV-átlag |
| avgStress | 0–100 | Átlagos stresszszint |
| bodyBatteryMax | 0–100 | Body Battery napi maximum |
| steps | db | Lépések |

Minden mező opcionális. A beállításokban kikapcsolhatók azok, amelyeket a felhasználó nem követ.

### 1. szint: manuális bevitel (v1)

- A reggeli check-in „Garmin-adatok” sorában, valamint egy külön Egészség nézetben, napra visszamenőleg is.
- Számbillentyűzet mobilon, h:mm és HH:mm formátum-ellenőrzés, ésszerű tartományok (pl. pulzus 30–120).
- Cél: az egy napi adat 30 másodperc alatt bevihető legyen a Garmin Connect app mellett.

### 2. szint: CSV-import (v1)

- Általános CSV-importáló, mert a Garmin exportált fájljainak oszlopnevei és formátumai változnak (pl. Garmin Connect webes jelentésekből letöltött CSV).
- Lépések: fájl kiválasztása → oszlopok hozzárendelése a fenti mezőkhöz → dátum- és számformátum felismerése (tizedesvessző is) → előnézet → import.
- A hozzárendelés előbeállításként menthető, így legközelebb egy kattintás.
- Ütközés: ha egy napra már van kézzel bevitt érték, az import alapból nem írja felül; az előnézet jelzi az eltéréseket, és egyenként vagy egyszerre felülírhatók.

### 3. szint: automatikus szinkron helyi szkripttel (opcionális, v1 vége)

Böngészőből közvetlenül nem lehet a Garmin Connectből adatot lehívni. A hivatalos Garmin fejlesztői (Health) API-hoz jóváhagyás kell, és cégeknek szól, ezért személyes használatra nem reális. A megoldás egy kis helyi Python-szkript, amely a nem hivatalos python-garminconnect könyvtárat használja; ez támogatja többek között az alvás-, stressz- és HRV-adatokat.

**Kockázat:** 2026 márciusában a Garmin megváltoztatta a bejelentkezési folyamatot, ami ideiglenesen az összes közösségi könyvtárat elrontotta, és az eredeti hitelesítő könyvtár, a garth, megszűnt. A python-garminconnect azóta új hitelesítéssel működik, de egy hasonló változás bármikor megismétlődhet. Ezért a szkript hibája soha nem akadályozhatja az app használatát.

Működés:

1. `tools/garmin_sync/garmin_sync.py`, Python 3.12+, függőségek: garminconnect (0.3 vagy újabb) és ami a könyvtárnak kell, egy `requirements.txt`-ben rögzített verziókkal.
2. Első futtatáskor interaktív bejelentkezés a terminálban (kétlépcsős azonosítással is). A jelszó nem kerül fájlba; a könyvtár a saját tokenjeit a felhasználó gépén tárolja (alapból `~/.garminconnect`).
3. Minden futáskor lehívja az utolsó 7 nap adatait (így a kimaradt napok is pótlódnak), és naponként egy `garmin/YYYY-MM-DD.json` fájlt ír a mentési mappába, a fenti mezőnevekkel és `fetchedAt` időbélyeggel.
4. Ütemezés: macOS-en launchd, Windowson Feladatütemező, Linuxon cron, naponta kétszer (pl. 9:00 és 21:00). A README lépésről lépésre leírja mindhármat.
5. Az app induláskor és óránként beolvassa a `garmin/` mappát, és az új vagy megváltozott fájlokat auto forrásként importálja. A kézzel bevitt értékeket nem írja felül.
6. A szkript hiba esetén egy `garmin/_status.json` fájlba írja az utolsó sikeres futás idejét és a hibaüzenetet. Ha az utolsó sikeres szinkron 2 napnál régebbi, az app ezt jelzi, és felajánlja a manuális bevitelt.

A mappán keresztüli kapcsolat miatt az app továbbra is szerver nélküli marad, és a Garmin-adatok automatikusan a mentés részévé válnak.

## TODO modul

Egyszerű, gyors teendőlista, külön fülön. A cél az átláthatóság, nem a projektmenedzsment.

- **Gyors bevitel:** a lista tetején egysoros mező, Enterre felveszi a feladatot a Ma csoportba. Asztali gépen az N billentyű bárhonnan erre a mezőre ugrik.
- **Három csoport:** Ma, Később, Kész. A Kész csoport alapból össze van csukva, és a mai nap elvégzett feladatai felül vannak.
- **Kipipálás:** egy koppintás a körre; a feladat áthúzva a Kész csoportba kerül, 5 másodperces visszavonási lehetőséggel.
- **Opcionális mezők:** határidő (dátumválasztó) és kiemelt prioritás (csillag). A lejárt határidejű feladat piros dátumot kap; a mai határidejű feladat automatikusan a Ma csoportban jelenik meg.
- **Rendezés:** húzással a csoporton belül és a csoportok között.
- **Szerkesztés:** a címre koppintva helyben szerkeszthető; balra húzásra (mobilon) vagy egy menüből törölhető a Kukába.
- **Ma képernyő:** a mai teendők egy kompakt kártyában a szokások alatt is látszanak, onnan is kipipálhatók.

Kapcsolat az elemzéssel: az adott napon elvégzett feladatok száma automatikusan változóként kerül a napi táblázatba („Elvégzett teendők”), így látható, mi jár együtt a produktívabb napokkal.

## Elemzés: összefüggések keresése

Az Elemzés fül két kérdésre válaszol: „Mivel jár együtt egy jó vagy rossz nap?” és „Mire hat ez a szokás?”. Minden állítás mellett ott a napok száma, és a gyenge vagy kevés adaton alapuló különbségek nem jelennek meg találatként.

### 1. Napi táblázat (az elemzés alapja)

Az `src/analysis/buildDailyTable.ts` tiszta függvény napi sorokat épít az összes adatból. Egy sor = egy nap, oszlopai:

- **Szokások:** igen/nem és kerülendő = 0/1; mennyiség és idő = szám. Hiányzó bejegyzés igen/nem szokásnál 0, ha aznap esedékes volt és volt bármilyen adatbevitel aznap; különben hiányzó (így egy teljesen kihagyott nap nem számít „nem csináltam”-nak).
- **Naplóskálák:** esti és reggeli értékek; a fordított skálák (stressz) jelzéssel.
- **Címkék:** 0/1, csak a naplót kitöltő napokon (különben hiányzó).
- **Egészségadatok:** a `healthDaily` mezői.
- **Számított:** elvégzett teendők száma, lefekvés/ébredés eltérése a 14 napos mediántól percben, a hét napja, hétvége 0/1.

A késleltetéshez a táblázat eltolt változatait használja: az előzmény az X napon, az eredmény az X + k napon, ahol k = 0, 1 vagy 2.

### 2. „X-es napok vs. nem X-es napok”

Minden 0/1 változóra (szokás, kerülendő szokás, címke) és minden eredményre (naplóskálák, alvás, HRV, stressz, elvégzett teendők), k = 0, 1 és 2 késleltetéssel:

- két csoport átlaga és elemszáma (n₁, n₀);
- különbség az eredmény saját egységében;
- hatásméret (Cohen-féle d):

  d = (x̄₁ − x̄₀) / s_p, ahol s_p = √(((n₁ − 1)s₁² + (n₀ − 1)s₀²) / (n₁ + n₀ − 2))

- Welch-féle t-próba p-értéke, majd Benjamini–Hochberg-korrekció az összes egyszerre vizsgált párra. Ez szűri ki a sok összevetés miatti véletlen találatokat.

### 3. Mennyiségi kapcsolatok

Mennyiségi és időalapú szokásokra, valamint az egészségadatokra (pl. alvásidő → energia) Spearman-féle rangkorreláció k = 0, 1 és 2 késleltetéssel. A részletes nézet szórásdiagramot mutat, és a változót harmadokra (tercilisekre) bontva az eredmény átlagát, így küszöbök is látszódnak (pl. „6,5 óra alvás alatt esik az energia”).

### 4. Szűrés és besorolás

| Besorolás | Feltétel (alapértelmezés, beállítható) |
|---|---|
| Erős | mindkét csoport legalább 15 nap, \|d\| ≥ 0,8 vagy \|r\| ≥ 0,5, korrigált p < 0,05 |
| Közepes | mindkét csoport legalább 10 nap, \|d\| ≥ 0,5 vagy \|r\| ≥ 0,3, korrigált p < 0,10 |
| Érdemes figyelni | mindkét csoport legalább 7 nap, \|d\| ≥ 0,5, a korrekción nem ment át |
| Nem jelenik meg | minden más |

- **Hétvége-ellenőrzés:** minden találatra külön kiszámolja a különbséget hétköznapokra és hétvégékre. Ha a kettő iránya eltér, vagy az egyik csoportban nincs elég adat, a találat „a hétvége torzíthatja” címkét kap.
- **Ugyanaz a hatás többször:** ha egy előzmény–eredmény pár több késleltetéssel is találat, csak a legerősebb jelenik meg, a többi a részletes nézetben.

### 5. Megjelenítés

- Találatkártyák magyar mondattal, besorolás szerint rendezve, pl.: „Azokon a napokon, amikor előző nap ivtál alkoholt, az energiád átlagosan 0,8 ponttal alacsonyabb (2,9 vs. 3,7; 12 vs. 31 nap). Erős.” A fordított skálánál (stressz) a mondat helyesen fogalmaz („magasabb stressz” = rosszabb).
- Szűrők: eredmény szerint (pl. csak Energia), előzmény szerint (pl. csak egy szokás), időszak (utolsó 30 / 90 nap / minden).
- Részletes nézet: a két csoport eloszlása egymás mellett (pontdiagram), a késleltetések összehasonlítása, a hétköznap/hétvége bontás.
- Trendek: bármely változó vonaldiagramja 7 napos mozgóátlaggal; két változó együttes megjelenítése két tengellyel.
- Adatmennyiség-jelző: ha kevés az adat, a fül tetején: „18 napnyi adatod van. Megbízható összefüggésekhez kb. 30–60 nap kell.” Szokásonként is látszik, hány nap hiányzik még a minimumhoz.
- Állandó figyelmeztetés a fül alján: az együttjárás nem bizonyítja az ok-okozatot; az ok-okozat tesztelésére a v2 kísérlet módja szolgál.

### 6. Teljesítmény

Az elemzés Web Workerben fut, hogy a felület ne akadjon. 2 évnyi adaton (kb. 730 nap, 30 változó) is 2 másodperc alatt kell lefutnia. Az eredmény gyorsítótárban marad, és csak adatváltozáskor számolódik újra.

## Felület, navigáció, beállítások

Az app öt fő nézetből áll. Mobilon alsó fülsor, asztali gépen bal oldali menü. A fejlécben mindig látszik a dátumváltó, a futó stopperek és a mentési állapot jelzője.

| Nézet | Tartalom |
|---|---|
| Ma | Reggeli check-in kártya (reggel), mai szokások napszakonként, mai teendők kompakt kártyája, esti napló kártya (este) |
| Napló | Naplóbejegyzések listája, skálák trendjei, Egészség (Garmin) adatok napi táblázata |
| Teendők | TODO lista: Ma / Később / Kész |
| Elemzés | Találatkártyák, szűrők, részletes nézetek, trendek |
| Beállítások | Szokások kezelése, skálák és címkék, Garmin-mezők és CSV-import, Mentések, Kuka, nap határa, emlékeztetők, elemzési küszöbök, téma |

### Megjelenés és használhatóság

- Mobil első tervezés, 360 px szélességtől; érintési célpontok legalább 44 × 44 px.
- Világos és sötét téma, alapból a rendszer beállítása szerint.
- Nyugodt, letisztult stílus: kevés szín, a szokások saját színe csak jelölőként.
- Akadálymentesség: billentyűzettel teljesen kezelhető, ARIA-címkék, megfelelő kontraszt.
- Asztali gyorsbillentyűk: N = új teendő, J = esti napló, ← / → = előző/következő nap, T = ma.
- Magyar szám- és dátumformátum (tizedesvessző, „dec. 16., szerda”), a hét hétfővel kezdődik.

### Első indítás

1. Üdvözlő képernyő egy mondattal az app céljáról.
2. Mentési mappa kiválasztása (Chrome/Edge esetén), javaslattal, hogy egy felhős szinkronmappa legyen. Kihagyható, de ilyenkor a mentésjelző sárga marad.
3. Ha a mappában van korábbi mentés: visszaállítás felajánlása.
4. Szokásjavaslatok kiválasztása (lásd: Adatmodell).
5. Esti és reggeli emlékeztető időpontja.

## Fejlesztési sorrend és elfogadási kritériumok

Az appot hat mérföldkőben kell megépíteni, ebben a sorrendben. Minden mérföldkő végén az app használható, a tesztek zöldek, és a következő csak utána kezdődik. A mentés az első mérföldkőben készül el, hogy az első bevitt adat is biztonságban legyen.

1. **Alapok és mentés:** projektváz, Dexie-séma és migrációk, navigáció, nap határa, tartós tárhely, belső pillanatképek, mappába mentés, export/import, visszaállítás, mentésjelző, Kuka.
2. **Szokások:** felvétel, bejelölés mindhárom típussal, stopper, kerülendő szokások, ütemezés, pótlás, részletes nézet hőtérképpel.
3. **Napló és egészségadatok:** esti napló, reggeli check-in, Garmin-mezők manuális bevitele, Napló nézet, automatikusan számolt szokások.
4. **TODO:** teljes modul a Ma kártyával.
5. **Elemzés:** napi táblázat, csoport-összehasonlítás, korreláció, késleltetés, szűrés, találatkártyák, trendek, Web Worker.
6. **Garmin-import:** CSV-importáló, majd a garmin_sync.py szkript README-vel és a garmin/ mappa beolvasása.

### Elfogadási kritériumok: adatbiztonság

Ezeknek automatikus vagy dokumentált kézi tesztként kell létezniük:

- [ ] Egy szokás bejelölése után a lap azonnali bezárása és újranyitása után a bejelölés megvan.
- [ ] Futó stopper mellett újratöltött oldal után a stopper a helyes eltelt idővel fut tovább.
- [ ] A böngészőadatok törlése után az app a mentési mappából egy lépésben, adatvesztés nélkül helyreáll.
- [ ] Sérült, csonka vagy ismeretlen sémaverziójú fájl importja semmit nem módosít, és érthető hibaüzenetet ad.
- [ ] Import és visszaállítás előtt mindig készül pillanatkép, és az visszatölthető.
- [ ] Egy jelentősen kisebb adatbázis nem írja felül a latest.json-t (biztonsági fék).
- [ ] Export → üres adatbázis → import után az adatok rekordról rekordra azonosak (körkörös teszt).
- [ ] Minden sémamigrációt teszt ellenőriz egy előző verziójú minta-adatbázison.

### Elfogadási kritériumok: használat és elemzés

- [ ] Igen/nem szokás bejelölése 1 koppintás, a Ma nézet 1 másodpercen belül betölt.
- [ ] Az esti napló telefonon görgetés nélkül kitölthető 6 skálával.
- [ ] Az elemzési függvények egységtesztjei ismert eredményű mintaadatokon helyes átlagot, d-t, r-t és korrigált p-t adnak.
- [ ] Szintetikus adatokon, ahol „alkohol előző nap” → „alacsonyabb energia” be van építve, az app megtalálja 1 napos késleltetéssel; véletlen zajon nem jelez erős összefüggést.
- [ ] Hiányzó napok nem számítanak „nem csináltam”-nak.
- [ ] A Garmin-szkript leállása vagy hibája nem akadályozza az app használatát, és a hibát az app jelzi.

### Fejlesztői segédeszköz

A Beállításokban, fejlesztői módban, egy gomb 90 nap realisztikus mintaadatot generál beépített összefüggésekkel, hogy az elemzés azonnal kipróbálható legyen. A mintaadat egy gombbal eltávolítható, és soha nem kerül a valódi mentésbe.

## Későbbi fejlesztések (v2)

Ezek nem részei a v1-nek, de az adatmodell és a kódszerkezet ne zárja ki őket. Akkor van értelmük, amikor már 4–6 hétnyi adat gyűlt össze.

- **Kísérlet mód:** hipotézis megadása („14 óra után nincs kávé, 2 hétig”), az időszak megjelölése, a végén az előtte és alatta mért állapot összevetése. Ez az egyetlen funkció, amely az ok-okozatot is közelíti.
- **Hipotézislista:** előre leírt gyanúk; az app jelez, ha már elég adat van a tesztelésükhöz.
- **Szokáskombinációk:** két, már külön is találatot adó előzmény együttes hatása (pl. edzés + korai lefekvés).
- **Legjobb és legrosszabb napok:** a felső és alsó 10% napjainak közös jellemzői.
- **Heti összefoglaló:** a hét legjobb és legrosszabb napja, a legjobban tartott szokás, egy új „érdemes figyelni” találat.
- **Szinkron több eszköz között:** telefon és számítógép közös adatai egy egyszerű háttérrel (pl. saját kis szerver vagy hosztolt adatbázis), az updatedAt alapú egyesítésre építve. Ez oldaná meg az iPhone-os automatikus mentést is.
- **Garmin teljes adatexport (ZIP)** importálása a korábbi évek visszamenőleges betöltéséhez.
- **Időjárás** automatikusan egy ingyenes időjárás-API-ból (hőmérséklet, felhőzet, légnyomás) mint további változó.
- **Kapcsolat a zongoragyakorló appal:** a gyakorlási percek importálása időalapú szokásként.

## Források

- python-garminconnect (GitHub)
- garminconnect 0.3.2 (PyPI) – új hitelesítés
- garth (PyPI) – megszűnt hitelesítő könyvtár
- garmin-givemydata (PyPI) – a 2026. márciusi Garmin-változás leírása
