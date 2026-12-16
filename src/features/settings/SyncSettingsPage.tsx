import { useEffect, useState } from "react";
import { PageHeader } from "../../app/PageHeader";
import { setLocal } from "../../db/repo";
import { formatAgo, formatTimestamp } from "../../lib/format";
import {
  defaultDeviceName,
  EMPTY_STATUS,
  runSync,
  type SyncConfig,
  type SyncProvider,
  type SyncStatus,
} from "../../sync/controller";
import { parseRepo } from "../../sync/github";
import {
  googleAvailable,
  signInWithGoogle,
  signOutGoogle,
} from "../../sync/googleAuth";
import { useLocal } from "../../ui/hooks";
import { useToast } from "../../ui/Toast";

/** Szinkron az eszközök között egy privát GitHub-tárolón keresztül, végponttól végpontig titkosítva. */
export function SyncSettingsPage() {
  const toast = useToast();
  const cfg = useLocal<SyncConfig | null>("syncConfig", null);
  const status = useLocal<SyncStatus>("syncStatus", EMPTY_STATUS);
  const [repo, setRepo] = useState("");
  const [token, setToken] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [provider, setProvider] = useState<SyncProvider>(
    googleAvailable() ? "google" : "github",
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cfg) {
      setRepo(cfg.repo);
      setProvider(cfg.provider ?? "github");
    }
  }, [cfg]);

  const save = async () => {
    if (pass !== pass2) return setError("A két titkosító jelszó nem egyezik.");
    if (pass && pass.length < 8)
      return setError("A titkosító jelszó legyen legalább 8 karakter.");
    const passphrase = pass || (editing ? (cfg?.passphrase ?? null) : null);
    const device = cfg?.device ?? defaultDeviceName();
    let next: SyncConfig;
    if (provider === "google") {
      setError(null);
      setBusy(true);
      try {
        const user = await signInWithGoogle();
        const same = cfg?.provider === "google" && cfg.uid === user.uid;
        next = {
          provider,
          repo: "",
          token: "",
          uid: user.uid,
          email: user.email,
          passphrase,
          device,
          joined: same ? cfg!.joined : false,
        };
      } catch (e) {
        return setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    } else {
      const r = parseRepo(repo);
      if (!r)
        return setError(
          "A tárolót „felhasználó/tároló” formában add meg (pl. FreeHandz/szokaskoveto-adatok).",
        );
      if (!token.trim() && !(cfg?.provider !== "google" && cfg?.token))
        return setError("Add meg a GitHub-tokent.");
      setError(null);
      const sameRepo =
        (cfg?.provider ?? "github") === "github" && cfg?.repo === r;
      next = {
        provider,
        repo: r,
        token: token.trim() || cfg!.token,
        passphrase,
        device,
        joined: sameRepo ? (cfg?.joined ?? false) : false,
      };
    }
    await setLocal("syncConfig", next);
    setToken("");
    setPass("");
    setPass2("");
    setEditing(false);
    const res = await runSync();
    if (res)
      toast.show(
        res.created
          ? "Szinkron beállítva: az adataid felkerültek a tárolóba."
          : `Szinkron kész${res.merged ? `: ${res.merged.added} új, ${res.merged.updated} frissített rekord` : ""}.`,
      );
  };

  const disconnect = async () => {
    if (cfg?.provider === "google")
      await signOutGoogle().catch(() => undefined);
    await setLocal("syncConfig", null);
    await setLocal("syncStatus", EMPTY_STATUS);
    toast.show(
      "Szinkron kikapcsolva ezen az eszközön. A helyi adatok és a tároló tartalma megmaradt.",
    );
  };

  const showForm = !cfg || editing;

  return (
    <div className="page">
      <PageHeader title="Szinkron eszközök között" back="/beallitasok" />

      {cfg && (
        <section className="card">
          <h2>
            <span
              className={`dot ${status.lastError ? "level-yellow" : status.lastSyncAt ? "level-green" : ""}`}
              aria-hidden="true"
            />
            {status.running
              ? "Szinkronizálás…"
              : status.lastError
                ? "Szinkron hiba"
                : "Szinkron bekapcsolva"}
          </h2>
          {status.lastError && (
            <p className="error" role="alert">
              {status.lastError}
            </p>
          )}
          <dl className="kv small">
            <dt>{cfg.provider === "google" ? "Google-fiók" : "Tároló"}</dt>
            <dd>
              {cfg.provider === "google"
                ? (cfg.email ?? "bejelentkezve")
                : cfg.repo}
            </dd>
            <dt>Titkosítás</dt>
            <dd>
              {cfg.passphrase ? "végponttól végpontig (AES-256)" : "nincs"}
            </dd>
            <dt>Ez az eszköz</dt>
            <dd>{cfg.device}</dd>
            <dt>Utolsó szinkron</dt>
            <dd>
              {status.lastSyncAt
                ? `${formatAgo(status.lastSyncAt)} (${formatTimestamp(status.lastSyncAt)})`
                : "még nem volt"}
            </dd>
            {status.lastResult && (
              <>
                <dt>Eredmény</dt>
                <dd>
                  {status.lastResult.added} új, {status.lastResult.updated}{" "}
                  frissített rekord érkezett
                  {status.lastResult.pushed ? "; a változások felkerültek" : ""}
                </dd>
              </>
            )}
          </dl>
          <div className="row">
            <button
              className="btn btn-primary"
              disabled={status.running}
              onClick={() => runSync()}
            >
              Szinkron most
            </button>
            <button className="btn" onClick={() => setEditing(true)}>
              Beállítások módosítása
            </button>
            <button className="btn btn-ghost" onClick={disconnect}>
              Kikapcsolás ezen az eszközön
            </button>
          </div>
          <p className="muted small">
            Automatikusan fut: induláskor, amikor visszatérsz az apphoz,
            módosítás után kb. 15 másodperccel, és 5 percenként. Offline is
            minden működik; a szinkron utólag pótolódik.
          </p>
        </section>
      )}

      {showForm && (
        <section className="card">
          <h2>{cfg ? "Beállítások módosítása" : "Beállítás"}</h2>
          <div
            className="segmented"
            role="radiogroup"
            aria-label="Hová szinkronizáljon"
          >
            {(
              [
                ["google", "Google-fiók"],
                ["github", "GitHub-tároló"],
              ] as const
            ).map(([p, label]) => (
              <button
                type="button"
                key={p}
                role="radio"
                aria-checked={provider === p}
                className={provider === p ? "active" : ""}
                onClick={() => setProvider(p)}
              >
                {label}
              </button>
            ))}
          </div>
          {provider === "google" ? (
            googleAvailable() ? (
              <p className="muted small">
                Jelentkezz be ugyanazzal a Google-fiókkal minden eszközödön. Az
                adataid a fiókodhoz kötve, egy Firebase-adatbázisban tárolódnak;
                más nem fér hozzájuk. A bejelentkezés az eszközön megmarad.
              </p>
            ) : (
              <p className="error small" role="alert">
                A Google-bejelentkezés ebben a verzióban még nincs bekapcsolva
                (hiányzik a Firebase-projekt beállítása). Addig a GitHub-tárolós
                szinkron használható.
              </p>
            )
          ) : (
            <ol className="steps small">
              <li>
                Hozz létre egy <strong>privát</strong> tárolót a GitHubon (pl.{" "}
                <code>szokaskoveto-adatok</code>):{" "}
                <a
                  href="https://github.com/new"
                  target="_blank"
                  rel="noreferrer"
                >
                  github.com/new
                </a>
                .
              </li>
              <li>
                Készíts hozzá egy finomhangolt tokent:{" "}
                <a
                  href="https://github.com/settings/personal-access-tokens/new"
                  target="_blank"
                  rel="noreferrer"
                >
                  Fine-grained token
                </a>
                . Repository access: <em>Only select repositories</em> → csak ez
                a tároló. Permissions → Repository →{" "}
                <em>Contents: Read and write</em>. Más jog nem kell.
              </li>
              <li>
                Add meg itt mindkettőt, és válassz titkosító jelszót. Minden
                eszközön ugyanezt a tárolót és jelszót add meg (a token lehet
                eszközönként külön is).
              </li>
            </ol>
          )}
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {provider === "github" && (
              <>
                <label className="field-col">
                  <span>Tároló</span>
                  <input
                    type="text"
                    value={repo}
                    placeholder="felhasználó/szokaskoveto-adatok"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(e) => setRepo(e.target.value)}
                  />
                </label>
                <label className="field-col">
                  <span>
                    GitHub-token{cfg ? " (üresen hagyva marad a régi)" : ""}
                  </span>
                  <input
                    type="password"
                    value={token}
                    autoComplete="off"
                    placeholder="github_pat_…"
                    onChange={(e) => setToken(e.target.value)}
                  />
                </label>
              </>
            )}
            <label className="field-col">
              <span>
                Titkosító jelszó
                {cfg?.passphrase
                  ? " (üresen hagyva marad a régi)"
                  : provider === "google"
                    ? " (nem kötelező)"
                    : ""}
              </span>
              <input
                type="password"
                value={pass}
                autoComplete="new-password"
                onChange={(e) => setPass(e.target.value)}
              />
            </label>
            <label className="field-col">
              <span>Titkosító jelszó még egyszer</span>
              <input
                type="password"
                value={pass2}
                autoComplete="new-password"
                onChange={(e) => setPass2(e.target.value)}
              />
            </label>
            <p className="muted small">
              A jelszóval az adataid titkosítva kerülnek fel: a{" "}
              {provider === "google" ? "Google" : "GitHub"} sem tudja elolvasni
              őket.{" "}
              <strong>
                Ha elfelejted, a tárolóban lévő másolat nem olvasható
              </strong>{" "}
              (az eszközökön lévő adatok megmaradnak). A token és a jelszó csak
              ezen az eszközön tárolódik, a mentésekbe nem kerül bele. Jelszó
              nélkül is működik, titkosítás nélkül. Minden eszközön ugyanazt a
              jelszót add meg.
            </p>
            {error && (
              <p className="error small" role="alert">
                {error}
              </p>
            )}
            <div className="row">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || (provider === "google" && !googleAvailable())}
              >
                {provider === "google"
                  ? busy
                    ? "Bejelentkezés…"
                    : "Bejelentkezés Google-lel"
                  : "Mentés és szinkron"}
              </button>
              {editing && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setEditing(false)}
                >
                  Mégse
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      <section className="card">
        <h2>Hogyan működik?</h2>
        <ul className="small plain-list">
          <li>
            Minden eszközön megmarad a teljes adatbázis, az app offline is
            működik.
          </li>
          <li>
            Szinkronkor rekordonként a később módosított változat nyer; a törlés
            is átmegy (a Kukából 30 napig visszaállítható).
          </li>
          <li>
            GitHub-tároló esetén minden szinkron egy commit, így a korábbi
            állapotok is visszakereshetők.
          </li>
          <li>
            Az első csatlakozás előtt az app pillanatképet készít a helyi
            adatokról (Beállítások → Mentések).
          </li>
          <li>
            Ha ugyanazt a napi naplót két eszközön egyszerre töltöd ki, a később
            mentett változat marad meg.
          </li>
        </ul>
      </section>
    </div>
  );
}
