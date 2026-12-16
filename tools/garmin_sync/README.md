# Garmin-szinkron (opcionális)

Ez a kis Python-szkript naponta lehívja a Garmin Connectből az alvás-, pulzus-, HRV-, stressz-, Body Battery- és lépésadataidat, és a Szokáskövető **mentési mappájába** írja őket (`garmin/` almappa). Az app induláskor és óránként beolvassa a fájlokat, és „automatikus” forrásként importálja őket. A kézzel bevitt értékeket nem írja felül.

> **Fontos:** a szkript a nem hivatalos [python-garminconnect](https://github.com/cyberjunky/python-garminconnect) könyvtárat használja. A Garmin bármikor megváltoztathatja a bejelentkezést (2026 márciusában ez meg is történt), ilyenkor a szinkron leáll. Az app ettől függetlenül működik: jelzi a hibát, és addig kézzel vagy CSV-ből viheted be az adatokat.
>
> A szkriptet valódi Garmin-fiókkal nem próbáltuk ki. Az átalakítást és a fájlírást a `--selftest` ellenőrzi; a bejelentkezés a könyvtár aktuális működésétől függ.

## 1. Telepítés

Python 3.12 vagy újabb kell ([python.org](https://www.python.org/downloads/); Windowson a telepítőben pipáld be az „Add python.exe to PATH” opciót).

```powershell
cd C:\Users\<te>\Documents\Szokaskoveto\tools\garmin_sync
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python garmin_sync.py --selftest
```

macOS / Linux alatt az aktiválás: `source .venv/bin/activate`.

## 2. Első futtatás (bejelentkezés)

Add meg a mentési mappát, amelyet az appban a Beállítások → Mentések alatt választottál:

```powershell
python garmin_sync.py --folder "D:\OneDrive\Szokaskoveto-mentes"
```

Ilyenkor a szkript a terminálban bekéri az e-mail-címedet, a jelszavadat és, ha be van kapcsolva, a kétlépcsős azonosító kódot. **A jelszó nem kerül fájlba**; a könyvtár a saját bejelentkezési tokenjeit a gépeden tárolja (alapból `~/.garminconnect`, Windowson `C:\Users\<te>\.garminconnect`). A további futások már jelszó nélkül lépnek be.

Minden futás az utolsó 7 napot hívja le (`--days 14` több napot), így a kimaradt napok is pótlódnak. Eredmény:

```
<mentési mappa>/garmin/2026-12-16.json
<mentési mappa>/garmin/_status.json
```

## 3. Ütemezés: naponta kétszer (9:00 és 21:00)

Az ütemezett futás nem interaktív: ha a mentett bejelentkezés lejár, hibát ír a `_status.json`-ba, az app pedig jelzi. Ilyenkor futtasd újra kézzel az első lépést.

### Windows – Feladatütemező

PowerShellben (a saját útvonalaiddal):

```powershell
$py = "C:\Users\<te>\Documents\Szokaskoveto\tools\garmin_sync\.venv\Scripts\python.exe"
$script = "C:\Users\<te>\Documents\Szokaskoveto\tools\garmin_sync\garmin_sync.py"
$action = New-ScheduledTaskAction -Execute $py -Argument "`"$script`" --folder `"D:\OneDrive\Szokaskoveto-mentes`""
$triggers = @((New-ScheduledTaskTrigger -Daily -At 9:00), (New-ScheduledTaskTrigger -Daily -At 21:00))
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "Szokaskoveto Garmin-szinkron" -Action $action -Trigger $triggers -Settings $settings
```

Kézi próba: `Start-ScheduledTask -TaskName "Szokaskoveto Garmin-szinkron"`. Törlés: `Unregister-ScheduledTask -TaskName "Szokaskoveto Garmin-szinkron"`.

### macOS – launchd

Hozd létre a `~/Library/LaunchAgents/hu.szokaskoveto.garmin.plist` fájlt:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>hu.szokaskoveto.garmin</string>
  <key>ProgramArguments</key>
  <array>
    <string>/Users/te/Szokaskoveto/tools/garmin_sync/.venv/bin/python</string>
    <string>/Users/te/Szokaskoveto/tools/garmin_sync/garmin_sync.py</string>
    <string>--folder</string>
    <string>/Users/te/Library/CloudStorage/OneDrive/Szokaskoveto-mentes</string>
  </array>
  <key>StartCalendarInterval</key>
  <array>
    <dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer></dict>
    <dict><key>Hour</key><integer>21</integer><key>Minute</key><integer>0</integer></dict>
  </array>
  <key>StandardErrorPath</key><string>/tmp/szokaskoveto-garmin.log</string>
</dict>
</plist>
```

Betöltés: `launchctl load ~/Library/LaunchAgents/hu.szokaskoveto.garmin.plist`. Kézi próba: `launchctl start hu.szokaskoveto.garmin`.

### Linux – cron

`crontab -e`, majd:

```
0 9,21 * * * /home/te/Szokaskoveto/tools/garmin_sync/.venv/bin/python /home/te/Szokaskoveto/tools/garmin_sync/garmin_sync.py --folder /home/te/OneDrive/Szokaskoveto-mentes >> /tmp/szokaskoveto-garmin.log 2>&1
```

## Fájlformátum

Napi fájl (`garmin/YYYY-MM-DD.json`), a hiányzó érték `null`:

```json
{
  "date": "2026-12-16",
  "fetchedAt": "2026-12-16T08:00:05+00:00",
  "sleepMinutes": 440,
  "sleepScore": 81,
  "bedTime": "23:20",
  "wakeTime": "07:10",
  "restingHr": 52,
  "hrv": 46,
  "avgStress": 27,
  "bodyBatteryMax": 85,
  "steps": 8123
}
```

Állapotfájl (`garmin/_status.json`):

```json
{ "version": "1.0", "lastAttemptAt": "…", "lastSuccessAt": "…", "error": null }
```

Az app figyelmeztet, ha az `error` nem üres, vagy az utolsó sikeres futás 2 napnál régebbi.

## Hibaelhárítás

- **„Nincs érvényes mentett bejelentkezés”**: futtasd kézzel terminálból, és lépj be újra.
- **Bejelentkezési hiba a könyvtárból**: valószínűleg a Garmin megint változtatott. Nézd meg a python-garminconnect oldalát, frissítsd a `requirements.txt`-ben a verziót (`pip install -U garminconnect`), és próbáld újra.
- **Egy mező mindig üres**: lehet, hogy az órád nem méri (pl. HRV), vagy a Garmin válasza megváltozott; a többi mező ettől még beérkezik.
