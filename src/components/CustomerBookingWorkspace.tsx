import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Bike,
  Camera,
  Car,
  Check,
  Clock,
  Crosshair,
  FileText,
  Globe,
  Home,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  MessageSquare,
  Moon,
  Navigation,
  Package,
  Search,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { PRESET_ROUTES } from '../constants/platformConstants';
import {
  LanguageSwitcher,
  QuickStatusKey,
  TranslateTextButton,
  useLanguage,
} from '../i18n/LanguageContext';
import {
  ActiveBooking,
  CARGO_VEHICLE_CLASSES,
  CustomerProfile,
  DRIVER_CATEGORY_LABELS,
  DriverProfile,
  FareBreakdown,
  LatLngPoint,
  LOCAL_DISPATCH_RADIUS_KM,
  NAKLIYE_SPECIALTY_LABELS,
  NakliyeSpecialty,
  OpenJobOffer,
  RouteComputationResult,
  SERVICE_TYPE_LABELS,
  ServiceRequestDetails,
  ServiceType,
  VEHICLE_CLASS_LABELS,
  VEHICLE_CLASS_SPECS,
  VehicleClass,
} from '../types';
import {
  calculateProfessionalFare,
  compressImageToDataUrl,
  estimateDriverEtaMinutes,
  formatEtaClock,
  formatTL,
  haversineKm,
  isNightTariffHour,
} from '../utils/geoAndValidation';
import { ActiveTripPanel } from './ActiveTripPanel';
import { LiveOperationsMap } from './LiveOperationsMap';
import { BottomTabId, MobileBottomNav } from './MobileBottomNav';
import { PlaceSearchInput } from './PlaceSearchInput';
import {
  normalizeCapacityForClass,
  VehicleKapakVisualizer,
} from './VehicleKapakVisualizer';

interface CustomerBookingWorkspaceProps {
  customer: CustomerProfile;
  drivers: DriverProfile[];
  bookings: ActiveBooking[];
  openJobs: OpenJobOffer[];
  activeBooking: ActiveBooking | null;
  onStartBooking: (params: {
    driver: DriverProfile;
    serviceType: ServiceType;
    origin: LatLngPoint;
    destination: LatLngPoint;
    route: RouteComputationResult;
    details: ServiceRequestDetails;
    totalPrice: number;
    loadingFeeApplied: number;
    fareBreakdown: FareBreakdown;
  }) => void;
  onCreateOpenJob: (params: {
    serviceType: ServiceType;
    vehicleClass?: VehicleClass;
    origin: LatLngPoint;
    destination: LatLngPoint;
    route: RouteComputationResult;
    details: ServiceRequestDetails;
    offeredPriceTL: number;
  }) => Promise<void> | void;
  onCancelOpenJob: (jobId: string) => Promise<void> | void;
  onSendOpenJobMessage: (
    jobId: string,
    text: string,
    quickStatusKey?: QuickStatusKey
  ) => Promise<void> | void;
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

type FeaturedCardId = 'moto_kurye' | 'taksi' | 'evden_eve' | 'sehirlerarasi';

export const CustomerBookingWorkspace: React.FC<CustomerBookingWorkspaceProps> = ({
  customer,
  drivers,
  bookings,
  openJobs,
  activeBooking,
  onStartBooking,
  onCreateOpenJob,
  onCancelOpenJob,
  onSendOpenJobMessage,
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
  const [featuredCard, setFeaturedCard] = useState<FeaturedCardId>('moto_kurye');
  const [showAllNearbyOnMap, setShowAllNearbyOnMap] = useState<boolean>(true);
  const routeSheetRef = useRef<HTMLDivElement | null>(null);
  const [serviceType, setServiceType] = useState<ServiceType>('kurye');
  const [selectedVehicleClass, setSelectedVehicleClass] = useState<VehicleClass>('moto_kurye');
  const [openJobChatDrafts, setOpenJobChatDrafts] = useState<Record<string, string>>({});
  const [requestMode, setRequestMode] = useState<'direct' | 'open_offer'>('direct');
  const [origin, setOrigin] = useState<LatLngPoint>(PRESET_ROUTES[1].origin);
  const [destination, setDestination] = useState<LatLngPoint>(PRESET_ROUTES[1].destination);
  const [mapPickMode, setMapPickMode] = useState<'origin' | 'destination' | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'price' | 'eta' | 'rating'>('price');
  const [minEmptyKapakFilter, setMinEmptyKapakFilter] = useState<number>(0);

  // Auto-open İşlerim tab whenever a new active booking starts
  const prevBookingIdRef = useRef<string | null>(activeBooking?.id ?? null);
  useEffect(() => {
    const nextId = activeBooking?.id ?? null;
    if (nextId && nextId !== prevBookingIdRef.current) {
      setBottomTab('jobs');
    }
    prevBookingIdRef.current = nextId;
  }, [activeBooking?.id]);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [nightModePreview, setNightModePreview] = useState<boolean>(() => isNightTariffHour());

  // Open Offer (Customer names their own price & publishes to all matching drivers)
  const [offeredPriceInput, setOfferedPriceInput] = useState<string>('450');
  const [publishingOffer, setPublishingOffer] = useState(false);
  const [offerFormError, setOfferFormError] = useState<string | null>(null);

  // Direct driver selection confirmation state (Customer reviews cargo/package info before requesting driver approval)
  const [pendingDirectDriverId, setPendingDirectDriverId] = useState<string | null>(null);
  const [expandedReviewsDriverId, setExpandedReviewsDriverId] = useState<string | null>(null);
  const [mapSearchTarget, setMapSearchTarget] = useState<'origin' | 'destination'>('origin');
  const [docUploadError, setDocUploadError] = useState<string | null>(null);

  const [routeResult, setRouteResult] = useState<RouteComputationResult>({
    distanceKm: 20.0,
    durationMin: 34,
    path: [
      { lat: PRESET_ROUTES[1].origin.lat, lng: PRESET_ROUTES[1].origin.lng },
      { lat: PRESET_ROUTES[1].destination.lat, lng: PRESET_ROUTES[1].destination.lng },
    ],
    source: 'road_estimate_fallback',
  });

  const [details, setDetails] = useState<ServiceRequestDetails>({
    vehicleClass: 'panelvan',
    nakliyeSpecialty: 'ticari_yuk',
    requestedKapakCount: undefined,
    nakliyeScope: 'sehir_ici',
    needsLoadingHelp: false,
    cargoDescription: '1 adet 3’lü koltuk, 6 koli ev eşyası',
    packageSize: 'Küçük Kutu (5 kg)',
    packageFragility: 'Standart',
    deliveryUrgency: 'Standart',
    taxiTiming: 'Anlık',
    scheduledDateTime: '2026-12-12T10:00',
    passengerCount: 1,
    sharedSeats: 1,
    sharedDepartureTime: '18:30',
  });

  const handleSelectFeaturedCard = (cardId: FeaturedCardId) => {
    setFeaturedCard(cardId);
    setShowAllNearbyOnMap(false);
    setSelectedDriverId(null);
    setPendingDirectDriverId(null);
    setOfferFormError(null);
    if (cardId === 'moto_kurye') {
      setServiceType('kurye');
      setSelectedVehicleClass('moto_kurye');
      setOfferedPriceInput('250');
    } else if (cardId === 'taksi') {
      setServiceType('taksi');
      setSelectedVehicleClass('binek_taksi');
      setOfferedPriceInput('320');
    } else if (cardId === 'evden_eve') {
      setServiceType('nakliye');
      setSelectedVehicleClass('panelvan');
      setDetails((prev) => ({
        ...prev,
        nakliyeScope: 'sehir_ici',
        nakliyeSpecialty: 'evden_eve',
      }));
      setOfferedPriceInput('1200');
    } else {
      setServiceType('nakliye');
      setSelectedVehicleClass('tir');
      setDetails((prev) => ({
        ...prev,
        nakliyeScope: 'sehirler_arasi',
        nakliyeSpecialty: 'ticari_yuk',
      }));
      setOfferedPriceInput('6500');
    }
  };

  const handleSelectServiceType = (nextType: ServiceType) => {
    setServiceType(nextType);
    setShowAllNearbyOnMap(false);
    setSelectedDriverId(null);
    setPendingDirectDriverId(null);
    setOfferFormError(null);
    if (nextType === 'kurye') {
      setFeaturedCard('moto_kurye');
      setSelectedVehicleClass('moto_kurye');
      setDetails((prev) => ({
        ...prev,
        cargoDescription:
          prev.cargoDescription === '1 adet 3’lü koltuk, 6 koli ev eşyası'
            ? 'Orta boy kargo kolisi (acilen teslim)'
            : prev.cargoDescription,
      }));
      setOfferedPriceInput('250');
    } else if (nextType === 'nakliye') {
      if (selectedVehicleClass === 'moto_kurye' || selectedVehicleClass === 'binek_taksi') {
        setSelectedVehicleClass('panelvan');
      }
      setFeaturedCard(details.nakliyeScope === 'sehirler_arasi' ? 'sehirlerarasi' : 'evden_eve');
      setOfferedPriceInput('650');
    } else if (nextType === 'taksi') {
      setFeaturedCard('taksi');
      setSelectedVehicleClass('binek_taksi');
      setOfferedPriceInput('320');
    } else {
      setSelectedVehicleClass('binek_taksi');
      setOfferedPriceInput('180');
    }
  };

  const handleSelectVehicleClass = (vc: VehicleClass) => {
    setSelectedVehicleClass(vc);
    setSelectedDriverId(null);
    setPendingDirectDriverId(null);
    if (vc === 'moto_kurye') {
      setServiceType('kurye');
      setOfferedPriceInput('250');
    } else if (vc === 'binek_taksi') {
      setServiceType('taksi');
    } else {
      setServiceType('nakliye');
      if (vc === 'panelvan') setOfferedPriceInput('650');
      else if (vc === 'kamyonet') setOfferedPriceInput('1200');
      else if (vc === 'kamyon') setOfferedPriceInput('2500');
      else if (vc === 'tir') setOfferedPriceInput('6500');
    }
  };

  const handleLocateCurrentGps = () => {
    setGpsStatusMsg(null);
    if (!navigator.geolocation) {
      setGpsStatusMsg('Tarayıcınız GPS konum erişimini desteklemiyor.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const acc = Math.round(pos.coords.accuracy || 10);
        setOrigin({
          lat,
          lng,
          label: `Canlı Konumum (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        });
        setLocatingGps(false);
        setGpsStatusMsg(`Gerçek GPS konumunuz (±${acc}m doğruluk) alış noktası olarak ayarlandı.`);
      },
      () => {
        setLocatingGps(false);
        setGpsStatusMsg('Konum izni verilemedi; haritadan veya aramadan nokta seçebilirsiniz.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleSwapRoute = () => {
    const prevOrigin = origin;
    setOrigin(destination);
    setDestination(prevOrigin);
  };

  const isIntercityScopeExempt =
    serviceType === 'nakliye' &&
    (details.nakliyeScope === 'sehirler_arasi' || routeResult.distanceKm >= 80);

  const eligibleOffers = useMemo(() => {
    const filtered = drivers.filter((d) => {
      const isVisible =
        d.approvalStatus === 'approved' &&
        d.isOnline &&
        !d.fakeGpsDetected &&
        (d.subscriptionStatus === 'active' ||
          (d.subscriptionStatus === 'trial' && d.trialDaysLeft > 0)) &&
        (d.accountStatus === 'active' || d.accountStatus === 'last_chance');

      if (!isVisible) return false;
      if (!d.serviceTypes.includes(serviceType)) return false;

      // Strict 15 km live GPS proximity filter (intercity nakliye exempt)
      if (!isIntercityScopeExempt) {
        const distFromOriginKm = haversineKm(d.location, origin);
        if (distFromOriginKm > LOCAL_DISPATCH_RADIUS_KM) return false;
      }

      if (serviceType === 'nakliye' || serviceType === 'kurye') {
        const driverClass: VehicleClass =
          d.vehicleClass ?? (d.category === 'kurye' ? 'moto_kurye' : 'panelvan');
        if (driverClass !== selectedVehicleClass) return false;

        if (serviceType === 'nakliye') {
          const wantedSpecialty: NakliyeSpecialty = details.nakliyeSpecialty ?? 'ticari_yuk';
          const driverSpecialty: NakliyeSpecialty = d.nakliyeSpecialty ?? 'ticari_yuk';
          if (driverSpecialty !== wantedSpecialty) return false;

          if (minEmptyKapakFilter > 0) {
            const cap = normalizeCapacityForClass(driverClass, d.capacityState);
            const emptyCount = cap.occupiedSlots.filter((occupied) => !occupied).length;
            if (emptyCount < minEmptyKapakFilter) return false;
          }
        }
      }
      return true;
    });

    const computed = filtered.map((driver) => {
      const fareBreakdown = calculateProfessionalFare({
        distanceKm: routeResult.distanceKm,
        pricePerKm: driver.pricePerKm,
        baseFee: driver.baseFee,
        loadingFee: driver.loadingFee,
        minFare: driver.minFare,
        waitingFeePerMin: driver.waitingFeePerMin,
        nightTariffPercent: driver.nightTariffPercent,
        serviceType,
        needsLoadingHelp: details.needsLoadingHelp,
        deliveryUrgency: details.deliveryUrgency,
        sharedSeats: details.sharedSeats,
        applyNightTariff: nightModePreview,
      });

      const distFromOriginKm = Number(haversineKm(driver.location, origin).toFixed(1));
      const etaMin = estimateDriverEtaMinutes(driver.location, origin);
      const arrivalClock = formatEtaClock(etaMin + routeResult.durationMin);
      return {
        driver,
        fareBreakdown,
        totalPrice: fareBreakdown.totalPrice,
        loadingApplied: fareBreakdown.loadingFee,
        distFromOriginKm,
        etaMin,
        arrivalClock,
      };
    });

    computed.sort((a, b) => {
      if (sortBy === 'price') return a.totalPrice - b.totalPrice;
      if (sortBy === 'eta') return a.etaMin - b.etaMin;
      return b.driver.rating - a.driver.rating;
    });

    return computed;
  }, [
    drivers,
    serviceType,
    selectedVehicleClass,
    minEmptyKapakFilter,
    details,
    routeResult.distanceKm,
    routeResult.durationMin,
    origin,
    sortBy,
    nightModePreview,
    isIntercityScopeExempt,
  ]);

  // All nearby approved online drivers across categories for the top-half live overview map
  const allNearbyActiveDrivers = useMemo(() => {
    return drivers.filter((d) => {
      const isVisible =
        d.approvalStatus === 'approved' &&
        d.isOnline &&
        !d.fakeGpsDetected &&
        (d.subscriptionStatus === 'active' ||
          (d.subscriptionStatus === 'trial' && d.trialDaysLeft > 0)) &&
        (d.accountStatus === 'active' || d.accountStatus === 'last_chance');
      return isVisible;
    });
  }, [drivers]);

  // Live map drivers: assigned driver during active trip, all nearby active vehicles on initial overview, or strict selected category
  const mapDrivers = useMemo(() => {
    if (activeBooking) {
      return drivers.filter((d) => d.id === activeBooking.driverId);
    }
    if (showAllNearbyOnMap) {
      return allNearbyActiveDrivers;
    }
    return eligibleOffers.map((offer) => offer.driver);
  }, [activeBooking, drivers, showAllNearbyOnMap, allNearbyActiveDrivers, eligibleOffers]);

  const pendingDirectOffer = useMemo(() => {
    if (!pendingDirectDriverId) return null;
    return eligibleOffers.find((o) => o.driver.id === pendingDirectDriverId) ?? null;
  }, [eligibleOffers, pendingDirectDriverId]);

  const myOpenJobs = useMemo(
    () => openJobs.filter((j) => j.status === 'open'),
    [openJobs]
  );

  const handleCargoPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDetails((prev) => ({
      ...prev,
      cargoPhotoName: file.name,
    }));
    void compressImageToDataUrl(file, 1024, 0.78).then((compressedUrl) => {
      setDetails((prev) => ({
        ...prev,
        cargoPhotoName: file.name,
        cargoPhotoDataUrl: compressedUrl,
      }));
    });
  };

  const handleCargoDocumentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setDocUploadError(null);
    if (!file) return;
    if (file.size > 2.2 * 1024 * 1024) {
      setDocUploadError('Belge boyutu en fazla 2 MB olabilir.');
      return;
    }
    if (file.type.startsWith('image/')) {
      void compressImageToDataUrl(file, 1200, 0.8).then((compressedUrl) => {
        setDetails((prev) => ({
          ...prev,
          cargoDocumentName: file.name,
          cargoDocumentDataUrl: compressedUrl,
        }));
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDetails((prev) => ({
          ...prev,
          cargoDocumentName: file.name,
          cargoDocumentDataUrl: reader.result as string,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePublishOpenOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setOfferFormError(null);
    const priceNum = Math.round(Number(offeredPriceInput));
    if (!Number.isFinite(priceNum) || priceNum < 20) {
      setOfferFormError('Lütfen en az 20 TL geçerli bir teklif tutarı girin.');
      return;
    }
    if (!details.cargoDescription.trim()) {
      setOfferFormError('Lütfen yük, paket veya gönderi bilgisini kısaca yazın.');
      return;
    }
    setPublishingOffer(true);
    try {
      await onCreateOpenJob({
        serviceType,
        vehicleClass:
          serviceType === 'nakliye' || serviceType === 'kurye'
            ? selectedVehicleClass
            : 'binek_taksi',
        origin,
        destination,
        route: routeResult,
        details,
        offeredPriceTL: priceNum,
      });
    } finally {
      setPublishingOffer(false);
    }
  };

  const etaClockNow = formatEtaClock(routeResult.durationMin);
  const myCustomerBookings = useMemo(
    () => bookings.filter((b) => b.customerId === customer.id),
    [bookings, customer.id]
  );
  const jobsBadgeCount = (activeBooking ? 1 : 0) + myOpenJobs.length;

  const FEATURED_2X2_CARDS: {
    id: FeaturedCardId;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    accentClass: string;
  }[] = [
    {
      id: 'moto_kurye',
      title: t('service_moto_kurye'),
      subtitle: t('service_moto_kurye_sub'),
      icon: <Bike className="w-5 h-5" strokeWidth={1.75} />,
      accentClass: 'text-[#00D256] bg-emerald-500/12',
    },
    {
      id: 'taksi',
      title: t('service_taksi'),
      subtitle: t('service_taksi_sub'),
      icon: <Car className="w-5 h-5" strokeWidth={1.75} />,
      accentClass: 'text-[#E5C158] bg-amber-500/12',
    },
    {
      id: 'evden_eve',
      title: t('service_evden_eve'),
      subtitle: t('service_evden_eve_sub'),
      icon: <Home className="w-5 h-5" strokeWidth={1.75} />,
      accentClass: 'text-white bg-[#181820]',
    },
    {
      id: 'sehirlerarasi',
      title: t('service_sehirlerarasi'),
      subtitle: t('service_sehirlerarasi_sub'),
      icon: <Truck className="w-5 h-5" strokeWidth={1.75} />,
      accentClass: 'text-indigo-300 bg-indigo-500/12',
    },
  ];

  return (
    <>
      {bottomTab === 'jobs' && (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-extrabold text-white tracking-tight">
                {t('nav_customer_jobs')}
              </h1>
              <p className="text-xs text-zinc-400">
                Aktif yolculuk/taşıma, canlı plaka &amp; kimlik teyit kartı ve geçmiş kayıtlarınız
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBottomTab('home')}
              className="min-h-[38px] px-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#E5C158] hover:brightness-110 text-[#09090B] text-xs font-extrabold whitespace-nowrap shrink-0"
            >
              + Yeni Talep
            </button>
          </div>

          {activeBooking && (
            <ActiveTripPanel
              booking={activeBooking}
              viewerRole="customer"
              onSendMessage={onSendMessage}
              onVerifyPinAndComplete={onVerifyPinAndComplete}
              onCompleteWithoutPin={onCompleteWithoutPin}
              onTriggerSos={onTriggerSos}
              onOpenRatingModal={onOpenRatingModal}
              onDismissCompleted={onDismissCompleted}
            />
          )}

          {myOpenJobs.length > 0 && (
            <div className="space-y-3">
              {myOpenJobs.map((job) => (
                <div
                  key={job.id}
                  className="bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white rounded-3xl p-5 shadow-md space-y-3 border border-slate-800"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold text-[#00C853]">
                        Açık Teklif Yayında · {SERVICE_TYPE_LABELS[job.serviceType]}
                      </div>
                      <div className="text-lg font-extrabold font-mono text-white mt-1 tabular-nums">
                        Teklifiniz: {formatTL(job.offeredPriceTL)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onCancelOpenJob(job.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-red-600 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      İptal Et
                    </button>
                  </div>

                  <div className="text-xs text-slate-300 space-y-1">
                    <div>
                      <strong className="text-white">Güzergah:</strong> {job.origin.label} →{' '}
                      {job.destination.label} ({job.distanceKm.toFixed(1)} km)
                    </div>
                    <div>
                      <strong className="text-white">Yük / Paket:</strong> {job.cargoDescription}
                      <TranslateTextButton text={job.cargoDescription} />
                    </div>
                  </div>

                  {/* Pre-Claim Q&A Messaging Thread with Translation */}
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-[#00C853]" strokeWidth={1.75} />
                      <span>Kabul Öncesi Mesajlar ({job.messages?.length ?? 0})</span>
                    </div>
                    {job.messages && job.messages.length > 0 && (
                      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-2.5 space-y-2 max-h-40 overflow-y-auto">
                        {job.messages.map((m) => (
                          <div key={m.id} className="text-[11px] leading-snug text-slate-200">
                            <span className="font-bold text-[#00C853]">
                              {m.senderName} ({m.senderRole === 'driver' ? 'Şoför' : 'Siz'}):{' '}
                            </span>
                            <span>
                              {m.quickStatusKey ? tQuickStatus(m.quickStatusKey) : m.text}
                            </span>
                            <span className="text-[10px] text-zinc-400 ml-1.5 font-mono">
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
                          setOpenJobChatDrafts((prev) => ({ ...prev, [job.id]: e.target.value }))
                        }
                        placeholder="Şoförlerin sorularını buradan yanıtlayın..."
                        className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#00C853]"
                      />
                      <button
                        type="submit"
                        className="min-h-[38px] px-3 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Gönder</span>
                      </button>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!activeBooking && myOpenJobs.length === 0 && (
            <div className="bg-[#111114] border border-white/10 rounded-3xl p-6 text-center space-y-2">
              <div className="text-sm font-bold text-white">
                Şu an aktif görev veya açık ilanınız bulunmuyor.
              </div>
              <p className="text-xs text-zinc-400">
                Ana Sayfa sekmesinden harita üzerinden kurye, taksi veya nakliye çağırabilirsiniz.
              </p>
            </div>
          )}

          {/* Past / Historical Bookings */}
          <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 space-y-3 shadow-sm">
            <h2 className="text-sm font-extrabold text-white">
              Geçmiş İşlemlerim ({myCustomerBookings.length})
            </h2>
            {myCustomerBookings.length === 0 ? (
              <div className="text-xs text-zinc-400">
                Henüz tamamlanmış gönderi veya yolculuk kaydınız yok.
              </div>
            ) : (
              <div className="space-y-2.5">
                {myCustomerBookings.slice(0, 12).map((b) => (
                  <div
                    key={b.id}
                    className="rounded-2xl border border-white/10 bg-[#16161C] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-extrabold text-white truncate">
                        {b.driverName} ·{' '}
                        <span data-no-translate="true" className="font-mono">
                          {b.driverPlate}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {b.origin.label} → {b.destination.label} ({b.distanceKm.toFixed(1)} km)
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {SERVICE_TYPE_LABELS[b.serviceType]} · {b.createdAt} ·{' '}
                        {b.status === 'completed'
                          ? 'Tamamlandı'
                          : b.status === 'cancelled'
                          ? 'İptal'
                          : 'Aktif'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-extrabold text-white tabular-nums">
                        {formatTL(b.totalPrice)}
                      </div>
                      <div className="text-[10px] text-[#00913B] font-semibold">
                        PIN &amp; Kamera Korumalı
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {bottomTab === 'profile' && (
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-4">
          <div className="bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white rounded-3xl p-6 shadow-md space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-slate-800 border-2 border-[#00C853] text-white text-xl font-extrabold flex items-center justify-center shrink-0">
                {customer.firstName.slice(0, 1).toUpperCase()}
                {customer.lastName.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-extrabold truncate">
                  {customer.firstName} {customer.lastName}
                </h1>
                <div className="text-xs text-slate-300 font-mono truncate">
                  {customer.phone} · TC {customer.tcKimlikMasked}
                </div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#00C853] mt-1">
                  <UserCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>T.C. Kimlik &amp; SMS OTP Doğrulandı</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800 text-center">
              <div>
                <div className="text-[10px] text-slate-400">Toplam İşlem</div>
                <div className="text-base font-extrabold font-mono tabular-nums">
                  {myCustomerBookings.length}
                </div>
              </div>
              <div className="border-x border-slate-800">
                <div className="text-[10px] text-slate-400">Müşteri Puanı</div>
                <div className="text-base font-extrabold font-mono text-amber-400 tabular-nums">
                  ★ {customer.rating.toFixed(1)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Uyarı Sayısı</div>
                <div className="text-base font-extrabold font-mono tabular-nums">
                  {customer.warningsCount}/5
                </div>
              </div>
            </div>
          </div>

          {/* 4-Language Switcher Card */}
          <div className="bg-[#111114] border border-white/10 rounded-3xl p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#00B248]" strokeWidth={1.75} />
              <div>
                <div className="text-sm font-extrabold text-white">{t('language_title')}</div>
                <div className="text-xs text-zinc-400">{t('language_subtitle')}</div>
              </div>
            </div>
            <LanguageSwitcher variant="full" />
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[48px] px-4 rounded-2xl border border-red-500/35 bg-[#111114] hover:bg-red-500/20 text-red-300 text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.75} />
            <span>{t('logout')}</span>
          </button>
        </div>
      )}

      {bottomTab === 'home' && (
        <div className="max-w-7xl mx-auto px-0 sm:px-6 sm:py-4 lg:py-5">
          {/* Active Booking Quick Return Banner when browsing Home */}
          {activeBooking && (
            <div className="px-4 sm:px-0 mb-3">
              <button
                type="button"
                onClick={() => setBottomTab('jobs')}
                className="w-full rounded-2xl bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white px-4 py-3 flex items-center justify-between gap-3 shadow-sm hover:bg-slate-900 transition-colors"
              >
                <div className="text-left min-w-0">
                  <div className="text-[11px] font-bold text-[#00C853]">
                    Aktif Görev Devam Ediyor · {activeBooking.driverPlate}
                  </div>
                  <div className="text-xs font-semibold text-slate-200 truncate">
                    {activeBooking.driverName} · Plaka Teyit &amp; PIN Ekranını Aç
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-[#00B248] text-white text-xs font-extrabold shrink-0">
                  {t('nav_customer_jobs')}
                </span>
              </button>
            </div>
          )}

          {/* Mobile: Top-Half Live Map -> Bottom-Half Rounded White Floating Bottom Sheet. Desktop: 12-col Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 lg:gap-5 items-start">
            {/* TOP HALF (Mobile) / RIGHT COLUMN (Desktop): Clean Live Map showing User + Active Moto, Taxi & Trucks */}
            <div className="lg:col-span-7 lg:order-2 lg:sticky lg:top-20 space-y-3">
              <div className="relative">
                <LiveOperationsMap
                  drivers={mapDrivers}
                  origin={origin}
                  destination={destination}
                  activeBooking={activeBooking}
                  selectedDriverId={selectedDriverId}
                  onSelectDriver={(id) => setSelectedDriverId(id)}
                  onRouteComputed={(res) => setRouteResult(res)}
                  mapPickMode={mapPickMode}
                  onMapPickPoint={(pt) => {
                    if (mapPickMode === 'origin') {
                      setOrigin(pt);
                    } else if (mapPickMode === 'destination') {
                      setDestination(pt);
                    }
                    setMapPickMode(null);
                  }}
                  heightClassName="h-[38dvh] min-h-[250px] max-h-[380px] sm:h-[440px] sm:max-h-none lg:h-[calc(100dvh-235px)]"
                />
                {/* Subtle Floating Map Controls (Nearby Fleet Toggle + My GPS) */}
                {!activeBooking && (
                  <div className="absolute top-3 inset-x-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
                    <button
                      type="button"
                      onClick={() => setShowAllNearbyOnMap((prev) => !prev)}
                      className="pointer-events-auto min-h-[36px] px-3 py-1.5 rounded-2xl bg-[#111114]/95 backdrop-blur-md border border-white/10 shadow-sm text-xs font-bold text-white inline-flex items-center gap-1.5"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#00B248]" strokeWidth={1.75} />
                      <span>
                        {showAllNearbyOnMap
                          ? `${t('nearby_live_fleet')} (${allNearbyActiveDrivers.length})`
                          : `${SERVICE_TYPE_LABELS[serviceType]} (${mapDrivers.length})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleLocateCurrentGps}
                      disabled={locatingGps}
                      className="pointer-events-auto min-h-[36px] px-3 py-1.5 rounded-2xl bg-[#111114]/95 backdrop-blur-md border border-white/10 shadow-sm text-xs font-bold text-[#00913B] inline-flex items-center gap-1.5"
                    >
                      <Crosshair
                        className={`w-3.5 h-3.5 ${locatingGps ? 'animate-spin' : ''}`}
                        strokeWidth={1.75}
                      />
                      <span className="hidden sm:inline">
                        {locatingGps ? 'Bulunuyor...' : 'Konumum'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Desktop Map-Integrated Address Search + Click-to-Pin Toolbar */}
              {!activeBooking && (
                <div className="hidden lg:block bg-[#111114] border border-white/10 rounded-3xl p-3.5 shadow-sm space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 p-1 bg-[#181820] rounded-xl text-xs">
                      <button
                        type="button"
                        onClick={() => setMapSearchTarget('origin')}
                        className={`px-3 py-1.5 rounded-lg font-extrabold transition-colors whitespace-nowrap ${
                          mapSearchTarget === 'origin'
                            ? 'bg-[#00B248] text-white shadow-sm'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        A · Alış Ara
                      </button>
                      <button
                        type="button"
                        onClick={() => setMapSearchTarget('destination')}
                        className={`px-3 py-1.5 rounded-lg font-extrabold transition-colors whitespace-nowrap ${
                          mapSearchTarget === 'destination'
                            ? 'bg-[#14141A] text-white shadow-sm'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        B · Varış Ara
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setMapPickMode((prev) => (prev === 'origin' ? null : 'origin'))
                        }
                        className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 border transition-colors whitespace-nowrap ${
                          mapPickMode === 'origin'
                            ? 'bg-[#00B248] text-white border-[#00B248]'
                            : 'bg-[#16161C] text-zinc-300 border-white/10 hover:bg-white/[0.06]'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Haritadan Alış</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setMapPickMode((prev) =>
                            prev === 'destination' ? null : 'destination'
                          )
                        }
                        className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 border transition-colors whitespace-nowrap ${
                          mapPickMode === 'destination'
                            ? 'bg-[#14141A] text-white border-[#0B1315]'
                            : 'bg-[#16161C] text-zinc-300 border-white/10 hover:bg-white/[0.06]'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Haritadan Varış</span>
                      </button>
                    </div>
                  </div>
                  <PlaceSearchInput
                    label={
                      mapSearchTarget === 'origin'
                        ? 'Haritada Alış Adresi Ara'
                        : 'Haritada Varış / Teslimat Adresi Ara'
                    }
                    placeholder={t('where_to_placeholder')}
                    value={mapSearchTarget === 'origin' ? origin : destination}
                    onSelect={(pt) => {
                      if (mapSearchTarget === 'origin') setOrigin(pt);
                      else setDestination(pt);
                    }}
                    onPickFromMap={() =>
                      setMapPickMode((prev) =>
                        prev === mapSearchTarget ? null : mapSearchTarget
                      )
                    }
                    isPickingMap={mapPickMode === mapSearchTarget}
                    markerTag={mapSearchTarget === 'origin' ? 'A' : 'B'}
                    onUseCurrentLocation={
                      mapSearchTarget === 'origin' ? handleLocateCurrentGps : undefined
                    }
                    locatingGps={locatingGps}
                  />
                  {mapPickMode && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs font-bold text-[#00913B] flex items-center justify-between gap-2">
                      <span>
                        Haritada istediğiniz noktaya tıklayın →{' '}
                        {mapPickMode === 'origin' ? 'Alış (A) noktası' : 'Varış (B) noktası'} işaretlenecek.
                      </span>
                      <button
                        type="button"
                        onClick={() => setMapPickMode(null)}
                        className="text-zinc-400 hover:text-white underline shrink-0"
                      >
                        İptal
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="hidden lg:flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400 px-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#00B248] shrink-0" strokeWidth={1.75} />
                  <span>
                    Onaylı moto kurye, ticari taksi ve kamyon/TIR araçları canlı GPS ile gösterilir.
                  </span>
                </div>
                <div className="font-mono tabular-nums text-zinc-400">
                  Gerçek GPS · 4 Haneli PIN &amp; Kamera Korumalı
                </div>
              </div>
            </div>

            {/* BOTTOM HALF (Mobile Floating Rounded White Sheet) / LEFT COLUMN (Desktop) */}
            <div
              ref={routeSheetRef}
              className="lg:col-span-5 lg:order-1 -mt-5 lg:mt-0 relative z-10 px-3 sm:px-0 space-y-4"
            >
              {/* Floating Rounded White Bottom Sheet */}
              <div className="bg-[#111114] border border-white/10 rounded-[28px] p-5 space-y-4 shadow-[0_-10px_30px_rgba(15,23,42,0.08)] lg:shadow-sm">
                {/* Mobile Drag Handle Indicator */}
                <div className="w-10 h-1 rounded-full bg-white/10 mx-auto lg:hidden" />

                {/* Hero Destination Search Bar ('Nereye gönderilecek veya gidilecek?') */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                      {t('where_to_placeholder')}
                    </h1>
                    <button
                      type="button"
                      onClick={() => setNightModePreview((prev) => !prev)}
                      title="Gece tarifesi önizlemesi (22:00 - 06:00)"
                      className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors whitespace-nowrap shrink-0 ${
                        nightModePreview
                          ? 'bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white border-[#0F172A]'
                          : 'bg-[#16161C] text-zinc-400 border-white/10 hover:bg-white/[0.06]'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{nightModePreview ? 'Gece' : 'Gündüz'}</span>
                    </button>
                  </div>

                  {/* Quick Prominent Search Input Bar */}
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#16161C] border border-white/10 focus-within:border-[#00B248] focus-within:bg-[#111114] transition-colors">
                    <Search className="w-4 h-4 text-[#00B248] shrink-0" strokeWidth={1.75} />
                    <input
                      type="text"
                      value={destination.label}
                      onChange={(e) =>
                        setDestination((prev) => ({ ...prev, label: e.target.value }))
                      }
                      placeholder={t('where_to_placeholder')}
                      className="flex-1 bg-transparent text-sm font-semibold text-white placeholder:text-zinc-500 focus:outline-none min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setMapPickMode((prev) => (prev === 'destination' ? null : 'destination'))
                      }
                      className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-bold shrink-0 inline-flex items-center gap-1 ${
                        mapPickMode === 'destination'
                          ? 'bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white'
                          : 'bg-[#111114] border border-white/10 text-zinc-300'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Harita</span>
                    </button>
                  </div>
                </div>

                {/* Thin-Bordered 2x2 Featured Service Cards (1. Moto Kurye, 2. Taksi/Transfer, 3. Evden Eve/Nakliye, 4. Şehirlerarası Yük) */}
                <div className="grid grid-cols-2 gap-2.5">
                  {FEATURED_2X2_CARDS.map((card) => {
                    const active = featuredCard === card.id && serviceType !== 'paylasimli';
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => handleSelectFeaturedCard(card.id)}
                        className={`min-h-[82px] p-3.5 rounded-2xl text-left transition-all border flex flex-col justify-between ${
                          active
                            ? 'bg-gradient-to-br from-[#16161D] via-[#101015] to-[#0A0A0D] text-white border-[#0F172A] shadow-sm'
                            : 'bg-[#111114] text-white border-white/10 hover:border-[#D4AF37]/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`w-9 h-9 rounded-xl inline-flex items-center justify-center ${
                              active ? 'bg-white/15 text-[#00C853]' : card.accentClass
                            }`}
                          >
                            {card.icon}
                          </span>
                          {active && <Check className="w-4 h-4 text-[#00C853]" strokeWidth={2} />}
                        </div>
                        <div className="mt-2">
                          <div className="text-xs font-extrabold leading-tight">
                            {card.title}
                          </div>
                          <div
                            className={`text-[10px] mt-0.5 truncate ${
                              active ? 'text-slate-300' : 'text-zinc-400'
                            }`}
                          >
                            {card.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Preserved Shared Ride Option */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleSelectServiceType('paylasimli')}
                    className={`min-h-[34px] px-3 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors ${
                      serviceType === 'paylasimli'
                        ? 'bg-[#00B248] text-white border-[#00B248]'
                        : 'bg-[#16161C] text-zinc-400 border-white/10 hover:text-white'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Paylaşımlı Yolculuk (Ortak Rota)</span>
                  </button>
                  {myOpenJobs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBottomTab('jobs')}
                      className="text-[11px] font-bold text-[#00913B] hover:underline"
                    >
                      {myOpenJobs.length} Açık İlanım →
                    </button>
                  )}
                </div>

                {/* Vehicle Class Selector (Small -> Moto Kurye, Normal -> Panelvan, Larger -> Kamyonet / Kamyon / TIR) */}
                {(serviceType === 'nakliye' || serviceType === 'kurye') && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-zinc-300">
                        Araç Boyutu / Klasmanı Seçin
                      </span>
                      <span className="text-[11px] font-semibold text-[#00913B]">
                        {VEHICLE_CLASS_LABELS[selectedVehicleClass]} · {VEHICLE_CLASS_SPECS[selectedVehicleClass]}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {CARGO_VEHICLE_CLASSES.map((vc) => {
                        const active = selectedVehicleClass === vc;
                        return (
                          <button
                            key={vc}
                            type="button"
                            onClick={() => handleSelectVehicleClass(vc)}
                            className={`min-h-[46px] px-1.5 py-2 rounded-xl border text-center transition-all flex flex-col items-center justify-center ${
                              active
                                ? 'bg-[#14141A] text-white border-[#0B1315] shadow-sm'
                                : 'bg-[#16161C] text-zinc-300 border-white/10 hover:bg-[#1B1B23] hover:border-[#D4AF37]/45'
                            }`}
                          >
                            <span className="text-[11px] font-extrabold leading-tight">
                              {VEHICLE_CLASS_LABELS[vc]}
                            </span>
                            <span
                              className={`text-[9px] mt-0.5 leading-tight truncate max-w-full ${
                                active ? 'text-[#00C853]' : 'text-zinc-400'
                              }`}
                            >
                              {vc === 'moto_kurye'
                                ? 'Küçük'
                                : vc === 'panelvan'
                                ? 'Normal'
                                : vc === 'kamyonet'
                                ? 'Orta'
                                : vc === 'kamyon'
                                ? 'Büyük'
                                : 'Ağır Yük'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Evden Eve vs Ticari / Parsiyel / Kapak Specialty Selector + Empty Kapak Filter */}
                    {serviceType === 'nakliye' && (
                      <div className="pt-2 space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              {
                                id: 'evden_eve',
                                label: 'Evden Eve Taşımacılık',
                                sub: 'Sadece evden eve nakliyeciler görür',
                                icon: <Home className="w-3.5 h-3.5 shrink-0" />,
                              },
                              {
                                id: 'ticari_yuk',
                                label: 'Ticari / Kapak Yük',
                                sub: 'Parsiyel, palet, şehirler arası boş kapak',
                                icon: <Truck className="w-3.5 h-3.5 shrink-0" />,
                              },
                            ] as const
                          ).map((spec) => {
                            const active = (details.nakliyeSpecialty ?? 'ticari_yuk') === spec.id;
                            return (
                              <button
                                key={spec.id}
                                type="button"
                                onClick={() => {
                                  setDetails((prev) => ({
                                    ...prev,
                                    nakliyeSpecialty: spec.id,
                                  }));
                                  setSelectedDriverId(null);
                                  setPendingDirectDriverId(null);
                                }}
                                className={`p-2.5 rounded-2xl border text-left transition-all ${
                                  active
                                    ? 'bg-[#00B248] text-white border-[#00B248] shadow-sm'
                                    : 'bg-[#16161C] text-zinc-100 border-white/10 hover:bg-[#1B1B23] hover:border-[#D4AF37]/45'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 text-xs font-extrabold">
                                  {spec.icon}
                                  <span className="truncate">{spec.label}</span>
                                </div>
                                <div
                                  className={`text-[10px] mt-0.5 leading-snug ${
                                    active ? 'text-emerald-50' : 'text-zinc-400'
                                  }`}
                                >
                                  {spec.sub}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {/* Empty Kapak Filter & Needed Kapak Selection */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#16161C] border border-white/10 px-3 py-2">
                          <span className="text-[11px] font-bold text-zinc-300">
                            Boş Kapak Filtresi:
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            {[0, 1, 2, 3, 4].map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => {
                                  setMinEmptyKapakFilter(n);
                                  setDetails((prev) => ({
                                    ...prev,
                                    requestedKapakCount: n > 0 ? n : undefined,
                                  }));
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold font-mono transition-colors ${
                                  minEmptyKapakFilter === n
                                    ? 'bg-[#14141A] text-white'
                                    : 'bg-[#111114] text-zinc-300 border border-white/10 hover:border-[#D4AF37]/45'
                                }`}
                              >
                                {n === 0 ? 'Tümü' : `${n}+ Boş`}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Request Mode Switch: Direct Driver Selection vs Open Cargo/Package Price Offer */}
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#181820] rounded-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setRequestMode('direct');
                      setOfferFormError(null);
                    }}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold transition-all inline-flex items-center justify-center gap-1.5 ${
                      requestMode === 'direct'
                        ? 'bg-[#111114] text-white shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 text-[#00B248] shrink-0" />
                    <span>Şoför Seç & Onay İste</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRequestMode('open_offer');
                      setPendingDirectDriverId(null);
                    }}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold transition-all inline-flex items-center justify-center gap-1.5 ${
                      requestMode === 'open_offer'
                        ? 'bg-[#14141A] text-white shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Megaphone className="w-3.5 h-3.5 text-[#00C853] shrink-0" />
                    <span>Yük / Paket İlanı & Fiyat Ver</span>
                  </button>
                </div>

                {/* Origin -> Destination Inputs with Live GPS & Swap */}
                <div className="space-y-2.5 relative">
                  <PlaceSearchInput
                    label="Nereden (Alış Noktası)"
                    placeholder="İlçe, mahalle veya adres yazın..."
                    value={origin}
                    onSelect={(pt) => setOrigin(pt)}
                    onPickFromMap={() =>
                      setMapPickMode((prev) => (prev === 'origin' ? null : 'origin'))
                    }
                    isPickingMap={mapPickMode === 'origin'}
                    markerTag="A"
                    onUseCurrentLocation={handleLocateCurrentGps}
                    locatingGps={locatingGps}
                  />

                  <div className="flex items-center justify-between gap-2 px-1">
                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_ROUTES.slice(0, 3).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setOrigin(preset.origin);
                            setDestination(preset.destination);
                            if (preset.id === 'istanbul-ankara') {
                              setDetails((d) => ({ ...d, nakliyeScope: 'sehirler_arasi' }));
                            }
                          }}
                          className="px-2.5 py-1 rounded-xl bg-[#181820] hover:bg-white/10 text-[11px] font-semibold text-zinc-300 transition-colors whitespace-nowrap"
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleSwapRoute}
                      aria-label="Alış ve varış noktalarını değiştir"
                      className="min-h-[34px] min-w-[34px] rounded-xl border border-white/10 bg-[#111114] hover:bg-white/[0.06] text-zinc-300 inline-flex items-center justify-center shrink-0"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <PlaceSearchInput
                    label="Nereye (Varış / Teslimat Noktası)"
                    placeholder="Gideceğiniz adres veya yer..."
                    value={destination}
                    onSelect={(pt) => setDestination(pt)}
                    onPickFromMap={() =>
                      setMapPickMode((prev) => (prev === 'destination' ? null : 'destination'))
                    }
                    isPickingMap={mapPickMode === 'destination'}
                    markerTag="B"
                  />

                  {gpsStatusMsg && (
                    <div className="text-[11px] font-medium text-[#00913B] px-1">{gpsStatusMsg}</div>
                  )}
                </div>

                {/* Live Computed Distance + Duration + Exact Arrival Clock Bar */}
                <div className="grid grid-cols-3 gap-2 bg-[#14141A] text-white rounded-2xl px-4 py-3 text-center">
                  <div>
                    <div className="text-[10px] text-slate-400">Karayolu Mesafesi</div>
                    <div className="text-sm font-extrabold font-mono tabular-nums mt-0.5">
                      {routeResult.distanceKm.toFixed(1)} km
                    </div>
                  </div>
                  <div className="border-x border-slate-800">
                    <div className="text-[10px] text-slate-400">Tahmini Süre</div>
                    <div className="text-sm font-extrabold font-mono tabular-nums mt-0.5">
                      ~{routeResult.durationMin} dk
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Tahmini Varış</div>
                    <div className="text-sm font-extrabold font-mono text-[#00C853] tabular-nums mt-0.5">
                      {etaClockNow}
                    </div>
                  </div>
                </div>

                {/* Category-Specific Compact Options + Cargo/Package Description & Photo */}
                <div className="pt-3 border-t border-white/8 space-y-3">
                  {serviceType === 'nakliye' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { id: 'sehir_ici', label: 'Şehir İçi Nakliye' },
                            { id: 'sehirler_arasi', label: 'Şehirler Arası' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setDetails((prev) => ({ ...prev, nakliyeScope: opt.id }))
                            }
                            className={`min-h-[40px] px-3 py-2 rounded-2xl text-xs font-bold border transition-colors ${
                              details.nakliyeScope === opt.id
                                ? 'bg-slate-950 text-white border-slate-950'
                                : 'bg-[#111114] text-zinc-300 border-white/10 hover:bg-white/[0.06]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <label className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-white/10 bg-[#16161C] cursor-pointer">
                        <div>
                          <div className="text-xs font-bold text-white">
                            Yükleme / İndirme Desteği İstiyorum
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Şoförün tanımladığı yükleme ücreti fiyata şeffaf eklenir
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={details.needsLoadingHelp}
                          onChange={(e) =>
                            setDetails((prev) => ({
                              ...prev,
                              needsLoadingHelp: e.target.checked,
                            }))
                          }
                          className="w-5 h-5 accent-[#00B248] shrink-0"
                        />
                      </label>
                    </div>
                  )}

                  {serviceType === 'kurye' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                          Paket Boyutu
                        </label>
                        <select
                          value={details.packageSize}
                          onChange={(e) =>
                            setDetails((prev) => ({
                              ...prev,
                              packageSize: e.target.value as ServiceRequestDetails['packageSize'],
                            }))
                          }
                          className="w-full min-h-[42px] px-2.5 rounded-2xl border border-white/10 bg-[#16161C] text-xs font-semibold text-white"
                        >
                          <option>Zarf / Evrak</option>
                          <option>Küçük Kutu (5 kg)</option>
                          <option>Orta Kutu (15 kg)</option>
                          <option>Büyük Paket (30 kg+)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                          Hassasiyet
                        </label>
                        <select
                          value={details.packageFragility}
                          onChange={(e) =>
                            setDetails((prev) => ({
                              ...prev,
                              packageFragility: e.target
                                .value as ServiceRequestDetails['packageFragility'],
                            }))
                          }
                          className="w-full min-h-[42px] px-2.5 rounded-2xl border border-white/10 bg-[#16161C] text-xs font-semibold text-white"
                        >
                          <option>Standart</option>
                          <option>Kırılabilir</option>
                          <option>Soğuk Zincir</option>
                          <option>Değerli Evrak</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                          Aciliyet
                        </label>
                        <select
                          value={details.deliveryUrgency}
                          onChange={(e) =>
                            setDetails((prev) => ({
                              ...prev,
                              deliveryUrgency: e.target
                                .value as ServiceRequestDetails['deliveryUrgency'],
                            }))
                          }
                          className="w-full min-h-[42px] px-2.5 rounded-2xl border border-white/10 bg-[#16161C] text-xs font-semibold text-white"
                        >
                          <option>Standart</option>
                          <option>Ekspres (45 dk)</option>
                          <option>Acil VIP</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {serviceType === 'taksi' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="flex gap-1.5">
                        {(['Anlık', 'İleri Tarihli'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setDetails((prev) => ({ ...prev, taxiTiming: mode }))}
                            className={`flex-1 min-h-[42px] px-2.5 rounded-2xl text-xs font-bold border transition-colors ${
                              details.taxiTiming === mode
                                ? 'bg-slate-950 text-white border-slate-950'
                                : 'bg-[#16161C] text-zinc-300 border-white/10'
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                      <select
                        value={details.passengerCount}
                        onChange={(e) =>
                          setDetails((prev) => ({
                            ...prev,
                            passengerCount: Number(e.target.value),
                          }))
                        }
                        className="w-full min-h-[42px] px-3 rounded-2xl border border-white/10 bg-[#16161C] text-xs font-semibold text-white"
                      >
                        {[1, 2, 3, 4].map((n) => (
                          <option key={n} value={n}>
                            {n} Yolcu
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {serviceType === 'paylasimli' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                          Koltuk Sayısı
                        </label>
                        <select
                          value={details.sharedSeats}
                          onChange={(e) =>
                            setDetails((prev) => ({
                              ...prev,
                              sharedSeats: Number(e.target.value),
                            }))
                          }
                          className="w-full min-h-[42px] px-3 rounded-2xl border border-white/10 bg-[#16161C] text-xs font-semibold text-white"
                        >
                          {[1, 2, 3].map((n) => (
                            <option key={n} value={n}>
                              {n} Koltuk
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                          Kalkış Saati
                        </label>
                        <input
                          type="time"
                          value={details.sharedDepartureTime}
                          onChange={(e) =>
                            setDetails((prev) => ({
                              ...prev,
                              sharedDepartureTime: e.target.value,
                            }))
                          }
                          className="w-full min-h-[42px] px-3 rounded-2xl border border-white/10 bg-[#16161C] text-xs font-mono text-white"
                        />
                      </div>
                    </div>
                  )}

                  {/* Cargo / Package Description, Photo & Optional Waybill/Document */}
                  {(serviceType === 'nakliye' ||
                    serviceType === 'kurye' ||
                    requestMode === 'open_offer') && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={details.cargoDescription}
                        onChange={(e) =>
                          setDetails((prev) => ({ ...prev, cargoDescription: e.target.value }))
                        }
                        placeholder={
                          serviceType === 'kurye'
                            ? 'Paket içeriği / kargo notu...'
                            : 'Yük, eşya hacmi veya notunuz...'
                        }
                        className="w-full min-h-[42px] px-3 rounded-2xl border border-white/10 bg-[#16161C] focus:bg-[#1B1B23] text-xs text-white focus:outline-none focus:border-[#00B248]"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label className="min-h-[42px] px-3 rounded-2xl border border-dashed border-white/15 hover:border-[#00B248] bg-[#16161C] cursor-pointer flex items-center gap-2 text-xs text-zinc-300">
                          <Camera className="w-4 h-4 text-[#00913B] shrink-0" />
                          <span className="truncate">
                            {details.cargoPhotoName ?? 'Yük / paket fotoğrafı ekle'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleCargoPhotoChange}
                            className="hidden"
                          />
                        </label>
                        <label className="min-h-[42px] px-3 rounded-2xl border border-dashed border-white/15 hover:border-[#00B248] bg-[#16161C] cursor-pointer flex items-center gap-2 text-xs text-zinc-300">
                          <FileText className="w-4 h-4 text-zinc-400 shrink-0" />
                          <span className="truncate">
                            {details.cargoDocumentName ?? 'İrsaliye / belge ekle (PDF, foto)'}
                          </span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            onChange={handleCargoDocumentChange}
                            className="hidden"
                          />
                        </label>
                      </div>
                      {docUploadError && (
                        <div className="text-[11px] font-semibold text-red-300">{docUploadError}</div>
                      )}
                      {(details.cargoPhotoDataUrl || details.cargoDocumentName) && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {details.cargoPhotoDataUrl && (
                            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-[11px] text-emerald-200 font-semibold">
                              <img
                                src={details.cargoPhotoDataUrl}
                                alt="Yük önizleme"
                                className="w-6 h-6 rounded object-cover"
                              />
                              <span className="max-w-[120px] truncate">
                                {details.cargoPhotoName ?? 'Fotoğraf'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDetails((prev) => ({
                                    ...prev,
                                    cargoPhotoName: undefined,
                                    cargoPhotoDataUrl: undefined,
                                  }))
                                }
                                className="text-[#00D256] hover:text-red-300"
                                aria-label="Fotoğrafı kaldır"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                          {details.cargoDocumentName && (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#181820] border border-white/10 text-[11px] text-zinc-100 font-semibold">
                              <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                              <span className="max-w-[140px] truncate">
                                {details.cargoDocumentName}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDetails((prev) => ({
                                    ...prev,
                                    cargoDocumentName: undefined,
                                    cargoDocumentDataUrl: undefined,
                                  }))
                                }
                                className="text-zinc-400 hover:text-red-300"
                                aria-label="Belgeyi kaldır"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* OPEN OFFER FORM: Customer sets own price and publishes to all matching drivers */}
                  {requestMode === 'open_offer' && (
                    <form
                      onSubmit={handlePublishOpenOffer}
                      className="bg-emerald-500/12 border border-emerald-500/30 rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-white">
                            Kendi Fiyat Teklifinizi Belirleyin
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5">
                            İlanınız yalnızca{' '}
                            <strong>
                              {serviceType === 'nakliye' || serviceType === 'kurye'
                                ? VEHICLE_CLASS_LABELS[selectedVehicleClass]
                                : SERVICE_TYPE_LABELS[serviceType]}
                            </strong>{' '}
                            klasmanındaki çevrimiçi şoförlere düşer. Yükü almadan önce mesajlaşabilir, ilk kabul eden işi alır!
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <input
                            type="number"
                            min={20}
                            step={10}
                            value={offeredPriceInput}
                            onChange={(e) => {
                              setOfferedPriceInput(e.target.value);
                              setOfferFormError(null);
                            }}
                            placeholder="Örn: 500"
                            className="w-full min-h-[46px] pl-3.5 pr-12 rounded-2xl border border-emerald-500/30 bg-[#111114] font-mono text-base font-extrabold text-white focus:outline-none focus:border-[#00B248] tabular-nums"
                          />
                          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-zinc-400">
                            TL
                          </span>
                        </div>
                        <button
                          type="submit"
                          disabled={publishingOffer}
                          className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors shadow-sm whitespace-nowrap shrink-0"
                        >
                          <Megaphone className="w-4 h-4" />
                          <span>{publishingOffer ? 'Yayınlanıyor...' : 'Teklifi Yayınla'}</span>
                        </button>
                      </div>

                      {offerFormError && (
                        <div className="text-xs font-semibold text-red-300">{offerFormError}</div>
                      )}
                    </form>
                  )}
                </div>
              </div>

              {/* Direct Driver Selection Confirmation Card (Cargo/Package Review Before Driver Approval) */}
              {requestMode === 'direct' && pendingDirectOffer && (
                <div className="bg-[#111114] border-2 border-[#00B248] rounded-3xl p-5 shadow-md space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-extrabold text-[#00913B] flex items-center gap-1.5">
                        <Package className="w-4 h-4" />
                        <span>Şoför Onayına Gönderilecek Talep Özeti</span>
                      </div>
                      <h3 className="text-base font-extrabold text-white mt-0.5">
                        {pendingDirectOffer.driver.fullName} · {pendingDirectOffer.driver.vehicle.plate}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingDirectDriverId(null)}
                      aria-label="Özet kartını kapat"
                      className="w-8 h-8 rounded-xl bg-[#181820] hover:bg-white/10 text-zinc-400 inline-flex items-center justify-center shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="bg-[#16161C] border border-white/10 rounded-2xl p-3.5 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Güzergah:</span>
                      <span className="font-bold text-white text-right">
                        {routeResult.distanceKm.toFixed(1)} km · ~{routeResult.durationMin} dk
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Toplam Ücret (%0 Komisyon):</span>
                      <span className="font-mono font-extrabold text-[#00913B] tabular-nums">
                        {formatTL(pendingDirectOffer.totalPrice)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-300 block">
                      Yük / Kargo / Yolculuk Detayları (Şoför onay ekranında görünecek)
                    </label>
                    <textarea
                      rows={2}
                      value={details.cargoDescription}
                      onChange={(e) =>
                        setDetails((prev) => ({ ...prev, cargoDescription: e.target.value }))
                      }
                      placeholder="Eşya, paket boyutu, kat bilgisi veya özel notunuzu yazın..."
                      className="w-full px-3 py-2.5 rounded-2xl border border-white/15 bg-[#111114] text-xs text-white focus:outline-none focus:border-[#00B248]"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="min-h-[40px] px-3 rounded-2xl border border-dashed border-white/15 hover:border-[#00B248] bg-[#16161C] cursor-pointer flex items-center gap-2 text-xs text-zinc-300">
                        <Camera className="w-4 h-4 text-[#00913B] shrink-0" />
                        <span className="truncate">
                          {details.cargoPhotoName ?? 'Yük fotoğrafı ekle'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleCargoPhotoChange}
                          className="hidden"
                        />
                      </label>
                      <label className="min-h-[40px] px-3 rounded-2xl border border-dashed border-white/15 hover:border-[#00B248] bg-[#16161C] cursor-pointer flex items-center gap-2 text-xs text-zinc-300">
                        <FileText className="w-4 h-4 text-zinc-400 shrink-0" />
                        <span className="truncate">
                          {details.cargoDocumentName ?? 'İrsaliye / belge ekle'}
                        </span>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          onChange={handleCargoDocumentChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onStartBooking({
                          driver: pendingDirectOffer.driver,
                          serviceType,
                          origin,
                          destination,
                          route: routeResult,
                          details,
                          totalPrice: pendingDirectOffer.totalPrice,
                          loadingFeeApplied: pendingDirectOffer.loadingApplied,
                          fareBreakdown: pendingDirectOffer.fareBreakdown,
                        });
                        setPendingDirectDriverId(null);
                      }}
                      className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                    >
                      <Send className="w-4 h-4" />
                      <span>Şoföre Onay Talebi Gönder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDirectDriverId(null)}
                      className="min-h-[46px] px-4 py-2.5 rounded-2xl border border-white/15 bg-[#111114] hover:bg-white/[0.06] text-zinc-300 text-xs font-bold"
                    >
                      Vazgeç
                    </button>
                  </div>
                </div>
              )}

              {/* Nearby Live Drivers List (Strictly Category-Only!) */}
              {requestMode === 'direct' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <div>
                      <h2 className="text-sm font-extrabold text-white">
                        Müsait {SERVICE_TYPE_LABELS[serviceType]} Şoförleri ({eligibleOffers.length})
                      </h2>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        {isIntercityScopeExempt
                          ? 'Şehirler arası nakliye: Türkiye genelindeki uygun araçlar listelenir.'
                          : `Canlı konum filtresi: Yalnızca alış noktanıza ${LOCAL_DISPATCH_RADIUS_KM} km içindeki şoförler gösterilir.`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-white/10 rounded-xl text-xs">
                      {(
                        [
                          { id: 'price', label: 'En Uygun' },
                          { id: 'eta', label: 'En Yakın' },
                          { id: 'rating', label: 'En Yüksek Puan' },
                        ] as const
                      ).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSortBy(s.id)}
                          className={`px-2.5 py-1 rounded-lg font-bold transition-colors whitespace-nowrap ${
                            sortBy === s.id
                              ? 'bg-[#111114] text-white shadow-sm'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {eligibleOffers.length === 0 ? (
                    <div className="bg-[#111114] border border-white/10 rounded-3xl p-6 text-center space-y-2">
                      <div className="text-sm font-bold text-white">
                        {isIntercityScopeExempt
                          ? `${SERVICE_TYPE_LABELS[serviceType]} kategorisinde şu an çevrimiçi şoför bulunmuyor.`
                          : `Alış noktanıza ${LOCAL_DISPATCH_RADIUS_KM} km yarıçap içinde çevrimiçi ${SERVICE_TYPE_LABELS[serviceType]} şoförü bulunmuyor.`}
                      </div>
                      <p className="text-xs text-zinc-400">
                        İsterseniz &ldquo;Yük / Paket İlanı &amp; Fiyat Ver&rdquo; sekmesinden teklifinizi yayınlayabilirsiniz.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {eligibleOffers.map(
                        ({ driver, fareBreakdown, totalPrice, distFromOriginKm, etaMin, arrivalClock }) => {
                          const isSelected =
                            selectedDriverId === driver.id || pendingDirectDriverId === driver.id;
                          return (
                            <div
                              key={driver.id}
                              onClick={() => setSelectedDriverId(driver.id)}
                              className={`bg-[#111114] border rounded-3xl p-4 transition-all cursor-pointer ${
                                isSelected
                                  ? 'border-[#00B248] ring-2 ring-emerald-500/25 shadow-sm'
                                  : 'border-white/10 hover:border-white/15'
                              }`}
                            >
                              <div className="flex items-start gap-3.5">
                                <div className="relative w-20 h-16 rounded-2xl bg-[#181820] border border-white/10 shrink-0">
                                  <img
                                    src={driver.vehicle.photoUrl}
                                    alt={`${driver.vehicle.brand} ${driver.vehicle.model}`}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover rounded-2xl"
                                  />
                                  {driver.profilePhotoUrl ? (
                                    <img
                                      src={driver.profilePhotoUrl}
                                      alt={driver.fullName}
                                      className="w-9 h-9 rounded-full object-cover border-2 border-white shadow-md absolute -bottom-2 -right-2 bg-[#111114]"
                                    />
                                  ) : (
                                    <div className="w-8 h-8 rounded-full bg-[#14141A] text-white text-[10px] font-extrabold border-2 border-white shadow-md absolute -bottom-2 -right-2 flex items-center justify-center">
                                      {driver.fullName.slice(0, 2).toUpperCase()}
                                    </div>
                                  )}
                                </div>

                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="font-extrabold text-sm text-white truncate flex items-center gap-1.5">
                                        <span className="truncate">{driver.fullName}</span>
                                        {driver.vehicleClass && (
                                          <span className="text-[10px] font-bold text-[#00913B] bg-emerald-500/12 border border-emerald-500/30 px-1.5 py-0.5 rounded-md shrink-0">
                                            {VEHICLE_CLASS_LABELS[driver.vehicleClass]}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-xs text-zinc-400 truncate">
                                        {driver.vehicle.brand} {driver.vehicle.model} ·{' '}
                                        <span className="font-mono font-semibold text-white">
                                          {driver.vehicle.plate}
                                        </span>
                                        {driver.fleetCompanyName ? ` · ${driver.fleetCompanyName}` : ''}
                                      </div>
                                    </div>

                                    <div className="text-right shrink-0">
                                      <div className="text-xl font-extrabold font-mono text-[#00913B] tabular-nums leading-none">
                                        {formatTL(totalPrice)}
                                      </div>
                                      <div className="text-[11px] font-mono text-zinc-400 mt-1 tabular-nums">
                                        {formatTL(driver.pricePerKm)}/km
                                      </div>
                                    </div>
                                  </div>

                                  {/* Clean Unboxed Metadata Line */}
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 mt-2">
                                    <span className="inline-flex items-center gap-1 font-bold text-white tabular-nums">
                                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                                      {driver.rating.toFixed(1)} ({driver.completedTrips})
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 font-semibold text-zinc-300 tabular-nums">
                                      <Clock className="w-3.5 h-3.5 text-[#00B248]" />
                                      {distFromOriginKm.toFixed(1)} km · {etaMin} dk
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono text-zinc-300 tabular-nums">
                                      Varış {arrivalClock}
                                    </span>
                                      <span aria-hidden="true">·</span>
                                      <span>
                                        {driver.serviceTypes.includes('nakliye') && driver.nakliyeSpecialty
                                          ? NAKLIYE_SPECIALTY_LABELS[driver.nakliyeSpecialty]
                                          : DRIVER_CATEGORY_LABELS[driver.category]}
                                      </span>
                                    </div>

                                    {/* Visual Side-Profile Kapak Occupancy Bar for Cargo/Courier Vehicles */}
                                    {(serviceType === 'nakliye' || serviceType === 'kurye') && (
                                      <div
                                        className="mt-2.5"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <VehicleKapakVisualizer
                                          compact
                                          vehicleClass={
                                            driver.vehicleClass ??
                                            (driver.category === 'kurye'
                                              ? 'moto_kurye'
                                              : 'panelvan')
                                          }
                                          capacityState={driver.capacityState}
                                        />
                                      </div>
                                    )}

                                    {/* Transparent Professional Fare Formula */}
                                    <div className="text-[11px] text-zinc-400 mt-2 font-mono tabular-nums">
                                      {routeResult.distanceKm.toFixed(1)} km × {formatTL(driver.pricePerKm)}
                                      {fareBreakdown.baseFee > 0 ? ` + ${formatTL(fareBreakdown.baseFee)} açılış` : ''}
                                      {fareBreakdown.loadingFee > 0 ? ` + ${formatTL(fareBreakdown.loadingFee)} yükleme` : ''}
                                      {fareBreakdown.urgencyFee > 0 ? ` + ${formatTL(fareBreakdown.urgencyFee)} acil` : ''}
                                      {fareBreakdown.nightFee > 0 ? ` + ${formatTL(fareBreakdown.nightFee)} gece` : ''}
                                      {fareBreakdown.minFareApplied ? ' (min. ücret)' : ''}
                                    </div>

                                    {/* Privacy Lock Note (Phone & WhatsApp unlock after driver approval) + Select CTA */}
                                    <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-white/8">
                                      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                        <span>Telefon &amp; WhatsApp onay sonrası açılır</span>
                                      </div>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedDriverId(driver.id);
                                        setPendingDirectDriverId(driver.id);
                                      }}
                                      className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-sm"
                                    >
                                      <Check className="w-4 h-4" />
                                      Seç ve Talep Aç
                                    </button>
                                  </div>

                                  <div className="text-[11px] text-zinc-400 mt-1.5 flex flex-wrap items-center justify-between gap-2">
                                    <span>
                                      {driver.paymentMethods.join(' / ')} · %0 Komisyon · İlk 5 dk bekleme ücretsiz
                                    </span>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setExpandedReviewsDriverId((prev) =>
                                          prev === driver.id ? null : driver.id
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 text-xs font-bold text-zinc-100 hover:text-[#00913B] transition-colors"
                                    >
                                      <MessageSquare className="w-3.5 h-3.5 text-[#00B248]" />
                                      <span>
                                        Müşteri Yorumları ({driver.reviews?.length ?? 0})
                                      </span>
                                    </button>
                                  </div>

                                  {/* Public Verified Driver Reviews Drawer */}
                                  {expandedReviewsDriverId === driver.id && (
                                    <div
                                      onClick={(e) => e.stopPropagation()}
                                      className="mt-3 pt-3 border-t border-white/8 space-y-2"
                                    >
                                      <div className="flex items-center justify-between text-[11px] font-bold text-zinc-300">
                                        <span>Doğrulanmış Müşteri Değerlendirmeleri</span>
                                        <span className="font-mono text-amber-600">
                                          ★ {driver.rating.toFixed(1)} / 5.0
                                        </span>
                                      </div>

                                      {!driver.reviews || driver.reviews.length === 0 ? (
                                        <div className="text-xs text-zinc-400 bg-[#16161C] rounded-xl px-3 py-2.5">
                                          Bu şoför için henüz yazılı müşteri yorumu bulunmuyor. İlk değerlendirmeyi taşıma sonrasında siz yapabilirsiniz.
                                        </div>
                                      ) : (
                                        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                                          {driver.reviews.slice(0, 8).map((rev) => (
                                            <div
                                              key={rev.id}
                                              className="bg-[#16161C] border border-white/10 rounded-xl p-2.5 space-y-1"
                                            >
                                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                                <div className="flex items-center gap-1.5">
                                                  <span className="font-bold text-white">
                                                    {rev.customerName}
                                                  </span>
                                                  <span className="text-slate-400">·</span>
                                                  <span className="text-zinc-400">
                                                    {SERVICE_TYPE_LABELS[rev.serviceType]}
                                                  </span>
                                                </div>
                                                <div className="flex items-center gap-0.5 shrink-0">
                                                  {[1, 2, 3, 4, 5].map((s) => (
                                                    <Star
                                                      key={s}
                                                      className={`w-3 h-3 ${
                                                        s <= rev.stars
                                                          ? 'fill-amber-400 text-amber-500'
                                                          : 'text-slate-300'
                                                      }`}
                                                    />
                                                  ))}
                                                </div>
                                              </div>
                                              {rev.comment && (
                                                <p className="text-xs text-zinc-300 leading-relaxed">
                                                  &ldquo;{rev.comment}&rdquo;
                                                </p>
                                              )}
                                              <div className="text-[10px] font-mono text-slate-400">
                                                {rev.createdAt}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fixed 3-Tab Bottom Navigation Bar */}
      <MobileBottomNav
        activeTab={bottomTab}
        onChangeTab={setBottomTab}
        roleVariant="customer"
        jobsBadgeCount={jobsBadgeCount}
      />
    </>
  );
};

