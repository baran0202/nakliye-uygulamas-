import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Flag,
  KeyRound,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquare,
  Navigation,
  Package,
  PhoneCall,
  Play,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { ActiveBooking, SERVICE_TYPE_LABELS, VEHICLE_CLASS_LABELS } from '../types';
import {
  buildGoogleMapsNavHref,
  buildTelHref,
  buildWhatsAppHref,
  copyTextSafely,
  formatTL,
} from '../utils/geoAndValidation';
import {
  QuickStatusKey,
  TranslateTextButton,
  useLanguage,
} from '../i18n/LanguageContext';
import { LiveCameraModal } from './LiveCameraModal';

interface ActiveTripPanelProps {
  booking: ActiveBooking;
  viewerRole: 'customer' | 'driver';
  onSendMessage: (
    bookingId: string,
    senderRole: 'customer' | 'driver',
    text: string,
    quickStatusKey?: QuickStatusKey
  ) => void;
  onUpdateBookingStatus?: (
    bookingId: string,
    nextStatus: ActiveBooking['status']
  ) => void;
  onUploadBookingPhoto?: (
    bookingId: string,
    phase: 'pickup' | 'delivery' | 'waybill',
    dataUrl: string,
    gpsCoords?: { lat: number; lng: number } | null
  ) => Promise<void> | void;
  onDeleteBookingPhoto?: (bookingId: string, photoId: string) => Promise<void> | void;
  onVerifyPinAndComplete: (
    bookingId: string,
    enteredPin: string
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onCompleteWithoutPin: (bookingId: string) => void;
  onTriggerSos: (role: 'customer' | 'driver', note: string) => void;
  onOpenRatingModal: (target: 'driver' | 'customer') => void;
  onDismissCompleted: () => void;
}

const STATUS_STEPS: { id: ActiveBooking['status']; label: string }[] = [
  { id: 'pending_driver', label: 'Onay' },
  { id: 'driver_en_route', label: 'Yolda' },
  { id: 'arrived_pickup', label: 'Alışta' },
  { id: 'in_progress', label: 'Güzergahta' },
  { id: 'awaiting_rating', label: 'Varış' },
];

function getStepIndex(status: ActiveBooking['status']): number {
  if (status === 'completed') return 5;
  const idx = STATUS_STEPS.findIndex((s) => s.id === status);
  return idx >= 0 ? idx : 1;
}

export const ActiveTripPanel: React.FC<ActiveTripPanelProps> = ({
  booking,
  viewerRole,
  onSendMessage,
  onUpdateBookingStatus,
  onUploadBookingPhoto,
  onDeleteBookingPhoto,
  onVerifyPinAndComplete,
  onCompleteWithoutPin,
  onTriggerSos,
  onOpenRatingModal,
  onDismissCompleted,
}) => {
  const { t, tQuickStatus } = useLanguage();
  const [chatInput, setChatInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [phoneCopied, setPhoneCopied] = useState(false);
  const [ibanCopied, setIbanCopied] = useState(false);
  const [sosSentBanner, setSosSentBanner] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [cameraModalPhase, setCameraModalPhase] = useState<'pickup' | 'delivery' | 'waybill' | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  const counterpartName = viewerRole === 'customer' ? booking.driverName : booking.customerName;
  const counterpartPhone = viewerRole === 'customer' ? booking.driverPhone : booking.customerPhone;
  const counterpartLabel = viewerRole === 'customer' ? 'Şoför' : 'Müşteri';
  const isApproved = booking.status !== 'pending_driver' && booking.status !== 'cancelled';
  const contactsVisible = isApproved && Boolean(counterpartPhone);
  const pickupPhotos = booking.pickupPhotos ?? [];
  const deliveryPhotos = booking.deliveryPhotos ?? [];
  const waybillPhotos = booking.waybillPhotos ?? [];
  const requiresWaybill = Boolean(booking.requireWaybill);
  const hasMinPickupPhotos = pickupPhotos.length >= 2;
  const hasMinDeliveryPhotos = deliveryPhotos.length >= 2;
  const hasRequiredWaybill = !requiresWaybill || waybillPhotos.length >= 1;
  const hidePriceForViewer = viewerRole === 'driver' && Boolean(booking.hidePriceFromDriver);

  const QUICK_STATUS_LIST: QuickStatusKey[] = [
    'on_way',
    'at_door',
    'loading',
    'waiting_5min',
    'delivered',
  ];

  const handleLiveCameraCapture = async (
    watermarkedDataUrl: string,
    meta: { timestamp: string; gps: { lat: number; lng: number } | null }
  ) => {
    if (!cameraModalPhase || !onUploadBookingPhoto) return;
    await onUploadBookingPhoto(booking.id, cameraModalPhase, watermarkedDataUrl, meta.gps);
  };

  const whatsappText =
    viewerRole === 'customer'
      ? `Merhaba ${booking.driverName}, KARGA üzerinden oluşturduğum ${SERVICE_TYPE_LABELS[booking.serviceType]} talebi (${booking.origin.label} → ${booking.destination.label}) için yazıyorum.`
      : `Merhaba ${booking.customerName}, KARGA ${SERVICE_TYPE_LABELS[booking.serviceType]} talebiniz (${booking.origin.label} → ${booking.destination.label}) için iletişime geçiyorum.`;

  const currentStepIdx = getStepIndex(booking.status);
  const remainingKm = booking.remainingKm ?? booking.distanceKm;
  const remainingMin = booking.remainingMin ?? booking.durationMin;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendMessage(booking.id, viewerRole, chatInput.trim());
    setChatInput('');
  };

  const handleSendQuickStatus = (key: QuickStatusKey) => {
    onSendMessage(booking.id, viewerRole, tQuickStatus(key), key);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasMinDeliveryPhotos) {
      setPinError('İşi bitirmeden önce canlı kamera ile en az 2 adet teslimat fotoğrafı çekmelisiniz.');
      return;
    }
    if (!hasRequiredWaybill) {
      setPinError('Bu işlem için Sevk İrsaliyesi / Kaşeli Teslim Evrakı fotoğrafı zorunludur.');
      return;
    }
    const res = await onVerifyPinAndComplete(booking.id, pinInput.trim());
    if (!res.ok) {
      setPinError(res.error ?? 'Güvenlik kodu hatalı.');
    } else {
      setPinError(null);
      setPinInput('');
    }
  };

  const handleCopyIban = () => {
    void copyTextSafely(booking.driverIban).then((ok) => {
      if (ok) {
        setIbanCopied(true);
        window.setTimeout(() => setIbanCopied(false), 2000);
      }
    });
  };

  const navUrl = buildGoogleMapsNavHref(booking.origin, booking.destination);

  return (
    <div className="bg-[#111114] border border-white/10 rounded-3xl overflow-hidden shadow-sm">
      {/* Martı-Style Crisp Live Status Banner */}
      <div className="bg-[#14141A] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-300 font-medium">
            {SERVICE_TYPE_LABELS[booking.serviceType]}
            {booking.sourceType === 'open_offer' ? ' · Açık Teklif İlanı' : ' · Doğrudan Talep'} · #
            {booking.id.slice(-6).toUpperCase()}
          </div>
          <div className="text-base font-extrabold mt-0.5 flex items-center gap-2">
            <Navigation className="w-4 h-4 text-[#00C853] shrink-0" />
            <span>
              {booking.status === 'pending_driver' &&
                (viewerRole === 'driver'
                  ? 'Yeni Müşteri Talebi — Onayınız Bekleniyor'
                  : 'Şoför Onayı Bekleniyor')}
              {booking.status === 'driver_en_route' && 'Şoför Alış Noktasına Geliyor'}
              {booking.status === 'arrived_pickup' && 'Araç Alış Noktasında Hazır'}
              {booking.status === 'in_progress' &&
                `Canlı Araç Takibi · %${Math.round(booking.progressPercent)}`}
              {(booking.status === 'completed' || booking.status === 'awaiting_rating') &&
                'Teslimat / Yolculuk Tamamlandı'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onTriggerSos(
              viewerRole,
              `${SERVICE_TYPE_LABELS[booking.serviceType]} işlemi (#${booking.id.slice(-6)}) sırasında acil yardım çağrısı.`
            );
            setSosSentBanner(true);
          }}
          className="min-h-[40px] px-3.5 py-2 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <AlertTriangle className="w-4 h-4" />
          Acil Durum (SOS)
        </button>
      </div>

      {sosSentBanner && (
        <div className="px-5 py-2.5 bg-red-500/12 border-b border-red-500/35 text-xs text-red-200 font-medium flex items-center justify-between gap-2">
          <span>
            SOS acil durum çağrınız canlı GPS koordinatlarınızla birlikte Yönetim Merkezine iletildi.
          </span>
          <button
            type="button"
            onClick={() => setSosSentBanner(false)}
            className="underline font-semibold shrink-0"
          >
            Tamam
          </button>
        </div>
      )}

      <div className="p-5 space-y-5">
        {/* Universal Customer Plate & Identity Verification Security Card (All Categories!) */}
        {viewerRole === 'customer' &&
          isApproved &&
          booking.status !== 'completed' &&
          booking.status !== 'awaiting_rating' && (
            <div
              className={`rounded-3xl p-4 sm:p-5 border transition-colors ${
                booking.status === 'arrived_pickup'
                  ? 'bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white border-[#00B248] shadow-lg'
                  : 'bg-slate-900 text-white border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#00E676]">
                  <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>{t('security_verify_title')}</span>
                </div>
                <span className="text-[11px] font-semibold text-slate-300">
                  {t('verified_kyc_badge')}
                </span>
              </div>

              <div className="mt-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  {booking.driverAvatarUrl || booking.driverPhotoUrl ? (
                    <img
                      src={booking.driverAvatarUrl || booking.driverPhotoUrl}
                      alt={booking.driverName}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-[#00E676] shrink-0 shadow-md"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-[#00B248] text-white font-extrabold text-xl flex items-center justify-center shrink-0 border-2 border-white/30">
                      {booking.driverName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-base font-extrabold text-white truncate flex items-center gap-2">
                      <span className="truncate">{booking.driverName}</span>
                      {typeof booking.driverRating === 'number' && (
                        <span className="inline-flex items-center gap-0.5 text-xs font-bold text-amber-400 shrink-0">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          {booking.driverRating.toFixed(1)}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5 truncate">
                      {booking.vehicleClass ? `${VEHICLE_CLASS_LABELS[booking.vehicleClass]} · ` : ''}
                      {booking.driverVehicleLabel}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      {t('security_verify_desc')}
                    </p>
                  </div>
                </div>

                {/* Stylized Turkish License Plate Verification Box */}
                <div className="inline-flex items-stretch rounded-xl overflow-hidden border-2 border-white bg-white text-slate-950 shadow-md shrink-0 self-start sm:self-center">
                  <div className="bg-blue-700 text-white px-2 flex flex-col items-center justify-center text-[10px] font-extrabold leading-none">
                    <span>TR</span>
                  </div>
                  <div className="px-4 py-2.5 font-mono text-lg sm:text-xl font-black tracking-wider text-slate-950 tabular-nums">
                    {booking.driverPlate}
                  </div>
                </div>
              </div>
            </div>
          )}

        {/* Fleet Dispatch Special Driver Instruction & WhatsApp Location Link */}
        {booking.driverInstructionNote && (
          <div className="rounded-2xl bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white p-4 space-y-1.5">
            <div className="text-xs font-extrabold text-[#00E676]">
              Filo Yöneticisi Özel Talimat Notu
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{booking.driverInstructionNote}</p>
            <TranslateTextButton text={booking.driverInstructionNote} className="[&_button]:text-slate-300" />
            {booking.whatsappLocationUrl && (
              <a
                href={booking.whatsappLocationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00E676] hover:underline pt-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                WhatsApp Konum Linkini Haritada Aç
              </a>
            )}
          </div>
        )}

        {/* Open Offer Claimed Notice for Customer (Shows Winning Driver Profile Immediately) */}
        {viewerRole === 'customer' &&
          booking.sourceType === 'open_offer' &&
          booking.status !== 'completed' &&
          booking.status !== 'awaiting_rating' && (
            <div className="bg-emerald-500/12 border border-emerald-500/30 rounded-2xl p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="relative shrink-0">
                  {booking.driverPhotoUrl && (
                    <img
                      src={booking.driverPhotoUrl}
                      alt={booking.driverName}
                      referrerPolicy="no-referrer"
                      className="w-16 h-14 rounded-xl object-cover border border-emerald-500/30"
                    />
                  )}
                  {booking.driverAvatarUrl && (
                    <img
                      src={booking.driverAvatarUrl}
                      alt={`${booking.driverName} profil`}
                      className="w-8 h-8 rounded-full object-cover border-2 border-white shadow-sm absolute -bottom-1.5 -right-1.5"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-extrabold text-[#00913B] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>İlanınız Kabul Edildi — Şoförünüz Atandı!</span>
                  </div>
                  <div className="text-sm font-extrabold text-white mt-0.5 truncate">
                    {booking.driverName}
                    {typeof booking.driverRating === 'number' && (
                      <span className="ml-2 text-xs font-bold text-amber-600 inline-flex items-center gap-0.5">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                        {booking.driverRating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-300">
                    {booking.vehicleClass ? `${VEHICLE_CLASS_LABELS[booking.vehicleClass]} · ` : ''}
                    {booking.driverVehicleLabel} ·{' '}
                    <span className="font-mono font-bold text-white">{booking.driverPlate}</span>
                  </div>
                </div>
              </div>
              <p className="text-xs text-emerald-200 leading-relaxed">
                Teklifinizi ilk kabul eden şoför <strong>{booking.driverName}</strong> oldu ve iş diğer tüm şoförlerin listesinden kaldırıldı. Aşağıdaki açık numara veya WhatsApp üzerinden hemen iletişime geçebilir, aracını haritada canlı izleyebilirsiniz.
              </p>
            </div>
          )}

        {/* Customer Waiting for Direct Driver Approval */}
        {viewerRole === 'customer' && booking.status === 'pending_driver' && (
          <div className="bg-amber-500/12 border border-amber-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-amber-200">
                  Şoför Onayı Bekleniyor
                </div>
                <p className="text-xs text-amber-200 mt-1 leading-relaxed">
                  Yük / kargo ve rota bilgileriniz <strong>{booking.driverName}</strong> şoförüne iletildi. Şoför onay butonuna bastığı anda her iki tarafın telefon numaraları, WhatsApp iletişimi ve canlı araç takibi otomatik olarak açılacaktır.
                </p>
              </div>
              <button
                type="button"
                onClick={onDismissCompleted}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#111114] border border-amber-500/30 hover:bg-amber-500/20 text-amber-200 text-xs font-bold whitespace-nowrap shrink-0"
              >
                Talebi İptal Et
              </button>
            </div>
          </div>
        )}

        {/* Cargo / Package / Document Preview (Full Pre-Approval Inspection for Driver & Archive for Customer) */}
        <div className="bg-[#16161C] border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-white">
              <Package className="w-4 h-4 text-[#00B248] shrink-0" />
              <span>
                {booking.status === 'pending_driver'
                  ? 'Onay Öncesi Yük, Fotoğraf ve Belge Önizleme'
                  : 'Müşteri Yük / Kargo ve Belge Bilgileri'}
              </span>
            </div>
            <span className="text-[11px] font-mono font-bold text-zinc-400 tabular-nums">
              {booking.distanceKm} km ·{' '}
              {hidePriceForViewer ? 'Ücret Filo Tarafından Gizli' : formatTL(booking.totalPrice)}
            </span>
          </div>

          <div className="text-xs text-zinc-300 leading-relaxed bg-[#111114] border border-white/10 rounded-xl p-2.5">
            <div>{booking.requestDetailsSummary}</div>
            <TranslateTextButton text={booking.requestDetailsSummary} />
          </div>

          {(booking.cargoPhotoDataUrl || booking.cargoDocumentName || booking.cargoDocumentDataUrl) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {booking.cargoPhotoDataUrl && (
                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-zinc-400">Müşteri Yük / Paket Fotoğrafı</div>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        url: booking.cargoPhotoDataUrl!,
                        title: 'Müşteri Yük / Paket Fotoğrafı',
                      })
                    }
                    className="relative group w-full overflow-hidden rounded-xl border border-white/10 block text-left"
                  >
                    <img
                      src={booking.cargoPhotoDataUrl}
                      alt="Yük / Paket Fotoğrafı"
                      className="w-full h-40 object-cover group-hover:scale-[1.02] transition-transform"
                    />
                    <span className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-slate-950/75 text-white text-[10px] font-bold inline-flex items-center gap-1">
                      <ZoomIn className="w-3 h-3" />
                      Büyüt
                    </span>
                  </button>
                </div>
              )}

              {(booking.cargoDocumentName || booking.cargoDocumentDataUrl) && (
                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-zinc-400">
                    Yük Belgesi / İrsaliye {booking.cargoDocumentName ? `(${booking.cargoDocumentName})` : ''}
                  </div>
                  {booking.cargoDocumentDataUrl?.startsWith('data:image/') ? (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          url: booking.cargoDocumentDataUrl!,
                          title: booking.cargoDocumentName || 'Yük Belgesi / İrsaliye',
                        })
                      }
                      className="relative group w-full overflow-hidden rounded-xl border border-white/10 block text-left"
                    >
                      <img
                        src={booking.cargoDocumentDataUrl}
                        alt="Yük Belgesi"
                        className="w-full h-40 object-cover group-hover:scale-[1.02] transition-transform"
                      />
                      <span className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-slate-950/75 text-white text-[10px] font-bold inline-flex items-center gap-1">
                        <ZoomIn className="w-3 h-3" />
                        Belgeyi İncele
                      </span>
                    </button>
                  ) : (
                    <div className="h-40 rounded-xl border border-white/10 bg-[#111114] p-3 flex flex-col items-center justify-center text-center gap-2">
                      <FileText className="w-7 h-7 text-[#00B248]" />
                      <div className="text-xs font-bold text-white truncate max-w-full">
                        {booking.cargoDocumentName || 'Ekli Belge'}
                      </div>
                      {booking.cargoDocumentDataUrl && (
                        <a
                          href={booking.cargoDocumentDataUrl}
                          download={booking.cargoDocumentName || 'yuk-belgesi.pdf'}
                          className="text-xs font-bold text-[#00913B] underline"
                        >
                          Belgeyi İndir / Görüntüle
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Driver Operational Workflow Action Bar (Driver Explicitly Approves / Captures Min-2 Photos / Drives the Live Trip!) */}
        {viewerRole === 'driver' &&
          booking.status !== 'completed' &&
          booking.status !== 'awaiting_rating' &&
          booking.status !== 'cancelled' && (
            <div
              className={`rounded-2xl p-4 space-y-3 border ${
                booking.status === 'pending_driver'
                  ? 'bg-amber-500/12 border-amber-500/30'
                  : 'bg-emerald-500/12 border-emerald-500/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-white">
                  {booking.status === 'pending_driver'
                    ? 'Müşteri Talebi — Onayınız Bekleniyor'
                    : 'Şoför Canlı Operasyon Kontrolü'}
                </div>
                <a
                  href={navUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-bold text-[#00913B] hover:text-[#007a31] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Google Maps Navigasyon
                </a>
              </div>

              {booking.status === 'pending_driver' && onUpdateBookingStatus && (
                <div className="space-y-2.5">
                  <p className="text-xs text-amber-200 leading-relaxed">
                    Yukarıdaki yük/kargo detaylarını, fotoğraf ve belgeleri inceleyin. Onayladığınızda müşterinin ve sizin telefon numaralarınız karşılıklı olarak görünür hale gelir, WhatsApp açılır ve canlı GPS takibi başlar.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onUpdateBookingStatus(booking.id, 'driver_en_route')}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Onayla ve İşi Kabul Et
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateBookingStatus(booking.id, 'cancelled')}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl border border-red-500/35 bg-[#111114] hover:bg-red-500/20 text-red-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <XCircle className="w-4 h-4" />
                      Talebi Reddet
                    </button>
                  </div>
                </div>
              )}

              {booking.status === 'driver_en_route' && onUpdateBookingStatus && (
                <button
                  type="button"
                  onClick={() => onUpdateBookingStatus(booking.id, 'arrived_pickup')}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <MapPin className="w-4 h-4 text-[#00C853]" />
                  Alış Noktasına Vardım (Müşteriye Bildir)
                </button>
              )}

              {booking.status === 'arrived_pickup' && onUpdateBookingStatus && (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={!hasMinPickupPhotos}
                    onClick={() => onUpdateBookingStatus(booking.id, 'in_progress')}
                    className={`w-full min-h-[46px] px-4 py-2.5 rounded-2xl text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors ${
                      hasMinPickupPhotos
                        ? 'bg-[#00B248] hover:bg-[#00913B] text-white'
                        : 'bg-white/10 text-zinc-400 cursor-not-allowed'
                    }`}
                  >
                    <Play className="w-4 h-4" />
                    {hasMinPickupPhotos
                      ? 'Yolculuğu / Taşımayı Başlat (Varışa Hareket Et)'
                      : `Başlatmak İçin En Az 2 Başlangıç Fotoğrafı Çekin (${pickupPhotos.length}/2)`}
                  </button>
                </div>
              )}

              {booking.status === 'in_progress' && (
                <div className="flex items-center justify-between text-xs text-emerald-200">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Flag className="w-4 h-4 text-[#00913B]" />
                    Canlı GPS güzergahında ilerleniyor · Varışta en az 2 teslimat fotoğrafı çekip kapatın
                  </span>
                </div>
              )}
            </div>
          )}

        {/* Mandatory Live-Camera-Only Pickup, Delivery & Waybill Proof Photos (GPS & Timestamp Stamped) */}
        {booking.status !== 'pending_driver' && booking.status !== 'cancelled' && (
          <div className="border border-white/10 rounded-2xl p-4 space-y-4 bg-[#111114]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/8">
              <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                <Camera className="w-4 h-4 text-[#00B248] shrink-0" strokeWidth={1.75} />
                <span>{t('live_camera_only')}</span>
              </div>
              <span className="text-[11px] font-mono font-bold text-zinc-400 tabular-nums">
                Başlangıç: {pickupPhotos.length}/2 · Bitiş: {deliveryPhotos.length}/2
                {requiresWaybill ? ` · İrsaliye: ${waybillPhotos.length}/1` : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Stage 1: Pickup / Start Photos (Min 2, Live Camera Only) */}
              <div
                className={`rounded-2xl border p-3.5 space-y-2.5 ${
                  hasMinPickupPhotos
                    ? 'border-emerald-500/30 bg-emerald-500/12'
                    : 'border-amber-500/30 bg-amber-500/12'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-white">
                    1. İş Başlangıcı / Alış Fotoğrafları
                  </div>
                  <span
                    className={`text-[11px] font-mono font-bold ${
                      hasMinPickupPhotos ? 'text-[#00913B]' : 'text-[#E5C158]'
                    }`}
                  >
                    {pickupPhotos.length} / 2 {hasMinPickupPhotos ? '✓' : 'Zorunlu'}
                  </span>
                </div>

                {viewerRole === 'driver' &&
                  booking.status !== 'completed' &&
                  booking.status !== 'awaiting_rating' &&
                  onUploadBookingPhoto && (
                    <button
                      type="button"
                      onClick={() => setCameraModalPhase('pickup')}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 w-full transition-colors"
                    >
                      <Camera className="w-4 h-4 text-[#00E676]" />
                      <span>Canlı Kamera ile Alış Fotoğrafı Çek (GPS Damgalı)</span>
                    </button>
                  )}

                {pickupPhotos.length === 0 ? (
                  <div className="text-[11px] text-zinc-400 leading-relaxed">
                    {viewerRole === 'driver'
                      ? 'Galeri seçimi kapalıdır. Yükü alırken canlı kamera ile en az 2 adet GPS ve saat damgalı fotoğraf çekin.'
                      : 'Şoför yükü alırken canlı kamera ile başlangıç fotoğraflarını çektiğinde burada anında görünecektir.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {pickupPhotos.map((ph, idx) => (
                      <div key={ph.id} className="relative group rounded-xl overflow-hidden border border-white/10 bg-[#111114]">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: ph.dataUrl,
                              title: `Alış Fotoğrafı #${idx + 1} (${ph.capturedAt})`,
                            })
                          }
                          className="block w-full"
                        >
                          <img
                            src={ph.dataUrl}
                            alt={`Alış kanıtı ${idx + 1}`}
                            className="w-full h-20 object-cover"
                          />
                        </button>
                        <div className="px-1.5 py-0.5 text-[9px] font-mono text-zinc-400 truncate bg-[#111114]">
                          {ph.capturedAt.split(' ')[1] ?? ph.capturedAt}
                        </div>
                        {viewerRole === 'driver' &&
                          booking.status !== 'completed' &&
                          booking.status !== 'awaiting_rating' &&
                          onDeleteBookingPhoto && (
                            <button
                              type="button"
                              onClick={() => void onDeleteBookingPhoto(booking.id, ph.id)}
                              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-600/90 text-white flex items-center justify-center hover:bg-red-700"
                              aria-label="Fotoğrafı sil"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Stage 2: Delivery / End Photos (Min 2, Live Camera Only) */}
              <div
                className={`rounded-2xl border p-3.5 space-y-2.5 ${
                  hasMinDeliveryPhotos
                    ? 'border-emerald-500/30 bg-emerald-500/12'
                    : booking.status === 'in_progress'
                    ? 'border-amber-500/30 bg-amber-500/12'
                    : 'border-white/10 bg-[#16161C]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-white">
                    2. İş Bitimi / Teslimat Fotoğrafları
                  </div>
                  <span
                    className={`text-[11px] font-mono font-bold ${
                      hasMinDeliveryPhotos ? 'text-[#00913B]' : 'text-[#E5C158]'
                    }`}
                  >
                    {deliveryPhotos.length} / 2 {hasMinDeliveryPhotos ? '✓' : 'Zorunlu'}
                  </span>
                </div>

                {viewerRole === 'driver' &&
                  booking.status !== 'completed' &&
                  booking.status !== 'awaiting_rating' &&
                  onUploadBookingPhoto && (
                    <button
                      type="button"
                      onClick={() => setCameraModalPhase('delivery')}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-bold inline-flex items-center justify-center gap-2 w-full transition-colors"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Canlı Kamera ile Teslimat Fotoğrafı Çek (GPS Damgalı)</span>
                    </button>
                  )}

                {deliveryPhotos.length === 0 ? (
                  <div className="text-[11px] text-zinc-400 leading-relaxed">
                    {viewerRole === 'driver'
                      ? 'Galeri kapalıdır. Teslimat anında canlı kamera ile en az 2 adet GPS ve saat damgalı fotoğraf çekin.'
                      : 'Şoför teslimat anında canlı kamera ile bitiş fotoğraflarını çektiğinde burada anında görünecektir.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {deliveryPhotos.map((ph, idx) => (
                      <div key={ph.id} className="relative group rounded-xl overflow-hidden border border-white/10 bg-[#111114]">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: ph.dataUrl,
                              title: `Teslimat Fotoğrafı #${idx + 1} (${ph.capturedAt})`,
                            })
                          }
                          className="block w-full"
                        >
                          <img
                            src={ph.dataUrl}
                            alt={`Teslimat kanıtı ${idx + 1}`}
                            className="w-full h-20 object-cover"
                          />
                        </button>
                        <div className="px-1.5 py-0.5 text-[9px] font-mono text-zinc-400 truncate bg-[#111114]">
                          {ph.capturedAt.split(' ')[1] ?? ph.capturedAt}
                        </div>
                        {viewerRole === 'driver' &&
                          booking.status !== 'completed' &&
                          booking.status !== 'awaiting_rating' &&
                          onDeleteBookingPhoto && (
                            <button
                              type="button"
                              onClick={() => void onDeleteBookingPhoto(booking.id, ph.id)}
                              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-600/90 text-white flex items-center justify-center hover:bg-red-700"
                              aria-label="Fotoğrafı sil"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Stage 3: Mandatory Waybill / Stamped Delivery Receipt (Heavy/Intercity Freight & Fleet Waybill Lock) */}
            {requiresWaybill && (
              <div
                className={`rounded-2xl border p-3.5 space-y-2.5 ${
                  hasRequiredWaybill
                    ? 'border-emerald-500/30 bg-emerald-500/12'
                    : 'border-amber-500/30 bg-amber-500/12'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#00913B]" />
                    <span>3. {t('waybill_upload_title')}</span>
                  </div>
                  <span
                    className={`text-[11px] font-mono font-extrabold ${
                      hasRequiredWaybill ? 'text-[#00913B]' : 'text-[#E5C158]'
                    }`}
                  >
                    {hasRequiredWaybill ? `${t('waybill_complete')} ✓` : `${t('waybill_pending')} (${waybillPhotos.length}/1)`}
                  </span>
                </div>

                {viewerRole === 'driver' &&
                  booking.status !== 'completed' &&
                  booking.status !== 'awaiting_rating' &&
                  onUploadBookingPhoto && (
                    <button
                      type="button"
                      onClick={() => setCameraModalPhase('waybill')}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 w-full transition-colors"
                    >
                      <Camera className="w-4 h-4 text-[#00E676]" />
                      <span>Canlı Kamera ile İrsaliye / Kaşeli Evrak Fotoğrafı Çek</span>
                    </button>
                  )}

                {waybillPhotos.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {waybillPhotos.map((ph, idx) => (
                      <div key={ph.id} className="relative rounded-xl overflow-hidden border border-emerald-500/30 bg-[#111114]">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: ph.dataUrl,
                              title: `Sevk İrsaliyesi / Kaşeli Evrak #${idx + 1} (${ph.capturedAt})`,
                            })
                          }
                          className="block w-full"
                        >
                          <img
                            src={ph.dataUrl}
                            alt={`İrsaliye ${idx + 1}`}
                            className="w-full h-20 object-cover"
                          />
                        </button>
                        {viewerRole === 'driver' &&
                          booking.status !== 'completed' &&
                          booking.status !== 'awaiting_rating' &&
                          onDeleteBookingPhoto && (
                            <button
                              type="button"
                              onClick={() => void onDeleteBookingPhoto(booking.id, ph.id)}
                              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-600/90 text-white flex items-center justify-center hover:bg-red-700"
                              aria-label="İrsaliyeyi sil"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Live Progress Timeline & Real-Time Arrival Metrics */}
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 bg-[#16161C] border border-white/10 rounded-2xl p-3 text-center">
            <div>
              <div className="text-[11px] text-zinc-400">Kalan Mesafe</div>
              <div className="text-base font-extrabold font-mono text-white tabular-nums mt-0.5">
                {booking.status === 'completed' || booking.status === 'awaiting_rating'
                  ? '0.0 km'
                  : `${remainingKm.toFixed(1)} km`}
              </div>
            </div>
            <div className="border-x border-white/10">
              <div className="text-[11px] text-zinc-400">Kalan Süre</div>
              <div className="text-base font-extrabold font-mono text-white tabular-nums mt-0.5">
                {booking.status === 'completed' || booking.status === 'awaiting_rating'
                  ? '0 dk'
                  : `${remainingMin} dk`}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-400">Tahmini Varış</div>
              <div className="text-base font-extrabold font-mono text-[#00913B] tabular-nums mt-0.5 flex items-center justify-center gap-1">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{booking.estimatedArrivalTime ?? '—'}</span>
              </div>
            </div>
          </div>

          {/* 5-Stage Clean Step Bar */}
          <div className="grid grid-cols-5 gap-1.5">
            {STATUS_STEPS.map((step, idx) => {
              const reached = idx <= currentStepIdx;
              return (
                <div key={step.id} className="space-y-1">
                  <div
                    className={`h-1.5 rounded-full transition-colors ${
                      reached ? 'bg-[#00B248]' : 'bg-white/10'
                    }`}
                  />
                  <div
                    className={`text-[10px] text-center font-semibold truncate ${
                      reached ? 'text-white' : 'text-slate-400'
                    }`}
                  >
                    {step.label}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Connected Origin -> Destination Addresses */}
          <div className="space-y-2 pt-1 text-xs">
            <div className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-slate-950 text-[#00C853] font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                A
              </span>
              <div className="min-w-0">
                <div className="text-[10px] text-slate-400 font-semibold">Alış Noktası</div>
                <div className="font-semibold text-white leading-snug">{booking.origin.label}</div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#00B248] text-white font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                B
              </span>
              <div className="min-w-0">
                <div className="text-[10px] text-slate-400 font-semibold">Varış / Teslimat Noktası</div>
                <div className="font-semibold text-white leading-snug">{booking.destination.label}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Driver, Vehicle & Professional Fare Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/8 text-sm">
          <div className="space-y-1.5">
            <div className="text-xs text-zinc-400">Hizmet Veren & Araç</div>
            <div className="flex items-center gap-2.5">
              {booking.driverAvatarUrl ? (
                <img
                  src={booking.driverAvatarUrl}
                  alt={booking.driverName}
                  className="w-11 h-11 rounded-full object-cover border border-white/10 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                  {booking.driverName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <span className="truncate">{booking.driverName}</span>
                  {typeof booking.driverRating === 'number' && (
                    <span className="inline-flex items-center gap-0.5 text-xs font-bold text-amber-600 shrink-0">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                      {booking.driverRating.toFixed(1)}
                    </span>
                  )}
                </div>
                <div className="text-xs text-zinc-400 truncate">
                  {booking.vehicleClass ? `${VEHICLE_CLASS_LABELS[booking.vehicleClass]} · ` : ''}
                  {booking.driverVehicleLabel} ·{' '}
                  <span className="font-mono font-semibold text-white">{booking.driverPlate}</span>
                </div>
              </div>
            </div>
            {isApproved && (booking.driverPhone || booking.customerPhone) ? (
              <>
                {booking.driverPhone && (
                  <div className="text-xs text-zinc-300">
                    Şoför Tel:{' '}
                    <a
                      href={buildTelHref(booking.driverPhone)}
                      className="font-mono font-bold text-white hover:text-[#00913B] underline"
                    >
                      {booking.driverPhone}
                    </a>
                  </div>
                )}
                <div className="text-xs text-zinc-300">
                  Müşteri: {booking.customerName}
                  {booking.customerPhone && (
                    <>
                      {' · '}
                      <a
                        href={buildTelHref(booking.customerPhone)}
                        className="font-mono font-semibold text-white hover:text-[#00913B] underline"
                      >
                        {booking.customerPhone}
                      </a>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="text-xs text-zinc-300">
                  Müşteri: <span className="font-semibold text-white">{booking.customerName}</span>
                </div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#E5C158] bg-amber-500/12 border border-amber-500/30 rounded-lg px-2 py-1 mt-1">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Telefon numaraları şoför onayından sonra görünür</span>
                </div>
              </>
            )}
          </div>

          <div className="space-y-1 sm:text-right">
            <div className="text-xs text-zinc-400">
              {hidePriceForViewer
                ? 'Filo Sözleşmeli Sevkiyat'
                : booking.sourceType === 'open_offer'
                ? 'Kabul Edilen Müşteri Teklifi (%0 Komisyon)'
                : 'Doğrudan Şoföre Ödeme (%0 Komisyon)'}
            </div>
            {hidePriceForViewer ? (
              <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-white bg-[#181820] border border-white/10 rounded-xl px-3 py-1.5">
                <Lock className="w-3.5 h-3.5 text-zinc-400" />
                <span>Ücret Filo Tarafından Gizlendi</span>
              </div>
            ) : (
              <>
                <div className="text-2xl font-extrabold font-mono text-white tabular-nums">
                  {formatTL(booking.totalPrice)}
                </div>
                <div className="text-xs text-zinc-400 font-mono tabular-nums">
                  {booking.sourceType === 'open_offer'
                    ? `${booking.distanceKm} km sabit teklif`
                    : `${booking.distanceKm} km × ${formatTL(booking.pricePerKm)}${
                        booking.baseFee > 0 ? ` + ${formatTL(booking.baseFee)} açılış` : ''
                      }`}
                </div>
                {booking.fareBreakdown && (
                  <button
                    type="button"
                    onClick={() => setShowReceipt((prev) => !prev)}
                    className="text-xs font-bold text-[#00913B] hover:underline"
                  >
                    {showReceipt ? 'Ücret Dökümünü Gizle' : 'Detaylı Ücret Dökümünü Gör'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Itemized Professional Fare Receipt */}
        {showReceipt && booking.fareBreakdown && (
          <div className="bg-[#16161C] border border-white/10 rounded-2xl p-3.5 space-y-1.5 text-xs font-mono tabular-nums">
            <div className="flex justify-between text-zinc-300">
              <span>Mesafe Ücreti ({booking.distanceKm} km × {formatTL(booking.pricePerKm)})</span>
              <span>{formatTL(booking.fareBreakdown.distanceCost)}</span>
            </div>
            {booking.fareBreakdown.baseFee > 0 && (
              <div className="flex justify-between text-zinc-300">
                <span>Sabit Açılış Ücreti</span>
                <span>{formatTL(booking.fareBreakdown.baseFee)}</span>
              </div>
            )}
            {booking.fareBreakdown.seatMultiplier > 1 && (
              <div className="flex justify-between text-zinc-300">
                <span>Paylaşımlı Koltuk Çarpanı</span>
                <span>× {booking.fareBreakdown.seatMultiplier}</span>
              </div>
            )}
            {booking.fareBreakdown.loadingFee > 0 && (
              <div className="flex justify-between text-zinc-300">
                <span>Yükleme / İndirme Desteği</span>
                <span>{formatTL(booking.fareBreakdown.loadingFee)}</span>
              </div>
            )}
            {booking.fareBreakdown.urgencyFee > 0 && (
              <div className="flex justify-between text-zinc-300">
                <span>{booking.fareBreakdown.urgencyLabel ?? 'Aciliyet Farkı'}</span>
                <span>{formatTL(booking.fareBreakdown.urgencyFee)}</span>
              </div>
            )}
            {booking.fareBreakdown.nightFee > 0 && (
              <div className="flex justify-between text-zinc-300">
                <span>Gece Tarifesi (+%{booking.fareBreakdown.nightTariffPercent})</span>
                <span>{formatTL(booking.fareBreakdown.nightFee)}</span>
              </div>
            )}
            {booking.fareBreakdown.minFareApplied && (
              <div className="flex justify-between text-[#E5C158]">
                <span>Minimum Kısa Mesafe Tamamlama</span>
                <span>+{formatTL(booking.fareBreakdown.minFareAdjustment)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#00913B] font-bold pt-1.5 border-t border-white/10">
              <span>Platform Komisyonu</span>
              <span>0 TL (%0)</span>
            </div>
            <div className="flex justify-between text-white font-extrabold text-sm pt-1">
              <span>Toplam Ödenecek Tutar</span>
              <span>{formatTL(booking.fareBreakdown.totalPrice)}</span>
            </div>
            <div className="text-[11px] font-sans text-zinc-400 pt-1">
              Ödeme: {booking.paymentMethods.join(' · ')} · İlk 5 dk bekleme ücretsiz, sonrası {formatTL(booking.fareBreakdown.waitingFeePerMin)}/dk.
            </div>
          </div>
        )}

        {/* Direct IBAN copy bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#16161C] border border-white/10 rounded-2xl px-3.5 py-2.5 text-xs">
          <div className="min-w-0">
            <span className="text-zinc-400">Şoför IBAN (FAST): </span>
            <span className="font-mono font-semibold text-zinc-100 break-all">{booking.driverIban}</span>
          </div>
          <button
            type="button"
            onClick={handleCopyIban}
            className="inline-flex items-center gap-1 text-[#00913B] font-bold hover:text-[#007a31] whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            {ibanCopied ? 'Kopyalandı' : 'IBAN Kopyala'}
          </button>
        </div>

        {/* Universal 4-Digit Security PIN Verification (Mandatory Across ALL Categories + Waybill Lock) */}
        {booking.status !== 'pending_driver' &&
          booking.status !== 'completed' &&
          booking.status !== 'awaiting_rating' &&
          booking.status !== 'cancelled' && (
            <div className="border border-white/10 rounded-2xl p-4 space-y-3 bg-[#16161C]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <KeyRound className="w-4 h-4 text-[#00B248]" />
                  <span>{t('pin_lock_title')}</span>
                </div>
                <span className="text-xs text-zinc-400">
                  PIN girilmeden hiçbir işlem kapatılamaz
                </span>
              </div>

              {viewerRole === 'customer' ? (
                <div className="bg-[#111114] border border-white/10 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-zinc-400">Size Özel 4 Haneli Güvenlik PIN Kodunuz</div>
                    <div className="text-3xl font-extrabold font-mono tracking-[0.28em] text-white mt-1 tabular-nums">
                      {booking.pinCode}
                    </div>
                  </div>
                  <div className="text-xs text-zinc-400 max-w-xs leading-relaxed">
                    Hizmet veya teslimat güvenle tamamlandığında bu <strong>4 haneli PIN kodunu</strong> görevliye iletin.
                  </div>
                </div>
              ) : (
                <form onSubmit={handlePinSubmit} className="space-y-2.5">
                  {!hasMinDeliveryPhotos && (
                    <div className="text-xs text-amber-200 bg-amber-500/12 border border-amber-500/30 rounded-xl px-3 py-2 font-semibold">
                      İşi bitirmeden önce canlı kamera ile en az 2 adet teslimat fotoğrafı çekmeniz zorunludur ({deliveryPhotos.length}/2).
                    </div>
                  )}
                  {!hasRequiredWaybill && (
                    <div className="text-xs text-amber-200 bg-amber-500/12 border border-amber-500/30 rounded-xl px-3 py-2 font-semibold">
                      Sevk İrsaliyesi / Kaşeli Teslim Evrakı fotoğrafı yüklenmeden teslimat tamamlanamaz ({waybillPhotos.length}/1).
                    </div>
                  )}
                  <label className="text-xs font-semibold text-zinc-300 block">
                    Müşteriden / Alıcıdan Aldığınız 4 Haneli Güvenlik Kodunu (PIN) Girin
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={4}
                      inputMode="numeric"
                      value={pinInput}
                      onChange={(e) => {
                        setPinInput(e.target.value.replace(/\D/g, ''));
                        setPinError(null);
                      }}
                      placeholder="4 haneli PIN"
                      className="w-36 px-3 min-h-[44px] rounded-2xl border border-white/15 bg-[#111114] font-mono text-center text-base font-bold tracking-widest text-white focus:outline-none focus:border-[#00B248]"
                    />
                    <button
                      type="submit"
                      disabled={!hasMinDeliveryPhotos || !hasRequiredWaybill}
                      className={`flex-1 min-h-[44px] px-4 py-2 rounded-2xl text-xs font-extrabold transition-colors whitespace-nowrap ${
                        hasMinDeliveryPhotos && hasRequiredWaybill
                          ? 'bg-[#00B248] hover:bg-[#00913B] text-white'
                          : 'bg-white/10 text-zinc-400 cursor-not-allowed'
                      }`}
                    >
                      PIN Doğrula ve İşi Tamamla
                    </button>
                  </div>
                  {pinError && <div className="text-xs text-red-300 font-medium">{pinError}</div>}
                </form>
              )}
            </div>
          )}

        {/* Mutual Rating Action Bar after completion (Role-Isolated) */}
        {(booking.status === 'awaiting_rating' || booking.status === 'completed') && (
          <div className="border border-emerald-500/30 bg-emerald-500/12 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-200 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5 text-[#00B248]" />
              <span>İşlem Başarıyla Tamamlandı</span>
            </div>
            <p className="text-xs text-emerald-200">
              {viewerRole === 'customer'
                ? 'Hizmet aldığınız şoförü 1–5 yıldız arası değerlendirin. 3 yıldız altı puanlamada sebep seçimi zorunludur.'
                : 'Hizmet verdiğiniz müşteriyi 1–5 yıldız arası değerlendirin. 3 yıldız altı puanlamada sebep seçimi zorunludur.'}
            </p>
            <div className="flex flex-wrap gap-2.5">
              {viewerRole === 'customer' ? (
                <button
                  type="button"
                  disabled={booking.customerRatedDriver}
                  onClick={() => onOpenRatingModal('driver')}
                  className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    booking.customerRatedDriver
                      ? 'bg-white/10 text-zinc-400 cursor-not-allowed'
                      : 'bg-slate-950 hover:bg-slate-800 text-white'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" />
                  {booking.customerRatedDriver
                    ? 'Şoför Puanlandı ✓'
                    : `Şoförü Puanla (${booking.driverName})`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={booking.driverRatedCustomer}
                  onClick={() => onOpenRatingModal('customer')}
                  className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    booking.driverRatedCustomer
                      ? 'bg-white/10 text-zinc-400 cursor-not-allowed'
                      : 'bg-slate-950 hover:bg-slate-800 text-white'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" />
                  {booking.driverRatedCustomer
                    ? 'Müşteri Puanlandı ✓'
                    : `Müşteriyi Puanla (${booking.customerName})`}
                </button>
              )}

              <button
                type="button"
                onClick={onDismissCompleted}
                className="min-h-[44px] px-4 py-2 rounded-2xl text-xs font-semibold text-zinc-300 hover:bg-[#1B1B23] border border-white/10 transition-colors"
              >
                {viewerRole === 'customer' ? 'Yeni Talep Oluştur' : 'İş Ekranını Kapat'}
              </button>
            </div>
          </div>
        )}

        {/* Direct Communication (Phone Numbers & WhatsApp Unlock Only After Approval) */}
        <div className="pt-3 border-t border-white/8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <MessageSquare className="w-4 h-4 text-zinc-400" />
              <span>
                {contactsVisible
                  ? 'Doğrudan İletişim (Açık Numara & WhatsApp)'
                  : 'İletişim & Uygulama İçi Mesajlaşma'}
              </span>
            </div>
            {contactsVisible && (
              <button
                type="button"
                onClick={() => {
                  void copyTextSafely(counterpartPhone).then((ok) => {
                    if (ok) {
                      setPhoneCopied(true);
                      window.setTimeout(() => setPhoneCopied(false), 2000);
                    }
                  });
                }}
                className="text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                {phoneCopied ? 'Numara Kopyalandı' : counterpartPhone}
              </button>
            )}
          </div>

          {contactsVisible ? (
            <div className="flex flex-wrap items-center gap-2 bg-emerald-500/12 border border-emerald-500/30 rounded-2xl p-3">
              <div className="flex-1 min-w-[180px]">
                <div className="text-[11px] font-semibold text-[#008C38]">
                  Onaylandı · {counterpartLabel} Açık Telefon Numarası
                </div>
                <div className="text-sm font-extrabold font-mono text-white tabular-nums">
                  {counterpartName} · {counterpartPhone}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildTelHref(counterpartPhone)}
                  className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Ara</span>
                </a>

                <a
                  href={buildWhatsAppHref(counterpartPhone, whatsappText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp’tan Yaz</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 bg-amber-500/12 border border-amber-500/30 rounded-2xl p-3">
              <Lock className="w-4 h-4 text-[#E5C158] shrink-0 mt-0.5" />
              <div className="text-xs text-amber-200 leading-relaxed">
                <span className="font-bold">Onay Öncesi Mesajlaşma Açık (Numaralar Gizli):</span>{' '}
                Yükü almadan önce aşağıdaki sohbet kutusundan detayları netleştirebilirsiniz. Şoför onay butonuna bastığı anda her iki tarafın telefon numaraları ve WhatsApp butonları otomatik açılır.
              </div>
            </div>
          )}

          {/* Quick Status Buttons (Delivered Automatically in Receiver's Selected Language!) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-zinc-400">{t('quick_status_label')}</div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_STATUS_LIST.map((qKey) => (
                <button
                  key={qKey}
                  type="button"
                  onClick={() => handleSendQuickStatus(qKey)}
                  className="min-h-[34px] px-3 py-1 rounded-xl border border-white/10 bg-[#111114] hover:border-[#00B248] hover:text-[#00913B] text-xs font-semibold text-zinc-300 transition-colors"
                >
                  {tQuickStatus(qKey)}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#16161C] border border-white/10 rounded-2xl p-3 space-y-2.5 max-h-56 overflow-y-auto">
            {booking.messages.map((msg) => {
              const displayText = msg.quickStatusKey
                ? tQuickStatus(msg.quickStatusKey)
                : msg.text;
              return (
                <div
                  key={msg.id}
                  className={`text-xs leading-relaxed ${
                    msg.senderRole === 'system'
                      ? 'text-zinc-400 text-center italic'
                      : 'bg-[#111114] border border-white/10 rounded-xl px-3 py-2 text-white'
                  }`}
                >
                  {msg.senderRole !== 'system' && (
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="font-bold text-white">
                        {msg.senderName} ({msg.senderRole === 'customer' ? 'Müşteri' : 'Şoför'})
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">{msg.timestamp}</span>
                    </div>
                  )}
                  <div>{displayText}</div>
                  {msg.senderRole === 'system' && (
                    <span className="text-[10px] text-slate-400 ms-2 font-mono">{msg.timestamp}</span>
                  )}
                  {msg.senderRole !== 'system' && !msg.quickStatusKey && (
                    <TranslateTextButton text={msg.text} />
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleSend} className="flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={
                viewerRole === 'customer'
                  ? 'Şoföre uygulama içi mesaj yazın...'
                  : 'Müşteriye uygulama içi mesaj yazın...'
              }
              className="flex-1 min-h-[44px] px-3.5 rounded-2xl border border-white/10 bg-[#111114] text-sm text-white focus:outline-none focus:border-[#00B248]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-2xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              Gönder
            </button>
          </form>
        </div>
      </div>

      {/* Live Camera Modal (Gallery Disabled, Automatic GPS + Istanbul Timestamp Watermark) */}
      <LiveCameraModal
        isOpen={cameraModalPhase !== null}
        title={
          cameraModalPhase === 'pickup'
            ? 'Alış / Başlangıç Canlı Kamera Kanıtı'
            : cameraModalPhase === 'delivery'
            ? 'Teslimat / Bitiş Canlı Kamera Kanıtı'
            : 'Sevk İrsaliyesi / Kaşeli Evrak Canlı Çekim'
        }
        subtitle="Tarih, saat ve canlı GPS koordinatları fotoğraf üzerine otomatik işlenir."
        fallbackCoords={booking.driverLiveLocation ?? booking.origin}
        onCapture={handleLiveCameraCapture}
        onClose={() => setCameraModalPhase(null)}
      />

      {/* Fullscreen Photo / Document Preview Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-3xl w-full bg-[#111114] rounded-3xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="text-sm font-extrabold text-white truncate">
                {lightboxImage.title}
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="w-9 h-9 rounded-xl hover:bg-white/[0.06] flex items-center justify-center text-zinc-400"
                aria-label="Kapat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[70vh] max-w-full object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
