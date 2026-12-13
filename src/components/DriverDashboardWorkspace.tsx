import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  BarChart3,
  BellRing,
  Building2,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Crosshair,
  Download,
  FileText,
  Fuel,
  Globe,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  MessageSquare,
  Moon,
  Navigation,
  Package,
  Plane,
  Plus,
  Radar,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Truck,
  Wallet,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  LanguageSwitcher,
  QuickStatusKey,
  TranslateTextButton,
  useLanguage,
} from '../i18n/LanguageContext';
import {
  ActiveBooking,
  DRIVER_CATEGORY_LABELS,
  DriverExpenseRecord,
  DriverProfile,
  EXPENSE_CATEGORY_LABELS,
  ExpenseCategory,
  FLEET_SECTOR_LABELS,
  formatFleetCompensationSummary,
  LOCAL_DISPATCH_RADIUS_KM,
  NAKLIYE_SPECIALTY_LABELS,
  OpenJobOffer,
  PaymentMethod,
  SERVICE_TYPE_LABELS,
  VEHICLE_CLASS_LABELS,
  VehicleClass,
} from '../types';
import {
  buildAccountingPdfEntries,
  generateAccountingPdfReport,
} from '../utils/accountingPdfExport';
import {
  calculateProfessionalFare,
  compressImageToDataUrl,
  copyTextSafely,
  formatTL,
  haversineKm,
} from '../utils/geoAndValidation';
import { ActiveTripPanel } from './ActiveTripPanel';
import { LiveOperationsMap } from './LiveOperationsMap';
import { BottomTabId, MobileBottomNav } from './MobileBottomNav';
import {
  normalizeCapacityForClass,
  VehicleKapakVisualizer,
} from './VehicleKapakVisualizer';

interface DriverDashboardWorkspaceProps {
  driver: DriverProfile;
  bookings: ActiveBooking[];
  openJobs: OpenJobOffer[];
  expenses: DriverExpenseRecord[];
  onAcceptOpenJob: (jobId: string) => Promise<void> | void;
  onSendOpenJobMessage: (
    jobId: string,
    text: string,
    quickStatusKey?: QuickStatusKey
  ) => Promise<void> | void;
  onUpdateProfilePhoto: (profilePhotoUrl: string) => Promise<void> | void;
  onUpdateCapacity: (payload: {
    occupiedSlots: boolean[];
    routeNote?: string;
  }) => Promise<void> | void;
  onAddExpense: (payload: {
    category: ExpenseCategory;
    amountTL: number;
    note: string;
    date?: string;
    receiptPhotoDataUrl?: string;
  }) => Promise<void> | void;
  onDeleteExpense: (expenseId: string) => Promise<void> | void;
  onJoinFleet: (inviteCode: string) => Promise<void> | void;
  onUpdateTariff: (
    driverId: string,
    payload: {
      pricePerKm: number;
      baseFee: number;
      minFare: number;
      loadingFee: number;
      waitingFeePerMin: number;
      nightTariffPercent: number;
      iban: string;
      paymentMethods: PaymentMethod[];
      taxiStandName?: string;
    }
  ) => void;
  onToggleOnline: (driverId: string, nextOnline: boolean) => void;
  onToggleFakeGps: (driverId: string, isFake: boolean) => void;
  onUpdateDriverLocation: (
    driverId: string,
    lat: number,
    lng: number,
    meta?: { accuracy?: number; speedKmh?: number; gpsSource?: 'live_device' | 'manual' }
  ) => void;
  onUpdateBookingStatus: (bookingId: string, nextStatus: ActiveBooking['status']) => void;
  onUploadBookingPhoto: (
    bookingId: string,
    phase: 'pickup' | 'delivery' | 'waybill',
    dataUrl: string,
    gpsCoords?: { lat: number; lng: number } | null
  ) => Promise<void> | void;
  onDeleteBookingPhoto: (bookingId: string, photoId: string) => Promise<void> | void;
  onPaySubscription: (driverId: string) => void;
  activeBooking: ActiveBooking | null;
  onSendMessage: (
    bookingId: string,
    senderRole: 'customer' | 'driver',
    text: string,
    quickStatusKey?: QuickStatusKey
  ) => void;
  onVerifyPinAndComplete: (
    bookingId: string,
    enteredPin: string
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onCompleteWithoutPin: (bookingId: string) => void;
  onTriggerSos: (role: 'customer' | 'driver', note: string) => void;
  onOpenRatingModal: (target: 'driver' | 'customer') => void;
  onDismissCompleted: () => void;
  onLogout: () => void;
}

const ALL_PAYMENT_METHODS: PaymentMethod[] = ['Nakit', 'IBAN / FAST', 'POS'];
const NIGHT_TARIFF_OPTIONS = [0, 15, 25];

export const DriverDashboardWorkspace: React.FC<DriverDashboardWorkspaceProps> = ({
  driver,
  bookings,
  openJobs,
  expenses,
  onAcceptOpenJob,
  onSendOpenJobMessage,
  onUpdateProfilePhoto,
  onUpdateCapacity,
  onAddExpense,
  onDeleteExpense,
  onJoinFleet,
  onUpdateTariff,
  onToggleOnline,
  onToggleFakeGps,
  onUpdateDriverLocation,
  onUpdateBookingStatus,
  onUploadBookingPhoto,
  onDeleteBookingPhoto,
  onPaySubscription,
  activeBooking,
  onSendMessage,
  onVerifyPinAndComplete,
  onCompleteWithoutPin,
  onTriggerSos,
  onOpenRatingModal,
  onDismissCompleted,
  onLogout,
}) => {
  const { t, tQuickStatus } = useLanguage();
  const [bottomTab, setBottomTab] = useState<BottomTabId>('home');
  const [copiedVipCode, setCopiedVipCode] = useState(false);
  const [taxiStandName, setTaxiStandName] = useState(driver.taxiStandName ?? '');
  const [pricePerKm, setPricePerKm] = useState(String(driver.pricePerKm));
  const [baseFee, setBaseFee] = useState(String(driver.baseFee));
  const [minFare, setMinFare] = useState(String(driver.minFare ?? 0));
  const [loadingFee, setLoadingFee] = useState(String(driver.loadingFee));
  const [waitingFeePerMin, setWaitingFeePerMin] = useState(String(driver.waitingFeePerMin ?? 3));
  const [nightTariffPercent, setNightTariffPercent] = useState(driver.nightTariffPercent ?? 0);
  const [iban, setIban] = useState(driver.iban);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>(driver.paymentMethods);
  const [savedNotice, setSavedNotice] = useState(false);
  const [syncingGps, setSyncingGps] = useState(false);
  const [autoLiveGps, setAutoLiveGps] = useState(true);
  const [liveGpsActive, setLiveGpsActive] = useState(false);
  const [gpsStatusNote, setGpsStatusNote] = useState<string | null>(null);
  const [claimingJobId, setClaimingJobId] = useState<string | null>(null);
  const [openJobChatDrafts, setOpenJobChatDrafts] = useState<Record<string, string>>({});
  const [accountingPeriod, setAccountingPeriod] = useState<'today' | 'week' | 'all'>('today');
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('yakit');
  const [expAmount, setExpAmount] = useState('');
  const [expNote, setExpNote] = useState('');
  const [expReceiptPhoto, setExpReceiptPhoto] = useState<string | null>(null);
  const [expReceiptName, setExpReceiptName] = useState<string | null>(null);
  const [savingExpense, setSavingExpense] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [fleetCodeInput, setFleetCodeInput] = useState('');
  const [joiningFleet, setJoiningFleet] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  // Auto-open Görevlerim tab whenever a new booking (including Fleet external dispatch) lands on this driver
  const prevDriverBookingIdRef = useRef<string | null>(
    activeBooking?.driverId === driver.id ? activeBooking.id : null
  );
  useEffect(() => {
    const nextId = activeBooking?.driverId === driver.id ? activeBooking.id : null;
    if (nextId && nextId !== prevDriverBookingIdRef.current) {
      setBottomTab('jobs');
    }
    prevDriverBookingIdRef.current = nextId;
  }, [activeBooking?.id, activeBooking?.driverId, driver.id]);

  const todayDateKey = useMemo(() => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  }, []);

  const completedDriverBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.status === 'completed' || b.status === 'awaiting_rating'
      ),
    [bookings]
  );

  const todayCompletedBookings = useMemo(
    () =>
      completedDriverBookings.filter(
        (b) => !b.completedDateKey || b.completedDateKey === todayDateKey
      ),
    [completedDriverBookings, todayDateKey]
  );

  const filteredAccountingBookings = useMemo(() => {
    if (accountingPeriod === 'today') return todayCompletedBookings;
    if (accountingPeriod === 'week') {
      const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
      return completedDriverBookings.filter(
        (b) => !b.completedDateKey || b.completedDateKey >= cutoff
      );
    }
    return completedDriverBookings;
  }, [accountingPeriod, completedDriverBookings, todayCompletedBookings]);

  const todayEarningsTL = useMemo(
    () => todayCompletedBookings.reduce((sum, b) => sum + (b.totalPrice || 0), 0),
    [todayCompletedBookings]
  );
  const totalEarningsTL = useMemo(
    () => completedDriverBookings.reduce((sum, b) => sum + (b.totalPrice || 0), 0),
    [completedDriverBookings]
  );
  const totalDistanceKm = useMemo(
    () => completedDriverBookings.reduce((sum, b) => sum + (b.distanceKm || 0), 0),
    [completedDriverBookings]
  );
  const periodEarningsTL = useMemo(
    () => filteredAccountingBookings.reduce((sum, b) => sum + (b.totalPrice || 0), 0),
    [filteredAccountingBookings]
  );

  const filteredExpenses = useMemo(() => {
    if (accountingPeriod === 'today') {
      return expenses.filter((e) => !e.dateKey || e.dateKey === todayDateKey);
    }
    if (accountingPeriod === 'week') {
      const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
      return expenses.filter((e) => !e.dateKey || e.dateKey >= cutoff);
    }
    return expenses;
  }, [accountingPeriod, expenses, todayDateKey]);

  const periodExpensesTL = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + (e.amountTL || 0), 0),
    [filteredExpenses]
  );
  const totalExpensesTL = useMemo(
    () => expenses.reduce((sum, e) => sum + (e.amountTL || 0), 0),
    [expenses]
  );
  const periodNetProfitTL = periodEarningsTL - periodExpensesTL;
  const avgDurationMin = useMemo(() => {
    if (completedDriverBookings.length === 0) return 0;
    const sum = completedDriverBookings.reduce((acc, b) => acc + (b.durationMin || 0), 0);
    return Math.round(sum / completedDriverBookings.length);
  }, [completedDriverBookings]);

  const driverVehicleClass: VehicleClass =
    driver.vehicleClass ??
    (driver.category === 'kurye'
      ? 'moto_kurye'
      : driver.category === 'taksi' || driver.category === 'paylasimli'
      ? 'binek_taksi'
      : 'panelvan');

  const branchAnalytics = useMemo(() => {
    const tripCount = completedDriverBookings.length;
    const avgRevenue = tripCount > 0 ? Math.round(totalEarningsTL / tripCount) : 0;
    const revPerKm = totalDistanceKm > 0 ? (totalEarningsTL / totalDistanceKm).toFixed(1) : '0.0';
    const netMarginPct =
      totalEarningsTL > 0
        ? Math.round(((totalEarningsTL - totalExpensesTL) / totalEarningsTL) * 100)
        : 100;

    if (driver.category === 'kurye') {
      return {
        title: 'Kurye Branş Analizi (Hızlı Paket Performansı)',
        items: [
          { label: 'Bugünkü Paket', value: `${todayCompletedBookings.length} adet`, sub: 'Teslim edildi' },
          { label: 'Ort. Teslim Süresi', value: `${avgDurationMin} dk`, sub: 'Alış → Varış' },
          { label: 'Paket Başı Gelir', value: formatTL(avgRevenue), sub: 'Ortalama kazanç' },
          { label: 'Km Verimliliği', value: `${revPerKm} TL/km`, sub: `Net Marj: %${netMarginPct}` },
        ],
      };
    }
    if (driver.category === 'taksi') {
      return {
        title: 'Taksi Branş Analizi (Sürüş Verimliliği)',
        items: [
          { label: 'Tamamlanan Yolculuk', value: `${tripCount} sefer`, sub: `Bugün: ${todayCompletedBookings.length}` },
          { label: 'Sefer Başı Kazanç', value: formatTL(avgRevenue), sub: 'Ortalama tutar' },
          { label: 'Km Başı Gelir', value: `${revPerKm} TL/km`, sub: `${totalDistanceKm.toFixed(1)} km toplam` },
          { label: 'Müşteri Puanı', value: `${driver.rating.toFixed(1)} / 5`, sub: `${driver.reviews?.length ?? 0} yorum` },
        ],
      };
    }
    if (driver.category === 'paylasimli') {
      return {
        title: 'Paylaşımlı Yolculuk Branş Analizi',
        items: [
          { label: 'Ortak Yolculuk', value: `${tripCount} sefer`, sub: `Bugün: ${todayCompletedBookings.length}` },
          { label: 'Ortak Mesafe', value: `${totalDistanceKm.toFixed(1)} km`, sub: 'Paylaşılan rota' },
          { label: 'Sefer Başı Katkı', value: formatTL(avgRevenue), sub: 'Yakıt paylaşımı' },
          { label: 'Net Kâr Dengesi', value: formatTL(totalEarningsTL - totalExpensesTL), sub: `Gider: ${formatTL(totalExpensesTL)}` },
        ],
      };
    }
    return {
      title: `Nakliye Branş Analizi (${VEHICLE_CLASS_LABELS[driverVehicleClass]})`,
      items: [
        { label: 'Taşınan Yük', value: `${tripCount} sevkiyat`, sub: `Bugün: ${todayCompletedBookings.length}` },
        { label: 'Sevkiyat Ortalaması', value: formatTL(avgRevenue), sub: 'Yük başı net gelir' },
        { label: 'Km Başı Gelir', value: `${revPerKm} TL/km`, sub: `${totalDistanceKm.toFixed(1)} km toplam` },
        { label: 'Net Kâr Marjı', value: `%${netMarginPct}`, sub: `Net: ${formatTL(totalEarningsTL - totalExpensesTL)}` },
      ],
    };
  }, [
    avgDurationMin,
    completedDriverBookings.length,
    driver.category,
    driver.rating,
    driver.reviews?.length,
    driverVehicleClass,
    todayCompletedBookings.length,
    totalDistanceKm,
    totalEarningsTL,
    totalExpensesTL,
  ]);

  const handleExportAccountingCsv = () => {
    const rows: string[][] = [
      ['Tarih', 'Tur', 'Kategori / Hizmet', 'Aciklama', 'Tutar (TL)'],
      ...filteredAccountingBookings.map((b) => [
        b.completedDateKey || todayDateKey,
        'GELIR',
        SERVICE_TYPE_LABELS[b.serviceType],
        `${b.customerName} | ${b.origin.label} -> ${b.destination.label} (${b.distanceKm} km)`,
        String(b.totalPrice),
      ]),
      ...filteredExpenses.map((e) => [
        e.dateKey || todayDateKey,
        'GIDER',
        EXPENSE_CATEGORY_LABELS[e.category],
        e.description || EXPENSE_CATEGORY_LABELS[e.category],
        `-${e.amountTL}`,
      ]),
      ['', 'OZET', 'Toplam Gelir', '', String(periodEarningsTL)],
      ['', 'OZET', 'Toplam Gider', '', `-${periodExpensesTL}`],
      ['', 'OZET', 'Net Kar', '', String(periodNetProfitTL)],
    ];
    const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + rows.map((r) => r.map(escapeCell).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `karga-on-muhasebe-${driver.vehicle.plate.replace(/\s+/g, '-')}-${todayDateKey}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportAccountingPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const periodLabel =
        accountingPeriod === 'today'
          ? `Bugün (${todayDateKey})`
          : accountingPeriod === 'week'
          ? 'Son 7 Gün'
          : 'Tüm Kayıtlar';
      const entries = buildAccountingPdfEntries({
        bookings: filteredAccountingBookings,
        expenses: filteredExpenses,
        includeDriverInTitle: false,
      });
      await generateAccountingPdfReport({
        reportTitle: 'Ön Muhasebe & Belge Raporu',
        ownerName: driver.fullName,
        ownerMeta: `${driver.vehicle.plate} · ${driver.vehicle.brand} ${driver.vehicle.model} · ${DRIVER_CATEGORY_LABELS[driver.category]} · ${driver.phone}`,
        periodLabel,
        fileName: `karga-muhasebe-${driver.vehicle.plate.replace(/\s+/g, '-')}-${todayDateKey}.pdf`,
        totalIncomeTL: periodEarningsTL,
        totalExpenseTL: periodExpensesTL,
        netProfitTL: periodNetProfitTL,
        extraSummaryNote: `Toplam Mesafe: ${totalDistanceKm.toFixed(1)} km · IBAN: ${driver.iban || 'Belirtilmedi'} · %0 Platform Komisyonu`,
        entries,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleAddExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Math.round(Number(expAmount));
    if (!Number.isFinite(amountNum) || amountNum <= 0) return;
    setSavingExpense(true);
    try {
      await onAddExpense({
        category: expCategory,
        amountTL: amountNum,
        note: expNote.trim(),
        date: todayDateKey,
        receiptPhotoDataUrl: expReceiptPhoto ?? undefined,
      });
      setExpAmount('');
      setExpNote('');
      setExpReceiptPhoto(null);
      setExpReceiptName(null);
      setShowExpenseForm(false);
    } finally {
      setSavingExpense(false);
    }
  };

  const lastGpsPushAtRef = useRef<number>(0);
  const onUpdateDriverLocationRef = useRef(onUpdateDriverLocation);

  useEffect(() => {
    onUpdateDriverLocationRef.current = onUpdateDriverLocation;
  });

  useEffect(() => {
    setPricePerKm(String(driver.pricePerKm));
    setBaseFee(String(driver.baseFee));
    setMinFare(String(driver.minFare ?? 0));
    setLoadingFee(String(driver.loadingFee));
    setWaitingFeePerMin(String(driver.waitingFeePerMin ?? 3));
    setNightTariffPercent(driver.nightTariffPercent ?? 0);
    setIban(driver.iban);
    setTaxiStandName(driver.taxiStandName ?? '');
    setPaymentMethods(driver.paymentMethods);
    setSavedNotice(false);
  }, [
    driver.id,
    driver.pricePerKm,
    driver.baseFee,
    driver.minFare,
    driver.loadingFee,
    driver.waitingFeePerMin,
    driver.nightTariffPercent,
    driver.iban,
    driver.taxiStandName,
  ]);

  const numericKmPrice = Math.max(0, Number(pricePerKm) || 0);
  const numericBaseFee = Math.max(0, Number(baseFee) || 0);
  const numericMinFare = Math.max(0, Number(minFare) || 0);
  const numericLoadingFee = Math.max(0, Number(loadingFee) || 0);
  const numericWaitingFee = Math.max(0, Number(waitingFeePerMin) || 0);

  const primaryServiceType = driver.serviceTypes[0] ?? 'taksi';

  const samplePreviews = useMemo(() => {
    return [5, 20, 50].map((km) => {
      const common = {
        distanceKm: km,
        pricePerKm: numericKmPrice,
        baseFee: numericBaseFee,
        loadingFee: numericLoadingFee,
        minFare: numericMinFare,
        waitingFeePerMin: numericWaitingFee,
        nightTariffPercent,
        serviceType: primaryServiceType,
        needsLoadingHelp: false,
      };
      const day = calculateProfessionalFare({
        ...common,
        applyNightTariff: false,
      });
      const night = calculateProfessionalFare({
        ...common,
        applyNightTariff: true,
      });
      return { km, day, night };
    });
  }, [
    numericKmPrice,
    numericBaseFee,
    numericMinFare,
    numericLoadingFee,
    numericWaitingFee,
    nightTariffPercent,
    primaryServiceType,
  ]);

  const isSubValid =
    driver.subscriptionStatus === 'active' ||
    (driver.subscriptionStatus === 'trial' && driver.trialDaysLeft > 0);
  const canGoOnline =
    driver.approvalStatus === 'approved' &&
    isSubValid &&
    !driver.fakeGpsDetected &&
    (driver.accountStatus === 'active' || driver.accountStatus === 'last_chance');

  // Continuous 100% Real-Time Device GPS Streaming via watchPosition when online
  useEffect(() => {
    if (!autoLiveGps || !driver.isOnline || !canGoOnline) {
      setLiveGpsActive(false);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLiveGpsActive(false);
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setLiveGpsActive(true);
        const now = Date.now();
        if (now - lastGpsPushAtRef.current < 2500) return;
        lastGpsPushAtRef.current = now;
        const speedKmh =
          typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : 0;
        onUpdateDriverLocationRef.current(
          driver.id,
          pos.coords.latitude,
          pos.coords.longitude,
          {
            accuracy: Math.max(1, Math.round(pos.coords.accuracy || 6)),
            speedKmh,
            gpsSource: 'live_device',
          }
        );
      },
      () => {
        setLiveGpsActive(false);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 12000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [autoLiveGps, driver.id, driver.isOnline, canGoOnline]);

  const handleSaveTariff = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateTariff(driver.id, {
      pricePerKm: numericKmPrice,
      baseFee: numericBaseFee,
      minFare: numericMinFare,
      loadingFee: numericLoadingFee,
      waitingFeePerMin: numericWaitingFee,
      nightTariffPercent,
      iban: iban.trim() || driver.iban,
      paymentMethods: paymentMethods.length > 0 ? paymentMethods : ['Nakit'],
      taxiStandName: taxiStandName.trim() || undefined,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2800);
  };

  const togglePaymentMethod = (method: PaymentMethod) => {
    setPaymentMethods((prev) =>
      prev.includes(method)
        ? prev.length > 1
          ? prev.filter((m) => m !== method)
          : prev
        : [...prev, method]
    );
  };

  const handleSyncBrowserGps = () => {
    if (!navigator.geolocation) {
      setGpsStatusNote('Tarayıcı canlı GPS desteği sağlamıyor.');
      return;
    }
    setSyncingGps(true);
    setGpsStatusNote(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const speedKmh =
          typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : 0;
        onUpdateDriverLocation(driver.id, pos.coords.latitude, pos.coords.longitude, {
          accuracy: Math.max(1, Math.round(pos.coords.accuracy || 6)),
          speedKmh,
          gpsSource: 'live_device',
        });
        setSyncingGps(false);
        setLiveGpsActive(true);
        setGpsStatusNote(
          `Gerçek cihaz GPS konumunuz (±${Math.round(pos.coords.accuracy || 6)}m) haritaya anında aktarıldı.`
        );
      },
      () => {
        setSyncingGps(false);
        setGpsStatusNote('Konum izni alınamadı; tarayıcı konum iznini açıp tekrar deneyin.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleClaimJob = async (jobId: string) => {
    setClaimingJobId(jobId);
    try {
      await onAcceptOpenJob(jobId);
    } finally {
      setClaimingJobId(null);
    }
  };

  const myActiveBooking =
    activeBooking && activeBooking.driverId === driver.id ? activeBooking : null;

  const isIntercityDriver = driver.category === 'sehirler_arasi_nakliye';

  const availableOpenJobs = useMemo(
    () =>
      openJobs.filter((j) => {
        if (j.status !== 'open') return false;
        if (!driver.serviceTypes.includes(j.serviceType)) return false;
        if (j.vehicleClass && j.vehicleClass !== driverVehicleClass) return false;
        if (j.serviceType === 'nakliye' && j.nakliyeSpecialty && driver.nakliyeSpecialty) {
          if (j.nakliyeSpecialty !== driver.nakliyeSpecialty) return false;
        }
        const isIntercityJob =
          j.serviceType === 'nakliye' &&
          (j.nakliyeScope === 'sehirler_arasi' ||
            j.detailsSummary.includes('Şehirler Arası') ||
            j.distanceKm >= 80);
        if (!isIntercityJob) {
          const distKm =
            typeof j.distanceFromDriverKm === 'number'
              ? j.distanceFromDriverKm
              : haversineKm(driver.location, j.origin);
          if (distKm > LOCAL_DISPATCH_RADIUS_KM) return false;
        }
        return true;
      }),
    [
      openJobs,
      driver.serviceTypes,
      driver.nakliyeSpecialty,
      driver.location,
      driverVehicleClass,
    ]
  );

  const sectorBannerInfo = useMemo(() => {
    if (driver.category === 'kurye') {
      return {
        title: `Kurye Operasyon Paneli · ${LOCAL_DISPATCH_RADIUS_KM} km Canlı Konum Yarıçapı`,
        desc: `Canlı konumunuza en fazla ${LOCAL_DISPATCH_RADIUS_KM} km mesafedeki moto kurye paketleri yakınlık sırasıyla önünüze düşer. Başka şehirlerin veya uzak bölgelerin paketleri görünmez.`,
      };
    }
    if (driver.serviceTypes.includes('nakliye') && driver.nakliyeSpecialty === 'evden_eve') {
      return {
        title: isIntercityDriver
          ? 'Evden Eve Taşımacılık Paneli · Şehirler Arası Açık'
          : `Evden Eve Taşımacılık Paneli · ${LOCAL_DISPATCH_RADIUS_KM} km Yarıçap`,
        desc: isIntercityDriver
          ? 'Yalnızca Evden Eve Nakliye ilanları listelenir. Şehirler arası nakliye talepleri 15 km sınırından muaftır ve Türkiye genelinden düşer.'
          : `Yalnızca Evden Eve Nakliye talepleri listelenir. Şehir içi işlerde ${LOCAL_DISPATCH_RADIUS_KM} km canlı konum sınırı uygulanır; şehirler arası nakliye bundan muaftır.`,
      };
    }
    if (driver.serviceTypes.includes('nakliye')) {
      return {
        title: isIntercityDriver
          ? `Şehirler Arası Ticari Nakliye Paneli (${VEHICLE_CLASS_LABELS[driverVehicleClass]}) · Türkiye Geneli`
          : `Şehir İçi Ticari Nakliye Paneli (${VEHICLE_CLASS_LABELS[driverVehicleClass]}) · ${LOCAL_DISPATCH_RADIUS_KM} km Sınır`,
        desc: isIntercityDriver
          ? 'Şehirler arası nakliye yükleri 15 km mesafe sınırından muaftır; Türkiye genelindeki uygun kapak/parsiyel yükler önünüze düşer.'
          : `Şehir içi nakliye işlerinde canlı konumunuza ${LOCAL_DISPATCH_RADIUS_KM} km içindeki yükler listelenir. Şehirler arası ilanlar 15 km sınırından muaftır.`,
      };
    }
    return {
      title: `${DRIVER_CATEGORY_LABELS[driver.category]} Operasyon Paneli · ${LOCAL_DISPATCH_RADIUS_KM} km Canlı Konum Sınırı`,
      desc: `Yalnızca canlı konumunuza en fazla ${LOCAL_DISPATCH_RADIUS_KM} km mesafedeki kendi branş talepleriniz gösterilir; başka illerin talepleri ekranınıza düşmez.`,
    };
  }, [driver.category, driver.serviceTypes, driver.nakliyeSpecialty, driverVehicleClass, isIntercityDriver]);

  // Role-specific metrics for Corporate Home Cards
  const normalizedCap = useMemo(
    () => normalizeCapacityForClass(driverVehicleClass, driver.capacityState),
    [driverVehicleClass, driver.capacityState]
  );
  const totalSlots = normalizedCap.occupiedSlots.length || 1;
  const emptySlotsCount = normalizedCap.occupiedSlots.filter((o) => !o).length;
  const emptyPercent = Math.round((emptySlotsCount / totalSlots) * 100);
  const maxTonnageByClass: Record<VehicleClass, number> = {
    moto_kurye: 0.05,
    binek_taksi: 0.25,
    panelvan: 1.5,
    kamyonet: 3.5,
    kamyon: 12,
    tir: 26,
  };
  const maxTonnage = maxTonnageByClass[driverVehicleClass] ?? 1.5;
  const remainingTonnage = Number(((maxTonnage * emptySlotsCount) / totalSlots).toFixed(1));
  const vipCode =
    driver.vipDiscountCode ||
    `YOLBIR-VIP-${driver.vehicle.plate.replace(/\s+/g, '').slice(-4).toUpperCase()}`;

  const isCourierRole = driver.category === 'kurye' || driverVehicleClass === 'moto_kurye';
  const isTaxiRole = driver.category === 'taksi' || driver.category === 'paylasimli';
  const isFreightRole = !isCourierRole && !isTaxiRole;

  // Courier nearby <= 10 min detour open jobs (<= 6 km from driver)
  const courierNearbyDetourJobs = useMemo(() => {
    return availableOpenJobs.map((job) => {
      const distKm =
        typeof job.distanceFromDriverKm === 'number'
          ? job.distanceFromDriverKm
          : haversineKm(driver.location, job.origin);
      const detourMin = Math.max(2, Math.min(10, Math.round((distKm / 30) * 60)));
      return { job, distKm, detourMin };
    });
  }, [availableOpenJobs, driver.location]);

  // Taxi split cards: Airport & Intercity Transfers vs Urgent Parcel Requests
  const taxiAirportTransfers = useMemo(
    () =>
      availableOpenJobs.filter(
        (j) =>
          j.distanceKm >= 20 ||
          /havaalan|havaliman|airport|sabiha|ist|şehirler/i.test(
            `${j.origin.label} ${j.destination.label} ${j.cargoDescription}`
          )
      ),
    [availableOpenJobs]
  );
  const taxiUrgentParcels = useMemo(
    () =>
      availableOpenJobs.filter(
        (j) =>
          j.serviceType === 'kurye' ||
          /emanet|paket|acil|evrak|koli/i.test(`${j.cargoDescription} ${j.detailsSummary}`)
      ),
    [availableOpenJobs]
  );

  const jobsBadgeCount = (myActiveBooking ? 1 : 0) + availableOpenJobs.length;

  const handleCopyVipCode = () => {
    void copyTextSafely(vipCode).then((ok) => {
      if (ok) {
        setCopiedVipCode(true);
        window.setTimeout(() => setCopiedVipCode(false), 2200);
      }
    });
  };

  const handleSetBagEmptyPercent = (targetPct: number) => {
    const slotsCount = normalizedCap.occupiedSlots.length;
    const desiredEmpty = Math.round((slotsCount * targetPct) / 100);
    const nextSlots = Array.from({ length: slotsCount }, (_, idx) => idx >= desiredEmpty);
    void onUpdateCapacity({
      occupiedSlots: nextSlots,
      routeNote: driver.capacityState?.routeNote,
    });
  };

  return (
    <>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-5">
        {/* ========================= TAB 1: ANA SAYFA (CORPORATE DARK NAVY CARD + ROLE WHITE CARDS + VIP CARD) ========================= */}
        {bottomTab === 'home' && (
          <div className="space-y-4">
            {/* TOP DARK NAVY / ANTHRACITE CORPORATE STATUS CARD */}
            <div className="bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white rounded-[28px] p-5 sm:p-6 shadow-md space-y-4 border border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative shrink-0">
                    {driver.profilePhotoUrl ? (
                      <img
                        src={driver.profilePhotoUrl}
                        alt={driver.fullName}
                        className="w-14 h-14 rounded-2xl object-cover border-2 border-[#00C853]"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-slate-800 text-white font-extrabold text-base flex items-center justify-center border border-slate-700">
                        {driver.fullName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <label
                      title="Profil fotoğrafını değiştir"
                      className="w-6 h-6 rounded-full bg-[#00B248] hover:bg-[#00913B] text-white flex items-center justify-center absolute -bottom-1 -right-1 cursor-pointer border-2 border-[#0F172A]"
                    >
                      <Camera className="w-3 h-3" strokeWidth={1.75} />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          void compressImageToDataUrl(f, 360, 0.8).then((url) => {
                            if (url) void onUpdateProfilePhoto(url);
                          });
                        }}
                      />
                    </label>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-lg sm:text-xl font-extrabold tracking-tight truncate">
                        {driver.fullName}
                      </h1>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg bg-white/10 text-slate-200">
                        <Lock className="w-3 h-3 text-[#00C853]" strokeWidth={1.75} />
                        {VEHICLE_CLASS_LABELS[driverVehicleClass]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5 truncate">
                      {DRIVER_CATEGORY_LABELS[driver.category]} · {driver.vehicle.brand}{' '}
                      {driver.vehicle.model} ·{' '}
                      <span className="font-mono font-extrabold text-white">
                        {driver.vehicle.plate}
                      </span>
                    </p>
                  </div>
                </div>

                {/* High-Contrast Green 'Çevrimiçi • İş Bekliyor' Toggle Switch */}
                <button
                  type="button"
                  disabled={!canGoOnline}
                  onClick={() => onToggleOnline(driver.id, !driver.isOnline)}
                  className={`min-h-[48px] px-4 py-2.5 rounded-2xl text-xs font-extrabold inline-flex items-center justify-between gap-3 transition-all shrink-0 ${
                    !canGoOnline
                      ? 'bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed'
                      : driver.isOnline
                      ? 'bg-[#00C853] hover:bg-[#00B248] text-[#052E16] shadow-sm'
                      : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                  }`}
                >
                  <span className="whitespace-nowrap">
                    {driver.approvalStatus !== 'approved'
                      ? t('pending_admin_lock')
                      : driver.isOnline && canGoOnline
                      ? t('online_waiting')
                      : t('offline_paused')}
                  </span>
                  <span
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors inline-flex items-center shrink-0 ${
                      driver.isOnline && canGoOnline
                        ? 'bg-[#052E16]/25 justify-end'
                        : 'bg-slate-600 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-[#111114] shadow-sm block" />
                  </span>
                </button>
              </div>

              {/* Role-Specific Metrics inside Top Dark Navy Card */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-800">
                {isCourierRole && (
                  <>
                    <div className="rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5">
                      <div className="text-[11px] text-slate-400">{t('km_rate_label')}</div>
                      <div className="text-base font-extrabold font-mono text-[#00C853] tabular-nums mt-0.5">
                        {formatTL(driver.pricePerKm)}/km
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5">
                      <div className="text-[11px] text-slate-400">{t('base_fee_label')}</div>
                      <div className="text-base font-extrabold font-mono text-white tabular-nums mt-0.5">
                        {formatTL(driver.baseFee)}
                      </div>
                    </div>
                  </>
                )}

                {isTaxiRole && (
                  <>
                    <div className="rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5">
                      <div className="text-[11px] text-slate-400">{t('commercial_plate')}</div>
                      <div className="text-base font-extrabold font-mono text-amber-300 mt-0.5">
                        {driver.vehicle.plate}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5">
                      <div className="text-[11px] text-slate-400">{t('taxi_stand')}</div>
                      <div className="text-sm font-extrabold text-white truncate mt-1">
                        {driver.taxiStandName || 'Merkez Durak'}
                      </div>
                    </div>
                  </>
                )}

                {isFreightRole && (
                  <>
                    <div className="rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5">
                      <div className="text-[11px] text-slate-400">{t('trailer_kapak_occupancy')}</div>
                      <div className="text-base font-extrabold font-mono text-[#00C853] tabular-nums mt-0.5">
                        {emptySlotsCount}/{totalSlots} Boş
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5">
                      <div className="text-[11px] text-slate-400">{t('remaining_tonnage')}</div>
                      <div className="text-base font-extrabold font-mono text-white tabular-nums mt-0.5">
                        {remainingTonnage} ton
                      </div>
                    </div>
                  </>
                )}

                <div className="rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-400">Bugünkü Kazanç</div>
                  <div className="text-base font-extrabold font-mono text-[#00C853] tabular-nums mt-0.5">
                    {formatTL(todayEarningsTL)}
                  </div>
                </div>
                <div className="rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-400">Puan &amp; Komisyon</div>
                  <div className="text-base font-extrabold font-mono text-white tabular-nums mt-0.5">
                    ★ {driver.rating.toFixed(1)} · %0
                  </div>
                </div>
              </div>
            </div>

            {/* Active Task Quick Return Banner */}
            {myActiveBooking && (
              <button
                type="button"
                onClick={() => setBottomTab('jobs')}
                className="w-full rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white px-5 py-3.5 flex items-center justify-between gap-3 shadow-sm transition-colors"
              >
                <div className="text-left min-w-0">
                  <div className="text-xs font-extrabold">
                    Aktif Göreviniz Var · {myActiveBooking.customerName}
                  </div>
                  <div className="text-[11px] text-emerald-50 truncate">
                    {myActiveBooking.origin.label} → {myActiveBooking.destination.label} · Canlı Kamera &amp; PIN Ekranını Aç
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-[#111114] text-[#00913B] text-xs font-extrabold shrink-0">
                  {t('nav_provider_jobs')} →
                </span>
              </button>
            )}

            {/* Fake GPS Lockout Alert */}
            {driver.fakeGpsDetected && (
              <div className="bg-red-700 text-white rounded-3xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <AlertOctagon className="w-6 h-6 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <div>
                    <h2 className="text-base font-bold">
                      Sahte Konum (Fake GPS / Mock Location) Tespit Edildi!
                    </h2>
                    <p className="text-xs text-red-100 mt-1">
                      Güvenlik altyapısı tutarsız GPS sinyali saptadı. İş alımınız durduruldu ve aracınız canlı haritadan anında gizlendi.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleFakeGps(driver.id, false)}
                  className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#111114] text-red-300 text-xs font-bold hover:bg-red-500/20 transition-colors whitespace-nowrap shrink-0"
                >
                  Gerçek GPS Sinyalini Doğrula
                </button>
              </div>
            )}

            {/* Pending / Rejected Admin Lockout Banner (Universal 5-Doc KYC Lock) */}
            {driver.approvalStatus !== 'approved' && (
              <div className="bg-amber-500/12 border border-amber-500/30 text-amber-200 rounded-3xl p-4 flex items-start gap-3 text-sm">
                <ShieldAlert className="w-5 h-5 text-[#E5C158] shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <strong>
                    {driver.approvalStatus === 'pending'
                      ? 'Evraklarınız (Kimlik Ön/Arka, e-Devlet Adli Sicil, Ehliyet, Ruhsat) Admin Onayı Bekliyor.'
                      : 'Başvurunuz Reddedildi.'}
                  </strong>{' '}
                  <span className="text-xs block mt-1">
                    {driver.approvalStatus === 'pending'
                      ? 'Evrensel güvenlik kilidi gereği admin onay durumu "Onaylı" olmadan hiçbir kategori aktif olup iş alamaz.'
                      : driver.rejectionReason ?? 'Evraklarınızı güncelleyip tekrar başvurabilirsiniz.'}
                  </span>
                </div>
              </div>
            )}

            {/* ========== ROLE-SPECIFIC MODULAR WHITE CARDS ========== */}
            {/* 1. MOTO KURYE CARDS */}
            {isCourierRole && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Card A: Yakın Paket & Yol Üstü İlanlar (Maks. 10 dk sapma + Hemen Al) */}
                <div className="lg:col-span-7 bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
                    <div>
                      <h2 className="text-base font-extrabold text-white">
                        {t('nearby_route_jobs')} ({courierNearbyDetourJobs.length})
                      </h2>
                      <p className="text-xs text-zinc-400">
                        {t('max_detour_badge')} · {LOCAL_DISPATCH_RADIUS_KM} km canlı konum yarıçapı
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-emerald-500/12 text-[#00913B] text-[11px] font-extrabold shrink-0">
                      {t('max_detour_badge')}
                    </span>
                  </div>

                  {courierNearbyDetourJobs.length === 0 ? (
                    <div className="rounded-2xl bg-[#16161C] border border-white/10 p-5 text-center text-xs text-zinc-400">
                      Şu an yol üstünde uygun paket ilanı yok. Yeni ilan düştüğünde tek tıkla alabilirsiniz.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {courierNearbyDetourJobs.slice(0, 5).map(({ job, distKm, detourMin }) => (
                        <div
                          key={job.id}
                          className="rounded-2xl border border-white/10 bg-[#16161C] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-white truncate">
                                {job.origin.label} → {job.destination.label}
                              </div>
                              <div className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                                +{detourMin} dk sapma · {distKm.toFixed(1)} km uzak · {job.distanceKm.toFixed(1)} km rota
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-base font-extrabold font-mono text-[#00913B] tabular-nums">
                                {formatTL(job.offeredPriceTL)}
                              </div>
                            </div>
                          </div>
                          <div className="text-xs text-zinc-300">
                            {job.cargoDescription}
                            <TranslateTextButton text={job.cargoDescription} />
                          </div>
                          <button
                            type="button"
                            disabled={claimingJobId === job.id || !canGoOnline}
                            onClick={() => void handleClaimJob(job.id)}
                            className="w-full min-h-[42px] px-4 rounded-2xl bg-[#00B248] hover:bg-[#00913B] disabled:bg-white/15 text-white text-xs font-extrabold transition-colors"
                          >
                            {claimingJobId === job.id ? 'Alınıyor...' : t('claim_now')}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card B: Çanta Boşluğu Yüzdesi */}
                <div className="lg:col-span-5 bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-white">
                        {t('bag_empty_percent')}
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Yol üstü ek paketler için termal çanta boşluğunuzu tek tıkla güncelleyin
                      </p>
                    </div>
                    <span className="text-2xl font-extrabold font-mono text-[#00913B] tabular-nums">
                      %{emptyPercent}
                    </span>
                  </div>

                  <div className="w-full h-3 rounded-full bg-[#181820] overflow-hidden">
                    <div
                      className="h-full bg-[#00B248] transition-all duration-300"
                      style={{ width: `${emptyPercent}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-5 gap-1.5">
                    {[100, 75, 50, 25, 0].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => handleSetBagEmptyPercent(pct)}
                        className={`min-h-[40px] rounded-xl text-xs font-extrabold font-mono border transition-colors ${
                          Math.abs(emptyPercent - pct) <= 13
                            ? 'bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white border-[#0F172A]'
                            : 'bg-[#16161C] text-zinc-300 border-white/10 hover:border-[#D4AF37]/45'
                        }`}
                      >
                        %{pct}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 2. TİCARİ TAKSİ CARDS */}
            {isTaxiRole && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Card A: Havaalanı & Şehirlerarası Transferler */}
                <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
                    <div className="flex items-center gap-2">
                      <Plane className="w-5 h-5 text-[#0F172A]" strokeWidth={1.75} />
                      <h2 className="text-base font-extrabold text-white">
                        {t('airport_intercity_transfers')} ({taxiAirportTransfers.length})
                      </h2>
                    </div>
                  </div>
                  {taxiAirportTransfers.length === 0 ? (
                    <div className="rounded-2xl bg-[#16161C] border border-white/10 p-4 text-xs text-zinc-400">
                      Şu an açık havaalanı veya şehirlerarası transfer talebi bulunmuyor. Yeni talep geldiğinde anlık burada görünür.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {taxiAirportTransfers.slice(0, 4).map((job) => (
                        <div
                          key={job.id}
                          className="rounded-2xl border border-white/10 bg-[#16161C] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-white truncate">
                                {job.origin.label} → {job.destination.label}
                              </div>
                              <div className="text-[11px] text-zinc-400 font-mono">
                                {job.distanceKm.toFixed(1)} km · ~{job.durationMin} dk
                              </div>
                            </div>
                            <span className="text-base font-extrabold font-mono text-[#00913B] tabular-nums shrink-0">
                              {formatTL(job.offeredPriceTL)}
                            </span>
                          </div>
                          <div className="text-xs text-zinc-300">
                            {job.cargoDescription}
                            <TranslateTextButton text={job.cargoDescription} />
                          </div>
                          <button
                            type="button"
                            disabled={claimingJobId === job.id || !canGoOnline}
                            onClick={() => void handleClaimJob(job.id)}
                            className="w-full min-h-[40px] rounded-xl bg-[#00B248] hover:bg-[#00913B] disabled:bg-white/15 text-white text-xs font-extrabold"
                          >
                            {t('claim_now')}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card B: Acil Emanet & Paket Talepleri */}
                <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
                    <div className="flex items-center gap-2">
                      <Package className="w-5 h-5 text-[#00B248]" strokeWidth={1.75} />
                      <h2 className="text-base font-extrabold text-white">
                        {t('urgent_parcel_requests')} ({taxiUrgentParcels.length})
                      </h2>
                    </div>
                  </div>
                  {taxiUrgentParcels.length === 0 ? (
                    <div className="rounded-2xl bg-[#16161C] border border-white/10 p-4 text-xs text-zinc-400">
                      Şu an acil emanet veya paket talebi bulunmuyor. Tüm standart taksi talepleri için Görevlerim sekmesini kontrol edebilirsiniz.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {taxiUrgentParcels.slice(0, 4).map((job) => (
                        <div
                          key={job.id}
                          className="rounded-2xl border border-white/10 bg-[#16161C] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-white truncate">
                                {job.origin.label} → {job.destination.label}
                              </div>
                              <div className="text-xs text-zinc-400 mt-0.5">
                                {job.cargoDescription}
                              </div>
                              <TranslateTextButton text={job.cargoDescription} />
                            </div>
                            <span className="text-base font-extrabold font-mono text-[#00913B] tabular-nums shrink-0">
                              {formatTL(job.offeredPriceTL)}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={claimingJobId === job.id || !canGoOnline}
                            onClick={() => void handleClaimJob(job.id)}
                            className="w-full min-h-[40px] rounded-xl bg-[#00B248] hover:bg-[#00913B] disabled:bg-white/15 text-white text-xs font-extrabold"
                          >
                            {t('claim_now')}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 3. NAKLİYE / TIR ŞOFÖRÜ CARDS */}
            {isFreightRole && (
              <div className="space-y-4">
                {/* Card A: Açık Yük & İlan Havuzu */}
                <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
                    <div className="flex items-center gap-2">
                      <Truck className="w-5 h-5 text-[#00B248]" strokeWidth={1.75} />
                      <div>
                        <h2 className="text-base font-extrabold text-white">
                          {t('open_cargo_pool')} ({availableOpenJobs.length})
                        </h2>
                        <p className="text-xs text-zinc-400">
                          {sectorBannerInfo.title}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBottomTab('jobs')}
                      className="text-xs font-bold text-[#00913B] hover:underline shrink-0"
                    >
                      Tümünü Gör →
                    </button>
                  </div>

                  {availableOpenJobs.length === 0 ? (
                    <div className="rounded-2xl bg-[#16161C] border border-white/10 p-4 text-xs text-zinc-400">
                      Şu an aracınızın klasmanına ({VEHICLE_CLASS_LABELS[driverVehicleClass]}) uygun açık yük ilanı yok.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {availableOpenJobs.slice(0, 4).map((job) => (
                        <div
                          key={job.id}
                          className="rounded-2xl border border-white/10 bg-[#16161C] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-white truncate">
                                {job.origin.label} → {job.destination.label}
                              </div>
                              <div className="text-[11px] text-zinc-400 font-mono">
                                {job.distanceKm.toFixed(1)} km
                                {job.requestedKapakCount ? ` · ${job.requestedKapakCount} Kapak` : ''}
                              </div>
                            </div>
                            <span className="text-base font-extrabold font-mono text-[#00913B] tabular-nums shrink-0">
                              {formatTL(job.offeredPriceTL)}
                            </span>
                          </div>
                          <div className="text-xs text-zinc-300">
                            {job.cargoDescription}
                            <TranslateTextButton text={job.cargoDescription} />
                          </div>
                          <button
                            type="button"
                            disabled={claimingJobId === job.id || !canGoOnline}
                            onClick={() => void handleClaimJob(job.id)}
                            className="w-full min-h-[40px] rounded-xl bg-[#00B248] hover:bg-[#00913B] disabled:bg-white/15 text-white text-xs font-extrabold"
                          >
                            {t('claim_now')}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card B: Dorse Kapak Doluluğu & Kalan Tonaj */}
                <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-white">
                        {t('trailer_kapak_occupancy')}
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Dolu / Boş bölmeleri tıklayarak canlı güncelleyin
                      </p>
                    </div>
                    <div className="px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs font-extrabold font-mono text-[#00913B] tabular-nums">
                      {t('remaining_tonnage')}: {remainingTonnage} / {maxTonnage} ton
                    </div>
                  </div>
                  <VehicleKapakVisualizer
                    interactive
                    vehicleClass={driverVehicleClass}
                    capacityState={driver.capacityState}
                    onSaveCapacity={onUpdateCapacity}
                  />
                </div>
              </div>
            )}

            {/* Preserved Branch-Specific Analytics Strip */}
            <div className="bg-[#111114] border border-white/10 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B1315]">
                  <BarChart3 className="w-4 h-4 text-[#00B248]" strokeWidth={1.75} />
                  <span>{branchAnalytics.title}</span>
                </div>
                <span className="text-[11px] font-semibold text-zinc-400">
                  Klasman Kilitli: {VEHICLE_CLASS_LABELS[driverVehicleClass]}
                </span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {branchAnalytics.items.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-2xl bg-[#16161C] border border-white/10 px-3.5 py-3"
                  >
                    <div className="text-[11px] font-semibold text-zinc-400">{item.label}</div>
                    <div className="text-lg font-extrabold font-mono text-[#0B1315] tabular-nums mt-0.5">
                      {item.value}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">{item.sub}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* BOTTOM PURPLE / NAVY VIP CARD: 'Sanayi & Yakıt İndirim Kodum' */}
            <div className="rounded-[28px] bg-gradient-to-br from-[#1E1B4B] via-[#312E81] to-[#0F172A] text-white p-5 sm:p-6 shadow-md border border-indigo-400/20">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-indigo-200 uppercase tracking-wider">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.75} />
                    <span>VIP Kurumsal Avantaj</span>
                  </div>
                  <h2 className="text-lg font-extrabold tracking-tight flex items-center gap-2">
                    <Fuel className="w-5 h-5 text-[#00C853] shrink-0" strokeWidth={1.75} />
                    <span>{t('vip_discount_title')}</span>
                  </h2>
                  <p className="text-xs text-indigo-200/90 max-w-xl leading-relaxed">
                    {t('vip_discount_sub')}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 bg-white/10 border border-white/15 rounded-2xl px-4 py-3 shrink-0">
                  <div>
                    <div className="text-[10px] text-indigo-200 uppercase font-semibold">
                      %8 Yakıt &amp; %15 Bakım
                    </div>
                    <div className="text-base font-extrabold font-mono tracking-wider text-white">
                      {vipCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyVipCode}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#111114] text-[#1E1B4B] hover:bg-indigo-500/12 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {copiedVipCode ? (
                      <Check className="w-3.5 h-3.5 text-[#00913B]" strokeWidth={2} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>{copiedVipCode ? t('copied') : t('copy_code')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================= TAB 2: GÖREVLERİM (LIVE MAP, ACTIVE TRIP, OPEN OFFERS, ACCOUNTING) ========================= */}
        {bottomTab === 'jobs' && (
          <div className="space-y-5">
            {/* HERO LIVE DISPATCH MAP + ACTIVE TRIP OR OPEN OFFERS FEED */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Dominant Live Driver Operations Map */}
        <div className="lg:col-span-7 space-y-3">
          <LiveOperationsMap
            drivers={[driver]}
            driverOnlyId={driver.id}
            origin={myActiveBooking?.origin ?? null}
            destination={myActiveBooking?.destination ?? null}
            activeBooking={myActiveBooking}
            selectedDriverId={driver.id}
            heightClassName="h-[460px] lg:h-[580px]"
          />

          <div className="bg-[#111114] border border-white/10 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-zinc-400 font-mono tabular-nums">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  liveGpsActive ? 'bg-[#00B248] animate-pulse' : 'bg-slate-400'
                }`}
              />
              <span>
                {liveGpsActive ? 'Gerçek GPS Canlı:' : 'Konum:'} {driver.location.lat.toFixed(5)},{' '}
                {driver.location.lng.toFixed(5)} · ±{driver.gpsAccuracyMeters}m
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAutoLiveGps((prev) => !prev)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  autoLiveGps
                    ? 'bg-[#14141A] text-white border-[#0B1315]'
                    : 'bg-[#16161C] text-zinc-300 border-white/10 hover:bg-white/[0.06]'
                }`}
              >
                {autoLiveGps ? 'Otomatik GPS Yayını Açık' : 'Otomatik GPS Kapalı'}
              </button>

              <button
                type="button"
                onClick={handleSyncBrowserGps}
                disabled={syncingGps}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 text-[#00913B] font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                {syncingGps ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5" />
                )}
                <span>Konumu Şimdi Eşitle</span>
              </button>
            </div>
          </div>
          {gpsStatusNote && (
            <div className="text-xs font-semibold text-[#00913B] px-1">{gpsStatusNote}</div>
          )}
        </div>

        {/* Right Side: Live Active Trip Panel OR Live Open Customer Offers & Dispatch Waiting Card */}
        <div className="lg:col-span-5 space-y-4">
          {myActiveBooking ? (
            <ActiveTripPanel
              booking={myActiveBooking}
              viewerRole="driver"
              onSendMessage={onSendMessage}
              onVerifyPinAndComplete={onVerifyPinAndComplete}
              onCompleteWithoutPin={onCompleteWithoutPin}
              onUpdateBookingStatus={onUpdateBookingStatus}
              onUploadBookingPhoto={onUploadBookingPhoto}
              onDeleteBookingPhoto={onDeleteBookingPhoto}
              onTriggerSos={onTriggerSos}
              onOpenRatingModal={onOpenRatingModal}
              onDismissCompleted={onDismissCompleted}
            />
          ) : (
            <>
              {/* LIVE OPEN CUSTOMER CARGO / PACKAGE OFFERS POOL (First-Come-First-Served) */}
              <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/8">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-extrabold text-[#0B1315]">
                        Açık Müşteri İlanları & Teklifleri ({availableOpenJobs.length})
                      </h2>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      {isIntercityDriver
                        ? 'Şehirler arası nakliye ilanları 15 km sınırından muaftır ve Türkiye genelinden buraya düşer. İlk kabul eden işi alır.'
                        : `Canlı konumunuza en fazla ${LOCAL_DISPATCH_RADIUS_KM} km mesafedeki uygun ilanlar yakınlık sırasıyla anında buraya düşer. Başka illerdeki paketler gizlenir.`}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-2xl bg-[#00B248]/10 text-[#00913B] flex items-center justify-center shrink-0">
                    <Megaphone className="w-5 h-5" />
                  </div>
                </div>

                {availableOpenJobs.length === 0 ? (
                  <div className="rounded-2xl bg-[#16161C] border border-white/10 p-4 text-xs text-zinc-400 leading-relaxed">
                    {isIntercityDriver
                      ? 'Şu an uygun açık nakliye ilanı bulunmuyor. Yeni bir şehirler arası yük yayınlandığında anlık olarak burada belirecektir.'
                      : `Canlı konumunuza ${LOCAL_DISPATCH_RADIUS_KM} km yarıçap içinde açık müşteri ilanı bulunmuyor. Yakınınızda yeni bir ilan yayınlandığında anlık olarak burada belirecektir.`}
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[420px] overflow-y-auto pr-0.5">
                    {availableOpenJobs.map((job) => (
                      <div
                        key={job.id}
                        className="rounded-2xl border border-emerald-500/30 bg-emerald-500/12 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-[#00913B] flex flex-wrap items-center gap-1.5">
                              <Package className="w-3.5 h-3.5 shrink-0" />
                              <span>{SERVICE_TYPE_LABELS[job.serviceType]} İlanı</span>
                              {job.nakliyeSpecialty && (
                                <>
                                  <span>·</span>
                                  <span className="text-white">
                                    {NAKLIYE_SPECIALTY_LABELS[job.nakliyeSpecialty]}
                                  </span>
                                </>
                              )}
                              {job.requestedKapakCount && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono text-white">
                                    {job.requestedKapakCount} Kapak
                                  </span>
                                </>
                              )}
                              {typeof job.distanceFromDriverKm === 'number' && (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-0.5 font-mono text-[#0B1315] font-extrabold">
                                    <Navigation className="w-3 h-3 text-[#00B248]" />
                                    Size {job.distanceFromDriverKm.toFixed(1)} km
                                  </span>
                                </>
                              )}
                              <span>·</span>
                              <span className="font-mono text-zinc-400">{job.createdAt}</span>
                            </div>
                            <div className="text-sm font-extrabold text-white mt-0.5 truncate">
                              {job.customerName}
                              <span className="ml-2 text-xs font-bold text-amber-600 inline-flex items-center gap-0.5">
                                <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                {job.customerRating.toFixed(1)}
                              </span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-xl font-extrabold font-mono text-[#00913B] tabular-nums leading-none">
                              {formatTL(job.offeredPriceTL)}
                            </div>
                            <div className="text-[10px] font-semibold text-zinc-400 mt-1">
                              %0 Komisyon
                            </div>
                          </div>
                        </div>

                        <div className="text-xs text-zinc-300 space-y-1">
                          <div>
                            <strong className="text-white">Güzergah:</strong> {job.origin.label}{' '}
                            → {job.destination.label} ({job.distanceKm.toFixed(1)} km · ~
                            {job.durationMin} dk)
                          </div>
                          <div>
                            <strong className="text-white">Yük / Paket:</strong>{' '}
                            {job.cargoDescription}
                            <TranslateTextButton text={job.cargoDescription} />
                          </div>
                          {job.detailsSummary && (
                            <div className="text-[11px] text-zinc-400">{job.detailsSummary}</div>
                          )}
                        </div>

                        {(job.cargoPhotoDataUrl || job.cargoDocumentName || job.cargoDocumentDataUrl) && (
                          <div className="space-y-2 pt-1">
                            <div className="text-[11px] font-extrabold text-emerald-200">
                              Onay Öncesi Yük Fotoğrafı &amp; Belge Önizleme
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {job.cargoPhotoDataUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      url: job.cargoPhotoDataUrl!,
                                      title: `${job.customerName} — Yük Fotoğrafı`,
                                    })
                                  }
                                  className="relative group rounded-xl overflow-hidden border border-emerald-500/30 block text-left"
                                >
                                  <img
                                    src={job.cargoPhotoDataUrl}
                                    alt="Müşteri yük fotoğrafı"
                                    className="w-full h-32 object-cover group-hover:scale-[1.02] transition-transform"
                                  />
                                  <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-lg bg-slate-950/75 text-white text-[10px] font-bold inline-flex items-center gap-1">
                                    <ZoomIn className="w-3 h-3" />
                                    Büyüt
                                  </span>
                                </button>
                              )}

                              {(job.cargoDocumentName || job.cargoDocumentDataUrl) && (
                                <div className="rounded-xl border border-emerald-500/30 bg-[#111114] p-2.5 flex flex-col justify-between gap-2">
                                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                                    <FileText className="w-4 h-4 text-[#00B248] shrink-0" />
                                    <span className="truncate">
                                      {job.cargoDocumentName || 'Ekli Yük Belgesi'}
                                    </span>
                                  </div>
                                  {job.cargoDocumentDataUrl?.startsWith('data:image/') ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLightboxImage({
                                          url: job.cargoDocumentDataUrl!,
                                          title: job.cargoDocumentName || 'Müşteri Belgesi',
                                        })
                                      }
                                      className="text-xs font-bold text-[#00913B] hover:underline text-left inline-flex items-center gap-1"
                                    >
                                      <ZoomIn className="w-3.5 h-3.5" />
                                      Belgeyi Önizle
                                    </button>
                                  ) : job.cargoDocumentDataUrl ? (
                                    <a
                                      href={job.cargoDocumentDataUrl}
                                      download={job.cargoDocumentName || 'yuk-belgesi.pdf'}
                                      className="text-xs font-bold text-[#00913B] hover:underline"
                                    >
                                      Belgeyi İndir
                                    </a>
                                  ) : (
                                    <span className="text-[11px] text-zinc-400">Belge eklendi</span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Pre-Claim Messaging Before Taking the Load */}
                        <div className="pt-2 border-t border-emerald-500/30 space-y-2">
                          <div className="text-[11px] font-bold text-emerald-200 flex items-center gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5 text-[#00913B]" />
                            <span>
                              Yükü Almadan Önce Mesajlaşma ({job.messages?.length ?? 0})
                            </span>
                          </div>
                          {job.messages && job.messages.length > 0 && (
                            <div className="bg-[#111114] border border-emerald-500/30 rounded-xl p-2 space-y-1 max-h-28 overflow-y-auto">
                              {job.messages.map((m) => (
                                <div key={m.id} className="text-[11px] text-zinc-100 leading-snug">
                                  <span className="font-bold text-white">
                                    {m.senderName} ({m.senderRole === 'driver' ? 'Şoför' : 'Müşteri'}):{' '}
                                  </span>
                                  <span>
                                    {m.quickStatusKey ? tQuickStatus(m.quickStatusKey) : m.text}
                                  </span>
                                  <span className="text-[10px] text-slate-400 ml-1 font-mono">
                                    {m.timestamp}
                                  </span>
                                  {!m.quickStatusKey && <TranslateTextButton text={m.text} />}
                                </div>
                              ))}
                            </div>
                          )}
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const draft = (openJobChatDrafts[job.id] ?? '').trim();
                              if (!draft) return;
                              void onSendOpenJobMessage(job.id, draft);
                              setOpenJobChatDrafts((prev) => ({ ...prev, [job.id]: '' }));
                            }}
                            className="flex gap-1.5"
                          >
                            <input
                              type="text"
                              value={openJobChatDrafts[job.id] ?? ''}
                              onChange={(e) =>
                                setOpenJobChatDrafts((prev) => ({
                                  ...prev,
                                  [job.id]: e.target.value,
                                }))
                              }
                              placeholder="Kabul etmeden önce soru sorun (kat, ölçü, saat)..."
                              className="flex-1 min-h-[38px] px-3 rounded-xl border border-emerald-500/30 bg-[#111114] text-xs text-white focus:outline-none focus:border-[#00B248]"
                            />
                            <button
                              type="submit"
                              className="min-h-[38px] px-3 rounded-xl bg-[#14141A] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                            >
                              <Send className="w-3 h-3" />
                              <span>Sor</span>
                            </button>
                          </form>
                        </div>

                        <button
                          type="button"
                          disabled={claimingJobId === job.id || !canGoOnline}
                          onClick={() => void handleClaimJob(job.id)}
                          className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] disabled:bg-white/15 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            {claimingJobId === job.id
                              ? 'Üzerinize Alınıyor...'
                              : 'Kabul Et ve Üzerime Al (İlk Kabul Edende Kalır)'}
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Direct Dispatch Waiting Status Card */}
              <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/8">
                  <div>
                    <h2 className="text-base font-extrabold text-[#0B1315]">
                      Doğrudan Talepler & Canlı Yayın
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      Bir müşteri sizi doğrudan seçtiğinde yük bilgileri ve Onayla / Reddet ekranı anlık burada açılır.
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-2xl bg-[#181820] text-[#0B1315] flex items-center justify-center shrink-0">
                    <BellRing className="w-5 h-5" />
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[#16161C] border border-white/10 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Yayın Durumu</span>
                    <span
                      className={`font-extrabold ${
                        driver.isOnline && canGoOnline ? 'text-[#00913B]' : 'text-[#E5C158]'
                      }`}
                    >
                      {driver.isOnline && canGoOnline
                        ? 'Müşteri Haritasında Canlı'
                        : 'Pasif (İş Almak İçin Çevrimiçi Olun)'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Aktif Km Tarifeniz</span>
                    <span className="font-mono font-bold text-[#0B1315] tabular-nums">
                      {formatTL(driver.pricePerKm)}/km
                      {driver.baseFee > 0 ? ` + ${formatTL(driver.baseFee)} açılış` : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Minimum Kısa Mesafe</span>
                    <span className="font-mono font-bold text-[#0B1315] tabular-nums">
                      {driver.minFare && driver.minFare > 0 ? formatTL(driver.minFare) : 'Yok'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Gece Tarifesi (22:00–06:00)</span>
                    <span className="font-mono font-bold text-[#0B1315] tabular-nums">
                      {driver.nightTariffPercent ? `+%${driver.nightTariffPercent}` : 'Standart (%0)'}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
          </div>

          {/* Interactive Kapak / Vehicle Occupancy Visualizer (Live Published to Customers & Fleet) */}
          <VehicleKapakVisualizer
            interactive
            vehicleClass={driverVehicleClass}
            capacityState={driver.capacityState}
            onSaveCapacity={onUpdateCapacity}
            title={`Canlı Araç Doluluk & Kapak Yönetimi (${VEHICLE_CLASS_LABELS[driverVehicleClass]})`}
          />
          </div>
        )}

        {/* ========================= TAB 3: PROFİLİM (TARİFE, ABONELİK, FİLO, DİSİPLİN, 4 DİL & ÇIKIŞ) ========================= */}
        {bottomTab === 'profile' && (
          <div className="space-y-5">
            {/* 4-Language Switcher Card */}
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

            {/* Universal 5-Document KYC Status Summary */}
            <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                  <ShieldCheck className="w-5 h-5 text-[#00B248]" strokeWidth={1.75} />
                  <span>Evrensel Güvenlik &amp; 5 Zorunlu Belge Durumu</span>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-xl text-xs font-extrabold ${
                    driver.approvalStatus === 'approved'
                      ? 'bg-emerald-500/12 text-[#00913B]'
                      : 'bg-amber-500/12 text-[#E5C158]'
                  }`}
                >
                  {driver.approvalStatus === 'approved' ? 'Admin Onaylı' : 'Onay Bekliyor'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-zinc-400">
                <div className="rounded-xl bg-[#16161C] border border-white/10 p-2.5">
                  <div className="font-bold text-white">Kimlik Ön/Arka</div>
                  <div className="truncate">
                    {driver.documents.idFrontName
                      ? `${driver.documents.idFrontName} / ${driver.documents.idBackName || 'Arka'}`
                      : 'Yüklendi'}
                  </div>
                </div>
                <div className="rounded-xl bg-[#16161C] border border-white/10 p-2.5">
                  <div className="font-bold text-white">e-Devlet Adli Sicil</div>
                  <div className="truncate">{driver.documents.criminalRecordName || 'Yüklendi'}</div>
                </div>
                <div className="rounded-xl bg-[#16161C] border border-white/10 p-2.5">
                  <div className="font-bold text-white">Ehliyet</div>
                  <div className="truncate">{driver.documents.licenseName || 'Yüklendi'}</div>
                </div>
                <div className="rounded-xl bg-[#16161C] border border-white/10 p-2.5">
                  <div className="font-bold text-white">Araç Ruhsatı</div>
                  <div className="truncate">{driver.documents.registrationName || 'Yüklendi'}</div>
                </div>
              </div>
            </div>

      {/* Main 3-Column Professional Tariff, Subscription & Discipline Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Column 1: Upgraded Professional Dynamic Tariff Editor (Driver Sets Own Price) */}
        <form
          onSubmit={handleSaveTariff}
          className="lg:col-span-5 bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/8">
            <div className="flex items-center gap-2">
              <Sliders className="w-5 h-5 text-[#00B248]" />
              <h2 className="text-base font-extrabold text-[#0B1315]">
                Profesyonel Şoför Tarife Girişi
              </h2>
            </div>
            <span className="text-xs font-extrabold text-[#00913B]">%0 Komisyon</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                Km Başı (TL/km)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={pricePerKm}
                onChange={(e) => setPricePerKm(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-2xl border border-white/15 font-mono text-sm font-bold text-[#0B1315] focus:outline-none focus:border-[#00B248] tabular-nums"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                Açılış Ücreti (TL)
              </label>
              <input
                type="number"
                min={0}
                step="5"
                value={baseFee}
                onChange={(e) => setBaseFee(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-2xl border border-white/15 font-mono text-sm font-bold text-[#0B1315] focus:outline-none focus:border-[#00B248] tabular-nums"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                Minimum Ücret (TL)
              </label>
              <input
                type="number"
                min={0}
                step="10"
                value={minFare}
                onChange={(e) => setMinFare(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-2xl border border-white/15 font-mono text-sm font-bold text-[#0B1315] focus:outline-none focus:border-[#00B248] tabular-nums"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                Yükleme Desteği (TL)
              </label>
              <input
                type="number"
                min={0}
                step="10"
                value={loadingFee}
                onChange={(e) => setLoadingFee(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-2xl border border-white/15 font-mono text-sm font-bold text-[#0B1315] focus:outline-none focus:border-[#00B248] tabular-nums"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                Bekleme (TL/dk)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={waitingFeePerMin}
                onChange={(e) => setWaitingFeePerMin(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-2xl border border-white/15 font-mono text-sm font-bold text-[#0B1315] focus:outline-none focus:border-[#00B248] tabular-nums"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-zinc-400 flex items-center gap-1 mb-1">
                <Moon className="w-3 h-3 text-zinc-400" />
                Gece Tarifesi
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#181820] rounded-2xl min-h-[44px]">
                {NIGHT_TARIFF_OPTIONS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setNightTariffPercent(pct)}
                    className={`rounded-xl text-[11px] font-extrabold transition-colors tabular-nums ${
                      nightTariffPercent === pct
                        ? 'bg-[#14141A] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {pct === 0 ? '%0' : `+%${pct}`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Transparent Multi-Distance Customer Calculation Preview */}
          <div className="bg-[#16161C] border border-white/10 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#0B1315]">
                Canlı Müşteri Ücret Önizlemesi (Net Kazancınız)
              </span>
              <span className="text-[11px] text-zinc-400">İlk 5 dk bekleme ücretsiz</span>
            </div>
            <div className="divide-y divide-white/10/70 text-xs">
              {samplePreviews.map(({ km, day, night }) => (
                <div key={km} className="py-2 flex items-center justify-between gap-2">
                  <div className="text-zinc-400 font-medium">
                    <span className="font-mono font-bold text-[#0B1315] tabular-nums">
                      {km} km
                    </span>{' '}
                    rota
                    {day.minFareApplied && (
                      <span className="ml-1.5 text-[10px] font-bold text-[#E5C158]">
                        (Min. tarife)
                      </span>
                    )}
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="font-extrabold text-[#00913B]">{formatTL(day.totalPrice)}</span>
                    {nightTariffPercent > 0 && (
                      <span className="ml-2 text-[11px] text-zinc-400">
                        Gece: {formatTL(night.totalPrice)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-zinc-400 block mb-1">
              Doğrudan Ödeme IBAN Bilgisi (FAST / Havale)
            </label>
            <input
              type="text"
              value={iban}
              onChange={(e) => setIban(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-2xl border border-white/15 font-mono text-xs text-[#0B1315] focus:outline-none focus:border-[#00B248]"
            />
          </div>

          {isTaxiRole && (
            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1">
                Ticari Taksi Durağı / Çalışma Bölgesi
              </label>
              <input
                type="text"
                value={taxiStandName}
                onChange={(e) => setTaxiStandName(e.target.value)}
                placeholder="Örn: Kadıköy Rıhtım Taksi Durağı"
                className="w-full min-h-[44px] px-3 rounded-2xl border border-white/15 text-xs text-[#0B1315] focus:outline-none focus:border-[#00B248]"
              />
            </div>
          )}

          <div>
            <div className="text-xs font-bold text-zinc-400 mb-2">
              Kabul Edilen Doğrudan Ödeme Yöntemleri
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_PAYMENT_METHODS.map((method) => {
                const selected = paymentMethods.includes(method);
                return (
                  <button
                    key={method}
                    type="button"
                    onClick={() => togglePaymentMethod(method)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-2xl text-xs font-bold border transition-colors ${
                      selected
                        ? 'bg-[#14141A] text-white border-[#0B1315]'
                        : 'bg-[#111114] text-zinc-300 border-white/10 hover:bg-white/[0.06]'
                    }`}
                  >
                    {method}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-sm font-extrabold transition-colors shadow-sm"
          >
            Tarifeyi Güncelle ve Müşterilere Canlı Yansıt
          </button>

          {savedNotice && (
            <div className="flex items-center gap-2 text-xs font-bold text-[#00913B]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Yeni tarifeniz anında güncellendi; müşteri ekranında canlı olarak geçerlidir.
            </div>
          )}
        </form>

        {/* Column 2: Subscription (60 Days Free Trial + 500 TL/Month) & GPS Security */}
        <div className="lg:col-span-4 space-y-5">
          {/* Subscription Card */}
          <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/8">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-[#0B1315]" />
                <h2 className="text-base font-extrabold text-[#0B1315]">Hizmet Veren Aboneliği</h2>
              </div>
              <span className="font-mono text-xs font-bold text-zinc-300">500 TL / Ay</span>
            </div>

            <div className="space-y-1">
              <div className="text-xs text-zinc-400">Güncel Abonelik Durumu</div>
              <div className="text-lg font-extrabold text-[#0B1315]">
                {driver.subscriptionStatus === 'trial' && driver.trialDaysLeft > 0 && (
                  <span className="text-[#00913B]">
                    2 Ay Ücretsiz Deneme · {driver.trialDaysLeft} Gün Kaldı
                  </span>
                )}
                {driver.subscriptionStatus === 'active' && (
                  <span className="text-[#00913B]">Aktif Abonelik (Aylık 500 TL Ödendi)</span>
                )}
                {(driver.subscriptionStatus === 'expired' ||
                  (driver.subscriptionStatus === 'trial' && driver.trialDaysLeft <= 0)) && (
                  <span className="text-red-300">Süresi Doldu — Otomatik Pasif (Haritadan Gizli)</span>
                )}
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed pt-1">
                Evrak onayı sonrası ilk <strong>60 gün ücretsiz</strong>dir. Deneme bitiminde aylık sabit <strong>500 TL</strong> ödeme yapılır; gecikmede hesap haritadan gizlenir, ödeme anında yeniden açılır.
              </p>
            </div>

            {driver.subscriptionStatus === 'trial' && (
              <div>
                <div className="flex justify-between text-[11px] font-mono text-zinc-400 mb-1 tabular-nums">
                  <span>Kalan Ücretsiz Süre</span>
                  <span>{driver.trialDaysLeft} / 60 gün</span>
                </div>
                <div className="w-full h-2 bg-[#181820] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#00B248] transition-all"
                    style={{ width: `${Math.min(100, (driver.trialDaysLeft / 60) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 pt-1">
              {driver.subscriptionStatus === 'expired' ? (
                <button
                  type="button"
                  onClick={() => onPaySubscription(driver.id)}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold transition-colors"
                >
                  500 TL Abonelik Öde ve Hesabı Anında Aktifleştir
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onPaySubscription(driver.id)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-2xl bg-[#14141A] hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                >
                  500 TL Aylık Aboneliğe Geç / Yenile
                </button>
              )}
            </div>
          </div>

          {/* Live GPS Heartbeat & Fake GPS Security Control */}
          <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/8">
              <div className="flex items-center gap-2">
                <Radar className="w-5 h-5 text-[#00B248]" />
                <h2 className="text-base font-extrabold text-[#0B1315]">Sahte Konum Koruması</h2>
              </div>
              <span className="font-mono text-xs text-zinc-400">Otomatik</span>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400 inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-zinc-400" />
                GPS Güvenlik Durumu:
              </span>
              <span
                className={`font-extrabold ${
                  driver.fakeGpsDetected ? 'text-red-300' : 'text-[#00913B]'
                }`}
              >
                {driver.fakeGpsDetected ? 'İHLAL TESPİT EDİLDİ' : 'Doğrulandı'}
              </span>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Sistem, çevrimiçi sürüş sırasında cihaz GPS koordinatlarındaki olağandışı konum sıçramalarını (Fake GPS / Mock Location) anlık denetler.
            </p>

            {driver.fakeGpsDetected && (
              <button
                type="button"
                onClick={() => onToggleFakeGps(driver.id, false)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/12 text-[#00913B] hover:bg-emerald-500/20 text-xs font-bold transition-colors"
              >
                Gerçek Konuma Dön ve Korumayı Sıfırla
              </button>
            )}
          </div>

          {/* Fleet Company Linking Card */}
          <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#0B1315]" />
                <h2 className="text-base font-extrabold text-[#0B1315]">Filo Şirketi Bağlantısı</h2>
              </div>
              <span className="text-[11px] font-semibold text-zinc-400">Opsiyonel</span>
            </div>

            {driver.fleetCompanyId ? (
              <div className="space-y-2.5">
                <div className="p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-200 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>Bağlı Filo:</span>
                    <strong>{driver.fleetCompanyName ?? 'Filo Şirketi'}</strong>
                    {driver.fleetCompanySector && (
                      <span className="px-2 py-0.5 rounded-md bg-[#14141A] text-[#00C853] text-[10px] font-extrabold">
                        {FLEET_SECTOR_LABELS[driver.fleetCompanySector]}
                      </span>
                    )}
                  </div>
                  {driver.fleetCompensation && driver.fleetCompensation.model !== 'none' && (
                    <div className="pt-1 border-t border-emerald-500/30 text-[11px] font-bold text-emerald-200">
                      Anlaşma: {formatFleetCompensationSummary(driver.fleetCompensation)}
                      {driver.hasCustomFleetTerms ? ' (Size Özel)' : ''}
                      {driver.fleetCompensation.note && (
                        <div className="font-normal text-[#00D256] mt-0.5">
                          {driver.fleetCompensation.note}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="text-[11px] text-[#00D256]">
                    Canlı konumunuz ve sefer verileriniz filo yöneticinizle paylaşılır.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={joiningFleet}
                  onClick={async () => {
                    setJoiningFleet(true);
                    try {
                      await onJoinFleet('');
                    } finally {
                      setJoiningFleet(false);
                    }
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-white/15 hover:bg-white/[0.06] text-xs font-bold text-zinc-300"
                >
                  Filo Bağlantısından Ayrıl
                </button>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!fleetCodeInput.trim()) return;
                  setJoiningFleet(true);
                  try {
                    await onJoinFleet(fleetCodeInput.trim().toUpperCase());
                    setFleetCodeInput('');
                  } finally {
                    setJoiningFleet(false);
                  }
                }}
                className="space-y-2.5"
              >
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Bir filo veya araç kiralama şirketine bağlı çalışıyorsanız kendi sektörünüze uygun davet kodunu (Örn: TK-XXXX, KR-XXXX, EE-XXXX, NK-XXXX) girin.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={fleetCodeInput}
                    onChange={(e) => setFleetCodeInput(e.target.value.toUpperCase())}
                    placeholder="Örn: TK-7K2M"
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-white/15 font-mono text-xs uppercase text-white focus:outline-none focus:border-[#00B248]"
                  />
                  <button
                    type="submit"
                    disabled={joiningFleet || !fleetCodeInput.trim()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#14141A] hover:bg-slate-800 disabled:bg-white/15 text-white text-xs font-bold whitespace-nowrap"
                  >
                    {joiningFleet ? '...' : 'Bağlan'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Column 3: 5-Warning Discipline & Son Hak Status */}
        <div className="lg:col-span-3 bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/8">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0B1315]" />
              <h2 className="text-base font-extrabold text-[#0B1315]">5 Uyarı Disiplini</h2>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-100 font-mono tabular-nums">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
              {driver.rating.toFixed(1)}
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400 font-medium">Uyarı Sayacı</span>
              <span className="font-mono font-bold text-[#0B1315] tabular-nums">
                {driver.warningsCount} / 5
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((idx) => (
                <div
                  key={idx}
                  className={`h-2.5 rounded-sm ${
                    idx <= driver.warningsCount
                      ? driver.warningsCount >= 5
                        ? 'bg-red-600'
                        : driver.warningsCount >= 4
                        ? 'bg-amber-500'
                        : 'bg-[#14141A]'
                      : 'bg-[#181820]'
                  }`}
                />
              ))}
            </div>
            <div className="text-xs font-bold pt-1">
              Durum:{' '}
              {driver.accountStatus === 'active' && (
                <span className="text-[#00913B]">Aktif Hesap</span>
              )}
              {driver.accountStatus === 'blocked' && (
                <span className="text-[#E5C158]">Bloke (Özür Onayı Bekleniyor)</span>
              )}
              {driver.accountStatus === 'last_chance' && (
                <span className="text-[#E5C158]">Son Hak Aktif (1 İhlal = Kalıcı Ban)</span>
              )}
              {driver.accountStatus === 'banned' && (
                <span className="text-red-300">Kalıcı Banlandı</span>
              )}
            </div>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            3 yıldızın altında (1 veya 2★) alınan her puan <strong>+1 uyarı</strong> ekler. 5. uyarıda hesap bloke olur ve tam ekran <strong>Özür Metni</strong> açılır.
          </p>

          <div className="pt-2 border-t border-white/8 space-y-2">
            <div className="text-xs font-bold text-zinc-400">
              Uyarı Kayıtları ({driver.warningHistory.length})
            </div>
            {driver.warningHistory.length === 0 ? (
              <div className="text-xs text-slate-400">Hiç uyarı kaydı bulunmuyor.</div>
            ) : (
              <div className="divide-y divide-white/8 max-h-48 overflow-y-auto">
                {driver.warningHistory.map((w) => (
                  <div key={w.id} className="py-2 text-xs">
                    <div className="font-semibold text-zinc-100">{w.reason}</div>
                    <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
                      {w.stars}★ · {w.givenBy} · {w.date}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
          </div>
        )}

      {/* Daily Accounting, Past Jobs Archive & Customer Reviews Grid (Visible in Görevlerim Tab) */}
      {bottomTab === 'jobs' && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Daily Accounting & Past Records (8 cols) */}
        <div className="lg:col-span-8 bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/8">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-[#00B248]/10 text-[#00913B] flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#0B1315]">
                  Ön Muhasebe · Gelir / Gider Dengesi &amp; İş Arşivi
                </h2>
                <p className="text-xs text-zinc-400">
                  İsteğe bağlı gider kaydı, net kâr hesabı ve muhasebeciniz için fotoğraflı PDF / CSV dökümü
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#181820] rounded-xl">
                {(
                  [
                    { id: 'today', label: 'Bugün' },
                    { id: 'week', label: 'Son 7 Gün' },
                    { id: 'all', label: 'Tümü' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAccountingPeriod(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      accountingPeriod === tab.id
                        ? 'bg-[#14141A] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportAccountingPdf()}
                className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#00B248] hover:bg-[#00913B] disabled:bg-slate-400 text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm transition-colors"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                <span>{exportingPdf ? 'PDF Hazırlanıyor...' : 'Muhasebeci PDF'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportAccountingCsv}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-white/15 bg-[#111114] hover:bg-white/[0.06] text-xs font-bold text-zinc-100 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#00913B]" />
                <span>Muhasebeci CSV</span>
              </button>
            </div>
          </div>

          {/* 4-Card Income / Expense / Net Profit Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/30 p-3.5">
              <div className="text-[11px] font-semibold text-emerald-200">Dönem Geliri</div>
              <div className="text-xl font-extrabold font-mono text-[#00913B] tabular-nums mt-1">
                {formatTL(periodEarningsTL)}
              </div>
              <div className="text-[10px] text-[#00D256] mt-0.5">
                {filteredAccountingBookings.length} iş · Bugün: {formatTL(todayEarningsTL)}
              </div>
            </div>

            <div className="rounded-2xl bg-red-500/12 border border-red-500/35 p-3.5">
              <div className="text-[11px] font-semibold text-red-200">Dönem Gideri</div>
              <div className="text-xl font-extrabold font-mono text-red-300 tabular-nums mt-1">
                -{formatTL(periodExpensesTL)}
              </div>
              <div className="text-[10px] text-red-300 mt-0.5">
                {filteredExpenses.length} gider kaydı (İsteğe bağlı)
              </div>
            </div>

            <div className="rounded-2xl bg-[#14141A] text-white p-3.5">
              <div className="text-[11px] font-semibold text-slate-300">Net Kâr (Gelir − Gider)</div>
              <div
                className={`text-xl font-extrabold font-mono tabular-nums mt-1 ${
                  periodNetProfitTL >= 0 ? 'text-[#00C853]' : 'text-red-400'
                }`}
              >
                {formatTL(periodNetProfitTL)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">%0 Platform Komisyonu</div>
            </div>

            <div className="rounded-2xl bg-[#16161C] border border-white/10 p-3.5">
              <div className="text-[11px] font-semibold text-zinc-400">Toplam Mesafe</div>
              <div className="text-xl font-extrabold font-mono text-white tabular-nums mt-1">
                {totalDistanceKm.toFixed(1)} km
              </div>
              <div className="text-[10px] text-zinc-400 mt-0.5">
                Genel Gelir: {formatTL(totalEarningsTL)}
              </div>
            </div>
          </div>

          {/* Optional Driver Expense Entry (Collapsed by default, driver enters only if desired) */}
          <div className="rounded-2xl border border-white/10 bg-[#16161C] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-white">
                  Gider Defteri (Yakıt, Bakım, Köprü/Otoyol, Sigorta vb. — İsteğe Bağlı)
                </div>
                <div className="text-[11px] text-zinc-400">
                  İsterseniz masraflarınızı girin; gelir-gider dengeniz otomatik hesaplansın ve muhasebecinizle kolayca teyitleşin.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseForm((prev) => !prev)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#14141A] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-[#00C853]" />
                <span>{showExpenseForm ? 'Formu Kapat' : 'Gider Ekle'}</span>
              </button>
            </div>

            {showExpenseForm && (
              <form
                onSubmit={handleAddExpenseSubmit}
                className="space-y-2.5 pt-2 border-t border-white/10"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                    className="sm:col-span-4 min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs font-semibold text-white"
                  >
                    {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {EXPENSE_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    required
                    min={1}
                    step="1"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="Tutar (TL)"
                    className="sm:col-span-3 min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-xs font-bold text-white"
                  />
                  <input
                    type="text"
                    value={expNote}
                    onChange={(e) => setExpNote(e.target.value)}
                    placeholder="Açıklama / Fiş no (opsiyonel)"
                    className="sm:col-span-3 min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={savingExpense}
                    className="sm:col-span-2 min-h-[42px] px-3 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold"
                  >
                    {savingExpense ? '...' : 'Kaydet'}
                  </button>
                </div>

                {/* Receipt / Invoice Photo Attachment */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="min-h-[40px] px-3.5 py-2 rounded-xl border border-dashed border-white/15 hover:border-[#00B248] bg-[#111114] cursor-pointer inline-flex items-center gap-2 text-xs font-semibold text-zinc-300">
                    <Camera className="w-4 h-4 text-[#00913B] shrink-0" />
                    <span className="truncate max-w-[220px]">
                      {expReceiptName ? `Fiş: ${expReceiptName}` : 'Fiş / Fatura Fotoğrafı Ekle (Opsiyonel)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setExpReceiptName(file.name);
                        void compressImageToDataUrl(file, 960, 0.78).then((dataUrl) => {
                          if (dataUrl) setExpReceiptPhoto(dataUrl);
                        });
                      }}
                    />
                  </label>

                  {expReceiptPhoto && (
                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-200">
                      <img
                        src={expReceiptPhoto}
                        alt="Gider fişi önizleme"
                        className="w-8 h-8 rounded-lg object-cover border border-emerald-500/30"
                      />
                      <span className="text-[11px] font-bold">Fiş hazır</span>
                      <button
                        type="button"
                        onClick={() => {
                          setExpReceiptPhoto(null);
                          setExpReceiptName(null);
                        }}
                        className="text-[#00D256] hover:text-red-300 p-0.5"
                        aria-label="Fiş fotoğrafını kaldır"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </form>
            )}

            {filteredExpenses.length > 0 && (
              <div className="divide-y divide-white/10/80 max-h-52 overflow-y-auto pt-1">
                {filteredExpenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {exp.receiptPhotoDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: exp.receiptPhotoDataUrl!,
                              title: `${EXPENSE_CATEGORY_LABELS[exp.category]} Fişi · ${formatTL(exp.amountTL)} (${exp.dateKey})`,
                            })
                          }
                          title="Fiş fotoğrafını büyüt"
                          className="relative w-10 h-10 rounded-lg overflow-hidden border border-white/15 shrink-0 group"
                        >
                          <img
                            src={exp.receiptPhotoDataUrl}
                            alt="Gider fişi"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        </button>
                      )}
                      <div className="min-w-0">
                        <span className="font-bold text-white">
                          {EXPENSE_CATEGORY_LABELS[exp.category]}
                        </span>
                        {exp.description && (
                          <span className="text-zinc-400"> · {exp.description}</span>
                        )}
                        <span className="text-[10px] font-mono text-slate-400 ml-2">
                          {exp.dateKey}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-red-300 tabular-nums">
                        -{formatTL(exp.amountTL)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onDeleteExpense(exp.id)}
                        className="p-1 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-500/20"
                        aria-label="Gider kaydını sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Past Completed Jobs List with Photo Evidence */}
          {filteredAccountingBookings.length === 0 ? (
            <div className="rounded-2xl bg-[#16161C] border border-white/10 p-6 text-center space-y-1.5">
              <CalendarDays className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="text-sm font-bold text-zinc-100">
                Seçili dönem için tamamlanmış kayıt bulunmuyor
              </div>
              <p className="text-xs text-zinc-400">
                Tamamladığınız her iş, tutarı ve başlangıç/bitiş fotoğraf kanıtlarıyla birlikte otomatik olarak günlük muhasebenize işlenir.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
              {filteredAccountingBookings.map((bk) => {
                const startPhotos = bk.pickupPhotos ?? [];
                const endPhotos = bk.deliveryPhotos ?? [];
                return (
                  <div
                    key={bk.id}
                    className="rounded-2xl border border-white/10 bg-[#16161C] p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-extrabold text-white">
                            {SERVICE_TYPE_LABELS[bk.serviceType]}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-zinc-300">{bk.customerName}</span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-[11px] text-zinc-400">
                            {bk.completedAt || bk.createdAt}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-400 mt-1">
                          {bk.origin.label} → {bk.destination.label} ({bk.distanceKm} km)
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">
                          {bk.requestDetailsSummary}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-lg font-extrabold font-mono text-[#00913B] tabular-nums">
                          +{formatTL(bk.totalPrice)}
                        </div>
                        <div className="text-[10px] font-semibold text-zinc-400">
                          {bk.paymentMethods.join(' / ')}
                        </div>
                      </div>
                    </div>

                    {(bk.cargoPhotoDataUrl || startPhotos.length > 0 || endPhotos.length > 0) && (
                      <div className="pt-2 border-t border-white/10 space-y-1.5">
                        <div className="text-[11px] font-bold text-zinc-400 inline-flex items-center gap-1.5">
                          <Camera className="w-3.5 h-3.5 text-[#00B248]" />
                          <span>
                            Kanıt Arşivi (Alış: {startPhotos.length} · Teslimat: {endPhotos.length})
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {bk.cargoPhotoDataUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: bk.cargoPhotoDataUrl!,
                                  title: `${bk.customerName} — Müşteri Yük Fotoğrafı`,
                                })
                              }
                              className="relative rounded-lg overflow-hidden border border-white/15 w-16 h-14 shrink-0"
                            >
                              <img
                                src={bk.cargoPhotoDataUrl}
                                alt="Müşteri yükü"
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute bottom-0 inset-x-0 bg-slate-950/70 text-[9px] text-white font-bold text-center">
                                Yük
                              </span>
                            </button>
                          )}
                          {startPhotos.map((ph, i) => (
                            <button
                              key={ph.id}
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: ph.dataUrl,
                                  title: `Alış Fotoğrafı #${i + 1} (${ph.capturedAt})`,
                                })
                              }
                              className="relative rounded-lg overflow-hidden border border-emerald-500/30 w-16 h-14 shrink-0"
                            >
                              <img
                                src={ph.dataUrl}
                                alt={`Alış ${i + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute bottom-0 inset-x-0 bg-slate-950/70 text-[9px] text-white font-bold text-center">
                                Alış {i + 1}
                              </span>
                            </button>
                          ))}
                          {endPhotos.map((ph, i) => (
                            <button
                              key={ph.id}
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: ph.dataUrl,
                                  title: `Teslimat Fotoğrafı #${i + 1} (${ph.capturedAt})`,
                                })
                              }
                              className="relative rounded-lg overflow-hidden border border-emerald-400 w-16 h-14 shrink-0"
                            >
                              <img
                                src={ph.dataUrl}
                                alt={`Teslimat ${i + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute bottom-0 inset-x-0 bg-[#00913B]/90 text-[9px] text-white font-bold text-center">
                                Bitiş {i + 1}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Driver Received Customer Reviews & Stars (4 cols) */}
        <div className="lg:col-span-4 bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/8">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#00B248]" />
              <h2 className="text-base font-extrabold text-[#0B1315]">
                Müşteri Yorumları ({driver.reviews?.length ?? 0})
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 text-sm font-extrabold text-amber-600 font-mono">
              <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
              {driver.rating.toFixed(1)}
            </span>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Tamamlanan işlerden aldığınız yıldızlar ve müşteri yorumları yeni müşterilerin profilinizi seçerken güvence olarak görebileceği şekilde yayınlanır.
          </p>

          {(driver.reviews?.length ?? 0) === 0 ? (
            <div className="rounded-2xl bg-[#16161C] border border-white/10 p-4 text-xs text-zinc-400 text-center">
              Henüz müşteri yorumu bulunmuyor. İş tamamladıkça yorumlarınız burada listelenir.
            </div>
          ) : (
            <div className="divide-y divide-white/8 max-h-[420px] overflow-y-auto">
              {(driver.reviews ?? []).map((rev) => (
                <div key={rev.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-white">{rev.customerName}</div>
                    <div className="inline-flex items-center gap-0.5 text-amber-500">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`w-3 h-3 ${
                            idx < rev.stars ? 'fill-amber-400 text-amber-500' : 'text-slate-200'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  {rev.comment && (
                    <p className="text-xs text-zinc-300 leading-relaxed">“{rev.comment}”</p>
                  )}
                  <div className="text-[10px] text-slate-400 font-mono">
                    {SERVICE_TYPE_LABELS[rev.serviceType]} · {rev.createdAt}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Lightbox Modal for Open Job & Accounting Proof Photos */}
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
      jobsBadgeCount={jobsBadgeCount}
    />
    </>
  );
};
