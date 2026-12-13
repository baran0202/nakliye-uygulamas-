import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
  };

  if (deferredPrompt) {
    return (
      <button
        type="button"
        onClick={() => void handleInstall()}
        className="min-h-[36px] sm:min-h-[38px] px-3 py-1.5 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-[#D4AF37]/40 text-[#E5C158] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">KARGA Yükle</span>
        <span className="sm:hidden">Yükle</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[36px] sm:min-h-[38px] px-3 py-1.5 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-[#D4AF37]/35 text-zinc-100 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#E5C158]" />
          <span>iOS Yükle</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm bg-[#111114] text-[#F5F5F7] rounded-3xl border border-white/12 shadow-2xl p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-base font-extrabold text-white">
                  <Smartphone className="w-5 h-5 text-[#E5C158]" />
                  <span>iPhone / iPad’e Yükle</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-8 h-8 rounded-xl bg-[#1C1C22] hover:bg-[#27272F] flex items-center justify-center text-zinc-300"
                  aria-label="Kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-zinc-300 space-y-2.5 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#E5C158] font-extrabold text-[11px] inline-flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Safari alt çubuğundaki <strong className="inline-flex items-center gap-0.5 text-white"><Share className="w-3.5 h-3.5 inline" /> Paylaş</strong> simgesine dokunun.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#E5C158] font-extrabold text-[11px] inline-flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Listeyi aşağı kaydırıp <strong className="text-white">&ldquo;Ana Ekrana Ekle&rdquo;</strong> seçeneğine dokunun.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#E5C158] font-extrabold text-[11px] inline-flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    KARGA tam ekran VIP uygulama olarak ana ekranınıza eklenecek ve oturumunuz açık kalacaktır.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-2xl bg-gradient-to-b from-[#E5C158] to-[#C89D28] hover:from-[#F3DC86] hover:to-[#D4AF37] text-[#09090B] text-xs font-extrabold"
              >
                Anladım
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
