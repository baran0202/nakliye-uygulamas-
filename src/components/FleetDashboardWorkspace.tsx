import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  Check,
  Copy,
  Download,
  EyeOff,
  FileCheck2,
  FileText,
  Globe,
  Link2,
  Loader2,
  LogOut,
  MapPin,
  Percent,
  PhoneCall,
  Search,
  Send,
  Share2,
  Sliders,
  Star,
  Truck,
  UserMinus,
  Wallet,
  X,
} from 'lucide-react';
import { PRESET_ROUTES } from '../constants/platformConstants';
import { LanguageSwitcher, useLanguage } from '../i18n/LanguageContext';
import {
  ActiveBooking,
  DRIVER_CATEGORY_LABELS,
  DriverExpenseRecord,
  DriverProfile,
  EXPENSE_CATEGORY_LABELS,
  FLEET_COMP_MODEL_LABELS,
  FLEET_RENTAL_PERIOD_LABELS,
  FLEET_SECTOR_DESCRIPTIONS,
  FLEET_SECTOR_LABELS,
  FleetCompanyProfile,
  FleetCompModel,
  FleetCompensationTerms,
  FleetRentalPeriod,
  FleetSector,
  formatFleetCompensationSummary,
  LatLngPoint,
  NAKLIYE_SPECIALTY_LABELS,
  SERVICE_TYPE_LABELS,
  SosAlertRecord,
  VEHICLE_CLASS_LABELS,
  VehicleClass,
} from '../types';
import {
  buildAccountingPdfEntries,
  generateAccountingPdfReport,
} from '../utils/accountingPdfExport';
import { parseWhatsAppLocationLink } from '../utils/cameraWatermark';
import {
  buildTelHref,
  compressImageToDataUrl,
  copyTextSafely,
  formatTL,
  haversineKm,
} from '../utils/geoAndValidation';
import { LiveOperationsMap } from './LiveOperationsMap';
import { BottomTabId, MobileBottomNav } from './MobileBottomNav';
import { PlaceSearchInput } from './PlaceSearchInput';
import { VehicleKapakVisualizer } from './VehicleKapakVisualizer';

interface FleetDashboardWorkspaceProps {
  fleet: FleetCompanyProfile;
  drivers: DriverProfile[];
  bookings: ActiveBooking[];
  expenses: DriverExpenseRecord[];
  sosAlerts: SosAlertRecord[];
  onRemoveDriver: (driverId: string) => Promise<void> | void;
  onUpdateDriverCapacity: (
    driverId: string,
    payload: { occupiedSlots: boolean[]; routeNote?: string }
  ) => Promise<void> | void;
  onDispatchExternalJob: (payload: {
    driverId: string;
    customerName: string;
    customerPhone: string;
    origin: LatLngPoint;
    destination: LatLngPoint;
    distanceKm: number;
    durationMin: number;
    routePath: { lat: number; lng: number }[];
    cargoDescription: string;
    cargoWeightLabel?: string;
    totalPrice: number;
    requestedKapakCount?: number;
    cargoPhotoDataUrl?: string;
    hidePriceFromDriver?: boolean;
    driverInstructionNote?: string;
    requireWaybill?: boolean;
    whatsappLocationUrl?: string;
  }) => Promise<void> | void;
  onUpdateFleetSettings: (payload: {
    fleetSector: FleetSector;
    compensation: FleetCompensationTerms;
    applyToAllDrivers?: boolean;
  }) => Promise<void> | void;
  onUpdateDriverTerms: (
    driverId: string,
    compensation: FleetCompensationTerms | null
  ) => Promise<void> | void;
  onUpdateFleetDocuments?: (documents: {
    taxPlateName: string;
    tradeRegistryName: string;
    authSignatureName: string;
    transportCertName: string;
    taxPlateDataUrl?: string;
    tradeRegistryDataUrl?: string;
    authSignatureDataUrl?: string;
    transportCertDataUrl?: string;
  }) => Promise<void> | void;
  onLogout: () => void;
}

export const FleetDashboardWorkspace: React.FC<FleetDashboardWorkspaceProps> = ({
  fleet,
  drivers,
  bookings,
  expenses,
  sosAlerts,
  onRemoveDriver,
  onUpdateDriverCapacity,
  onDispatchExternalJob,
  onUpdateFleetSettings,
  onUpdateDriverTerms,
  onUpdateFleetDocuments,
  onLogout,
}) => {
  const { t } = useLanguage();
  const isFleetApproved = fleet.approvalStatus === 'approved';
  const [reuploadDocs, setReuploadDocs] = useState({
    taxPlateName: fleet.documents?.taxPlateName ?? '',
    tradeRegistryName: fleet.documents?.tradeRegistryName ?? '',
    authSignatureName: fleet.documents?.authSignatureName ?? '',
    transportCertName: fleet.documents?.transportCertName ?? '',
    taxPlateDataUrl: fleet.documents?.taxPlateDataUrl,
    tradeRegistryDataUrl: fleet.documents?.tradeRegistryDataUrl,
    authSignatureDataUrl: fleet.documents?.authSignatureDataUrl,
    transportCertDataUrl: fleet.documents?.transportCertDataUrl,
  });
  const [savingDocs, setSavingDocs] = useState(false);

  const handleFleetReuploadFile = (
    field: 'taxPlate' | 'tradeRegistry' | 'authSignature' | 'transportCert',
    file: File
  ) => {
    const nameKey = `${field}Name` as const;
    const urlKey = `${field}DataUrl` as const;
    setReuploadDocs((prev) => ({ ...prev, [nameKey]: file.name }));
    if (file.type.startsWith('image/')) {
      void compressImageToDataUrl(file, 1024, 0.78).then((url) => {
        if (url) setReuploadDocs((prev) => ({ ...prev, [urlKey]: url }));
      });
    } else if (file.type === 'application/pdf' && file.size <= 1_400_000) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setReuploadDocs((prev) => ({ ...prev, [urlKey]: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmitReuploadDocs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateFleetDocuments) return;
    setSavingDocs(true);
    try {
      await onUpdateFleetDocuments(reuploadDocs);
    } finally {
      setSavingDocs(false);
    }
  };
  const [bottomTab, setBottomTab] = useState<BottomTabId>('home');
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInviteMsg, setCopiedInviteMsg] = useState(false);
  const [activeTab, setActiveTab] = useState<'dispatch' | 'operations' | 'accounting'>('dispatch');
  const [exportingFleetPdf, setExportingFleetPdf] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  // Driver filter state
  const [driverSearch, setDriverSearch] = useState('');
  const [driverStatusFilter, setDriverStatusFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [driverClassFilter, setDriverClassFilter] = useState<'all' | VehicleClass>('all');

  // Inline Per-Driver Terms Editor state
  const [editingTermsDriverId, setEditingTermsDriverId] = useState<string | null>(null);
  const [drvTermModel, setDrvTermModel] = useState<FleetCompModel>('percentage');
  const [drvTermSharePct, setDrvTermSharePct] = useState('70');
  const [drvTermRentalTL, setDrvTermRentalTL] = useState('1500');
  const [drvTermRentalPeriod, setDrvTermRentalPeriod] = useState<FleetRentalPeriod>('gunluk');
  const [drvTermNote, setDrvTermNote] = useState('');
  const [savingDriverTerms, setSavingDriverTerms] = useState(false);

  // Fleet Settings Form State
  const [settingsSector, setSettingsSector] = useState<FleetSector>(fleet.fleetSector ?? 'karma');
  const [settingsModel, setSettingsModel] = useState<FleetCompModel>(
    fleet.compensation?.model ?? 'none'
  );
  const [settingsSharePct, setSettingsSharePct] = useState(
    String(fleet.compensation?.driverSharePercent ?? 70)
  );
  const [settingsRentalTL, setSettingsRentalTL] = useState(
    String(fleet.compensation?.rentalFeeTL ?? 1500)
  );
  const [settingsRentalPeriod, setSettingsRentalPeriod] = useState<FleetRentalPeriod>(
    fleet.compensation?.rentalPeriod ?? 'gunluk'
  );
  const [settingsNote, setSettingsNote] = useState(fleet.compensation?.note ?? '');
  const [applyToAllDrivers, setApplyToAllDrivers] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setSettingsSector(fleet.fleetSector ?? 'karma');
    setSettingsModel(fleet.compensation?.model ?? 'none');
    setSettingsSharePct(String(fleet.compensation?.driverSharePercent ?? 70));
    setSettingsRentalTL(String(fleet.compensation?.rentalFeeTL ?? 1500));
    setSettingsRentalPeriod(fleet.compensation?.rentalPeriod ?? 'gunluk');
    setSettingsNote(fleet.compensation?.note ?? '');
  }, [fleet.id, fleet.fleetSector, fleet.compensation]);

  // External Dispatch Form State
  const [dispatchDriverId, setDispatchDriverId] = useState<string>('');
  const [extCustomerName, setExtCustomerName] = useState('');
  const [extCustomerPhone, setExtCustomerPhone] = useState('');
  const [extOrigin, setExtOrigin] = useState<LatLngPoint>(PRESET_ROUTES[0].origin);
  const [extDestination, setExtDestination] = useState<LatLngPoint>(PRESET_ROUTES[0].destination);
  const [extWhatsappLink, setExtWhatsappLink] = useState('');
  const [extWhatsappTarget, setExtWhatsappTarget] = useState<'origin' | 'destination'>('destination');
  const [extWhatsappStatus, setExtWhatsappStatus] = useState<string | null>(null);
  const [extCargoDesc, setExtCargoDesc] = useState('');
  const [extCargoWeight, setExtCargoWeight] = useState('');
  const [extPriceTL, setExtPriceTL] = useState('2500');
  const [extHidePrice, setExtHidePrice] = useState(false);
  const [extDriverNote, setExtDriverNote] = useState('');
  const [extRequireWaybill, setExtRequireWaybill] = useState(true);
  const [extKapakCount, setExtKapakCount] = useState<string>('');
  const [extCargoPhoto, setExtCargoPhoto] = useState<string | null>(null);
  const [extCargoPhotoName, setExtCargoPhotoName] = useState<string | null>(null);
  const [dispatchSubmitting, setDispatchSubmitting] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [dispatchSuccess, setDispatchSuccess] = useState<string | null>(null);

  const onlineDrivers = useMemo(
    () => drivers.filter((d) => d.isOnline && d.approvalStatus === 'approved' && !d.fakeGpsDetected),
    [drivers]
  );

  const completedBookings = useMemo(
    () => bookings.filter((b) => b.status === 'completed' || b.status === 'awaiting_rating'),
    [bookings]
  );
  const activeTrips = useMemo(
    () =>
      bookings.filter(
        (b) => b.status !== 'completed' && b.status !== 'awaiting_rating' && b.status !== 'cancelled'
      ),
    [bookings]
  );

  const totalRevenueTL = useMemo(
    () => completedBookings.reduce((sum, b) => sum + (b.totalPrice || 0), 0),
    [completedBookings]
  );
  const totalExpensesTL = useMemo(
    () => expenses.reduce((sum, e) => sum + (e.amountTL || 0), 0),
    [expenses]
  );
  const netProfitTL = totalRevenueTL - totalExpensesTL;
  const openSos = useMemo(() => sosAlerts.filter((a) => a.status === 'open'), [sosAlerts]);

  const estimatedDispatchDistanceKm = useMemo(() => {
    const raw = haversineKm(extOrigin, extDestination);
    return Number(Math.max(1, raw * 1.28).toFixed(1));
  }, [extOrigin, extDestination]);

  const estimatedDispatchDurationMin = useMemo(
    () => Math.max(8, Math.round((estimatedDispatchDistanceKm / 48) * 60)),
    [estimatedDispatchDistanceKm]
  );

  const handleCopyInviteCode = () => {
    void copyTextSafely(fleet.inviteCode).then((ok) => {
      if (ok) {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2200);
      }
    });
  };

  const handleCopyInviteMessage = () => {
    const sectorLabel = FLEET_SECTOR_LABELS[fleet.fleetSector ?? 'karma'];
    const compLine =
      fleet.compensation && fleet.compensation.model !== 'none'
        ? `\nÇalışma Şartı: ${formatFleetCompensationSummary(fleet.compensation)}${
            fleet.compensation.note ? ` (${fleet.compensation.note})` : ''
          }`
        : '';
    const msg = `${fleet.companyName} (${sectorLabel}) sizi şoför ağına davet ediyor!${compLine}\n\nKARGA uygulamasında kayıt olurken veya Şoför Paneli > Filo Şirketi Bağlantısı bölümüne davet kodumuzu girerek hemen katılabilirsiniz:\nDavet Kodu: ${fleet.inviteCode}`;
    void copyTextSafely(msg).then((ok) => {
      if (ok) {
        setCopiedInviteMsg(true);
        window.setTimeout(() => setCopiedInviteMsg(false), 2500);
      }
    });
  };

  const openDriverTermsEditor = (drv: DriverProfile) => {
    const active = drv.fleetCompensation ?? fleet.compensation ?? { model: 'percentage', driverSharePercent: 70 };
    setEditingTermsDriverId(drv.id);
    setDrvTermModel(active.model ?? 'percentage');
    setDrvTermSharePct(String(active.driverSharePercent ?? 70));
    setDrvTermRentalTL(String(active.rentalFeeTL ?? 1500));
    setDrvTermRentalPeriod(active.rentalPeriod ?? 'gunluk');
    setDrvTermNote(active.note ?? '');
  };

  const buildCompTerms = (
    model: FleetCompModel,
    shareRaw: string,
    rentalRaw: string,
    rentalPeriod: FleetRentalPeriod,
    noteRaw: string
  ): FleetCompensationTerms => {
    const share = Math.max(0, Math.min(100, Math.round(Number(shareRaw) || 70)));
    const rental = Math.max(0, Math.round(Number(rentalRaw) || 0));
    const note = noteRaw.trim() || undefined;
    if (model === 'percentage' || model === 'salary_plus_bonus') {
      return { model, driverSharePercent: share, fleetSharePercent: 100 - share, note };
    }
    if (model === 'vehicle_rental') {
      return { model, rentalFeeTL: rental, rentalPeriod, note };
    }
    return { model: 'none', note };
  };

  const handleSaveDriverTerms = async (driverId: string) => {
    setSavingDriverTerms(true);
    try {
      const comp = buildCompTerms(
        drvTermModel,
        drvTermSharePct,
        drvTermRentalTL,
        drvTermRentalPeriod,
        drvTermNote
      );
      await onUpdateDriverTerms(driverId, comp);
      setEditingTermsDriverId(null);
    } finally {
      setSavingDriverTerms(false);
    }
  };

  const handleSaveFleetSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const comp = buildCompTerms(
        settingsModel,
        settingsSharePct,
        settingsRentalTL,
        settingsRentalPeriod,
        settingsNote
      );
      await onUpdateFleetSettings({
        fleetSector: settingsSector,
        compensation: comp,
        applyToAllDrivers,
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const availableVehicleClasses = useMemo(() => {
    const set = new Set<VehicleClass>();
    drivers.forEach((d) => {
      if (d.vehicleClass) set.add(d.vehicleClass);
    });
    return Array.from(set);
  }, [drivers]);

  const filteredDrivers = useMemo(() => {
    const q = driverSearch.trim().toLowerCase();
    return drivers.filter((d) => {
      if (driverStatusFilter === 'online' && !d.isOnline) return false;
      if (driverStatusFilter === 'offline' && d.isOnline) return false;
      if (driverClassFilter !== 'all' && d.vehicleClass !== driverClassFilter) return false;
      if (q) {
        const hay = `${d.fullName} ${d.vehicle.plate} ${d.vehicle.brand} ${d.vehicle.model}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [drivers, driverSearch, driverStatusFilter, driverClassFilter]);

  const estimatedFleetShareTotalTL = useMemo(() => {
    return completedBookings.reduce((sum, bk) => {
      const drv = drivers.find((d) => d.id === bk.driverId);
      const terms = drv?.fleetCompensation ?? fleet.compensation;
      if (terms?.model === 'percentage') {
        const fleetPct = terms.fleetSharePercent ?? 100 - (terms.driverSharePercent ?? 70);
        return sum + Math.round((bk.totalPrice * fleetPct) / 100);
      }
      return sum;
    }, 0);
  }, [completedBookings, drivers, fleet.compensation]);

  const handleParseWhatsappLink = () => {
    setExtWhatsappStatus(null);
    const trimmed = extWhatsappLink.trim();
    if (!trimmed) return;
    const coords = parseWhatsAppLocationLink(trimmed);
    if (!coords) {
      setExtWhatsappStatus('Bağlantıda enlem/boylam bulunamadı; yine de şoföre link olarak iletilecektir.');
      return;
    }
    const label = `WhatsApp Konumu (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`;
    if (extWhatsappTarget === 'origin') {
      setExtOrigin({ lat: coords.lat, lng: coords.lng, label });
    } else {
      setExtDestination({ lat: coords.lat, lng: coords.lng, label });
    }
    setExtWhatsappStatus(
      `${extWhatsappTarget === 'origin' ? 'Yükleme' : 'Teslimat'} koordinatı otomatik işlendi: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
    );
  };

  const handleDispatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDispatchError(null);
    setDispatchSuccess(null);

    const targetDriverId = dispatchDriverId || drivers[0]?.id || '';
    if (!targetDriverId) {
      setDispatchError('Lütfen iş atayacağınız bağlı bir şoför seçin.');
      return;
    }
    if (extCustomerName.trim().length < 2) {
      setDispatchError('Lütfen dış müşteri veya firma adını girin.');
      return;
    }
    const priceNum = Math.round(Number(extPriceTL));
    if (!Number.isFinite(priceNum) || priceNum < 20) {
      setDispatchError('Lütfen geçerli bir taşıma tutarı (en az 20 TL) girin.');
      return;
    }
    if (!extCargoDesc.trim()) {
      setDispatchError('Lütfen şoförün taşıyacağı yük / sevkiyat bilgisini yazın.');
      return;
    }

    setDispatchSubmitting(true);
    try {
      const kapakNum = extKapakCount ? Math.round(Number(extKapakCount)) : undefined;
      await onDispatchExternalJob({
        driverId: targetDriverId,
        customerName: extCustomerName.trim(),
        customerPhone: extCustomerPhone.trim() || fleet.phone,
        origin: extOrigin,
        destination: extDestination,
        distanceKm: estimatedDispatchDistanceKm,
        durationMin: estimatedDispatchDurationMin,
        routePath: [
          { lat: extOrigin.lat, lng: extOrigin.lng },
          { lat: extDestination.lat, lng: extDestination.lng },
        ],
        cargoDescription: extCargoDesc.trim(),
        cargoWeightLabel: extCargoWeight.trim() || undefined,
        totalPrice: priceNum,
        requestedKapakCount: kapakNum && kapakNum > 0 ? kapakNum : undefined,
        cargoPhotoDataUrl: extCargoPhoto ?? undefined,
        hidePriceFromDriver: extHidePrice,
        driverInstructionNote: extDriverNote.trim() || undefined,
        requireWaybill: extRequireWaybill,
        whatsappLocationUrl: extWhatsappLink.trim() || undefined,
      });
      const assignedDrv = drivers.find((d) => d.id === targetDriverId);
      setDispatchSuccess(
        `Dış sevkiyat emri ${assignedDrv?.fullName ?? 'şoföre'} (${assignedDrv?.vehicle.plate ?? ''}) Görevlerim sekmesine anlık iletildi!`
      );
      setExtCustomerName('');
      setExtCustomerPhone('');
      setExtCargoDesc('');
      setExtCargoWeight('');
      setExtDriverNote('');
      setExtWhatsappLink('');
      setExtWhatsappStatus(null);
      setExtKapakCount('');
      setExtCargoPhoto(null);
      setExtCargoPhotoName(null);
    } catch (err) {
      setDispatchError(err instanceof Error ? err.message : 'İş ataması gönderilemedi.');
    } finally {
      setDispatchSubmitting(false);
    }
  };

  const handleExportFleetCsv = () => {
    const rows: string[][] = [
      ['Tarih', 'Tur', 'Sofor / Kategori', 'Aciklama', 'Tutar (TL)'],
      ...completedBookings.map((b) => [
        b.completedDateKey || b.createdAt,
        'GELIR',
        `${b.driverName} (${b.driverPlate})`,
        `${SERVICE_TYPE_LABELS[b.serviceType]} | ${b.origin.label} -> ${b.destination.label}`,
        String(b.totalPrice),
      ]),
      ...expenses.map((e) => {
        const expDriver = drivers.find((d) => d.id === e.driverId);
        return [
          e.dateKey,
          'GIDER',
          `${expDriver ? expDriver.fullName : 'Şoför'} (${EXPENSE_CATEGORY_LABELS[e.category]})`,
          e.description || EXPENSE_CATEGORY_LABELS[e.category],
          `-${e.amountTL}`,
        ];
      }),
      ['', 'OZET', 'Filo Toplam Gelir', '', String(totalRevenueTL)],
      ['', 'OZET', 'Filo Toplam Gider', '', `-${totalExpensesTL}`],
      ['', 'OZET', 'Filo Net Kar', '', String(netProfitTL)],
    ];
    const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + rows.map((r) => r.map(escapeCell).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `karga-filo-muhasebe-${fleet.inviteCode}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportFleetPdf = async () => {
    if (exportingFleetPdf) return;
    setExportingFleetPdf(true);
    try {
      const driverMap = new Map(
        drivers.map((d) => [d.id, { fullName: d.fullName, plate: d.vehicle.plate }])
      );
      const entries = buildAccountingPdfEntries({
        bookings: completedBookings,
        expenses,
        driverLookup: (id) => driverMap.get(id),
        includeDriverInTitle: true,
      });
      await generateAccountingPdfReport({
        reportTitle: 'Filo Muhasebe & Belge Raporu',
        ownerName: fleet.companyName,
        ownerMeta: `Yetkili: ${fleet.contactName} · Tel: ${fleet.phone} · Vergi No: ${fleet.taxNumber || 'Belirtilmedi'} · Davet Kodu: ${fleet.inviteCode}`,
        periodLabel: 'Tüm Filo Kayıtları',
        fileName: `karga-filo-muhasebe-${fleet.inviteCode}.pdf`,
        totalIncomeTL: totalRevenueTL,
        totalExpenseTL: totalExpensesTL,
        netProfitTL,
        extraSummaryNote:
          fleet.compensation && fleet.compensation.model !== 'none'
            ? `Filo Çalışma Modeli: ${formatFleetCompensationSummary(fleet.compensation)} · Bağlı Araç: ${drivers.length}`
            : `Filo Branşı: ${FLEET_SECTOR_LABELS[fleet.fleetSector ?? 'karma']} · Bağlı Araç: ${drivers.length}`,
        entries,
      });
    } finally {
      setExportingFleetPdf(false);
    }
  };

  const focusedBooking = useMemo(() => {
    if (!selectedDriverId) return activeTrips[0] ?? null;
    return activeTrips.find((b) => b.driverId === selectedDriverId) ?? null;
  }, [activeTrips, selectedDriverId]);

  // Vehicle operational counts for Top Dark Navy Fleet Card ('Aktif / Yolda / Müsait')
  const onRoadDriverIds = useMemo(
    () => new Set(activeTrips.map((b) => b.driverId)),
    [activeTrips]
  );
  const onRoadDriversCount = useMemo(
    () => drivers.filter((d) => onRoadDriverIds.has(d.id)).length,
    [drivers, onRoadDriverIds]
  );
  const availableDriversCount = useMemo(
    () => onlineDrivers.filter((d) => !onRoadDriverIds.has(d.id)).length,
    [onlineDrivers, onRoadDriverIds]
  );
  const receiptAttachedCount = useMemo(
    () => expenses.filter((e) => Boolean(e.receiptPhotoDataUrl)).length,
    [expenses]
  );

  return (
    <>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-5">
        {/* ========================= TAB 1: ANA SAYFA (DARK NAVY FLEET CARD + VEHICLE KAPAK & İRSALİYE CARDS + EXPENSE SUMMARY) ========================= */}
        {bottomTab === 'home' && (
          <div className="space-y-5">
            {/* TOP VIP OBSIDIAN FLEET CARD (Copyable Invite Code + Aktif / Yolda / Müsait) */}
            <div className="bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white rounded-[28px] p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.5)] space-y-5 border border-[#D4AF37]/30">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#E5C158] flex items-center justify-center shrink-0">
                    <Building2 className="w-6 h-6" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl font-extrabold tracking-tight truncate">
                        {fleet.companyName}
                      </h1>
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#E5C158] text-[11px] font-extrabold whitespace-nowrap">
                        {FLEET_SECTOR_LABELS[fleet.fleetSector ?? 'karma']}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1 truncate">
                      Yetkili: {fleet.contactName} · {fleet.phone}
                      {fleet.compensation && fleet.compensation.model !== 'none'
                        ? ` · ${formatFleetCompensationSummary(fleet.compensation)}`
                        : ''}
                    </p>
                  </div>
                </div>

                {/* One-Tap Copyable Fleet Invite Code */}
                <div className="flex flex-wrap items-center gap-2 bg-white/5 border border-white/15 rounded-2xl px-3.5 py-2.5">
                  <div className="pr-1">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      {t('fleet_invite_code')}
                    </div>
                    <div
                      data-no-translate="true"
                      className="text-base font-extrabold font-mono text-white tracking-widest"
                    >
                      {isFleetApproved ? fleet.inviteCode : 'ONAY BEKLİYOR'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!isFleetApproved}
                    onClick={handleCopyInviteCode}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#00C853] hover:bg-[#00B248] disabled:bg-slate-600 disabled:text-slate-300 text-[#052E16] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5" strokeWidth={2} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>{copiedCode ? t('copied') : t('copy_code')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isFleetApproved}
                    onClick={handleCopyInviteMessage}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-[#1B1B23]/20 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {copiedInviteMsg ? (
                      <Check className="w-3.5 h-3.5 text-[#00C853]" strokeWidth={2} />
                    ) : (
                      <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>{copiedInviteMsg ? 'Hazır' : 'Davet Mesajı'}</span>
                  </button>
                </div>
              </div>

              {!isFleetApproved && (
                <div
                  className={`rounded-2xl p-3.5 border text-xs leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    fleet.approvalStatus === 'rejected'
                      ? 'bg-red-500/15 border-red-400/40 text-red-100'
                      : 'bg-amber-400/15 border-amber-500/30 text-amber-100'
                  }`}
                >
                  <div>
                    <div className="font-extrabold">
                      {fleet.approvalStatus === 'rejected'
                        ? 'Filo Kurumsal Evraklarınız Reddedildi'
                        : 'Filo Yönetici Onayı Bekleniyor (Evrak İnceleme Kilidi)'}
                    </div>
                    <div className="opacity-90 mt-0.5">
                      {fleet.approvalStatus === 'rejected'
                        ? `Gerekçe: ${fleet.rejectionReason || 'Kurumsal evraklar eksik veya okunaksız.'} Profilim sekmesinden belgeleri güncelleyip yeniden gönderebilirsiniz.`
                        : 'Vergi Levhası, Ticaret Sicil, İmza Sirküleri ve Yetki Belgeniz yönetici tarafından onaylandığında davet kodunuz ve dış iş atama ekranı otomatik açılır.'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBottomTab('profile')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#111114] text-[#0F172A] text-xs font-extrabold whitespace-nowrap shrink-0"
                  >
                    Evrakları Görüntüle / Güncelle
                  </button>
                </div>
              )}

              {/* Aktif / Yolda / Müsait Vehicle Summary Strip */}
              <div className="grid grid-cols-3 gap-2.5 pt-4 border-t border-slate-800">
                <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3 text-center">
                  <div className="text-[11px] font-semibold text-slate-400">
                    {t('fleet_active')}
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-white tabular-nums mt-0.5">
                    {onlineDrivers.length}
                    <span className="text-xs font-normal text-slate-400">/{drivers.length}</span>
                  </div>
                </div>
                <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3 text-center">
                  <div className="text-[11px] font-semibold text-slate-400">
                    {t('fleet_on_road')}
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-amber-300 tabular-nums mt-0.5">
                    {onRoadDriversCount}
                  </div>
                </div>
                <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3 text-center">
                  <div className="text-[11px] font-semibold text-slate-400">
                    {t('fleet_available')}
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-[#00C853] tabular-nums mt-0.5">
                    {availableDriversCount}
                  </div>
                </div>
              </div>
            </div>

            {/* Fleet SOS Alert Banner */}
            {openSos.length > 0 && (
              <div className="bg-red-700 text-white rounded-3xl p-4 flex items-center gap-3 shadow-sm">
                <AlertTriangle className="w-6 h-6 shrink-0" strokeWidth={1.75} />
                <div className="text-xs leading-relaxed">
                  <strong>Filo Acil Durum (SOS) Uyarısı ({openSos.length}):</strong>{' '}
                  {openSos.map((a) => `${a.reporterName} (${a.plate ?? 'Araç'}): ${a.note}`).join(' · ')}
                </div>
              </div>
            )}

            {/* White Card: Filo Gider & Fatura Özeti */}
            <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/12 text-[#00913B] flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-white">
                      {t('fleet_expense_summary')}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      {completedBookings.length} tamamlanan sefer · {expenses.length} gider ({receiptAttachedCount} fatura/fiş fotoğraflı)
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBottomTab('jobs');
                      setActiveTab('accounting');
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#181820] hover:bg-white/10 text-white text-xs font-bold"
                  >
                    Fişleri İncele
                  </button>
                  <button
                    type="button"
                    disabled={exportingFleetPdf}
                    onClick={() => void handleExportFleetPdf()}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#00B248] hover:bg-[#00913B] disabled:bg-slate-400 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition-colors"
                  >
                    {exportingFleetPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                    ) : (
                      <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>{exportingFleetPdf ? 'PDF Hazırlanıyor...' : 'Muhasebeci PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportFleetCsv}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-white/15 bg-[#111114] hover:bg-white/[0.06] text-xs font-bold text-zinc-100 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#00913B]" strokeWidth={1.75} />
                    <span>CSV İndir</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/30 px-4 py-3">
                  <div className="text-[11px] font-semibold text-emerald-200">Toplam Filo Geliri</div>
                  <div className="text-xl font-extrabold font-mono text-[#00913B] tabular-nums mt-0.5">
                    {formatTL(totalRevenueTL)}
                  </div>
                </div>
                <div className="rounded-2xl bg-red-500/12 border border-red-500/35 px-4 py-3">
                  <div className="text-[11px] font-semibold text-red-200">Gider &amp; Fatura Toplamı</div>
                  <div className="text-xl font-extrabold font-mono text-red-300 tabular-nums mt-0.5">
                    -{formatTL(totalExpensesTL)}
                  </div>
                </div>
                <div className="rounded-2xl bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white px-4 py-3">
                  <div className="text-[11px] font-semibold text-slate-300">
                    {fleet.compensation?.model === 'percentage'
                      ? 'Tahmini Filo Payı'
                      : 'Net Kâr Dengesi'}
                  </div>
                  <div className="text-xl font-extrabold font-mono text-[#00C853] tabular-nums mt-0.5">
                    {fleet.compensation?.model === 'percentage'
                      ? formatTL(estimatedFleetShareTotalTL)
                      : formatTL(netProfitTL)}
                  </div>
                </div>
              </div>
            </div>

            {/* Live Fleet Tracking Google Map */}
            <div className="bg-[#111114] border border-white/10 rounded-3xl p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B1315]">
                  <MapPin className="w-4 h-4 text-[#00B248]" strokeWidth={1.75} />
                  <span>Filo Canlı Araç Takip Haritası ({drivers.length} Araç)</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBottomTab('jobs');
                    setActiveTab('dispatch');
                  }}
                  className="min-h-[36px] px-3.5 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{t('external_job_title')}</span>
                </button>
              </div>

              <LiveOperationsMap
                drivers={drivers}
                origin={focusedBooking?.origin ?? null}
                destination={focusedBooking?.destination ?? null}
                activeBooking={focusedBooking}
                selectedDriverId={selectedDriverId}
                onSelectDriver={(id) => setSelectedDriverId(id)}
                heightClassName="h-[340px] sm:h-[400px]"
              />
            </div>

            {/* LIVE VEHICLE CARDS WITH RED/GREEN KAPAK OCCUPANCY, İRSALİYE TAM BADGE & İŞ ATA BUTTON */}
            <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
          {drivers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/8">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={driverSearch}
                  onChange={(e) => setDriverSearch(e.target.value)}
                  placeholder="Şoför adı, plaka veya araç ara..."
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-white/15 bg-[#16161C] text-xs text-white focus:outline-none focus:bg-[#1B1B23] focus:border-[#00B248]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `Tümü (${drivers.length})` },
                    { id: 'online', label: `Çevrimiçi (${onlineDrivers.length})` },
                    { id: 'offline', label: `Çevrimdışı (${drivers.length - onlineDrivers.length})` },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setDriverStatusFilter(st.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-[11px] font-bold border transition-colors ${
                      driverStatusFilter === st.id
                        ? 'bg-[#14141A] text-white border-[#0B1315]'
                        : 'bg-[#111114] text-zinc-400 border-white/10 hover:border-[#D4AF37]/45'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}

                {availableVehicleClasses.length > 1 && (
                  <select
                    value={driverClassFilter}
                    onChange={(e) => setDriverClassFilter(e.target.value as 'all' | VehicleClass)}
                    className="min-h-[34px] px-2.5 rounded-xl border border-white/10 bg-[#111114] text-[11px] font-bold text-zinc-300"
                  >
                    <option value="all">Tüm Araç Sınıfları</option>
                    {availableVehicleClasses.map((vc) => (
                      <option key={vc} value={vc}>
                        {VEHICLE_CLASS_LABELS[vc]}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {drivers.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <Truck className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-white">
                Henüz {FLEET_SECTOR_LABELS[fleet.fleetSector ?? 'karma']} ağınıza bağlı şoför bulunmuyor
              </div>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                Şoförlerinize yukarıdaki <strong>{fleet.inviteCode}</strong> kodunu veya tek tıkla <strong>Davet Mesajı Kopyala</strong> metnini gönderin. Sektörünüze uygun şoförler kayıt sırasında veya şoför panelinden anında bağlanır.
              </p>
            </div>
          ) : filteredDrivers.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              Arama / filtre kriterinize uyan şoför bulunamadı.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredDrivers.map((drv) => {
                const drvBookings = completedBookings.filter((b) => b.driverId === drv.id);
                const drvRevenue = drvBookings.reduce((s, b) => s + b.totalPrice, 0);
                const drvExpense = expenses
                  .filter((e) => e.driverId === drv.id)
                  .reduce((s, e) => s + e.amountTL, 0);
                const activeTerms = drv.fleetCompensation ?? fleet.compensation;
                const isPctModel = activeTerms?.model === 'percentage';
                const drvPct = activeTerms?.driverSharePercent ?? 70;
                const fltPct = activeTerms?.fleetSharePercent ?? 100 - drvPct;
                const drvShareTL = Math.round((drvRevenue * drvPct) / 100);
                const fltShareTL = drvRevenue - drvShareTL;
                const isEditingTerms = editingTermsDriverId === drv.id;

                const drvActiveTrip = activeTrips.find((b) => b.driverId === drv.id);
                const latestDriverTrip = drvActiveTrip ?? drvBookings[0];
                const hasWaybillComplete = Boolean(
                  latestDriverTrip && (latestDriverTrip.waybillPhotos?.length ?? 0) > 0
                );
                const needsWaybill = Boolean(
                  latestDriverTrip?.requireWaybill && !hasWaybillComplete
                );
                const isVehicleBusy = Boolean(drvActiveTrip);

                return (
                  <div
                    key={drv.id}
                    onClick={() => setSelectedDriverId(drv.id)}
                    className={`rounded-2xl border p-4 space-y-3 cursor-pointer transition-colors ${
                      selectedDriverId === drv.id
                        ? 'border-[#00B248] bg-emerald-500/12'
                        : 'border-white/10 hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {drv.profilePhotoUrl ? (
                          <img
                            src={drv.profilePhotoUrl}
                            alt={drv.fullName}
                            className="w-12 h-12 rounded-full object-cover border border-white/10 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                            {drv.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-extrabold text-sm text-white truncate flex flex-wrap items-center gap-1.5">
                            <span className="truncate">{drv.fullName}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                isVehicleBusy
                                  ? 'bg-amber-500/20 text-[#E5C158]'
                                  : drv.isOnline
                                  ? 'bg-emerald-500/20 text-[#00913B]'
                                  : 'bg-[#181820] text-zinc-400'
                              }`}
                            >
                              {isVehicleBusy
                                ? t('fleet_on_road')
                                : drv.isOnline
                                ? t('fleet_available')
                                : 'Çevrimdışı'}
                            </span>
                            {hasWaybillComplete && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                                <FileCheck2 className="w-3 h-3" strokeWidth={1.75} />
                                {t('waybill_complete')}
                              </span>
                            )}
                            {needsWaybill && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200">
                                {t('waybill_pending')}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-zinc-400 truncate">
                            {drv.vehicleClass ? `${VEHICLE_CLASS_LABELS[drv.vehicleClass]} · ` : ''}
                            {drv.vehicle.brand} {drv.vehicle.model} ·{' '}
                            <span className="font-mono font-bold text-white">
                              {drv.vehicle.plate}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span>{DRIVER_CATEGORY_LABELS[drv.category]}</span>
                            {drv.serviceTypes.includes('nakliye') && drv.nakliyeSpecialty && (
                              <>
                                <span>·</span>
                                <span className="font-semibold text-zinc-300">
                                  {NAKLIYE_SPECIALTY_LABELS[drv.nakliyeSpecialty]}
                                </span>
                              </>
                            )}
                            <span>·</span>
                            <span className="inline-flex items-center gap-0.5 font-bold text-amber-600">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                              {drv.rating.toFixed(1)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDispatchDriverId(drv.id);
                            setDispatchError(null);
                            setDispatchSuccess(null);
                            setBottomTab('jobs');
                            setActiveTab('dispatch');
                          }}
                          className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 transition-colors ${
                            !isVehicleBusy
                              ? 'bg-[#00B248] hover:bg-[#00913B] text-white shadow-sm'
                              : 'bg-slate-900 hover:bg-slate-800 text-white'
                          }`}
                        >
                          <Send className="w-3 h-3" strokeWidth={1.75} />
                          <span>{t('assign_job')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onRemoveDriver(drv.id);
                          }}
                          title="Şoförü filodan çıkar"
                          className="p-2 rounded-xl border border-white/10 hover:bg-red-500/20 hover:text-red-300 text-zinc-400"
                        >
                          <UserMinus className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>

                    {/* Driver Compensation / Vehicle Rental Strip + Quick Inline Override */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-xl bg-[#16161C] border border-white/10 px-3 py-2 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Percent className="w-3.5 h-3.5 text-[#00913B] shrink-0" />
                          <span className="font-bold text-zinc-100 truncate">
                            {formatFleetCompensationSummary(activeTerms)}
                          </span>
                          {drv.hasCustomFleetTerms && (
                            <span className="text-[10px] font-extrabold text-[#E5C158] bg-amber-500/20 px-1.5 py-0.5 rounded">
                              Şoföre Özel
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            isEditingTerms
                              ? setEditingTermsDriverId(null)
                              : openDriverTermsEditor(drv)
                          }
                          className="text-[11px] font-bold text-[#00913B] hover:underline whitespace-nowrap"
                        >
                          {isEditingTerms ? 'Vazgeç' : 'Pay / Kira Düzenle'}
                        </button>
                      </div>

                      {activeTerms?.note && !isEditingTerms && (
                        <div className="text-[11px] text-zinc-400">{activeTerms.note}</div>
                      )}

                      {isEditingTerms && (
                        <div className="pt-2 border-t border-white/10 space-y-2.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            {(Object.keys(FLEET_COMP_MODEL_LABELS) as FleetCompModel[]).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setDrvTermModel(m)}
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold text-left ${
                                  drvTermModel === m
                                    ? 'bg-[#14141A] text-white border-[#0B1315]'
                                    : 'bg-[#111114] text-zinc-300 border-white/10'
                                }`}
                              >
                                {FLEET_COMP_MODEL_LABELS[m]}
                              </button>
                            ))}
                          </div>

                          {(drvTermModel === 'percentage' || drvTermModel === 'salary_plus_bonus') && (
                            <div className="flex items-center gap-2">
                              <label className="text-[11px] font-semibold text-zinc-300 shrink-0">
                                Şoför %:
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={drvTermSharePct}
                                onChange={(e) => setDrvTermSharePct(e.target.value)}
                                className="w-20 min-h-[34px] px-2 rounded-lg border border-white/15 bg-[#111114] font-mono text-xs font-bold text-white"
                              />
                              {drvTermModel === 'percentage' && (
                                <span className="text-[11px] font-mono text-zinc-400">
                                  Filo: %{100 - Math.max(0, Math.min(100, Math.round(Number(drvTermSharePct) || 0)))}
                                </span>
                              )}
                            </div>
                          )}

                          {drvTermModel === 'vehicle_rental' && (
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                min={0}
                                step="50"
                                value={drvTermRentalTL}
                                onChange={(e) => setDrvTermRentalTL(e.target.value)}
                                placeholder="Kira TL"
                                className="min-h-[34px] px-2.5 rounded-lg border border-white/15 bg-[#111114] font-mono text-xs font-bold text-white"
                              />
                              <select
                                value={drvTermRentalPeriod}
                                onChange={(e) =>
                                  setDrvTermRentalPeriod(e.target.value as FleetRentalPeriod)
                                }
                                className="min-h-[34px] px-2 rounded-lg border border-white/15 bg-[#111114] text-xs font-bold text-white"
                              >
                                <option value="gunluk">Günlük</option>
                                <option value="haftalik">Haftalık</option>
                                <option value="aylik">Aylık</option>
                              </select>
                            </div>
                          )}

                          <input
                            type="text"
                            maxLength={200}
                            value={drvTermNote}
                            onChange={(e) => setDrvTermNote(e.target.value)}
                            placeholder="Özel anlaşma notu (opsiyonel)"
                            className="w-full min-h-[34px] px-2.5 rounded-lg border border-white/15 bg-[#111114] text-[11px] text-white"
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={savingDriverTerms}
                              onClick={() => void handleSaveDriverTerms(drv.id)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#00B248] hover:bg-[#00913B] text-white text-[11px] font-extrabold"
                            >
                              {savingDriverTerms ? 'Kaydediliyor...' : 'Şoföre Kaydet'}
                            </button>
                            {drv.hasCustomFleetTerms && (
                              <button
                                type="button"
                                disabled={savingDriverTerms}
                                onClick={async () => {
                                  setSavingDriverTerms(true);
                                  try {
                                    await onUpdateDriverTerms(drv.id, null);
                                    setEditingTermsDriverId(null);
                                  } finally {
                                    setSavingDriverTerms(false);
                                  }
                                }}
                                className="min-h-[34px] px-3 rounded-lg border border-white/15 bg-[#111114] text-[11px] font-bold text-zinc-300"
                              >
                                Filo Varsayılanına Dön
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Interactive Kapak Occupancy Manager for this Fleet Vehicle */}
                    <div onClick={(e) => e.stopPropagation()}>
                      <VehicleKapakVisualizer
                        interactive
                        compact
                        vehicleClass={drv.vehicleClass}
                        capacityState={drv.capacityState}
                        onSaveCapacity={(payload) => onUpdateDriverCapacity(drv.id, payload)}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/8 text-xs font-mono">
                      <div>
                        <div className="text-[10px] font-sans text-zinc-400">Sefer Geliri</div>
                        <div className="font-bold text-[#00913B]">{formatTL(drvRevenue)}</div>
                        {isPctModel && drvRevenue > 0 && (
                          <div className="text-[10px] font-sans text-zinc-400">
                            Şoför: {formatTL(drvShareTL)} · Filo: {formatTL(fltShareTL)}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-[10px] font-sans text-zinc-400">Gider</div>
                        <div className="font-bold text-red-300">-{formatTL(drvExpense)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans text-zinc-400">İletişim</div>
                        <a
                          href={buildTelHref(drv.phone)}
                          onClick={(e) => e.stopPropagation()}
                          className="font-bold text-white hover:text-[#00913B] inline-flex items-center gap-1"
                        >
                          <PhoneCall className="w-3 h-3" />
                          <span>Ara</span>
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
          </div>
        )}

        {/* ========================= TAB 2: GÖREVLERİM (DIŞARIDAN GELEN İŞ FORMU + SEFERLER & FİŞLER) ========================= */}
        {bottomTab === 'jobs' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111114] border border-white/10 rounded-2xl">
                {(
                  [
                    { id: 'dispatch', label: 'Dışarıdan Gelen İş Ata' },
                    { id: 'operations', label: `Sefer & Kanıtlar (${bookings.length})` },
                    { id: 'accounting', label: `Gider & Fişler (${expenses.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors whitespace-nowrap ${
                      activeTab === tab.id
                        ? tab.id === 'dispatch'
                          ? 'bg-[#00B248] text-white'
                          : 'bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={exportingFleetPdf}
                  onClick={() => void handleExportFleetPdf()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#00B248] hover:bg-[#00913B] disabled:bg-slate-400 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  {exportingFleetPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                  <span>{exportingFleetPdf ? 'PDF Hazırlanıyor...' : 'Muhasebeci PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportFleetCsv}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-white/15 bg-[#111114] hover:bg-white/[0.06] text-xs font-bold text-zinc-100 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#00913B]" strokeWidth={1.75} />
                  <span>CSV İndir</span>
                </button>
              </div>
            </div>

      {/* EXTERNAL DISPATCH FORM (UPGRADED WITH WHATSAPP LINK, WEIGHT, HIDE PRICE, INSTRUCTION NOTE & MANDATORY WAYBILL) */}
      {activeTab === 'dispatch' && (
        <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
          <div className="pb-3 border-b border-white/8">
            <h2 className="text-base font-extrabold text-[#0B1315]">
              {t('external_job_title')} (Dışarıdan Gelen İş)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Kaydedilip şoför seçildiğinde görev doğrudan şoförün Görevlerim sekmesine düşer; canlı kamera, 4 haneli PIN ve zorunlu irsaliye kilitleri bu görevde de çalışır.
            </p>
          </div>

          {!isFleetApproved ? (
            <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-xs text-amber-200 space-y-2">
              <div className="font-extrabold">
                Yönetici Evrak Onayı Bekleniyor — Dışarıdan İş Ataması Kilitli
              </div>
              <p className="leading-relaxed">
                Kurumsal filo evraklarınız (Vergi Levhası, Ticaret Sicil / Oda Kaydı, İmza Sirküleri ve Taşıma Yetki Belgesi) yönetici tarafından onaylandığında şoförlerinize dışarıdan iş atayabilirsiniz.
              </p>
              <button
                type="button"
                onClick={() => setBottomTab('profile')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] hover:bg-slate-800 text-white text-xs font-extrabold"
              >
                Kurumsal Evrakları Kontrol Et / Güncelle
              </button>
            </div>
          ) : drivers.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              Dışarıdan iş atayabilmek için önce filonuza en az bir onaylı şoför bağlı olmalıdır.
            </div>
          ) : (
            <form onSubmit={handleDispatchSubmit} className="space-y-4">
              {dispatchError && (
                <div className="p-3 rounded-xl bg-red-500/12 border border-red-500/35 text-xs font-semibold text-red-300">
                  {dispatchError}
                </div>
              )}
              {dispatchSuccess && (
                <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs font-bold text-[#00913B]">
                  {dispatchSuccess}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-zinc-300 block mb-1">
                    Atanacak Filo Şoförü / Araç *
                  </label>
                  <select
                    value={dispatchDriverId || drivers[0]?.id || ''}
                    onChange={(e) => setDispatchDriverId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs font-bold text-white"
                  >
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName} · {d.vehicle.plate} ({VEHICLE_CLASS_LABELS[d.vehicleClass]})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-300 block mb-1">
                    Müşteri / Firma Adı *
                  </label>
                  <input
                    type="text"
                    required
                    value={extCustomerName}
                    onChange={(e) => setExtCustomerName(e.target.value)}
                    placeholder="Örn: Anadolu Tekstil A.Ş."
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs text-white"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-300 block mb-1">
                    Müşteri Telefonu *
                  </label>
                  <input
                    type="tel"
                    value={extCustomerPhone}
                    onChange={(e) => setExtCustomerPhone(e.target.value)}
                    placeholder="05XX XXX XX XX"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <PlaceSearchInput
                  label="Yükleme Adresi (Alış Noktası)"
                  placeholder="Yükleme adresi veya ilçe arayın..."
                  value={extOrigin}
                  onSelect={(pt) => setExtOrigin(pt)}
                  onPickFromMap={() => {}}
                  isPickingMap={false}
                  markerTag="A"
                />
                <PlaceSearchInput
                  label="Teslimat Adresi (Varış Noktası)"
                  placeholder="Teslimat adresi veya ilçe arayın..."
                  value={extDestination}
                  onSelect={(pt) => setExtDestination(pt)}
                  onPickFromMap={() => {}}
                  isPickingMap={false}
                  markerTag="B"
                />
              </div>

              {/* WhatsApp / Google Maps Location Link Paste Field */}
              <div className="rounded-2xl bg-[#16161C] border border-white/10 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-zinc-100 inline-flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[#00B248]" strokeWidth={1.75} />
                    <span>WhatsApp Konum Linki Yapıştır (Opsiyonel)</span>
                  </label>
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setExtWhatsappTarget('origin')}
                      className={`px-2 py-0.5 rounded-lg font-bold ${
                        extWhatsappTarget === 'origin'
                          ? 'bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white'
                          : 'bg-[#111114] border border-white/10 text-zinc-400'
                      }`}
                    >
                      Yükleme (A)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExtWhatsappTarget('destination')}
                      className={`px-2 py-0.5 rounded-lg font-bold ${
                        extWhatsappTarget === 'destination'
                          ? 'bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white'
                          : 'bg-[#111114] border border-white/10 text-zinc-400'
                      }`}
                    >
                      Teslimat (B)
                    </button>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={extWhatsappLink}
                    onChange={(e) => setExtWhatsappLink(e.target.value)}
                    placeholder="https://maps.google.com/?q=41.0082,28.9784 veya WhatsApp konum bağlantısı..."
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleParseWhatsappLink}
                    className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap"
                  >
                    Konumu İşle
                  </button>
                </div>
                {extWhatsappStatus && (
                  <div className="text-[11px] font-semibold text-[#00913B]">{extWhatsappStatus}</div>
                )}
              </div>

              <div className="rounded-2xl bg-[#16161C] border border-white/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-400">
                  Sevkiyat Rotası: <strong>{extOrigin.label}</strong> →{' '}
                  <strong>{extDestination.label}</strong>
                </span>
                <span className="font-mono font-bold text-[#0B1315] tabular-nums">
                  ~{estimatedDispatchDistanceKm} km · ~{estimatedDispatchDurationMin} dk
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="text-xs font-bold text-zinc-300 block mb-1">
                    Yük Cinsi &amp; Detayı *
                  </label>
                  <input
                    type="text"
                    required
                    value={extCargoDesc}
                    onChange={(e) => setExtCargoDesc(e.target.value)}
                    placeholder="Örn: 12 palet yedek parça, forkliftli yükleme"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs text-white"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="text-xs font-bold text-zinc-300 block mb-1">
                    Yük Ağırlığı (kg / ton)
                  </label>
                  <input
                    type="text"
                    value={extCargoWeight}
                    onChange={(e) => setExtCargoWeight(e.target.value)}
                    placeholder="Örn: 4.5 ton / 850 kg"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-xs text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-zinc-300 block mb-1">
                    Kapak Sayısı
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={extKapakCount}
                    onChange={(e) => setExtKapakCount(e.target.value)}
                    placeholder="Örn: 3"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-xs text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-zinc-300 block mb-1">
                    Anlaşılan Ücret (TL) *
                  </label>
                  <input
                    type="number"
                    required
                    min={20}
                    step="10"
                    value={extPriceTL}
                    onChange={(e) => setExtPriceTL(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-xs font-extrabold text-white"
                  />
                </div>
              </div>

              {/* Short Driver Instruction Note */}
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1">
                  Şoföre Özel Kısa Talimat Notu (Görev kartında öne çıkar)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={extDriverNote}
                  onChange={(e) => setExtDriverNote(e.target.value)}
                  placeholder="Örn: 2. kapıdan depo sorumlusu Ahmet Bey'i arayın, paletler streçli teslim alınacak."
                  className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs text-white"
                />
              </div>

              {/* Mandatory Two Switches: 'Ücreti şoförden gizle' & 'Sevk İrsaliyesi / Kaşeli Teslim Evrakı Zorunlu' */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-white/10 bg-[#16161C] cursor-pointer">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <EyeOff className="w-4 h-4 text-zinc-300 shrink-0" strokeWidth={1.75} />
                    <div>
                      <div className="text-xs font-extrabold text-white">
                        {t('hide_price_driver')}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Aktifse şoför sadece işi görür; anlaşılan ücret filo muhasebesinde kalır.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={extHidePrice}
                    onChange={(e) => setExtHidePrice(e.target.checked)}
                    className="w-5 h-5 accent-[#0F172A] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/12 cursor-pointer">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileCheck2 className="w-4 h-4 text-[#00913B] shrink-0" strokeWidth={1.75} />
                    <div>
                      <div className="text-xs font-extrabold text-white">
                        {t('waybill_mandatory')}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Şoför canlı kamera ile kaşeli irsaliye çekmeden ve 4 haneli PIN girmeden işi kapatamaz.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={extRequireWaybill}
                    onChange={(e) => setExtRequireWaybill(e.target.checked)}
                    className="w-5 h-5 accent-[#00B248] shrink-0"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="min-h-[42px] px-3.5 py-2 rounded-xl border border-dashed border-white/15 hover:border-[#00B248] bg-[#16161C] cursor-pointer inline-flex items-center gap-2 text-xs font-semibold text-zinc-300">
                  <Camera className="w-4 h-4 text-[#00913B]" strokeWidth={1.75} />
                  <span>{extCargoPhotoName ? `Foto: ${extCargoPhotoName}` : 'Yük / İrsaliye Fotoğrafı Ekle'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setExtCargoPhotoName(f.name);
                      void compressImageToDataUrl(f, 960, 0.78).then((url) => {
                        if (url) setExtCargoPhoto(url);
                      });
                    }}
                  />
                </label>

                <button
                  type="submit"
                  disabled={dispatchSubmitting || !isFleetApproved}
                  className="min-h-[46px] px-6 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] disabled:bg-white/15 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm"
                >
                  <Send className="w-4 h-4" strokeWidth={1.75} />
                  <span>{dispatchSubmitting ? 'Gönderiliyor...' : 'Kaydet ve Şoförün Görevlerim Sekmesine Gönder'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: FLEET OPERATIONS & PHOTO PROOF ARCHIVE */}
      {activeTab === 'operations' && (
        <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-3">
          {bookings.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              Filonuza ait aktif veya tamamlanmış sefer kaydı henüz bulunmuyor.
            </div>
          ) : (
            bookings.map((bk) => (
              <div
                key={bk.id}
                className="rounded-2xl border border-white/10 bg-[#16161C] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-white flex flex-wrap items-center gap-1.5">
                      <span>
                        {bk.driverName} ({bk.driverPlate}) · {SERVICE_TYPE_LABELS[bk.serviceType]}
                        {bk.vehicleClass ? ` · ${VEHICLE_CLASS_LABELS[bk.vehicleClass]}` : ''}
                      </span>
                      {bk.sourceType === 'fleet_dispatch' && (
                        <>
                          <span className="px-2 py-0.5 rounded-md bg-[#14141A] text-[#00C853] text-[10px] font-extrabold">
                            Filo Dış İş Emri
                          </span>
                          {bk.pinCode && bk.pinCode !== '****' && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-200 text-[10px] font-mono font-extrabold">
                              Teslimat PIN: {bk.pinCode}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      {bk.origin.label} → {bk.destination.label} ({bk.distanceKm} km)
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Müşteri: {bk.customerName} · {bk.requestDetailsSummary}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold font-mono text-[#00913B]">
                      {formatTL(bk.totalPrice)}
                    </div>
                    <div className="text-[10px] font-bold text-zinc-400">{bk.status}</div>
                  </div>
                </div>

                {(bk.cargoPhotoDataUrl ||
                  (bk.pickupPhotos?.length ?? 0) > 0 ||
                  (bk.deliveryPhotos?.length ?? 0) > 0 ||
                  (bk.waybillPhotos?.length ?? 0) > 0) && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                    <span className="text-[11px] font-bold text-zinc-400 inline-flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5 text-[#00B248]" strokeWidth={1.75} />
                      Kanıtlar:
                    </span>
                    {bk.cargoPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: bk.cargoPhotoDataUrl!,
                            title: `${bk.driverName} — Yük Fotoğrafı`,
                          })
                        }
                        className="w-14 h-12 rounded-lg overflow-hidden border border-white/15"
                      >
                        <img src={bk.cargoPhotoDataUrl} alt="Yük" className="w-full h-full object-cover" />
                      </button>
                    )}
                    {(bk.pickupPhotos ?? []).map((ph, i) => (
                      <button
                        key={ph.id}
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: ph.dataUrl,
                            title: `${bk.driverName} — Alış #${i + 1}`,
                          })
                        }
                        className="w-14 h-12 rounded-lg overflow-hidden border border-emerald-500/30"
                      >
                        <img src={ph.dataUrl} alt="Alış" className="w-full h-full object-cover" />
                      </button>
                    ))}
                    {(bk.deliveryPhotos ?? []).map((ph, i) => (
                      <button
                        key={ph.id}
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: ph.dataUrl,
                            title: `${bk.driverName} — Teslimat #${i + 1}`,
                          })
                        }
                        className="w-14 h-12 rounded-lg overflow-hidden border border-emerald-500"
                      >
                        <img
                          src={ph.dataUrl}
                          alt="Teslimat"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                    {(bk.waybillPhotos ?? []).map((ph, i) => (
                      <button
                        key={ph.id}
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: ph.dataUrl,
                            title: `${bk.driverName} — Kaşeli İrsaliye #${i + 1}`,
                          })
                        }
                        className="w-14 h-12 rounded-lg overflow-hidden border-2 border-amber-500 relative"
                      >
                        <img
                          src={ph.dataUrl}
                          alt="İrsaliye"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-0 inset-x-0 bg-amber-600/90 text-[8px] font-bold text-white text-center">
                          İrsaliye
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: FLEET ACCOUNTING & DRIVER EXPENSE RECEIPTS */}
      {activeTab === 'accounting' && (
        <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B1315]">
            <Wallet className="w-4 h-4 text-[#00B248]" />
            <span>Filo Şoför Giderleri, Fiş Fotoğrafları &amp; Gelir-Gider Dökümü</span>
          </div>

          {expenses.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              Filo şoförleriniz tarafından girilmiş gider kaydı henüz bulunmuyor.
            </div>
          ) : (
            <div className="divide-y divide-white/8">
              {expenses.map((exp) => {
                const expDriver = drivers.find((d) => d.id === exp.driverId);
                return (
                  <div
                    key={exp.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {exp.receiptPhotoDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: exp.receiptPhotoDataUrl!,
                              title: `${expDriver ? expDriver.fullName : 'Şoför'} — ${EXPENSE_CATEGORY_LABELS[exp.category]} Fişi (${formatTL(exp.amountTL)})`,
                            })
                          }
                          title="Fiş fotoğrafını büyüt"
                          className="w-11 h-11 rounded-lg overflow-hidden border border-white/15 shrink-0"
                        >
                          <img
                            src={exp.receiptPhotoDataUrl}
                            alt="Gider fişi"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                      <div className="min-w-0">
                        <span className="font-extrabold text-white">
                          {expDriver ? expDriver.fullName : 'Şoför'}
                        </span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-semibold text-zinc-100">
                          {EXPENSE_CATEGORY_LABELS[exp.category]}
                        </span>
                        {exp.description && (
                          <span className="text-zinc-400"> — {exp.description}</span>
                        )}
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {exp.dateKey}
                          {exp.receiptPhotoDataUrl ? ' · Fiş fotoğrafı ekli' : ''}
                        </div>
                      </div>
                    </div>
                    <div className="font-mono font-extrabold text-red-300 tabular-nums">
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
        )}

        {/* ========================= TAB 3: PROFİLİM (4 DİL SEÇİCİ + FİLO SEKTÖR & PAY/KİRALAMA AYARLARI + ÇIKIŞ) ========================= */}
        {bottomTab === 'profile' && (
          <div className="space-y-5">
            <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Globe className="w-5 h-5 text-[#00B248]" strokeWidth={1.75} />
                  <div>
                    <div className="text-sm font-extrabold text-white">
                      {t('language_title')}
                    </div>
                    <div className="text-xs text-zinc-400">{t('language_subtitle')}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="min-h-[38px] px-3.5 rounded-xl border border-red-500/35 bg-red-500/12 hover:bg-red-500/20 text-red-300 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{t('logout')}</span>
                </button>
              </div>
              <LanguageSwitcher variant="full" />
            </div>

            {/* Fleet Corporate Documents & Admin Approval Card */}
            <form
              onSubmit={handleSubmitReuploadDocs}
              className="bg-[#111114] border border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/8">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-5 h-5 text-[#00B248]" strokeWidth={1.75} />
                  <div>
                    <h2 className="text-base font-extrabold text-[#0B1315]">
                      Kurumsal Filo Evrakları &amp; Yönetici Onayı
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Vergi Levhası, Ticaret Sicil, İmza Sirküleri ve Taşıma Yetki Belgesi durumu
                    </p>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-xl text-xs font-extrabold ${
                    fleet.approvalStatus === 'approved'
                      ? 'bg-emerald-500/12 text-[#00913B]'
                      : fleet.approvalStatus === 'rejected'
                      ? 'bg-red-500/12 text-red-300'
                      : 'bg-amber-500/12 text-[#E5C158]'
                  }`}
                >
                  {fleet.approvalStatus === 'approved'
                    ? 'Yönetici Onaylı ✓'
                    : fleet.approvalStatus === 'rejected'
                    ? 'Reddedildi — Yeniden Yükleyin'
                    : 'Yönetici Onayı Bekliyor'}
                </span>
              </div>

              {fleet.approvalStatus === 'rejected' && fleet.rejectionReason && (
                <div className="p-3 rounded-xl bg-red-500/12 border border-red-500/35 text-xs text-red-300 font-semibold">
                  Reddetme Gerekçesi: {fleet.rejectionReason}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    { key: 'taxPlate', nameKey: 'taxPlateName', label: 'Vergi Levhası' },
                    {
                      key: 'tradeRegistry',
                      nameKey: 'tradeRegistryName',
                      label: 'Ticaret Sicil / Faaliyet Belgesi',
                    },
                    {
                      key: 'authSignature',
                      nameKey: 'authSignatureName',
                      label: 'İmza Sirküleri & Yetkili Kimliği',
                    },
                    {
                      key: 'transportCert',
                      nameKey: 'transportCertName',
                      label: 'Taşıma Yetki Belgesi (K1/K2/L1)',
                    },
                  ] as const
                ).map((docItem) => {
                  const currentName = reuploadDocs[docItem.nameKey];
                  return (
                    <label
                      key={docItem.key}
                      className="block p-3 rounded-2xl border border-white/10 bg-[#16161C] hover:border-[#00B248] cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{docItem.label}</span>
                        <span className="text-[11px] font-bold text-[#00913B]">Değiştir / Yükle</span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400 truncate mt-1">
                        {currentName || 'Belge seçilmedi'}
                      </div>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleFleetReuploadFile(docItem.key, f);
                        }}
                      />
                    </label>
                  );
                })}
              </div>

              {onUpdateFleetDocuments && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingDocs}
                    className="min-h-[44px] px-5 py-2 rounded-2xl bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] hover:bg-slate-800 text-white text-xs font-extrabold"
                  >
                    {savingDocs
                      ? 'Evraklar Gönderiliyor...'
                      : fleet.approvalStatus === 'rejected'
                      ? 'Evrakları Güncelle ve Yeniden Onaya Gönder'
                      : 'Kurumsal Evrakları Güncelle'}
                  </button>
                </div>
              )}
            </form>

        <form
          onSubmit={handleSaveFleetSettings}
          className="bg-[#111114] border border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-white/8">
            <Sliders className="w-5 h-5 text-[#00B248]" />
            <div>
              <h2 className="text-base font-extrabold text-[#0B1315]">
                Filo Sektörü &amp; Şoför Paylaşım / Araç Kiralama Ayarları
              </h2>
              <p className="text-xs text-zinc-400">
                Filonuzun hangi branşta (Taksi, Kurye, Evden Eve, Ticari Nakliye vb.) faaliyet gösterdiğini ve varsayılan şoför yüzdesi veya araç kiralama şartlarını güncelleyin.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-extrabold text-white">Filo Türü / Sektörü</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(Object.keys(FLEET_SECTOR_LABELS) as FleetSector[]).map((sec) => {
                const active = settingsSector === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSettingsSector(sec)}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-[#14141A] text-white border-[#0B1315]'
                        : 'bg-[#16161C] text-zinc-100 border-white/10 hover:border-[#00B248]'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{FLEET_SECTOR_LABELS[sec]}</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        active ? 'text-slate-300' : 'text-zinc-400'
                      }`}
                    >
                      {FLEET_SECTOR_DESCRIPTIONS[sec]}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#16161C] border border-white/10 space-y-3.5">
            <div className="text-xs font-extrabold text-white">
              Varsayılan Şoför Yüzdelik Pay / Araç Kiralama Modeli
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(FLEET_COMP_MODEL_LABELS) as FleetCompModel[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSettingsModel(m)}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold text-left transition-colors ${
                    settingsModel === m
                      ? 'bg-[#00B248] text-white border-[#00B248]'
                      : 'bg-[#111114] text-zinc-300 border-white/10 hover:border-[#D4AF37]/45'
                  }`}
                >
                  {FLEET_COMP_MODEL_LABELS[m]}
                </button>
              ))}
            </div>

            {(settingsModel === 'percentage' || settingsModel === 'salary_plus_bonus') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1">
                    {settingsModel === 'percentage'
                      ? 'Şoför Payı (%)'
                      : 'Maaş Üzeri Şoför Primi (%)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={settingsSharePct}
                    onChange={(e) => setSettingsSharePct(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-sm font-extrabold text-white"
                  />
                </div>
                <div className="rounded-xl bg-[#111114] border border-white/10 px-3.5 py-2.5 flex items-center">
                  <div>
                    <div className="text-[11px] text-zinc-400">Hesaplanan Dağılım</div>
                    <div className="text-xs font-extrabold font-mono text-[#0B1315] mt-0.5">
                      {settingsModel === 'percentage'
                        ? `Şoför %${Math.max(0, Math.min(100, Math.round(Number(settingsSharePct) || 0)))} · Filo %${100 - Math.max(0, Math.min(100, Math.round(Number(settingsSharePct) || 0)))}`
                        : `Sabit Maaş + %${Math.max(0, Math.min(100, Math.round(Number(settingsSharePct) || 0)))} Prim`}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {settingsModel === 'vehicle_rental' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1">
                    Araç Kiralama Bedeli (TL)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="50"
                    value={settingsRentalTL}
                    onChange={(e) => setSettingsRentalTL(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-sm font-extrabold text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1">
                    Kira Periyodu
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['gunluk', 'haftalik', 'aylik'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setSettingsRentalPeriod(p)}
                        className={`min-h-[42px] rounded-xl border text-xs font-bold ${
                          settingsRentalPeriod === p
                            ? 'bg-[#14141A] text-white border-[#0B1315]'
                            : 'bg-[#111114] text-zinc-300 border-white/15'
                        }`}
                      >
                        {FLEET_RENTAL_PERIOD_LABELS[p]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-zinc-400 block mb-1">
                Çalışma / Kiralama Şartı Notu (Şoförleriniz kendi panelinde görür)
              </label>
              <input
                type="text"
                maxLength={200}
                value={settingsNote}
                onChange={(e) => setSettingsNote(e.target.value)}
                placeholder="Örn: Yakıt şoföre, bakım ve sigorta filoya aittir."
                className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs text-white"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-zinc-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={applyToAllDrivers}
                onChange={(e) => setApplyToAllDrivers(e.target.checked)}
                className="w-4 h-4 accent-[#00B248]"
              />
              <span>Bu paylaşım / kiralama şartlarını mevcut tüm bağlı şoförlere de uygula</span>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[46px] px-6 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold shadow-sm"
            >
              {savingSettings ? 'Kaydediliyor...' : 'Filo Ayarlarını Kaydet'}
            </button>
          </div>
        </form>
          </div>
        )}

      {/* Lightbox */}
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

    {/* Fixed 3-Tab Bottom Navigation Bar */}
    <MobileBottomNav
      activeTab={bottomTab}
      onChangeTab={setBottomTab}
      roleVariant="provider"
      jobsBadgeCount={activeTrips.length}
    />
    </>
  );
};
