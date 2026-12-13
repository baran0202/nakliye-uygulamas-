import React, { useState } from 'react';
import { AlertTriangle, Star, X } from 'lucide-react';
import { LOW_RATING_REASONS } from '../types';

interface MutualRatingModalProps {
  isOpen: boolean;
  targetName: string;
  targetRoleLabel: string;
  raterRoleLabel: string;
  onSubmit: (stars: number, reason: string, note: string) => void;
  onClose: () => void;
}

export const MutualRatingModal: React.FC<MutualRatingModalProps> = ({
  isOpen,
  targetName,
  targetRoleLabel,
  raterRoleLabel,
  onSubmit,
  onClose,
}) => {
  const [stars, setStars] = useState<number>(5);
  const [reason, setReason] = useState<string>('');
  const [note, setNote] = useState<string>('');

  if (!isOpen) return null;

  const isLowRating = stars < 3;
  const canSubmit = !isLowRating || reason.trim().length > 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#111114] text-[#F5F5F7] rounded-2xl border border-white/15 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">
              Karşılıklı İşlem Değerlendirmesi
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              {raterRoleLabel} olarak {targetName} ({targetRoleLabel}) için puan verin
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10 hover:text-white"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Star selector */}
          <div className="text-center space-y-2">
            <div className="flex items-center justify-center gap-2">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setStars(value);
                    if (value >= 3) setReason('');
                  }}
                  className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl hover:bg-white/8 transition-transform active:scale-95"
                  aria-label={`${value} Yıldız`}
                >
                  <Star
                    className={`w-9 h-9 transition-colors ${
                      value <= stars
                        ? value < 3
                          ? 'fill-red-500 text-red-500'
                          : 'fill-[#E5C158] text-[#D4AF37]'
                        : 'text-zinc-700'
                    }`}
                  />
                </button>
              ))}
            </div>
            <div className="text-sm font-semibold text-zinc-200 font-mono tabular-nums">
              {stars} / 5 Yıldız
              {isLowRating ? ' — Düşük Puan (Otomatik Uyarı Tetikler)' : ' — Olumlu Değerlendirme'}
            </div>
          </div>

          {/* Mandatory reason for <3 stars */}
          {isLowRating && (
            <div className="space-y-3 p-4 rounded-xl bg-red-500/12 border border-red-500/30">
              <div className="flex items-start gap-2.5 text-xs text-red-200">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">3 yıldız altı puanlama kuralı:</strong> Sebep seçimi zorunludur. Bu puan karşı tarafa otomatik olarak <strong className="text-white">+1 uyarı puanı</strong> ekler. 5. uyarıda hesap bloke olur; Son Hak statüsündeyse kalıcı banlanır.
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-red-200 block">
                  Zorunlu Sebep Seçimi
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {LOW_RATING_REASONS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setReason(item)}
                      className={`text-left px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors ${
                        reason === item
                          ? 'bg-red-600 text-white border-red-500'
                          : 'bg-[#16161C] text-zinc-200 border-white/10 hover:border-red-400/50'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-zinc-400 block mb-1">
              {targetRoleLabel === 'Şoför'
                ? 'Müşteri Yorumunuz (Diğer müşteriler şoför profilinde görebilir)'
                : 'Ek Açıklama (İsteğe Bağlı)'}
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                targetRoleLabel === 'Şoför'
                  ? 'Zamanında geldi, yükü özenle taşıdı, iletişimi çok iyiydi...'
                  : 'Deneyiminiz hakkında kısa not yazabilirsiniz...'
              }
              className="w-full rounded-xl border border-white/12 bg-[#18181E] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => {
                onSubmit(stars, reason || 'Genel değerlendirme', note.trim());
                setStars(5);
                setReason('');
                setNote('');
              }}
              className={`flex-1 min-h-[46px] px-5 py-2.5 rounded-xl font-extrabold text-sm transition-colors ${
                canSubmit
                  ? isLowRating
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-gradient-to-r from-[#D4AF37] to-[#E5C158] hover:brightness-110 text-[#09090B]'
                  : 'bg-white/10 text-zinc-500 cursor-not-allowed'
              }`}
            >
              {isLowRating ? 'Düşük Puanı ve Uyarıyı Gönder' : 'Puanlamayı Tamamla'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
