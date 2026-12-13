import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bike,
  Building2,
  Car,
  CheckCircle2,
  Eye,
  EyeOff,
  Home,
  Lock,
  LogIn,
  Shield,
  Truck,
  User,
  UserPlus,
} from 'lucide-react';
import { DriverLoginSector } from '../types';
import {
  apiClient,
  AuthSuccessResponse,
  ServerAuthSession,
} from '../utils/apiClient';
import { LanguageSwitcher, useLanguage } from '../i18n/LanguageContext';
import { RegistrationFlowWorkspace } from './RegistrationFlowWorkspace';

export type AuthSession = ServerAuthSession;

type PortalPanelId =
  | 'customer'
  | 'kurye'
  | 'evden_eve'
  | 'ticari_nakliye'
  | 'taksi_paylasimli'
  | 'fleet'
  | 'admin';

interface SectorPanelConfig {
  id: PortalPanelId;
  role: 'customer' | 'driver' | 'fleet' | 'admin';
  expectedSector?: DriverLoginSector;
  title: string;
  shortDesc: string;
  ctaLabel: string;
  registerLabel: string;
  accent: 'emerald' | 'charcoal';
  icon: React.ReactNode;
}

const SECTOR_PANELS: SectorPanelConfig[] = [
  {
    id: 'customer',
    role: 'customer',
    title: 'Müşteri Paneli',
    shortDesc: 'Kurye, evden eve, kapak nakliye veya taksi çağır',
    ctaLabel: 'Müşteri Paneline Giriş Yap',
    registerLabel: 'Ücretsiz Müşteri Hesabı Oluşturun',
    accent: 'emerald',
    icon: <User className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'kurye',
    role: 'driver',
    expectedSector: 'kurye',
    title: 'Kurye Paneli',
    shortDesc: 'Yalnızca yakınlığa göre paket ve kurye işleri',
    ctaLabel: 'Kurye Paneline Giriş Yap',
    registerLabel: 'Yeni Moto Kurye Hesabı Oluşturun',
    accent: 'charcoal',
    icon: <Bike className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'evden_eve',
    role: 'driver',
    expectedSector: 'evden_eve',
    title: 'Evden Eve Nakliye',
    shortDesc: 'Sadece evden eve taşımacılık talepleri',
    ctaLabel: 'Evden Eve Nakliye Paneline Gir',
    registerLabel: 'Evden Eve Nakliye Şoförü Olarak Kayıt Olun',
    accent: 'charcoal',
    icon: <Home className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'ticari_nakliye',
    role: 'driver',
    expectedSector: 'ticari_nakliye',
    title: 'Ticari Nakliye / TIR',
    shortDesc: 'Panelvan, Kamyon, TIR ve kapak usulü parsiyel',
    ctaLabel: 'Ticari Nakliye Paneline Giriş Yap',
    registerLabel: 'Ticari Nakliye / TIR Şoförü Olarak Kayıt Olun',
    accent: 'charcoal',
    icon: <Truck className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'taksi_paylasimli',
    role: 'driver',
    expectedSector: 'taksi_paylasimli',
    title: 'Taksi & Paylaşımlı',
    shortDesc: 'Anlık taksi ve paylaşımlı yolculuk seferleri',
    ctaLabel: 'Taksi & Paylaşımlı Paneline Gir',
    registerLabel: 'Taksi / Paylaşımlı Şoförü Olarak Kayıt Olun',
    accent: 'charcoal',
    icon: <Car className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'fleet',
    role: 'fleet',
    title: 'Filo Şirketi Paneli',
    shortDesc: 'Bağlı araçlar, kapak doluluğu ve dışarıdan iş ata',
    ctaLabel: 'Filo Yönetim Paneline Giriş Yap',
    registerLabel: 'Yeni Filo Şirketi Hesabı Oluşturun',
    accent: 'charcoal',
    icon: <Building2 className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin',
    role: 'admin',
    title: 'Yönetici Merkezi',
    shortDesc: 'Tüm operasyonlar, evrak onayları ve denetim',
    ctaLabel: 'Yönetim Paneline Giriş Yap',
    registerLabel: '',
    accent: 'charcoal',
    icon: <Shield className="w-4 h-4 shrink-0" />,
  },
];

interface AuthPortalProps {
  initialTab: 'login' | 'register';
  onTabChange: (tab: 'login' | 'register') => void;
  onAuthSuccess: (auth: AuthSuccessResponse) => void;
}

export const AuthPortal: React.FC<AuthPortalProps> = ({
  initialTab,
  onTabChange,
  onAuthSuccess,
}) => {
  const { t } = useLanguage();
  const [selectedPanelId, setSelectedPanelId] = useState<PortalPanelId>('customer');
  const [identifierInput, setIdentifierInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordConfirmInput, setPasswordConfirmInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [usingEnvAdminPasscode, setUsingEnvAdminPasscode] = useState<boolean>(false);

  const activePanel =
    SECTOR_PANELS.find((p) => p.id === selectedPanelId) ?? SECTOR_PANELS[0];
  const loginRole = activePanel.role;

  useEffect(() => {
    let active = true;
    void apiClient
      .getAuthStatus()
      .then((status) => {
        if (!active) return;
        setAdminConfigured(status.adminConfigured);
        setUsingEnvAdminPasscode(status.usingEnvAdminPasscode);
      })
      .catch(() => {
        if (active) setAdminConfigured(false);
      });
    return () => {
      active = false;
    };
  }, [initialTab]);

  const handleSelectPanel = (panelId: PortalPanelId) => {
    setSelectedPanelId(panelId);
    setIdentifierInput('');
    setPasswordInput('');
    setPasswordConfirmInput('');
    setShowPassword(false);
    setLoginError(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    const rawId = identifierInput.trim();
    if (!rawId || !passwordInput) {
      setLoginError('Lütfen kullanıcı adı/telefon ve şifre alanlarını doldurun.');
      return;
    }

    setSubmitting(true);
    try {
      if (loginRole === 'admin' && !adminConfigured) {
        if (rawId.length < 3) {
          setLoginError('Yönetici kullanıcı adı en az 3 karakter olmalıdır.');
          return;
        }
        if (passwordInput.length < 6) {
          setLoginError('Yönetici şifresi en az 6 karakter olmalıdır.');
          return;
        }
        if (passwordInput !== passwordConfirmInput) {
          setLoginError('Girilen yönetici şifreleri eşleşmiyor.');
          return;
        }
        const res = await apiClient.setupAdmin(rawId, passwordInput);
        setAdminConfigured(true);
        onAuthSuccess(res);
        return;
      }

      const res = await apiClient.login(
        loginRole,
        rawId,
        passwordInput,
        activePanel.expectedSector
      );
      onAuthSuccess(res);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Giriş yapılamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  if (initialTab === 'register') {
    return (
      <div className="py-4">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 mb-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onTabChange('login')}
            className="text-xs font-semibold text-zinc-400 hover:text-[#E5C158] underline"
          >
            ← Giriş Ekranına Dön
          </button>
        </div>
        <RegistrationFlowWorkspace
          initialSector={activePanel.expectedSector}
          initialAccountType={
            loginRole === 'fleet'
              ? 'fleet'
              : loginRole === 'driver'
              ? 'driver'
              : 'customer'
          }
          onAuthSuccess={onAuthSuccess}
          onBackToLogin={() => onTabChange('login')}
        />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-7 lg:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
        {/* Left Editorial Introduction + VIP Sector Directory (Below Login on Mobile) */}
        <div className="order-2 lg:order-1 lg:col-span-6 space-y-6 pt-1">
          <div className="space-y-3.5">
            <div className="text-xs font-semibold tracking-[0.22em] uppercase text-[#E5C158]">
              KARGA · VIP Ulaşım &amp; Lojistik Ağı
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#F5F5F7] tracking-tight leading-tight">
              Her Sektöre Özel Ayrı Panel · Komisyonsuz Taşıma Ağı
            </h1>
            <p className="text-base text-zinc-400 leading-relaxed max-w-xl">
              Kuryeler yalnızca yakınındaki paketleri, Evden Eve nakliyeciler sadece ev taşıma ilanlarını, Ticari Nakliye ve TIR şoförleri ise kapak usulü boş yerlerini ve yüklerini kendi panelinde görür.
            </p>
          </div>

          {/* Interactive Sector Selection Grid on Left */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-zinc-400">
              Giriş yapmak istediğiniz sektör panelini seçin
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SECTOR_PANELS.map((panel) => {
                const isSelected = panel.id === selectedPanelId;
                return (
                  <button
                    key={panel.id}
                    type="button"
                    onClick={() => handleSelectPanel(panel.id)}
                    className={`text-left p-3.5 rounded-2xl border transition-all flex items-start gap-3 ${
                      isSelected
                        ? 'bg-[#18181E] text-white border-[#D4AF37]/75 shadow-[0_6px_24px_rgba(212,175,55,0.12)]'
                        : 'bg-[#111114] text-zinc-200 border-white/8 hover:border-white/20 hover:bg-[#151519]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-gradient-to-br from-[#E5C158] to-[#B88B1E] text-[#09090B]'
                          : 'bg-[#1C1C22] text-[#E5C158] border border-white/8'
                      }`}
                    >
                      {panel.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold leading-snug text-[#F5F5F7]">
                        {panel.title}
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 leading-snug ${
                          isSelected ? 'text-zinc-300' : 'text-zinc-400'
                        }`}
                      >
                        {panel.shortDesc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="divide-y divide-white/8 border-t border-b border-white/8">
            <div className="py-3.5 flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#E5C158] shrink-0 mt-0.5" />
              <div className="text-xs text-zinc-400 leading-relaxed">
                <strong className="text-[#F5F5F7]">Kapak Usulü Canlı Doluluk Görseli:</strong> Şehirler arası TIR ve kamyonların kaç kapağının boş olduğu görsel olarak canlı yayınlanır.
              </div>
            </div>
            <div className="py-3.5 flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#E5C158] shrink-0 mt-0.5" />
              <div className="text-xs text-zinc-400 leading-relaxed">
                <strong className="text-[#F5F5F7]">Fotoğraflı PDF Muhasebe &amp; Filo Sevkiyatı:</strong> Fiş fotoğraflı ön muhasebe, 4 haneli PIN güvenliği, canlı kamera damgası ve filo dış iş atama.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onTabChange('register')}
              className="min-h-[46px] px-5 py-2.5 rounded-2xl border border-[#D4AF37]/40 bg-[#141418] hover:bg-[#1B1B22] text-[#F5F5F7] text-xs font-extrabold inline-flex items-center gap-2 transition-colors"
            >
              <UserPlus className="w-4 h-4 text-[#E5C158]" />
              <span>Yeni Hesap Oluştur (Müşteri, Şoför veya Filo)</span>
            </button>
          </div>
        </div>

        {/* Right Sector-Locked Private VIP Login Card (First on Mobile) */}
        <div className="order-1 lg:order-2 lg:col-span-6 bg-[#111114] border border-white/10 rounded-3xl p-5 sm:p-7 shadow-[0_20px_60px_rgba(0,0,0,0.65)] space-y-5 lg:sticky lg:top-20">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/8">
            <span className="text-[11px] font-semibold text-zinc-400">{t('language_title')}</span>
            <LanguageSwitcher variant="compact" />
          </div>
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/8">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#E5C158] to-[#B88B1E] text-[#09090B] flex items-center justify-center shrink-0 shadow-[0_4px_16px_rgba(212,175,55,0.25)]">
                {activePanel.icon}
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold text-[#F5F5F7] truncate">
                  {loginRole === 'admin' && !adminConfigured
                    ? 'Yönetici Hesabı Oluştur (İlk Kurulum)'
                    : `${activePanel.title} · ${t('login')}`}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">{activePanel.shortDesc}</p>
              </div>
            </div>
            <LogIn className="w-5 h-5 text-zinc-500 shrink-0 mt-1" />
          </div>

          {/* Mobile Quick Sector Switcher Strip */}
          <div className="flex flex-wrap gap-1.5 lg:hidden">
            {SECTOR_PANELS.map((panel) => {
              const active = panel.id === selectedPanelId;
              return (
                <button
                  key={panel.id}
                  type="button"
                  onClick={() => handleSelectPanel(panel.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                    active
                      ? 'bg-[#D4AF37] text-[#09090B] border-[#F3DC86]/60'
                      : 'bg-[#18181D] text-zinc-300 border-white/10'
                  }`}
                >
                  {panel.title}
                </button>
              );
            })}
          </div>

          {activePanel.expectedSector && (
            <div className="p-3 rounded-xl bg-[#18181D] border border-white/10 text-xs text-zinc-300 leading-relaxed">
              <strong className="text-[#E5C158]">Sektör Doğrulaması Aktif:</strong> Bu kapıdan yalnızca{' '}
              <strong className="text-white">{activePanel.title}</strong> branşında kayıtlı şoförler giriş yapabilir. Başka branşların yük ve ilanları panelinizde görünmez.
            </div>
          )}

          {loginError && (
            <div className="p-3 rounded-xl bg-red-950/70 border border-red-500/40 text-xs font-semibold text-red-200 leading-relaxed">
              {loginError}
            </div>
          )}

          {loginRole === 'admin' && usingEnvAdminPasscode && (
            <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-xs text-emerald-200">
              Sunucu yönetici şifresi aktif. Yönetici adınız ve tanımlı şifre ile giriş yapın.
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                {loginRole === 'admin'
                  ? 'Yönetici Kullanıcı Adı'
                  : loginRole === 'fleet'
                  ? 'Filo Kullanıcı Adı veya Yetkili Telefonu'
                  : 'Kullanıcı Adı veya Cep Telefonu'}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifierInput}
                  onChange={(e) => setIdentifierInput(e.target.value)}
                  placeholder={
                    loginRole === 'admin'
                      ? 'Yönetici kullanıcı adınız'
                      : loginRole === 'fleet'
                      ? 'Filo kullanıcı adınız veya 05XX...'
                      : 'Kullanıcı adınız veya 05XX...'
                  }
                  className="w-full min-h-[46px] ps-10 pe-3.5 rounded-xl bg-[#18181D] border border-white/12 text-sm text-[#F5F5F7] placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                {loginRole === 'admin' && !adminConfigured
                  ? 'Yönetici Şifresi Belirleyin (En az 6 karakter)'
                  : 'Şifre'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={
                    loginRole === 'admin' && !adminConfigured ? 'new-password' : 'current-password'
                  }
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Şifrenizi girin"
                  className="w-full min-h-[46px] ps-10 pe-11 rounded-xl bg-[#18181D] border border-white/12 text-sm text-[#F5F5F7] placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-1"
                  aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginRole === 'admin' && !adminConfigured && (
              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                  Yönetici Şifresi Tekrar
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={passwordConfirmInput}
                    onChange={(e) => setPasswordConfirmInput(e.target.value)}
                    placeholder="Şifrenizi tekrar girin"
                    className="w-full min-h-[46px] ps-10 pe-3.5 rounded-xl bg-[#18181D] border border-white/12 text-sm text-[#F5F5F7] placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-b from-[#E5C158] to-[#C89D28] hover:from-[#F3DC86] hover:to-[#D4AF37] disabled:opacity-50 text-[#09090B] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all shadow-[0_6px_24px_rgba(212,175,55,0.22)]"
            >
              <span>
                {submitting
                  ? 'Doğrulanıyor...'
                  : loginRole === 'admin' && !adminConfigured
                  ? 'Yönetici Hesabını Oluştur ve Gir'
                  : activePanel.ctaLabel}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="text-[11px] text-zinc-500 text-center">
            Girişiniz güvenli olarak hatırlanır; çıkış yapmadığınız sürece tekrar giriş gerekmez.
          </p>

          {loginRole !== 'admin' && activePanel.registerLabel && (
            <div className="pt-4 border-t border-white/8 space-y-2.5 text-center">
              <div className="text-xs text-zinc-400">
                Bu sektörde henüz hesabınız yok mu?
              </div>
              <button
                type="button"
                onClick={() => onTabChange('register')}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl border border-[#D4AF37]/45 bg-[#16161C] hover:bg-[#1E1E26] text-[#E5C158] hover:text-[#F3DC86] text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>{t('register')} — {activePanel.registerLabel}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
