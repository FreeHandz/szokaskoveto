function Placeholder({ title, milestone, text }: { title: string; milestone: number; text: string }) {
  return (
    <div className="page">
      <div className="page-header">
        <h1>{title}</h1>
      </div>
      <div className="card empty">
        <p>{text}</p>
        <p className="muted small">Ez a rész a {milestone}. mérföldkőben készül el.</p>
      </div>
    </div>
  );
}

export const JournalPage = () => (
  <Placeholder title="Napló" milestone={3} text="Naplóbejegyzések, a skálák trendjei és az egészségadatok napi táblázata." />
);
export const TodoPage = () => <Placeholder title="Teendők" milestone={4} text="Gyors teendőlista: Ma, Később, Kész." />;
export const InsightsPage = () => (
  <Placeholder title="Elemzés" milestone={5} text="Összefüggések a szokásaid és az állapotod között, a napok számával együtt." />
);
