import React, { useState } from 'react';
import { AlertOctagon, CheckCircle2, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { SON_HAK_APOLOGY_TEXT } from '../constants/platformConstants';
import { AccountDisciplineStatus, WarningLog } from '../types';

interface DisciplineOverlayModalProps {
  userName: string;
  roleLabel: string;
  accountStatus: AccountDisciplineStatus;
  warningsCount: number;
  warningHistory: WarningLog[];
  onAcceptSonHak: () => void;
  onLogout: () => void;
}

export const DisciplineOverlayModal: React.FC<DisciplineOverlayModalProps> = ({
  userName,
  roleLabel,
  accountStatus,
  warningsCount,
  warningHistory,
  onAcceptSonHak,
  onLogout,
}) => {
  const [checked, setChecked] = useState(false);

  if (accountStatus !== 'blocked' && accountStatus !== 'banned') {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#111114] text-[#F5F5F7] rounded-2xl border border-white/15 shadow-2xl overflow-hidden my-6">
        {accountStatus === 'blocked' ? (
          <>
            <div className="bg-amber-600/90 text-white px-6 py-5 flex items-start gap-3.5">
              <ShieldAlert className="w-7 h-7 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-xl font-bold tracking-tight">
                  Hesabınız 5. Uyarı Nedeniyle Bloke Edildi
                </h2>
                <p className="text-sm text-amber-50 mt-1">
                  {userName} ({roleLabel}) · Toplam {warningsCount}/5 Uyarı Puanı — Tüm iş alımı ve platform kullanımı geçici olarak kilitlenmiştir.
                </p>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div>
                <h3 className="text-sm font-bold text-white mb-2">
                  Özür ve Taahhüt Metni (1 Defaya Mahsus &ldquo;Son Hak&rdquo;)
                </h3>
                <div className="bg-[#16161C] border border-white/10 rounded-xl p-4 space-y-3 text-sm text-zinc-300 leading-relaxed max-h-56 overflow-y-auto">
                  {SON_HAK_APOLOGY_TEXT.map((paragraph, i) => (
                    <p key={i}>{paragraph}</p>
                  ))}
                </div>
              </div>

              {warningHistory.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-zinc-400 mb-2">
                    Kayıtlı Uyarı Geçmişi (3 Yıldız Altı Puanlamalar)
                  </h4>
                  <div className="divide-y divide-white/8 border border-white/10 rounded-xl max-h-36 overflow-y-auto bg-[#16161C]">
                    {warningHistory.map((w) => (
                      <div key={w.id} className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-semibold text-white">{w.reason}</span>
                          <span className="text-zinc-400"> · {w.givenBy}</span>
                        </div>
                        <div className="font-mono text-zinc-400 shrink-0 tabular-nums">
                          {w.stars}★ · {w.date}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-white/12 bg-[#16161C] hover:border-[#D4AF37]/40 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[#D4AF37] rounded shrink-0"
                />
                <span className="text-sm text-zinc-200 leading-snug">
                  Yukarıdaki <strong className="text-white">Özür ve Taahhüt Metni</strong>ni okudum. Bu onayın bana <strong className="text-white">1 defaya mahsus &ldquo;Son Hak&rdquo;</strong> tanıdığını, Son Hak statüsündeyken tekrar 3 yıldız altı puan almam halinde hesabımın <strong className="text-red-400">kalıcı olarak kapatılacağını (banlanacağını)</strong> kabul ediyorum.
                </span>
              </label>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={!checked}
                  onClick={() => {
                    onAcceptSonHak();
                    setChecked(false);
                  }}
                  className={`flex-1 min-h-[48px] px-5 py-3 rounded-xl font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors ${
                    checked
                      ? 'bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#09090B]'
                      : 'bg-white/10 text-zinc-500 cursor-not-allowed'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  Özür Metnini Onayla ve Son Hak ile Hesabı Aç
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="min-h-[48px] px-4 py-3 rounded-xl border border-white/15 text-zinc-300 text-sm font-medium hover:bg-white/8 transition-colors whitespace-nowrap"
                >
                  Çıkış Yap
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-red-700 text-white px-6 py-5 flex items-start gap-3.5">
              <AlertOctagon className="w-7 h-7 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-xl font-bold tracking-tight">
                  Hesap Kalıcı Olarak Kapatıldı (Banlandı)
                </h2>
                <p className="text-sm text-red-100 mt-1">
                  {userName} ({roleLabel}) · &ldquo;Son Hak&rdquo; statüsünde tekrar 3 yıldız altı puan alındığı için kalıcı yaptırım uygulandı.
                </p>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex items-start gap-3 p-4 rounded-xl bg-red-500/15 border border-red-500/30 text-sm text-red-200">
                <Lock className="w-5 h-5 shrink-0 mt-0.5 text-red-400" />
                <div>
                  Platform disiplin kuralları gereği 5 uyarı sonrasında verilen 1 defalık Son Hak ihlal edilmiştir. Bu hesap haritadan kalıcı olarak kaldırılmış ve tüm işlemler kapatılmıştır.
                </div>
              </div>

              {warningHistory.length > 0 && (
                <div className="divide-y divide-white/8 border border-white/10 rounded-xl max-h-40 overflow-y-auto bg-[#16161C]">
                  {warningHistory.map((w) => (
                    <div key={w.id} className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="font-semibold text-white">{w.reason}</span>
                        <span className="text-zinc-400"> · {w.givenBy}</span>
                      </div>
                      <span className="font-mono text-red-400 font-semibold shrink-0 tabular-nums">
                        {w.stars}★ · {w.date}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#09090B] text-sm font-extrabold hover:brightness-110 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Çıkış Yap ve Giriş Ekranına Dön
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
