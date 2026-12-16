import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getDb } from '../db/db';
import { Onboarding } from '../features/onboarding/Onboarding';
import { InsightsPage, JournalPage, TodayPage, TodoPage } from '../features/placeholders';
import { BackupsPage } from '../features/settings/backups/BackupsPage';
import { SettingsPage, type ThemeSetting } from '../features/settings/SettingsPage';
import { TrashPage } from '../features/settings/TrashPage';
import { useSetting } from '../ui/hooks';
import { ToastProvider } from '../ui/Toast';
import { DateProvider } from './DateContext';
import { Layout } from './Layout';

function useApplyTheme() {
  const theme = useSetting<ThemeSetting>('theme', 'system');
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
  }, [theme]);
}

export function App() {
  useApplyTheme();
  const onboardingDone = useLiveQuery(async () => {
    const row = await getDb().settings.get('onboardingDone');
    return row?.value === true;
  });

  if (onboardingDone === undefined) return null; // betöltés (néhány ms)

  return (
    <ToastProvider>
      {!onboardingDone ? (
        <Onboarding onDone={() => undefined} />
      ) : (
        <DateProvider>
          <HashRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<TodayPage />} />
                <Route path="naplo" element={<JournalPage />} />
                <Route path="teendok" element={<TodoPage />} />
                <Route path="elemzes" element={<InsightsPage />} />
                <Route path="beallitasok" element={<SettingsPage />} />
                <Route path="beallitasok/mentesek" element={<BackupsPage />} />
                <Route path="beallitasok/kuka" element={<TrashPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </HashRouter>
        </DateProvider>
      )}
    </ToastProvider>
  );
}
