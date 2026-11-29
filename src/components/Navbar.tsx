import { Bell, Languages, Menu, Moon, Phone, Sprout, Sun, User, X } from 'lucide-react';
import { useState } from 'react';
import { UI_TEXT } from '../i18n/translations';
import type { FarmerProfile, Language, NotificationRecord } from '../types/agri';

interface NavbarProps {
  lang: Language;
  onToggleLang: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
  user: FarmerProfile | null;
  notifications: NotificationRecord[];
  onMarkNotificationRead: (id: string) => void;
  onOpenAuth: () => void;
  onOpenHelpline: () => void;
  onScrollToChat: () => void;
}

export function Navbar({
  lang,
  onToggleLang,
  darkMode,
  onToggleDark,
  user,
  notifications,
  onMarkNotificationRead,
  onOpenAuth,
  onOpenHelpline,
  onScrollToChat,
}: NavbarProps) {
  const t = UI_TEXT[lang];
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <header className="sticky top-0 z-40 border-b border-emerald-900/10 bg-[#FAF8F3]/95 backdrop-blur-md dark:border-white/10 dark:bg-[#0F1912]/95">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-6">
        {/* Brand */}
        <a
          href="#top"
          className="flex min-w-0 shrink-0 items-center gap-2 text-emerald-950 dark:text-emerald-50"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-800 text-white shadow-sm sm:size-10">
            <Sprout className="size-4 sm:size-5" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight whitespace-nowrap sm:text-base">KisanVani</span>
            <span className="hidden text-[11px] font-medium text-emerald-700/80 sm:block dark:text-emerald-300/80 whitespace-nowrap">
              {t.brandSub}
            </span>
          </span>
        </a>

        {/* Navigation Links */}
        <nav
          aria-label={lang === 'hi' ? 'मुख्य मेनू' : 'Main navigation'}
          className="hidden items-center gap-1 text-sm font-medium text-emerald-950/85 lg:flex dark:text-emerald-100/90"
        >
          <a
            href="#weather"
            className="rounded-lg px-3 py-2 transition-colors hover:bg-emerald-900/5 whitespace-nowrap shrink-0 dark:hover:bg-white/10"
          >
            {t.navWeather}
          </a>
          <a
            href="#crop-advisor"
            className="rounded-lg px-3 py-2 transition-colors hover:bg-emerald-900/5 whitespace-nowrap shrink-0 dark:hover:bg-white/10"
          >
            {t.navAdvisor}
          </a>
          <button
            type="button"
            onClick={onScrollToChat}
            className="rounded-lg px-3 py-2 transition-colors hover:bg-emerald-900/5 whitespace-nowrap shrink-0 dark:hover:bg-white/10"
          >
            {t.navChat}
          </button>
          <a
            href="#mandi"
            className="rounded-lg px-3 py-2 transition-colors hover:bg-emerald-900/5 whitespace-nowrap shrink-0 dark:hover:bg-white/10"
          >
            {t.navMandi}
          </a>
          <a
            href="#farm-dashboard"
            className="rounded-lg px-3 py-2 transition-colors hover:bg-emerald-900/5 whitespace-nowrap shrink-0 dark:hover:bg-white/10"
          >
            {t.navFarm}
          </a>
          <a
            href="#community"
            className="rounded-lg px-3 py-2 transition-colors hover:bg-emerald-900/5 whitespace-nowrap shrink-0 dark:hover:bg-white/10"
          >
            {t.navCommunity}
          </a>
        </nav>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleLang}
            title={t.langToggle}
            aria-label={t.langToggle}
            data-testid="lang-toggle-btn"
            className="inline-flex h-9 items-center gap-1 rounded-full border border-emerald-900/15 bg-white px-2.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-50 whitespace-nowrap shrink-0 sm:h-10 sm:gap-1.5 sm:px-3 dark:border-white/15 dark:bg-[#17241B] dark:text-emerald-100 dark:hover:bg-white/10"
          >
            <Languages className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">{lang === 'hi' ? 'EN' : 'हिं'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label={lang === 'hi' ? 'थीम बदलें' : 'Toggle theme'}
            data-testid="theme-toggle-btn"
            className="grid size-9 shrink-0 place-items-center rounded-full border border-emerald-900/15 bg-white text-amber-600 transition-colors hover:bg-amber-50 sm:size-10 dark:border-white/15 dark:bg-[#17241B] dark:text-amber-400 dark:hover:bg-white/10"
          >
            {darkMode ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
          </button>

          {user && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label={lang === 'hi' ? 'सूचनाएं' : 'Notifications'}
                data-testid="notifications-btn"
                className="relative grid size-9 shrink-0 place-items-center rounded-full border border-emerald-900/15 bg-white text-emerald-900 transition-colors hover:bg-emerald-50 sm:size-10 dark:border-white/15 dark:bg-[#17241B] dark:text-emerald-100"
              >
                <Bell className="size-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 grid min-w-4 h-4 place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-amber-950 tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-emerald-900/15 bg-white p-3 shadow-xl sm:w-80 dark:border-white/15 dark:bg-[#142018]">
                  <div className="mb-2 flex items-center justify-between border-b border-emerald-900/10 pb-2 dark:border-white/10">
                    <span className="text-xs font-bold text-emerald-950 dark:text-emerald-50">
                      {lang === 'hi' ? 'अलर्ट और सूचनाएं' : 'Alerts & Notifications'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400"
                    >
                      {lang === 'hi' ? 'बंद करें' : 'Close'}
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'hi' ? 'अभी कोई नई सूचना नहीं है।' : 'No notifications yet.'}
                    </p>
                  ) : (
                    <ul className="max-h-64 space-y-2 overflow-y-auto">
                      {notifications.slice(0, 8).map((n) => (
                        <li
                          key={n.id}
                          className={`rounded-xl p-2.5 text-xs ${
                            n.is_read
                              ? 'bg-slate-50 text-slate-600 dark:bg-white/5 dark:text-slate-300'
                              : 'bg-emerald-50 text-emerald-950 dark:bg-emerald-900/30 dark:text-emerald-50'
                          }`}
                        >
                          <div className="font-semibold">{n.title}</div>
                          <p className="mt-0.5 opacity-85">{n.message}</p>
                          {!n.is_read && (
                            <button
                              type="button"
                              onClick={() => onMarkNotificationRead(n.id)}
                              className="mt-1.5 text-[11px] font-semibold text-emerald-700 underline dark:text-emerald-300"
                            >
                              {lang === 'hi' ? 'पढ़ा हुआ चिह्नित करें' : 'Mark as read'}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenAuth}
            data-testid="auth-modal-btn"
            aria-label={user ? user.full_name || user.email : t.loginBtn}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-900/15 bg-white px-2.5 text-xs font-semibold text-emerald-950 transition-colors hover:bg-emerald-50 whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 dark:border-white/15 dark:bg-[#17241B] dark:text-emerald-50 dark:hover:bg-white/10"
          >
            <User className="size-4 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            <span className="hidden max-w-28 truncate sm:inline">
              {user ? user.full_name || user.email.split('@')[0] : t.loginBtn}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenHelpline}
            data-testid="header-help-btn"
            className="hidden min-h-10 items-center gap-1.5 rounded-full bg-emerald-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0 sm:inline-flex"
          >
            <Phone className="size-3.5" aria-hidden="true" />
            <span>{t.helpBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={lang === 'hi' ? 'मेनू खोलें' : 'Toggle menu'}
            className="grid size-9 shrink-0 place-items-center rounded-full border border-emerald-900/15 bg-white text-emerald-950 lg:hidden dark:border-white/15 dark:bg-[#17241B] dark:text-emerald-50"
          >
            {mobileOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <nav className="border-t border-emerald-900/10 bg-[#FAF8F3] px-4 py-3 lg:hidden dark:border-white/10 dark:bg-[#0F1912]">
          <div className="grid grid-cols-2 gap-2 text-sm font-medium">
            <a
              href="#weather"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl bg-white px-3 py-2.5 text-emerald-950 dark:bg-[#17241B] dark:text-emerald-50"
            >
              {t.navWeather}
            </a>
            <a
              href="#crop-advisor"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl bg-white px-3 py-2.5 text-emerald-950 dark:bg-[#17241B] dark:text-emerald-50"
            >
              {t.navAdvisor}
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onScrollToChat();
              }}
              className="rounded-xl bg-white px-3 py-2.5 text-left text-emerald-950 dark:bg-[#17241B] dark:text-emerald-50"
            >
              {t.navChat}
            </button>
            <a
              href="#mandi"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl bg-white px-3 py-2.5 text-emerald-950 dark:bg-[#17241B] dark:text-emerald-50"
            >
              {t.navMandi}
            </a>
            <a
              href="#farm-dashboard"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl bg-white px-3 py-2.5 text-emerald-950 dark:bg-[#17241B] dark:text-emerald-50"
            >
              {t.navFarm}
            </a>
            <a
              href="#community"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl bg-white px-3 py-2.5 text-emerald-950 dark:bg-[#17241B] dark:text-emerald-50"
            >
              {t.navCommunity}
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}
