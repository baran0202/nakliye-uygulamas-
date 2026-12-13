import React from 'react';
import { Briefcase, Home, User } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export type BottomNavTab = 'home' | 'jobs' | 'profile';
export type BottomTabId = BottomNavTab;

interface MobileBottomNavProps {
  activeTab: BottomNavTab;
  onChange?: (tab: BottomNavTab) => void;
  onChangeTab?: (tab: BottomNavTab) => void;
  roleVariant: 'customer' | 'provider';
  jobsBadgeCount?: number;
}

/**
 * Martı / Uber / Getir inspired fixed 3-tab bottom navigation bar.
 * Compact height (h-16) with thin-stroke minimal icons and >=44px touch targets.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onChange,
  onChangeTab,
  roleVariant,
  jobsBadgeCount = 0,
}) => {
  const { t } = useLanguage();
  const handleSelect = (tab: BottomNavTab) => {
    onChange?.(tab);
    onChangeTab?.(tab);
  };

  const items: {
    id: BottomNavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: 'home',
      label: t('nav_home'),
      icon: <Home className="w-5 h-5" strokeWidth={activeTab === 'home' ? 2.2 : 1.75} />,
    },
    {
      id: 'jobs',
      label: roleVariant === 'customer' ? t('nav_customer_jobs') : t('nav_provider_jobs'),
      icon: <Briefcase className="w-5 h-5" strokeWidth={activeTab === 'jobs' ? 2.2 : 1.75} />,
      badge: jobsBadgeCount,
    },
    {
      id: 'profile',
      label: t('nav_profile'),
      icon: <User className="w-5 h-5" strokeWidth={activeTab === 'profile' ? 2.2 : 1.75} />,
    },
  ];

  return (
    <div className="fixed bottom-0 inset-x-0 z-40 pointer-events-none px-3 pb-2 safe-bottom">
      <nav
        aria-label="Ana Navigasyon"
        className="pointer-events-auto max-w-md mx-auto rounded-2xl bg-[#0D0D10]/70 hover:bg-[#111115]/90 backdrop-blur-md border border-white/12 shadow-[0_10px_32px_rgba(0,0,0,0.55)] transition-colors"
      >
        <div className="grid grid-cols-3 h-14 px-1.5">
          {items.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors whitespace-nowrap ${
                  isActive
                    ? 'text-[#E5C158]'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  {item.icon}
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -top-1.5 -end-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#D4AF37] text-[#09090B] text-[10px] font-mono font-extrabold flex items-center justify-center tabular-nums">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[11px] leading-none tracking-tight ${
                    isActive ? 'font-extrabold text-[#F5F5F7]' : 'font-semibold'
                  }`}
                >
                  {item.label}
                </span>
                {isActive && (
                  <span className="absolute bottom-1 inset-x-9 h-0.5 rounded-full bg-gradient-to-r from-[#D4AF37] via-[#F3DC86] to-[#D4AF37]" />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
