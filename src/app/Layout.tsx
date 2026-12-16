import { useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useReminderNotifications } from '../features/journal/reminders';
import { GarminBanner, useGarminSync } from '../features/health/garminSync';
import { SyncBanner } from '../features/settings/SyncBanner';
import { useAutoSync } from '../sync/controller';
import { RunningTimers } from '../features/habits/RunningTimers';
import { BackupBanners } from '../features/settings/backups/BackupBanners';
import { BackupIndicator } from '../features/settings/backups/BackupIndicator';
import { formatDayLong } from '../lib/format';
import { isTypingTarget } from '../ui/hooks';
import { Icon } from '../ui/Icon';
import { useDate } from './DateContext';

const NAV = [
  { to: '/', label: 'Ma', icon: 'today', end: true },
  { to: '/naplo', label: 'Napló', icon: 'journal' },
  { to: '/teendok', label: 'Teendők', icon: 'todo' },
  { to: '/elemzes', label: 'Elemzés', icon: 'insights' },
  { to: '/beallitasok', label: 'Beállítások', icon: 'settings' },
];

function DateSwitcher() {
  const { selectedDate, isToday, prevDay, nextDay, goToday } = useDate();
  return (
    <div className="date-switcher" role="group" aria-label="Dátumváltó">
      <button className="icon-btn" onClick={prevDay} aria-label="Előző nap (←)" title="Előző nap (←)">
        <Icon name="left" />
      </button>
      <button className={`date-label ${isToday ? 'is-today' : ''}`} onClick={goToday} title="Ugrás a mai napra (T)">
        {isToday ? 'Ma' : formatDayLong(selectedDate)}
      </button>
      <button className="icon-btn" onClick={nextDay} disabled={isToday} aria-label="Következő nap (→)" title="Következő nap (→)">
        <Icon name="right" />
      </button>
    </div>
  );
}

export function Layout() {
  const { prevDay, nextDay, goToday } = useDate();
  const navigate = useNavigate();
  useReminderNotifications();
  useGarminSync();
  useAutoSync();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowLeft') prevDay();
      else if (e.key === 'ArrowRight') nextDay();
      else if (e.key === 't' || e.key === 'T') goToday();
      else if (e.key === 'j' || e.key === 'J') navigate('/naplo/esti');
      else if (e.key === 'n' || e.key === 'N') navigate('/teendok', { state: { focusAdd: Date.now() } });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prevDay, nextDay, goToday, navigate]);

  return (
    <div className="app">
      <a href="#main" className="skip-link">
        Ugrás a tartalomra
      </a>
      <nav className="nav" aria-label="Fő navigáció">
        <div className="nav-brand">Szokáskövető</div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="nav-item">
            <Icon name={n.icon} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="main-col">
        <header className="topbar">
          <DateSwitcher />
          <div className="topbar-right">
            <RunningTimers />
            <BackupIndicator />
          </div>
        </header>
        <BackupBanners />
        <GarminBanner />
        <SyncBanner />
        <main id="main" className="content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
