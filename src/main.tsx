import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { bootstrap } from './app/bootstrap';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

bootstrap()
  .then(() => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  })
  .catch((e: unknown) => {
    console.error(e);
    const message = e instanceof Error ? e.message : String(e);
    root.render(
      <main className="fatal">
        <h1>Az adatbázis nem nyitható meg</h1>
        <p>
          Az app nem fér hozzá a böngésző adatbázisához. Ez privát/inkognitó ablakban, vagy ha a webhely adattárolása le van tiltva,
          fordulhat elő. Az adataid nem vesztek el: zárd be a többi lapot, ahol az app nyitva van, és töltsd újra az oldalt.
        </p>
        <p className="muted small">Részletek: {message}</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          Újratöltés
        </button>
      </main>,
    );
  });
