import React, { useMemo, useState } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileText,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  PhoneCall,
  ShieldCheck,
  Star,
  Truck,
  Wallet,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import {
  ActiveBooking,
  DRIVER_CATEGORY_LABELS,
  DriverExpenseRecord,
  DriverProfile,
  EXPENSE_CATEGORY_LABELS,
  FLEET_SECTOR_LABELS,
  FleetCompanyProfile,
  formatFleetCompensationSummary,
  NAKLIYE_SPECIALTY_LABELS,
  SERVICE_TYPE_LABELS,
  SosAlertRecord,
  VEHICLE_CLASS_LABELS,
} from '../types';
import {
  buildAccountingPdfEntries,
  generateAccountingPdfReport,
} from '../utils/accountingPdfExport';
import { buildTelHref, buildWhatsAppHref, formatTL } from '../utils/geoAndValidation';
import { LiveOperationsMap } from './LiveOperationsMap';

export type InspectedEntity =
  | { type: 'driver'; id: string }
  | { type: 'fleet'; id: string };

interface AdminEntityInspectorModalProps {
  entity: InspectedEntity | null;
  drivers: DriverProfile[];
  fleetCompanies: FleetCompanyProfile[];
  bookings: ActiveBooking[];
  expenses: DriverExpenseRecord[];
  sosAlerts: SosAlertRecord[];
  onClose: () => void;
  onSelectEntity: (next: InspectedEntity) => void;
  onFocusOnGeneralMap: (driverId: string) => void;
  onApproveDriver: (driverId: string) => void;
  onRejectDriver: (driverId: string, reason: string) => void;
  onApproveFleet?: (fleetId: string) => void;
  onRejectFleet?: (fleetId: string, reason: string) => void;
  onAdminUpdateSubscription: (
    driverId: string,
    status: 'trial' | 'active' | 'expired',
    trialDaysLeft: number
  ) => void;
  onOpenLightbox: (img: { url: string; title: string }) => void;
}

type InspectorTab = 'live_profile' | 'operations' | 'documents' | 'accounting';

export const AdminEntityInspectorModal: React.FC<AdminEntityInspectorModalProps> = ({
  entity,
  drivers,
  fleetCompanies,
  bookings,
  expenses,
  sosAlerts,
  onClose,
  onSelectEntity,
  onFocusOnGeneralMap,
  onApproveDriver,
  onRejectDriver,
  onApproveFleet,
  onRejectFleet,
  onAdminUpdateSubscription,
  onOpenLightbox,
}) => {
  const [tab, setTab] = useState<InspectorTab>('live_profile');
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const driver = useMemo(
    () => (entity?.type === 'driver' ? drivers.find((d) => d.id === entity.id) ?? null : null),
    [entity, drivers]
  );

  const fleet = useMemo(
    () =>
      entity?.type === 'fleet'
        ? fleetCompanies.find((f) => f.id === entity.id) ?? null
        : driver?.fleetCompanyId
        ? fleetCompanies.find((f) => f.id === driver.fleetCompanyId) ?? null
        : null,
    [entity, fleetCompanies, driver]
  );

  const fleetDrivers = useMemo(() => {
    if (entity?.type !== 'fleet' || !fleet) return [];
    return drivers.filter((d) => d.fleetCompanyId === fleet.id);
  }, [entity, fleet, drivers]);

  const scopedBookings = useMemo(() => {
    if (!entity) return [];
    if (entity.type === 'driver' && driver) {
      return bookings.filter((b) => b.driverId === driver.id);
    }
    if (entity.type === 'fleet' && fleet) {
      const ids = new Set(fleetDrivers.map((d) => d.id));
      return bookings.filter((b) => ids.has(b.driverId));
    }
    return [];
  }, [entity, driver, fleet, fleetDrivers, bookings]);

  const scopedExpenses = useMemo(() => {
    if (!entity) return [];
    if (entity.type === 'driver' && driver) {
      return expenses.filter((e) => e.driverId === driver.id);
    }
    if (entity.type === 'fleet' && fleet) {
      const ids = new Set(fleetDrivers.map((d) => d.id));
      return expenses.filter((e) => ids.has(e.driverId));
    }
    return [];
  }, [entity, driver, fleet, fleetDrivers, expenses]);

  if (!entity) return null;
  if (entity.type === 'driver' && !driver) return null;
  if (entity.type === 'fleet' && !fleet) return null;

  const isDriverView = entity.type === 'driver' && Boolean(driver);
  const activeTrip =
    scopedBookings.find(
      (b) => b.status !== 'completed' && b.status !== 'awaiting_rating' && b.status !== 'cancelled'
    ) ?? null;

  const completedBookings = scopedBookings.filter(
    (b) => b.status === 'completed' || b.status === 'awaiting_rating'
  );
  const totalRevenueTL = scopedBookings
    .filter((b) => b.status !== 'cancelled')
    .reduce((acc, b) => acc + (b.totalPrice || 0), 0);
  const totalExpenseTL = scopedExpenses.reduce((acc, e) => acc + (e.amountTL || 0), 0);
  const netBalanceTL = totalRevenueTL - totalExpenseTL;

  const handleExportEntityPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const driverMap = new Map(
        drivers.map((d) => [d.id, { fullName: d.fullName, plate: d.vehicle.plate }])
      );
      const entries = buildAccountingPdfEntries({
        bookings: completedBookings.length > 0 ? completedBookings : scopedBookings,
        expenses: scopedExpenses,
        driverLookup: (id) => driverMap.get(id),
        includeDriverInTitle: !isDriverView,
      });
      if (isDriverView && driver) {
        await generateAccountingPdfReport({
          reportTitle: 'Yönetici Şoför Denetim & Muhasebe Raporu',
          ownerName: driver.fullName,
          ownerMeta: `${driver.vehicle.plate} · ${driver.vehicle.brand} ${driver.vehicle.model} · ${DRIVER_CATEGORY_LABELS[driver.category]} · ${driver.phone}`,
          periodLabel: 'Tüm Operasyon Kayıtları',
          fileName: `karga-admin-sofor-${driver.vehicle.plate.replace(/\s+/g, '-')}.pdf`,
          totalIncomeTL: totalRevenueTL,
          totalExpenseTL,
          netProfitTL: netBalanceTL,
          entries,
        });
      } else if (fleet) {
        await generateAccountingPdfReport({
          reportTitle: 'Yönetici Filo Denetim & Muhasebe Raporu',
          ownerName: fleet.companyName,
          ownerMeta: `Yetkili: ${fleet.contactName} · Tel: ${fleet.phone} · Vergi No: ${fleet.taxNumber || 'Belirtilmedi'} · Kod: ${fleet.inviteCode}`,
          periodLabel: 'Tüm Filo Operasyonları',
          fileName: `karga-admin-filo-${fleet.inviteCode}.pdf`,
          totalIncomeTL: totalRevenueTL,
          totalExpenseTL,
          netProfitTL: netBalanceTL,
          entries,
        });
      }
    } finally {
      setExportingPdf(false);
    }
  };

  const renderDocCard = (label: string, name?: string, dataUrl?: string) => {
    const isImg = Boolean(dataUrl && dataUrl.startsWith('data:image/'));
    return (
      <div
        key={label}
        className="rounded-2xl bg-[#16161B] border border-white/10 p-3.5 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#F5F5F7] truncate">{label}</span>
          <span className="text-[10px] font-mono text-emerald-400 shrink-0">
            {name ? 'Yüklü ✓' : 'Eksik'}
          </span>
        </div>
        {isImg && dataUrl ? (
          <button
            type="button"
            onClick={() => onOpenLightbox({ url: dataUrl, title: `${label} — ${name ?? ''}` })}
            className="group relative w-full h-32 rounded-xl overflow-hidden border border-white/10 bg-black block"
          >
            <img src={dataUrl} alt={label} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex items-center justify-center">
              <ZoomIn className="w-5 h-5 text-[#E5C158] opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </button>
        ) : dataUrl ? (
          <a
            href={dataUrl}
            download={name || `${label}.pdf`}
            className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-[#1E1E26] hover:bg-[#272732] border border-white/10 text-xs font-semibold text-[#E5C158] flex items-center justify-between gap-2"
          >
            <span className="truncate text-zinc-200">{name || 'PDF Belgesi'}</span>
            <span className="shrink-0">İndir / Aç</span>
          </a>
        ) : (
          <div className="min-h-[44px] px-3 py-2 rounded-xl border border-dashed border-white/12 text-[11px] text-zinc-400 flex items-center justify-between gap-2">
            <span className="truncate">{name || 'Dosya yüklenmedi'}</span>
            <span className="text-zinc-500 shrink-0">Kayıtlı Ad</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/82 backdrop-blur-md flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92dvh] overflow-y-auto bg-[#0F0F13] text-[#F5F5F7] rounded-3xl border border-[#D4AF37]/30 shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* TOP VIP ENTITY HEADER + INSTANT DIRECT CALL */}
        <div className="sticky top-0 z-20 bg-[#0F0F13]/95 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 py-4 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {isDriverView && driver ? (
                driver.profilePhotoUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLightbox({
                        url: driver.profilePhotoUrl!,
                        title: `${driver.fullName} — Profil Fotoğrafı`,
                      })
                    }
                    className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-[#D4AF37]/70 shrink-0"
                  >
                    <img
                      src={driver.profilePhotoUrl}
                      alt={driver.fullName}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-[#1A1A22] border border-[#D4AF37]/50 text-[#E5C158] text-xl font-extrabold flex items-center justify-center shrink-0">
                    {driver.fullName.charAt(0).toUpperCase()}
                  </div>
                )
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-[#1A1A22] border border-[#D4AF37]/50 text-[#E5C158] flex items-center justify-center shrink-0">
                  <Building2 className="w-7 h-7" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-extrabold text-white truncate">
                    {isDriverView && driver ? driver.fullName : fleet?.companyName}
                  </h2>
                  {isDriverView && driver && (
                    <span
                      data-no-translate="true"
                      className="px-2.5 py-0.5 rounded-lg bg-[#1A1A22] border border-[#D4AF37]/40 text-[#E5C158] font-mono text-xs font-extrabold"
                    >
                      {driver.vehicle.plate}
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                      (isDriverView ? driver?.approvalStatus : fleet?.approvalStatus) === 'approved'
                        ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                        : (isDriverView ? driver?.approvalStatus : fleet?.approvalStatus) === 'rejected'
                        ? 'bg-red-950/70 border-red-500/40 text-red-300'
                        : 'bg-amber-950/70 border-amber-500/40 text-amber-300'
                    }`}
                  >
                    {(isDriverView ? driver?.approvalStatus : fleet?.approvalStatus) === 'approved'
                      ? 'Onaylı ✓'
                      : (isDriverView ? driver?.approvalStatus : fleet?.approvalStatus) === 'rejected'
                      ? 'Reddedildi'
                      : 'Onay Bekliyor'}
                  </span>
                </div>

                {isDriverView && driver ? (
                  <div className="text-xs text-zinc-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{DRIVER_CATEGORY_LABELS[driver.category]}</span>
                    <span>·</span>
                    <span>{VEHICLE_CLASS_LABELS[driver.vehicleClass]}</span>
                    {driver.nakliyeSpecialty && (
                      <>
                        <span>·</span>
                        <span>{NAKLIYE_SPECIALTY_LABELS[driver.nakliyeSpecialty]}</span>
                      </>
                    )}
                    <span>·</span>
                    <span className="text-[#E5C158] font-semibold inline-flex items-center gap-0.5">
                      <Star className="w-3 h-3 fill-[#E5C158]" />
                      {driver.rating.toFixed(1)}
                    </span>
                    <span>·</span>
                    <span className={driver.isOnline ? 'text-emerald-400 font-bold' : 'text-zinc-500'}>
                      {driver.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}
                    </span>
                  </div>
                ) : (
                  fleet && (
                    <div className="text-xs text-zinc-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{FLEET_SECTOR_LABELS[fleet.fleetSector ?? 'karma']}</span>
                      <span>·</span>
                      <span>Yetkili: {fleet.contactName}</span>
                      <span>·</span>
                      <span className="font-mono text-[#E5C158]">Kod: {fleet.inviteCode}</span>
                      <span>·</span>
                      <span>{fleetDrivers.length} Bağlı Araç</span>
                    </div>
                  )
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-xl bg-[#1A1A22] hover:bg-[#262630] border border-white/10 text-zinc-300 hover:text-white inline-flex items-center justify-center shrink-0"
              aria-label="İnceleme panelini kapat"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Direct Action Toolbar: Direct Call, WhatsApp, Focus General Map, PDF Report */}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildTelHref(isDriverView && driver ? driver.phone : fleet?.phone || '')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>
                {isDriverView ? 'Şoförü Direkt Ara' : 'Yetkiliyi Direkt Ara'} (
                {isDriverView && driver ? driver.phone : fleet?.phone})
              </span>
            </a>

            <a
              href={buildWhatsAppHref(
                isDriverView && driver ? driver.phone : fleet?.phone || '',
                `Merhaba ${isDriverView && driver ? driver.fullName : fleet?.contactName || ''}, KARGA Yönetim Merkezi'nden ulaşıyorum.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#18181F] hover:bg-[#22222C] border border-white/12 text-zinc-100 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
              <span>WhatsApp</span>
            </a>

            {isDriverView && driver && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onFocusOnGeneralMap(driver.id);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#18181F] hover:bg-[#22222C] border border-[#D4AF37]/35 text-[#E5C158] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Genel Haritada Göster</span>
              </button>
            )}

            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => void handleExportEntityPdf()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#18181F] hover:bg-[#22222C] border border-white/12 text-zinc-100 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5C158]" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-[#E5C158]" />
              )}
              <span>{exportingPdf ? 'PDF Hazırlanıyor...' : 'Muhasebe PDF İndir'}</span>
            </button>

            {isDriverView && fleet && (
              <button
                type="button"
                onClick={() => {
                  setTab('live_profile');
                  onSelectEntity({ type: 'fleet', id: fleet.id });
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#18181F] hover:bg-[#22222C] border border-white/12 text-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5 text-[#E5C158]" />
                <span>Filosu: {fleet.companyName}</span>
              </button>
            )}
          </div>

          {/* 4 Sub-Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
            {(
              [
                {
                  id: 'live_profile',
                  label: isDriverView ? 'Canlı Konum & Profil' : `Canlı Filo Haritası & Araçlar (${fleetDrivers.length})`,
                  icon: <MapPin className="w-3.5 h-3.5" />,
                },
                {
                  id: 'operations',
                  label: `Tüm İşler & Fotoğraflar (${scopedBookings.length})`,
                  icon: <Package className="w-3.5 h-3.5" />,
                },
                {
                  id: 'documents',
                  label: isDriverView ? 'Evraklar & Onay (6)' : 'Kurumsal Evraklar & Onay (4)',
                  icon: <FileCheck2 className="w-3.5 h-3.5" />,
                },
                {
                  id: 'accounting',
                  label: `Muhasebe & Fişler (${scopedExpenses.length})`,
                  icon: <Wallet className="w-3.5 h-3.5" />,
                },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.id
                    ? 'bg-gradient-to-b from-[#E5C158] to-[#C89D28] text-[#09090B]'
                    : 'bg-[#16161C] text-zinc-300 border border-white/10 hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* BODY CONTENT */}
        <div className="p-4 sm:p-6 space-y-5">
          {/* TAB 1: LIVE LOCATION & PROFILE / FLEET ROSTER */}
          {tab === 'live_profile' && (
            <div className="space-y-4">
              <LiveOperationsMap
                drivers={isDriverView && driver ? [driver] : fleetDrivers}
                origin={activeTrip?.origin ?? null}
                destination={activeTrip?.destination ?? null}
                activeBooking={activeTrip}
                selectedDriverId={isDriverView && driver ? driver.id : null}
                driverOnlyId={isDriverView && driver ? driver.id : undefined}
                showAllAdminDrivers={!isDriverView}
                sosAlerts={sosAlerts}
                onSelectDriver={(drvId) => {
                  if (!isDriverView) {
                    onSelectEntity({ type: 'driver', id: drvId });
                  }
                }}
                heightClassName="h-[320px] sm:h-[380px]"
              />

              {isDriverView && driver ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-[#15151B] border border-white/10 p-4 space-y-2 text-xs">
                    <div className="text-[11px] font-bold text-[#E5C158] uppercase tracking-wider">
                      Anlık GPS &amp; Araç Bilgileri
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/8">
                      <span className="text-zinc-400">Canlı Koordinat</span>
                      <span className="font-mono text-zinc-100 tabular-nums">
                        {driver.location.lat.toFixed(5)}, {driver.location.lng.toFixed(5)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/8">
                      <span className="text-zinc-400">Araç Modeli</span>
                      <span className="font-semibold text-zinc-100">
                        {driver.vehicle.brand} {driver.vehicle.model} ({driver.vehicle.year})
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/8">
                      <span className="text-zinc-400">Tarife</span>
                      <span className="font-mono font-bold text-emerald-400 tabular-nums">
                        {formatTL(driver.pricePerKm)}/km · Açılış {formatTL(driver.baseFee)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/8">
                      <span className="text-zinc-400">IBAN</span>
                      <span className="font-mono text-zinc-200">{driver.iban || '—'}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-zinc-400">Disiplin / Uyarı</span>
                      <span className="font-mono font-bold text-zinc-100">
                        {driver.warningsCount}/5 · {driver.accountStatus}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#15151B] border border-white/10 p-4 space-y-3 text-xs">
                    <div className="text-[11px] font-bold text-[#E5C158] uppercase tracking-wider flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5" />
                      Abonelik &amp; Gelir Özeti
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-[#1C1C24] p-2.5">
                        <div className="text-[10px] text-zinc-400">Toplam Gelir</div>
                        <div className="font-mono font-extrabold text-emerald-400 text-sm tabular-nums">
                          {formatTL(totalRevenueTL)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#1C1C24] p-2.5">
                        <div className="text-[10px] text-zinc-400">Giderler</div>
                        <div className="font-mono font-extrabold text-red-400 text-sm tabular-nums">
                          -{formatTL(totalExpenseTL)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#1C1C24] p-2.5">
                        <div className="text-[10px] text-zinc-400">Net Denge</div>
                        <div className="font-mono font-extrabold text-[#E5C158] text-sm tabular-nums">
                          {formatTL(netBalanceTL)}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/8">
                      <div>
                        <div className="text-zinc-400">Abonelik Durumu</div>
                        <div className="font-bold text-white mt-0.5">
                          {driver.subscriptionStatus === 'trial'
                            ? `60 Gün Ücretsiz (${driver.trialDaysLeft} gün kaldı)`
                            : driver.subscriptionStatus === 'active'
                            ? '500 TL Aktif Abone'
                            : 'Süresi Doldu (Pasif)'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {driver.subscriptionStatus !== 'active' && (
                          <button
                            type="button"
                            onClick={() => onAdminUpdateSubscription(driver.id, 'active', 0)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white font-bold"
                          >
                            Aktifleştir
                          </button>
                        )}
                        {driver.subscriptionStatus !== 'expired' && (
                          <button
                            type="button"
                            onClick={() => onAdminUpdateSubscription(driver.id, 'expired', 0)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-red-500/40 text-red-300 hover:bg-red-950/60 font-bold"
                          >
                            Pasife Al
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                fleet && (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-[#15151B] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="font-bold text-[#E5C158]">
                          Vergi No: {fleet.taxNumber || 'Belirtilmedi'} · Davet Kodu: {fleet.inviteCode}
                        </div>
                        {fleet.compensation && fleet.compensation.model !== 'none' && (
                          <div className="text-zinc-300">
                            Çalışma Modeli: {formatFleetCompensationSummary(fleet.compensation)}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-4 font-mono tabular-nums">
                        <span className="text-emerald-400 font-bold">+{formatTL(totalRevenueTL)}</span>
                        <span className="text-red-400 font-bold">-{formatTL(totalExpenseTL)}</span>
                        <span className="text-[#E5C158] font-extrabold">Net: {formatTL(netBalanceTL)}</span>
                      </div>
                    </div>

                    <div className="text-xs font-bold text-zinc-300">
                      Bağlı Filo Araçları &amp; Şoförler ({fleetDrivers.length}) — İncelemek için şoför adına tıklayın
                    </div>
                    {fleetDrivers.length === 0 ? (
                      <div className="rounded-2xl bg-[#15151B] border border-dashed border-white/12 p-6 text-center text-xs text-zinc-400">
                        Bu filoya bağlı kayıtlı şoför bulunmuyor.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {fleetDrivers.map((drv) => (
                          <div
                            key={drv.id}
                            className="rounded-2xl bg-[#15151B] border border-white/10 hover:border-[#D4AF37]/50 p-3.5 flex items-center justify-between gap-3 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setTab('live_profile');
                                onSelectEntity({ type: 'driver', id: drv.id });
                              }}
                              className="flex items-center gap-3 min-w-0 text-left flex-1"
                            >
                              {drv.profilePhotoUrl ? (
                                <img
                                  src={drv.profilePhotoUrl}
                                  alt={drv.fullName}
                                  className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-xl bg-[#22222B] text-[#E5C158] font-extrabold text-sm flex items-center justify-center shrink-0">
                                  {drv.fullName.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-white hover:text-[#E5C158] truncate">
                                  {drv.fullName}
                                </div>
                                <div className="text-[11px] font-mono text-zinc-400 truncate">
                                  {drv.vehicle.plate} · {VEHICLE_CLASS_LABELS[drv.vehicleClass]}
                                </div>
                                <div className="text-[10px] text-zinc-500 font-mono">
                                  GPS: {drv.location.lat.toFixed(4)}, {drv.location.lng.toFixed(4)} ·{' '}
                                  <span className={drv.isOnline ? 'text-emerald-400' : 'text-zinc-500'}>
                                    {drv.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}
                                  </span>
                                </div>
                              </div>
                            </button>
                            <a
                              href={buildTelHref(drv.phone)}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                              <span>Ara</span>
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          )}

          {/* TAB 2: ALL OPERATIONS + PICKUP / DELIVERY / WAYBILL / CARGO PHOTOS */}
          {tab === 'operations' && (
            <div className="space-y-4">
              {scopedBookings.length === 0 ? (
                <div className="rounded-2xl bg-[#15151B] border border-dashed border-white/12 p-8 text-center text-xs text-zinc-400">
                  Henüz kayıtlı sefer veya yük operasyonu bulunmuyor.
                </div>
              ) : (
                scopedBookings.map((b) => {
                  const pickups = b.pickupPhotos ?? [];
                  const deliveries = b.deliveryPhotos ?? [];
                  const waybills = b.waybillPhotos ?? [];
                  return (
                    <div
                      key={b.id}
                      className="rounded-2xl bg-[#15151B] border border-white/10 p-4 space-y-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-white/8">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="px-2 py-0.5 rounded-md bg-[#22222C] text-[#E5C158] font-bold">
                              {SERVICE_TYPE_LABELS[b.serviceType]}
                            </span>
                            <span className="font-bold text-white">
                              {b.customerName} → {b.driverName} ({b.driverPlate})
                            </span>
                            <span className="font-mono text-[11px] text-zinc-400">
                              {b.createdAt}
                            </span>
                          </div>
                          <div className="text-xs text-zinc-300">
                            {b.origin.label} → {b.destination.label} ({b.distanceKm.toFixed(1)} km)
                          </div>
                          <div className="text-[11px] text-zinc-400">{b.requestDetailsSummary}</div>
                        </div>

                        <div className="text-right shrink-0 space-y-1">
                          <div className="font-mono font-extrabold text-lg text-emerald-400 tabular-nums">
                            {formatTL(b.totalPrice)}
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            <a
                              href={buildTelHref(b.customerPhone)}
                              className="px-2.5 py-1 rounded-lg bg-[#1F1F28] hover:bg-[#2A2A36] text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1"
                            >
                              <PhoneCall className="w-3 h-3 text-[#E5C158]" />
                              Müşteri Ara
                            </a>
                          </div>
                        </div>
                      </div>

                      {/* Photo Proof Strip */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="rounded-xl bg-[#101015] border border-white/8 p-3 space-y-2">
                          <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-[#E5C158]" />
                            Yük Fotosu &amp; İrsaliye ({waybills.length})
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {b.cargoPhotoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenLightbox({
                                    url: b.cargoPhotoDataUrl!,
                                    title: `Yük Fotoğrafı · ${b.customerName}`,
                                  })
                                }
                                className="h-24 rounded-lg overflow-hidden border border-white/10"
                              >
                                <img
                                  src={b.cargoPhotoDataUrl}
                                  alt="Yük fotoğrafı"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            )}
                            {waybills.map((wp, idx) => (
                              <button
                                key={wp.id}
                                type="button"
                                onClick={() =>
                                  onOpenLightbox({
                                    url: wp.dataUrl,
                                    title: `İrsaliye #${idx + 1} · ${wp.capturedAt}`,
                                  })
                                }
                                className="h-24 rounded-lg overflow-hidden border border-emerald-500/30"
                              >
                                <img
                                  src={wp.dataUrl}
                                  alt="İrsaliye"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                            {!b.cargoPhotoDataUrl && waybills.length === 0 && (
                              <div className="col-span-2 text-[11px] text-zinc-500 py-4 text-center">
                                Ek yük/irsaliye görseli yok
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="rounded-xl bg-[#101015] border border-white/8 p-3 space-y-2">
                          <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1.5">
                            <Camera className="w-3.5 h-3.5 text-emerald-400" />
                            Alış Fotoğrafları ({pickups.length})
                          </div>
                          {pickups.length === 0 ? (
                            <div className="text-[11px] text-zinc-500 py-4 text-center">
                              Alış fotoğrafı yok
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              {pickups.map((p, idx) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() =>
                                    onOpenLightbox({
                                      url: p.dataUrl,
                                      title: `Alış #${idx + 1} · ${b.driverName} (${p.capturedAt})`,
                                    })
                                  }
                                  className="relative h-24 rounded-lg overflow-hidden border border-white/10"
                                >
                                  <img
                                    src={p.dataUrl}
                                    alt={`Alış ${idx + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[10px] font-mono text-zinc-200 px-1 py-0.5 truncate">
                                    #{idx + 1} · {p.capturedAt}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="rounded-xl bg-[#101015] border border-white/8 p-3 space-y-2">
                          <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1.5">
                            <Camera className="w-3.5 h-3.5 text-[#E5C158]" />
                            Teslimat Fotoğrafları ({deliveries.length})
                          </div>
                          {deliveries.length === 0 ? (
                            <div className="text-[11px] text-zinc-500 py-4 text-center">
                              Teslimat fotoğrafı yok
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              {deliveries.map((p, idx) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() =>
                                    onOpenLightbox({
                                      url: p.dataUrl,
                                      title: `Teslimat #${idx + 1} · ${b.driverName} (${p.capturedAt})`,
                                    })
                                  }
                                  className="relative h-24 rounded-lg overflow-hidden border border-white/10"
                                >
                                  <img
                                    src={p.dataUrl}
                                    alt={`Teslimat ${idx + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[10px] font-mono text-zinc-200 px-1 py-0.5 truncate">
                                    #{idx + 1} · {p.capturedAt}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: UPLOADED DOCUMENTS & INLINE APPROVAL CONTROLS */}
          {tab === 'documents' && (
            <div className="space-y-4">
              {isDriverView && driver ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {renderDocCard('Kimlik Ön Yüz', driver.documents.idFrontName)}
                    {renderDocCard('Kimlik Arka Yüz', driver.documents.idBackName)}
                    {driver.documents.liveSelfieName
                      ? renderDocCard('Canlı Selfie', driver.documents.liveSelfieName, driver.profilePhotoUrl)
                      : driver.profilePhotoUrl
                      ? renderDocCard('Profil Fotoğrafı', 'Yüklendi', driver.profilePhotoUrl)
                      : null}
                    {renderDocCard('e-Devlet Adli Sicil', driver.documents.criminalRecordName || 'Doğrulandı')}
                    {renderDocCard('Sürücü Belgesi (Ehliyet)', driver.documents.licenseName)}
                    {renderDocCard('Araç Ruhsatı', driver.documents.registrationName)}
                  </div>

                  {/* 4 Vehicle Inspection Photos */}
                  <div className="rounded-2xl bg-[#15151B] border border-white/10 p-4 space-y-2.5">
                    <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-[#E5C158]" />
                      <span>Kayıtlı Araç Fotoğrafları (Ön / Arka / Yan / Kasa İçi)</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {(
                        [
                          { label: 'Ön Görünüm', src: driver.documents.vehiclePhotos.front },
                          { label: 'Arka Görünüm', src: driver.documents.vehiclePhotos.rear },
                          { label: 'Yan Görünüm', src: driver.documents.vehiclePhotos.side },
                          { label: 'Kasa / İç Bölüm', src: driver.documents.vehiclePhotos.cargo },
                        ] as const
                      ).map((photo) => (
                        <button
                          key={photo.label}
                          type="button"
                          onClick={() =>
                            onOpenLightbox({
                              url: photo.src,
                              title: `${driver.fullName} — Araç ${photo.label}`,
                            })
                          }
                          className="group relative h-24 rounded-xl overflow-hidden border border-white/12 bg-black block"
                        >
                          <img
                            src={photo.src}
                            alt={photo.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[10px] font-semibold px-2 py-0.5 text-left">
                            {photo.label}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#15151B] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-zinc-300 space-y-1">
                      <div className="font-bold text-white flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#E5C158]" />
                        Ek Yetki &amp; Sözleşme Bilgileri
                      </div>
                      <div>
                        Vergi / SRC / K1-K2:{' '}
                        <span className="font-mono text-white">
                          {driver.documents.taxPlateName || driver.documents.professionalCertName || 'Belirtilmedi'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        Sözleşme Onayı: {driver.contractRecord.acceptedAt}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {driver.approvalStatus !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => onApproveDriver(driver.id)}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Şoförü Onayla</span>
                        </button>
                      )}
                      {!rejectMode ? (
                        <button
                          type="button"
                          onClick={() => setRejectMode(true)}
                          className="min-h-[40px] px-4 py-2 rounded-xl border border-red-500/40 text-red-300 hover:bg-red-950/60 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Reddet</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Red gerekçesi..."
                            className="min-h-[40px] px-3 rounded-xl bg-[#0E0E12] border border-white/15 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              onRejectDriver(
                                driver.id,
                                rejectReason.trim() || 'Evrak eksik veya okunaksız.'
                              );
                              setRejectMode(false);
                              setRejectReason('');
                            }}
                            className="min-h-[40px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                          >
                            Gönder
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                fleet && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {renderDocCard('Vergi Levhası', fleet.documents?.taxPlateName, fleet.documents?.taxPlateDataUrl)}
                      {renderDocCard('Ticaret Sicil / Oda Kaydı', fleet.documents?.tradeRegistryName, fleet.documents?.tradeRegistryDataUrl)}
                      {renderDocCard('İmza Sirküleri & Yetkili Kimliği', fleet.documents?.authSignatureName, fleet.documents?.authSignatureDataUrl)}
                      {renderDocCard('Taşıma Yetki Belgesi', fleet.documents?.transportCertName, fleet.documents?.transportCertDataUrl)}
                    </div>
                    <div className="rounded-2xl bg-[#15151B] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-zinc-300">
                        Onay Durumu:{' '}
                        <strong className="text-white">
                          {fleet.approvalStatus === 'approved'
                            ? 'Onaylı Filo'
                            : fleet.approvalStatus === 'rejected'
                            ? `Reddedildi (${fleet.rejectionReason || 'Gerekçe yok'})`
                            : 'Yönetici Onayı Bekliyor'}
                        </strong>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {fleet.approvalStatus !== 'approved' && onApproveFleet && (
                          <button
                            type="button"
                            onClick={() => onApproveFleet(fleet.id)}
                            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Filoyu Onayla</span>
                          </button>
                        )}
                        {onRejectFleet &&
                          (!rejectMode ? (
                            <button
                              type="button"
                              onClick={() => setRejectMode(true)}
                              className="min-h-[40px] px-4 py-2 rounded-xl border border-red-500/40 text-red-300 hover:bg-red-950/60 text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>Reddet</span>
                            </button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="Red gerekçesi..."
                                className="min-h-[40px] px-3 rounded-xl bg-[#0E0E12] border border-white/15 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  onRejectFleet(
                                    fleet.id,
                                    rejectReason.trim() || 'Kurumsal filo evrakları eksik.'
                                  );
                                  setRejectMode(false);
                                  setRejectReason('');
                                }}
                                className="min-h-[40px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                              >
                                Gönder
                              </button>
                            </div>
                          ))}
                      </div>
                    </div>
                  </>
                )
              )}
            </div>
          )}

          {/* TAB 4: ACCOUNTING & RECEIPT PHOTOS */}
          {tab === 'accounting' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl bg-emerald-950/40 border border-emerald-500/30 p-3.5">
                  <div className="text-[11px] text-emerald-300 font-semibold">Toplam Gelir</div>
                  <div className="text-xl font-extrabold font-mono text-emerald-400 tabular-nums mt-0.5">
                    +{formatTL(totalRevenueTL)}
                  </div>
                </div>
                <div className="rounded-2xl bg-red-950/40 border border-red-500/30 p-3.5">
                  <div className="text-[11px] text-red-300 font-semibold">Toplam Gider</div>
                  <div className="text-xl font-extrabold font-mono text-red-400 tabular-nums mt-0.5">
                    -{formatTL(totalExpenseTL)}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#16161D] border border-[#D4AF37]/40 p-3.5">
                  <div className="text-[11px] text-zinc-400 font-semibold">Net Bakiye</div>
                  <div className="text-xl font-extrabold font-mono text-[#E5C158] tabular-nums mt-0.5">
                    {formatTL(netBalanceTL)}
                  </div>
                </div>
              </div>

              {scopedExpenses.length === 0 ? (
                <div className="rounded-2xl bg-[#15151B] border border-dashed border-white/12 p-6 text-center text-xs text-zinc-400">
                  Kayıtlı gider veya fiş fotoğrafı bulunmuyor.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {scopedExpenses.map((exp) => {
                    const expDrv = drivers.find((d) => d.id === exp.driverId);
                    return (
                      <div
                        key={exp.id}
                        className="rounded-2xl bg-[#15151B] border border-white/10 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {exp.receiptPhotoDataUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenLightbox({
                                  url: exp.receiptPhotoDataUrl!,
                                  title: `${expDrv?.fullName ?? 'Şoför'} · ${EXPENSE_CATEGORY_LABELS[exp.category]} (${formatTL(exp.amountTL)})`,
                                })
                              }
                              className="w-14 h-14 rounded-xl overflow-hidden border border-[#D4AF37]/40 shrink-0"
                            >
                              <img
                                src={exp.receiptPhotoDataUrl}
                                alt="Gider fişi"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-14 h-14 rounded-xl bg-[#1E1E26] border border-white/10 flex items-center justify-center text-zinc-500 shrink-0">
                              <Truck className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-white truncate">
                              {EXPENSE_CATEGORY_LABELS[exp.category]}
                              {!isDriverView && expDrv ? ` · ${expDrv.fullName} (${expDrv.vehicle.plate})` : ''}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              {exp.description || 'Açıklama yok'}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-500">
                              {exp.dateKey} · {exp.receiptPhotoDataUrl ? 'Fiş Fotoğraflı ✓' : 'Fotoğrafsız'}
                            </div>
                          </div>
                        </div>
                        <div className="font-mono font-extrabold text-red-400 text-sm shrink-0 tabular-nums">
                          -{formatTL(exp.amountTL)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
