import { useEffect, useRef, useState } from 'react';
import { AuthProfileModal } from './components/AuthProfileModal';
import { CommunitySection } from './components/CommunitySection';
import { FarmDashboardSection } from './components/FarmDashboardSection';
import { HelplineFooter } from './components/HelplineFooter';
import { HeroSection } from './components/HeroSection';
import { KnowledgeAndChatGrid } from './components/KnowledgeAndChatGrid';
import { MandiPricesSection } from './components/MandiPricesSection';
import { Navbar } from './components/Navbar';
import { VoiceAndAdvisorGrid } from './components/VoiceAndAdvisorGrid';
import { WeatherSection } from './components/WeatherSection';
import { apiFetch } from './lib/api';
import type { FarmerProfile, Language, LiveWeatherPayload, NotificationRecord } from './types/agri';

export default function App() {
  const [lang, setLang] = useState<Language>('hi');
  const [darkMode, setDarkMode] = useState(false);
  const [user, setUser] = useState<FarmerProfile | null>(null);
  const [dbMode, setDbMode] = useState('sqlite');
  const [weather, setWeather] = useState<LiveWeatherPayload | null>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [helplineOpen, setHelplineOpen] = useState(false);
  const [farmRefreshTrigger, setFarmRefreshTrigger] = useState(0);

  const chatRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    apiFetch<{ user: FarmerProfile | null; dbMode: string }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setDbMode(res.dbMode || 'sqlite');
        if (res.user?.preferred_language === 'en' || res.user?.preferred_language === 'hi') {
          setLang(res.user.preferred_language);
        }
      })
      .catch(() => {});
  }, []);

  async function handleMarkNotificationRead(id: string) {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch {
      // ignore
    }
  }

  function handleScrollToChat() {
    chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="min-h-screen bg-[#F6F4EC] text-[#0B2419] transition-colors dark:bg-[#0C140F] dark:text-[#ECF5EF]">
      <Navbar
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'hi' ? 'en' : 'hi'))}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((prev) => !prev)}
        user={user}
        notifications={notifications}
        onMarkNotificationRead={handleMarkNotificationRead}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenHelpline={() => setHelplineOpen(true)}
        onScrollToChat={handleScrollToChat}
      />

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
        <HeroSection lang={lang} />

        <WeatherSection
          lang={lang}
          weather={weather}
          onWeatherLoaded={setWeather}
          defaultLocation={user?.location}
        />

        <VoiceAndAdvisorGrid
          lang={lang}
          weather={weather}
          defaultLocation={user?.location}
          onRecommendationSaved={() => setFarmRefreshTrigger((n) => n + 1)}
        />

        <KnowledgeAndChatGrid
          lang={lang}
          user={user}
          weather={weather}
          chatRef={chatRef}
          onScanCompleted={() => setFarmRefreshTrigger((n) => n + 1)}
        />

        <MandiPricesSection lang={lang} />

        <FarmDashboardSection
          lang={lang}
          user={user}
          refreshTrigger={farmRefreshTrigger}
          onOpenAuth={() => setAuthModalOpen(true)}
          onNotificationsLoaded={setNotifications}
        />

        <CommunitySection
          lang={lang}
          user={user}
          onOpenAuth={() => setAuthModalOpen(true)}
        />

        <HelplineFooter
          lang={lang}
          helplineModalOpen={helplineOpen}
          onOpenHelpline={() => setHelplineOpen(true)}
          onCloseHelpline={() => setHelplineOpen(false)}
        />
      </main>

      <AuthProfileModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        lang={lang}
        user={user}
        dbMode={dbMode}
        onAuthChanged={(nextUser) => {
          setUser(nextUser);
          setFarmRefreshTrigger((n) => n + 1);
        }}
      />
    </div>
  );
}
