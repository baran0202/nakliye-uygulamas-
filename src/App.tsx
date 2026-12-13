import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Bell, Cloud, LogOut, Truck, WifiOff, X } from 'lucide-react';
import { AdminDashboardWorkspace } from './components/AdminDashboardWorkspace';
import { AuthPortal, AuthSession } from './components/AuthPortal';
import { CustomerBookingWorkspace } from './components/CustomerBookingWorkspace';
import { DisciplineOverlayModal } from './components/DisciplineOverlayModal';
import { DriverDashboardWorkspace } from './components/DriverDashboardWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FleetDashboardWorkspace } from './components/FleetDashboardWorkspace';
import { KargaLogo } from './components/KargaLogo';
import { MutualRatingModal } from './components/MutualRatingModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  LanguageProvider,
  LanguageSwitcher,
  QuickStatusKey,
  useLanguage,
} from './i18n/LanguageContext';
import {
  auth,
  persistBookingToFirestore,
  persistContractToFirestore,
  persistSosToFirestore,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  ActiveBooking,
  ContractAcceptanceRecord,
  CustomerProfile,
  DriverExpenseRecord,
  DriverProfile,
  ExpenseCategory,
  FareBreakdown,
  FleetCompanyProfile,
  FleetCompensationTerms,
  FleetSector,
  LatLngPoint,
  OpenJobOffer,
  PaymentMethod,
  RouteComputationResult,
  ServiceRequestDetails,
  ServiceType,
  SosAlertRecord,
  VehicleClass,
} from './types';
import {
  apiClient,
  AuthSuccessResponse,
  ServerScopedState,
  subscribeToLiveState,
} from './utils/apiClient';
import { collectDeviceFingerprint } from './utils/geoAndValidation';

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

export default function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}

function AppContent() {
  const { t } = useLanguage();
  // Bearer session token stays strictly in React memory; persistent remember-me uses server HttpOnly cookie (/api/auth/me)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [restoringSession, setRestoringSession] = useState<boolean>(true);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );

  // Authoritative Role-Scoped State pushed live from Express Server (/api/events + /api/state)
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [fleetCompanies, setFleetCompanies] = useState<FleetCompanyProfile[]>([]);
  const [bookings, setBookings] = useState<ActiveBooking[]>([]);
  const [activeBooking, setActiveBooking] = useState<ActiveBooking | null>(null);
  const [openJobs, setOpenJobs] = useState<OpenJobOffer[]>([]);
  const [expenses, setExpenses] = useState<DriverExpenseRecord[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlertRecord[]>([]);
  const [contractRecords, setContractRecords] = useState<ContractAcceptanceRecord[]>([]);

  // Mutual Rating Modal State
  const [ratingModalTarget, setRatingModalTarget] = useState<'driver' | 'customer' | null>(null);

  // Notification Toast
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'warn' | 'error' } | null>(
    null
  );

  const showToast = useCallback((text: string, tone: 'info' | 'warn' | 'error' = 'info') => {
    setToast({ text, tone });
  }, []);

  const applyServerState = useCallback((state?: Partial<ServerScopedState> | null) => {
    if (!state || typeof state !== 'object') return;
    if (Array.isArray(state.customers)) setCustomers(state.customers);
    if (Array.isArray(state.drivers)) setDrivers(state.drivers);
    if (Array.isArray(state.fleetCompanies)) setFleetCompanies(state.fleetCompanies);
    if (Array.isArray(state.bookings)) setBookings(state.bookings);
    if ('activeBooking' in state) setActiveBooking(state.activeBooking ?? null);
    if (Array.isArray(state.openJobs)) setOpenJobs(state.openJobs);
    if (Array.isArray(state.expenses)) setExpenses(state.expenses);
    if (Array.isArray(state.sosAlerts)) setSosAlerts(state.sosAlerts);
    if (Array.isArray(state.contractRecords)) setContractRecords(state.contractRecords);
  }, []);

  // Automatic Remember-Me Session Restore on app launch / refresh
  useEffect(() => {
    let active = true;
    void apiClient
      .restoreSession()
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.token && res.session && res.state) {
          setAuthToken(res.token);
          setAuthSession(res.session);
          applyServerState(res.state);
        }
      })
      .catch(() => {
        // Offline or server unavailable; fall back gracefully to login screen
      })
      .finally(() => {
        if (active) setRestoringSession(false);
      });
    return () => {
      active = false;
    };
  }, [applyServerState]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Listen for Firebase Auth state (optional admin cloud sync)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setFirebaseUser(u));
    return unsub;
  }, []);

  // Listen for Tier-1 / Tier-2 Google Maps Demo Key quota exceeded event
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Track browser online/offline state for graceful fault tolerance
  useEffect(() => {
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => {
      setIsOffline(false);
      showToast('İnternet bağlantısı geri geldi. Canlı veriler eşitleniyor.', 'info');
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [showToast]);

  // Subscribe to Real-Time Server-Sent Events whenever logged in
  useEffect(() => {
    if (!authToken) return;
    const unsubscribe = subscribeToLiveState(
      authToken,
      (nextState) => {
        applyServerState(nextState);
      },
      () => {
        setAuthToken(null);
        setAuthSession(null);
        setCustomers([]);
        setDrivers([]);
        setFleetCompanies([]);
        setBookings([]);
        setActiveBooking(null);
        setOpenJobs([]);
        setExpenses([]);
        setSosAlerts([]);
        setContractRecords([]);
        showToast('Oturum süresi doldu. Lütfen tekrar giriş yapın.', 'warn');
      }
    );
    return unsubscribe;
  }, [authToken, applyServerState, showToast]);

  const handleAuthSuccess = useCallback(
    (res: AuthSuccessResponse) => {
      const { session } = res;
      setAuthToken(res.token);
      setAuthSession(session);
      applyServerState(res.state);

      if (session.role === 'customer') {
        const custId = session.customerId;
        const cust = (res.state?.customers ?? []).find((c) => c.id === custId);
        showToast(
          `Hoş geldiniz ${cust?.firstName ?? ''}! Oturumunuz otomatik hatırlanır.`,
          'info'
        );
      } else if (session.role === 'driver') {
        const drvId = session.driverId;
        const drv = (res.state?.drivers ?? []).find((d) => d.id === drvId);
        showToast(
          `Hoş geldiniz ${drv?.fullName ?? 'Şoför'}! Canlı şoför paneliniz açıldı.`,
          'info'
        );
      } else if (session.role === 'fleet') {
        const flt = (res.state?.fleetCompanies ?? []).find((f) => f.id === session.fleetId);
        showToast(
          `Hoş geldiniz ${flt?.companyName ?? 'Filo Şirketi'}! Canlı filo takip paneliniz hazır.`,
          'info'
        );
      } else {
        showToast('Yönetici paneline giriş yapıldı. Tüm canlı operasyonlar yüklendi.', 'info');
      }
    },
    [applyServerState, showToast]
  );

  // --- Customer Starts a Dynamic-Priced Booking (Persisted & Broadcast Live to Driver) ---
  const handleStartBooking = async (params: {
    driver: DriverProfile;
    serviceType: ServiceType;
    origin: LatLngPoint;
    destination: LatLngPoint;
    route: RouteComputationResult;
    details: ServiceRequestDetails;
    totalPrice: number;
    loadingFeeApplied: number;
    fareBreakdown: FareBreakdown;
  }) => {
    if (!authToken) return;

    let summary = '';
    if (params.serviceType === 'nakliye') {
      summary = `${params.details.nakliyeScope === 'sehir_ici' ? 'Şehir İçi' : 'Şehirler Arası'} · ${
        params.details.needsLoadingHelp ? 'Yükleme Destekli' : 'Yükleme Desteksiz'
      } · ${params.details.cargoDescription}`;
    } else if (params.serviceType === 'kurye') {
      const notePart = params.details.cargoDescription.trim()
        ? ` · ${params.details.cargoDescription.trim()}`
        : '';
      summary = `${params.details.packageSize} · ${params.details.packageFragility} · ${params.details.deliveryUrgency}${notePart}`;
    } else if (params.serviceType === 'taksi') {
      const notePart = params.details.cargoDescription.trim()
        ? ` · Not: ${params.details.cargoDescription.trim()}`
        : '';
      summary = `${params.details.taxiTiming} · ${params.details.passengerCount} Yolcu${notePart}`;
    } else {
      const notePart = params.details.cargoDescription.trim()
        ? ` · Not: ${params.details.cargoDescription.trim()}`
        : '';
      summary = `${params.details.sharedSeats} Koltuk Paylaşımı · Kalkış ${params.details.sharedDepartureTime}${notePart}`;
    }

    try {
      const res = await apiClient.createBooking(authToken, {
        driverId: params.driver.id,
        serviceType: params.serviceType,
        vehicleClass: params.driver.vehicleClass,
        nakliyeScope: params.serviceType === 'nakliye' ? params.details.nakliyeScope : undefined,
        nakliyeSpecialty: params.details.nakliyeSpecialty,
        requestedKapakCount: params.details.requestedKapakCount,
        origin: params.origin,
        destination: params.destination,
        distanceKm: params.route.distanceKm,
        durationMin: params.route.durationMin,
        routePath: params.route.path,
        loadingFeeApplied: params.loadingFeeApplied,
        totalPrice: params.totalPrice,
        fareBreakdown: params.fareBreakdown,
        requestDetailsSummary: summary,
        cargoPhotoDataUrl: params.details.cargoPhotoDataUrl,
        cargoDocumentName: params.details.cargoDocumentName,
        cargoDocumentDataUrl: params.details.cargoDocumentDataUrl,
      });
      applyServerState(res.state);
      showToast(
        `Yük ve rota bilgileriniz ${params.driver.fullName} şoförüne onay için iletildi. Şoför kabul ettiğinde iletişim ve canlı takip açılacaktır.`,
        'info'
      );

      if (firebaseUser) {
        void persistBookingToFirestore({
          bookingId: res.booking.id,
          driverId: params.driver.id,
          serviceType: params.serviceType,
          originLabel: params.origin.label,
          destinationLabel: params.destination.label,
          distanceKm: params.route.distanceKm,
          durationMin: params.route.durationMin,
          totalPrice: params.totalPrice,
          pinCode: res.booking.pinCode,
        }).catch((err) => console.error('Firestore booking sync:', err));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Talep oluşturulamadı.', 'error');
    }
  };

  // --- Customer Publishes Open Cargo/Package Price Offer (Broadcast to All Matching Vehicle Class Drivers) ---
  const handleCreateOpenJob = async (params: {
    serviceType: ServiceType;
    vehicleClass?: VehicleClass;
    origin: LatLngPoint;
    destination: LatLngPoint;
    route: RouteComputationResult;
    details: ServiceRequestDetails;
    offeredPriceTL: number;
  }) => {
    if (!authToken) return;

    let detailsSummary = '';
    if (params.serviceType === 'nakliye') {
      detailsSummary = `${params.details.nakliyeScope === 'sehir_ici' ? 'Şehir İçi' : 'Şehirler Arası'} · ${
        params.details.needsLoadingHelp ? 'Yükleme Destekli' : 'Yükleme Desteksiz'
      }`;
    } else if (params.serviceType === 'kurye') {
      detailsSummary = `${params.details.packageSize} · ${params.details.packageFragility} · ${params.details.deliveryUrgency}`;
    } else if (params.serviceType === 'taksi') {
      detailsSummary = `${params.details.taxiTiming} · ${params.details.passengerCount} Yolcu`;
    } else {
      detailsSummary = `${params.details.sharedSeats} Koltuk Paylaşımı · Kalkış ${params.details.sharedDepartureTime}`;
    }

    try {
      const res = await apiClient.createOpenJob(authToken, {
        serviceType: params.serviceType,
        vehicleClass: params.vehicleClass,
        nakliyeScope: params.serviceType === 'nakliye' ? params.details.nakliyeScope : undefined,
        nakliyeSpecialty: params.details.nakliyeSpecialty,
        requestedKapakCount: params.details.requestedKapakCount,
        origin: params.origin,
        destination: params.destination,
        distanceKm: params.route.distanceKm,
        durationMin: params.route.durationMin,
        routePath: params.route.path,
        cargoDescription: params.details.cargoDescription.trim(),
        detailsSummary,
        cargoPhotoDataUrl: params.details.cargoPhotoDataUrl,
        cargoDocumentName: params.details.cargoDocumentName,
        cargoDocumentDataUrl: params.details.cargoDocumentDataUrl,
        needsLoadingHelp: params.details.needsLoadingHelp,
        offeredPriceTL: params.offeredPriceTL,
      });
      applyServerState(res.state);
      showToast(
        'Yük/paket teklifiniz seçilen araç klasmanındaki şoförlere canlı yayınlandı! Yükü almadan önce mesajlaşabilir, ilk kabul eden işi alır.',
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'İlan yayınlanamadı.', 'error');
    }
  };

  // --- Pre-Claim Q&A Messaging on Open Job Offers ---
  const handleSendOpenJobMessage = async (
    jobId: string,
    text: string,
    quickStatusKey?: QuickStatusKey
  ) => {
    if (!authToken) return;
    try {
      const res = await apiClient.sendOpenJobMessage(authToken, jobId, text, quickStatusKey);
      applyServerState(res.state);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Mesaj gönderilemedi.', 'error');
    }
  };

  const handleCancelOpenJob = async (jobId: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.cancelOpenJob(authToken, jobId);
      applyServerState(res.state);
      showToast('Açık ilanınız iptal edildi ve şoför listelerinden kaldırıldı.', 'warn');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'İlan iptal edilemedi.', 'error');
    }
  };

  // --- Driver Claims Open Job (Atomic First-Come-First-Served) ---
  const handleAcceptOpenJob = async (jobId: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.acceptOpenJob(authToken, jobId);
      applyServerState(res.state);
      showToast(
        'İlanı ilk siz kabul ettiniz! İş üzerinize alındı ve müşteriye profilinizle canlı bildirim gitti.',
        'info'
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Bu ilan az önce başka bir şoför tarafından alındı.',
        'warn'
      );
    }
  };

  // --- In-App Live Chat ---
  const handleSendMessage = async (
    bookingId: string,
    _senderRole: 'customer' | 'driver',
    text: string,
    quickStatusKey?: QuickStatusKey
  ) => {
    if (!authToken) return;
    try {
      const res = await apiClient.sendMessage(authToken, bookingId, text, quickStatusKey);
      applyServerState(res.state);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Mesaj gönderilemedi.', 'error');
    }
  };

  // --- Mandatory Pickup (Start), Delivery (End) & Waybill Live Camera Proof Uploads ---
  const handleUploadBookingPhoto = async (
    bookingId: string,
    phase: 'pickup' | 'delivery' | 'waybill',
    dataUrl: string,
    gpsCoords?: { lat: number; lng: number }
  ) => {
    if (!authToken) return;
    try {
      const res = await apiClient.uploadBookingPhoto(authToken, bookingId, {
        phase,
        dataUrl,
        gpsCoords,
        liveCameraVerified: true,
      });
      applyServerState(res.state);
      showToast(
        phase === 'pickup'
          ? 'İş başlangıcı (alış) GPS & saat damgalı canlı fotoğrafı kaydedildi.'
          : phase === 'waybill'
          ? 'Sevk irsaliyesi / kaşeli teslim evrakı canlı kamera ile kaydedildi.'
          : 'İş bitimi (teslimat) GPS & saat damgalı canlı fotoğrafı kaydedildi.',
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Fotoğraf yüklenemedi.', 'error');
    }
  };

  const handleDeleteBookingPhoto = async (bookingId: string, photoId: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.deleteBookingPhoto(authToken, bookingId, photoId);
      applyServerState(res.state);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Fotoğraf silinemedi.', 'error');
    }
  };

  // --- 4-Digit Security PIN Verification & Completion ---
  const handleVerifyPinAndComplete = async (
    bookingId: string,
    enteredPin: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!authToken) return { ok: false, error: 'Oturum bulunamadı.' };
    const res = await apiClient.verifyBookingPin(authToken, bookingId, enteredPin);
    if (res.ok && res.state) {
      applyServerState(res.state);
      showToast('Güvenlik kodu doğrulandı ve işlem tamamlandı!', 'info');
    }
    return { ok: res.ok, error: res.error };
  };

  const handleCompleteWithoutPin = async (bookingId: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.completeBookingWithoutPin(authToken, bookingId);
      applyServerState(res.state);
      showToast('Yolculuk tamamlandı! Karşılıklı puanlama açıldı.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'İşlem tamamlanamadı.', 'error');
    }
  };

  const handleMutualRatingSubmit = async (stars: number, reason: string, note: string) => {
    if (!authToken || !activeBooking || !ratingModalTarget) return;
    try {
      const res = await apiClient.submitRating(authToken, activeBooking.id, {
        target: ratingModalTarget,
        stars,
        reason,
        note,
      });
      applyServerState(res.state);
      setRatingModalTarget(null);
      showToast('Değerlendirmeniz kaydedildi.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Değerlendirme gönderilemedi.', 'error');
    }
  };

  const handleDismissCompleted = async () => {
    if (!authToken || !activeBooking) {
      setActiveBooking(null);
      return;
    }
    try {
      const res = await apiClient.dismissBooking(authToken, activeBooking.id);
      applyServerState(res.state);
    } catch {
      setActiveBooking(null);
    }
  };

  // --- Accept "Son Hak" Apology Commitment ---
  const handleAcceptSonHak = async () => {
    if (!authToken) return;
    try {
      const deviceInfo = collectDeviceFingerprint();
      const res = await apiClient.acceptSonHak(authToken, deviceInfo);
      applyServerState(res.state);
      showToast(
        'Özür ve Taahhüt Metni onaylandı. 1 defaya mahsus "Son Hak" ile hesabınız açıldı.',
        'info'
      );
      if (firebaseUser) {
        void persistContractToFirestore({
          contractId: `ctr-sonhak-${Date.now()}`,
          contractType: 'son_hak_apology_commitment',
          deviceInfo,
        }).catch((err) => console.error('Firestore Son Hak sync:', err));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Onay kaydedilemedi.', 'error');
    }
  };

  // --- Driver Actions ---
  const handleUpdateTariff = async (
    _driverId: string,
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
  ) => {
    if (!authToken) return;
    try {
      const res = await apiClient.updateDriverTariff(authToken, payload);
      applyServerState(res.state);
      showToast('Yeni tarifeniz canlı olarak tüm müşterilere yansıtıldı.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Tarife güncellenemedi.', 'error');
    }
  };

  const handleToggleOnline = async (_driverId: string, nextOnline: boolean) => {
    if (!authToken) return;
    try {
      const res = await apiClient.toggleDriverOnline(authToken, nextOnline);
      applyServerState(res.state);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Durum değiştirilemedi.', 'error');
    }
  };

  const handleUpdateDriverLocation = async (
    _driverId: string,
    lat: number,
    lng: number,
    meta?: { accuracy?: number; speedKmh?: number; gpsSource?: 'live_device' | 'manual' }
  ) => {
    if (!authToken) return;
    try {
      const res = await apiClient.updateDriverLocation(authToken, lat, lng, meta);
      applyServerState(res.state);
      if (meta?.gpsSource !== 'live_device') {
        showToast('Canlı GPS konumunuz haritada güncellendi.', 'info');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Konum güncellenemedi.';
      const isFakeGpsAlert = msg.includes('Sahte') || msg.includes('Fake GPS');
      if (isFakeGpsAlert || meta?.gpsSource !== 'live_device') {
        showToast(msg, 'error');
      }
      if (isFakeGpsAlert && authToken) {
        void apiClient
          .getState(authToken)
          .then((st) => applyServerState(st))
          .catch(() => {});
      }
    }
  };

  const handleUpdateBookingStatus = async (
    bookingId: string,
    nextStatus: ActiveBooking['status']
  ) => {
    if (!authToken) return;
    try {
      const res = await apiClient.updateBookingStatus(authToken, bookingId, nextStatus);
      applyServerState(res.state);
      if (nextStatus === 'cancelled') {
        showToast('Talep reddedildi. Yeni talepler için haritada aktifsiniz.', 'warn');
      } else if (nextStatus === 'driver_en_route') {
        showToast('İşi kabul ettiniz! Alış noktasına yönlendiriliyorsunuz.', 'info');
      } else if (nextStatus === 'arrived_pickup') {
        showToast('Alış noktasına vardığınız müşteriye bildirildi.', 'info');
      } else if (nextStatus === 'in_progress') {
        showToast('Yolculuk / taşıma canlı olarak başlatıldı!', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Durum güncellenemedi.', 'error');
    }
  };

  const handleToggleFakeGps = async (_driverId: string, isFake: boolean) => {
    if (!authToken) return;
    try {
      const res = await apiClient.toggleDriverFakeGps(authToken, isFake);
      applyServerState(res.state);
      showToast(
        isFake
          ? 'Sahte Konum (Fake GPS) tespit edildi! İşlem durduruldu ve haritadan gizlendiniz.'
          : 'Gerçek GPS sinyali doğrulandı.',
        isFake ? 'error' : 'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'GPS durumu güncellenemedi.', 'error');
    }
  };

  const handlePaySubscription = async () => {
    if (!authToken) return;
    try {
      const res = await apiClient.payDriverSubscription(authToken);
      applyServerState(res.state);
      showToast(
        'Aylık 500 TL abonelik ödemesi alındı. Hesabınız anında aktifleştirildi.',
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ödeme işlenemedi.', 'error');
    }
  };

  // --- Driver Profile Photo, Optional Pre-Accounting Expenses & Fleet Linking ---
  const handleUpdateDriverProfilePhoto = async (profilePhotoUrl: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.updateDriverProfilePhoto(authToken, profilePhotoUrl);
      applyServerState(res.state);
      showToast('Profil fotoğrafınız güncellendi ve müşterilere yansıtıldı.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Profil fotoğrafı güncellenemedi.', 'error');
    }
  };

  const handleUpdateDriverCapacity = async (payload: {
    occupiedSlots: boolean[];
    routeNote?: string;
  }) => {
    if (!authToken) return;
    try {
      const res = await apiClient.updateDriverCapacity(authToken, payload);
      applyServerState(res.state);
      showToast('Araç kapak / doluluk durumunuz canlı olarak müşterilere yansıtıldı.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Doluluk durumu güncellenemedi.', 'error');
    }
  };

  const handleAddDriverExpense = async (payload: {
    category: ExpenseCategory;
    amountTL: number;
    note: string;
    date?: string;
    receiptPhotoDataUrl?: string;
  }) => {
    if (!authToken) return;
    try {
      const res = await apiClient.addDriverExpense(authToken, {
        category: payload.category,
        amountTL: payload.amountTL,
        description: payload.note,
        dateKey: payload.date,
        receiptPhotoDataUrl: payload.receiptPhotoDataUrl,
      });
      applyServerState(res.state);
      showToast('Gider kaydı ön muhasebe defterinize eklendi.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gider kaydedilemedi.', 'error');
    }
  };

  const handleDeleteDriverExpense = async (expenseId: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.deleteDriverExpense(authToken, expenseId);
      applyServerState(res.state);
      showToast('Gider kaydı silindi.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gider silinemedi.', 'error');
    }
  };

  const handleJoinFleetCompany = async (inviteCode: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.joinFleetCompany(authToken, inviteCode);
      applyServerState(res.state);
      showToast(
        inviteCode.trim()
          ? 'Filo şirketine başarıyla bağlandınız.'
          : 'Filo şirketi bağlantınız kaldırıldı.',
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Filo bağlantısı güncellenemedi.', 'error');
    }
  };

  const handleRemoveDriverFromFleet = async (driverId: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.removeDriverFromFleet(authToken, driverId);
      applyServerState(res.state);
      showToast('Şoför filonuzdan çıkarıldı.', 'warn');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'İşlem yapılamadı.', 'error');
    }
  };

  const handleUpdateFleetDriverCapacity = async (
    driverId: string,
    payload: { occupiedSlots: boolean[]; routeNote?: string }
  ) => {
    if (!authToken) return;
    try {
      const res = await apiClient.updateFleetDriverCapacity(authToken, driverId, payload);
      applyServerState(res.state);
      showToast('Filo aracının kapak / doluluk durumu canlı güncellendi.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Doluluk güncellenemedi.', 'error');
    }
  };

  const handleUpdateFleetSettings = async (payload: {
    fleetSector: FleetSector;
    compensation: FleetCompensationTerms;
    applyToAllDrivers?: boolean;
  }) => {
    if (!authToken) return;
    try {
      const res = await apiClient.updateFleetSettings(authToken, payload);
      applyServerState(res.state);
      showToast('Filo sektörü ve şoför paylaşım/kiralama şartları güncellendi.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Filo ayarları güncellenemedi.', 'error');
    }
  };

  const handleUpdateFleetDriverTerms = async (
    driverId: string,
    compensation: FleetCompensationTerms | null
  ) => {
    if (!authToken) return;
    try {
      const res = await apiClient.updateFleetDriverTerms(authToken, driverId, { compensation });
      applyServerState(res.state);
      showToast('Şoförün yüzdelik pay / araç kiralama şartı güncellendi.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Şoför şartı güncellenemedi.', 'error');
    }
  };

  const handleDispatchFleetJob = async (payload: {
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
  }) => {
    if (!authToken) return;
    const res = await apiClient.dispatchFleetJob(authToken, {
      driverId: payload.driverId,
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      origin: payload.origin,
      destination: payload.destination,
      distanceKm: payload.distanceKm,
      durationMin: payload.durationMin,
      routePath: payload.routePath,
      cargoDescription: payload.cargoDescription,
      cargoWeightLabel: payload.cargoWeightLabel,
      agreedPriceTL: payload.totalPrice,
      requestedKapakCount: payload.requestedKapakCount,
      cargoPhotoDataUrl: payload.cargoPhotoDataUrl,
      hidePriceFromDriver: payload.hidePriceFromDriver,
      driverInstructionNote: payload.driverInstructionNote,
      requireWaybill: payload.requireWaybill,
      whatsappLocationUrl: payload.whatsappLocationUrl,
    });
    applyServerState(res.state);
    showToast('Dışarıdan sevkiyat emri şoförün Görevlerim sekmesine anlık gönderildi!', 'info');
  };

  // --- Emergency SOS ---
  const handleTriggerSos = async (role: 'customer' | 'driver', note: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.triggerSos(authToken, note);
      applyServerState(res.state);
      showToast('ACİL DURUM (SOS) bildirimi canlı konumla Admin Paneline iletildi!', 'error');

      if (firebaseUser) {
        const loc = activeBooking?.origin ?? { lat: 41.0122, lng: 29.0155 };
        void persistSosToFirestore({
          alertId: `sos-${Date.now()}`,
          reporterName: role === 'driver' ? 'Şoför' : 'Müşteri',
          reporterRole: role,
          lat: loc.lat,
          lng: loc.lng,
          note,
        }).catch((err) => console.error('Firestore SOS sync:', err));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'SOS gönderilemedi.', 'error');
    }
  };

  // --- Admin Handlers ---
  const handleApproveDriver = async (driverId: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.approveDriver(authToken, driverId);
      applyServerState(res.state);
      showToast(
        'Evraklar onaylandı! Şoföre 60 gün ücretsiz deneme tanımlandı ve tüm müşterilere canlı yayınlandı.',
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Onay işlemi başarısız.', 'error');
    }
  };

  const handleRejectDriver = async (driverId: string, reason: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.rejectDriver(authToken, driverId, reason);
      applyServerState(res.state);
      showToast('Başvuru reddedildi ve sebep şoföre iletildi.', 'warn');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Red işlemi başarısız.', 'error');
    }
  };

  const handleApproveFleet = async (fleetId: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.approveFleet(authToken, fleetId);
      applyServerState(res.state);
      showToast(
        'Filo kurumsal evrakları onaylandı! Filo davet kodu ve dış iş atama ekranı aktifleştirildi.',
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Filo onayı başarısız.', 'error');
    }
  };

  const handleRejectFleet = async (fleetId: string, reason: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.rejectFleet(authToken, fleetId, reason);
      applyServerState(res.state);
      showToast('Filo başvurusu reddedildi ve gerekçe filo hesabına iletildi.', 'warn');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Filo red işlemi başarısız.', 'error');
    }
  };

  const handleUpdateFleetDocuments = async (documents: {
    taxPlateName: string;
    tradeRegistryName: string;
    authSignatureName: string;
    transportCertName: string;
    taxPlateDataUrl?: string;
    tradeRegistryDataUrl?: string;
    authSignatureDataUrl?: string;
    transportCertDataUrl?: string;
  }) => {
    if (!authToken) return;
    try {
      const res = await apiClient.updateFleetDocuments(authToken, documents);
      applyServerState(res.state);
      showToast('Kurumsal filo evraklarınız güncellendi ve yönetici incelemesine iletildi.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Filo evrakları güncellenemedi.', 'error');
    }
  };

  const handleAdminUpdateSubscription = async (
    driverId: string,
    status: 'trial' | 'active' | 'expired',
    trialDaysLeft: number
  ) => {
    if (!authToken) return;
    try {
      const res = await apiClient.adminUpdateSubscription(
        authToken,
        driverId,
        status,
        trialDaysLeft
      );
      applyServerState(res.state);
      showToast('Abonelik durumu güncellendi ve canlı yansıtıldı.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Abonelik güncellenemedi.', 'error');
    }
  };

  const handleResolveSos = async (alertId: string) => {
    if (!authToken) return;
    try {
      const res = await apiClient.resolveSos(authToken, alertId);
      applyServerState(res.state);
      showToast('SOS kaydı çözüldü olarak işaretlendi.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'SOS güncellenemedi.', 'error');
    }
  };

  const handleLogout = () => {
    if (authToken) {
      void apiClient.logout(authToken).catch(() => {});
    }
    setAuthToken(null);
    setAuthSession(null);
    setCustomers([]);
    setDrivers([]);
    setFleetCompanies([]);
    setBookings([]);
    setActiveBooking(null);
    setOpenJobs([]);
    setExpenses([]);
    setSosAlerts([]);
    setContractRecords([]);
    setAuthTab('login');
    setRatingModalTarget(null);
    showToast('Oturum kapatıldı. Giriş ekranına yönlendirildiniz.', 'info');
  };

  const safeCustomers = Array.isArray(customers) ? customers : [];
  const safeDrivers = Array.isArray(drivers) ? drivers : [];
  const safeFleetCompanies = Array.isArray(fleetCompanies) ? fleetCompanies : [];
  const safeSosAlerts = Array.isArray(sosAlerts) ? sosAlerts : [];

  const loggedInCustomer =
    authSession?.role === 'customer'
      ? safeCustomers.find((c) => c.id === authSession.customerId) ?? null
      : null;
  const loggedInDriver =
    authSession?.role === 'driver'
      ? safeDrivers.find((d) => d.id === authSession.driverId) ?? null
      : null;
  const loggedInFleet =
    authSession?.role === 'fleet'
      ? safeFleetCompanies.find((f) => f.id === authSession.fleetId) ?? null
      : null;
  const customerActiveBooking =
    loggedInCustomer && activeBooking?.customerId === loggedInCustomer.id ? activeBooking : null;
  const driverActiveBooking =
    loggedInDriver && activeBooking?.driverId === loggedInDriver.id ? activeBooking : null;
  const openSosCount = safeSosAlerts.filter((a) => a.status === 'open').length;

  return (
    <ErrorBoundary>
      <APIProvider apiKey={GOOGLE_MAPS_API_KEY} language="tr" region="TR">
        <div className="min-h-[100dvh] overflow-x-clip bg-[#09090B] text-[#F5F5F7] flex flex-col">
          {/* Graceful Offline Tolerance Banner */}
          {isOffline && (
            <div className="bg-[#181209] border-b border-amber-500/30 text-amber-100 px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 sticky top-0 z-50">
              <WifiOff className="w-3.5 h-3.5 text-[#E5C158] shrink-0" />
              <span>
                İnternet bağlantısı kesildi — bağlantı geri geldiğinde tüm canlı veriler otomatik eşitlenecektir.
              </span>
            </div>
          )}

          {/* Required Tier-1 / Tier-2 Google Maps Platform Demo Quota Banner */}
          {quotaExceeded && (
            <div className="bg-amber-950/90 border-b border-amber-500/30 text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-[#F3DC86] hover:text-white"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
          )}

          {/* KARGA VIP Obsidian 3-Zone Top Bar */}
          <header className="sticky top-0 z-30 safe-top bg-[#09090B]/88 backdrop-blur-xl border-b border-white/10">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
              {/* Zone 1: KARGA VIP Brand Crest */}
              <button
                type="button"
                onClick={() => {
                  if (!authSession) setAuthTab('login');
                }}
                className="whitespace-nowrap shrink-0 flex items-center"
              >
                <KargaLogo size="md" />
              </button>

              {/* Zone 2: Strictly Role-Isolated Context */}
              {!authSession ? (
                <nav
                  aria-label="Giriş ve Kayıt"
                  className="hidden sm:flex items-center gap-6 text-sm font-bold"
                >
                  <button
                    type="button"
                    onClick={() => setAuthTab('login')}
                    className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      authTab === 'login'
                        ? 'border-[#D4AF37] text-[#F5F5F7]'
                        : 'border-transparent text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t('login')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthTab('register')}
                    className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      authTab === 'register'
                        ? 'border-[#D4AF37] text-[#F5F5F7]'
                        : 'border-transparent text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t('register')}
                  </button>
                </nav>
              ) : (
                <div className="hidden md:flex items-center text-sm font-semibold text-zinc-300 truncate">
                  {authSession.role === 'customer' && loggedInCustomer && (
                    <span className="truncate">
                      {loggedInCustomer.firstName} {loggedInCustomer.lastName}
                      {loggedInCustomer.username ? ` (@${loggedInCustomer.username})` : ''}
                    </span>
                  )}
                  {authSession.role === 'driver' && loggedInDriver && (
                    <span className="truncate">
                      {loggedInDriver.fullName} ·{' '}
                      <span data-no-translate="true" className="text-[#E5C158] font-mono">
                        {loggedInDriver.vehicle.plate}
                      </span>
                    </span>
                  )}
                  {authSession.role === 'fleet' && loggedInFleet && (
                    <span className="truncate">
                      {loggedInFleet.companyName} ({drivers.length})
                    </span>
                  )}
                  {authSession.role === 'admin' && (
                    <span className="truncate">
                      <span className="text-[#E5C158] font-bold">KARGA</span> Yönetim Merkezi (@{authSession.adminUsername})
                      {openSosCount > 0 ? ` · Açık SOS: ${openSosCount}` : ''}
                    </span>
                  )}
                </div>
              )}

              {/* Zone 3: Language Switcher + PWA Install + Single Clean Action */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <LanguageSwitcher variant="compact" />
                <PWAInstallButton />
                {!authSession ? (
                  <button
                    type="button"
                    onClick={() => setAuthTab(authTab === 'login' ? 'register' : 'login')}
                    className="inline-flex items-center justify-center min-h-[36px] sm:min-h-[38px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C89D28] hover:from-[#F3DC86] hover:to-[#D4AF37] text-[#09090B] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors shadow-[0_2px_12px_rgba(212,175,55,0.22)]"
                  >
                    {authTab === 'login' ? t('register') : t('login')}
                  </button>
                ) : (
                  <>
                    {authSession.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (firebaseUser) {
                            void signOutUser()
                              .then(() => showToast('Google bulut oturumu kapatıldı.', 'info'))
                              .catch(() => showToast('Bulut oturumu kapatılamadı.', 'warn'));
                          } else {
                            void signInWithGoogle()
                              .then(() =>
                                showToast(
                                  'Google hesabı bağlandı. Kayıtlar Firestore ile eşitlenir.',
                                  'info'
                                )
                              )
                              .catch((err) => {
                                console.error('Google Sign-In error:', err);
                                showToast('Bulut girişi tamamlanamadı.', 'warn');
                              });
                          }
                        }}
                        className="hidden sm:inline-flex min-h-[38px] px-3 py-2 rounded-xl border border-white/12 bg-[#16161B] hover:bg-[#1E1E24] text-zinc-200 text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Cloud className="w-3.5 h-3.5 text-[#E5C158]" />
                        <span>{firebaseUser ? 'Bulut Bağlı' : 'Bulut Eşitle'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="min-h-[38px] px-3 py-2 rounded-xl border border-white/12 bg-[#16161B] hover:bg-[#1E1E24] hover:border-[#D4AF37]/40 text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
                      <span className="hidden sm:inline">{t('logout')}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </header>

          {/* Non-intrusive Toast Notification (RTL-aware) */}
          {toast && (
            <div className="fixed top-16 sm:top-20 end-4 z-40 max-w-sm w-[calc(100%-2rem)]">
              <div
                className={`rounded-2xl px-4 py-3 shadow-2xl border text-xs font-semibold flex items-start justify-between gap-3 backdrop-blur-md ${
                  toast.tone === 'error'
                    ? 'bg-red-950/95 text-red-100 border-red-500/40'
                    : toast.tone === 'warn'
                    ? 'bg-amber-950/95 text-amber-100 border-amber-500/40'
                    : 'bg-[#141419]/95 text-[#F5F5F7] border-[#D4AF37]/40'
                }`}
              >
                <div className="flex items-start gap-2 leading-snug">
                  <Bell className="w-4 h-4 shrink-0 mt-0.5 text-[#E5C158]" />
                  <span>{toast.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="text-zinc-400 hover:text-white shrink-0"
                  aria-label="Bildirimi kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Active Workspace Content (Strictly Role-Isolated & Live Multi-Device Synced) */}
          <main
            className={`flex-1 safe-bottom ${
              authSession && authSession.role !== 'admin' ? 'pb-28' : ''
            }`}
          >
            {restoringSession && !authSession && (
              <div className="max-w-md mx-auto px-4 py-20 text-center space-y-3">
                <div className="flex justify-center">
                  <KargaLogo size="lg" showWordmark={false} />
                </div>
                <div className="text-sm font-extrabold text-[#F5F5F7]">
                  Oturumunuz Kontrol Ediliyor...
                </div>
                <p className="text-xs text-slate-500">
                  Kayıtlı hesabınız varsa otomatik olarak panelinize yönlendirileceksiniz.
                </p>
              </div>
            )}

            {!restoringSession && !authSession && (
              <AuthPortal
                initialTab={authTab}
                onTabChange={setAuthTab}
                onAuthSuccess={handleAuthSuccess}
              />
            )}

            {authSession?.role === 'customer' && loggedInCustomer && (
              <CustomerBookingWorkspace
                customer={loggedInCustomer}
                drivers={drivers}
                bookings={bookings}
                openJobs={openJobs}
                activeBooking={customerActiveBooking}
                onStartBooking={(p) => void handleStartBooking(p)}
                onCreateOpenJob={(p) => handleCreateOpenJob(p)}
                onCancelOpenJob={(id) => handleCancelOpenJob(id)}
                onSendOpenJobMessage={(jobId, text, quickKey) =>
                  handleSendOpenJobMessage(jobId, text, quickKey)
                }
                onSendMessage={(id, role, text, quickKey) =>
                  void handleSendMessage(id, role, text, quickKey)
                }
                onVerifyPinAndComplete={handleVerifyPinAndComplete}
                onCompleteWithoutPin={(id) => void handleCompleteWithoutPin(id)}
                onTriggerSos={(role, note) => void handleTriggerSos(role, note)}
                onOpenRatingModal={(target) => setRatingModalTarget(target)}
                onDismissCompleted={() => void handleDismissCompleted()}
                onLogout={handleLogout}
              />
            )}

            {authSession?.role === 'driver' && loggedInDriver && (
              <DriverDashboardWorkspace
                driver={loggedInDriver}
                bookings={bookings}
                openJobs={openJobs}
                expenses={expenses}
                onAcceptOpenJob={(jobId) => handleAcceptOpenJob(jobId)}
                onSendOpenJobMessage={(jobId, text, quickKey) =>
                  handleSendOpenJobMessage(jobId, text, quickKey)
                }
                onUpdateProfilePhoto={(url) => handleUpdateDriverProfilePhoto(url)}
                onUpdateCapacity={(payload) => handleUpdateDriverCapacity(payload)}
                onAddExpense={(payload) => handleAddDriverExpense(payload)}
                onDeleteExpense={(id) => handleDeleteDriverExpense(id)}
                onJoinFleet={(inviteCode) => handleJoinFleetCompany(inviteCode)}
                onUpdateTariff={(id, payload) => void handleUpdateTariff(id, payload)}
                onToggleOnline={(id, online) => void handleToggleOnline(id, online)}
                onToggleFakeGps={(id, isFake) => void handleToggleFakeGps(id, isFake)}
                onUpdateDriverLocation={(id, lat, lng, meta) =>
                  void handleUpdateDriverLocation(id, lat, lng, meta)
                }
                onUpdateBookingStatus={(id, status) => void handleUpdateBookingStatus(id, status)}
                onUploadBookingPhoto={(bookingId, phase, dataUrl, gpsCoords) =>
                  handleUploadBookingPhoto(bookingId, phase, dataUrl, gpsCoords ?? undefined)
                }
                onDeleteBookingPhoto={(bookingId, photoId) =>
                  handleDeleteBookingPhoto(bookingId, photoId)
                }
                onPaySubscription={() => void handlePaySubscription()}
                activeBooking={driverActiveBooking}
                onSendMessage={(id, role, text, quickKey) =>
                  void handleSendMessage(id, role, text, quickKey)
                }
                onVerifyPinAndComplete={handleVerifyPinAndComplete}
                onCompleteWithoutPin={(id) => void handleCompleteWithoutPin(id)}
                onTriggerSos={(role, note) => void handleTriggerSos(role, note)}
                onOpenRatingModal={(target) => setRatingModalTarget(target)}
                onDismissCompleted={() => void handleDismissCompleted()}
                onLogout={handleLogout}
              />
            )}

            {authSession?.role === 'fleet' && loggedInFleet && (
              <FleetDashboardWorkspace
                fleet={loggedInFleet}
                drivers={drivers}
                bookings={bookings}
                expenses={expenses}
                sosAlerts={sosAlerts}
                onRemoveDriver={(driverId) => handleRemoveDriverFromFleet(driverId)}
                onUpdateDriverCapacity={(driverId, payload) =>
                  handleUpdateFleetDriverCapacity(driverId, payload)
                }
                onDispatchExternalJob={(payload) => handleDispatchFleetJob(payload)}
                onUpdateFleetSettings={(payload) => handleUpdateFleetSettings(payload)}
                onUpdateDriverTerms={(driverId, compensation) =>
                  handleUpdateFleetDriverTerms(driverId, compensation)
                }
                onUpdateFleetDocuments={(docs) => handleUpdateFleetDocuments(docs)}
                onLogout={handleLogout}
              />
            )}

            {authSession?.role === 'admin' && (
              <AdminDashboardWorkspace
                drivers={drivers}
                customers={customers}
                fleetCompanies={fleetCompanies}
                bookings={bookings}
                openJobs={openJobs}
                expenses={expenses}
                activeBooking={activeBooking}
                sosAlerts={sosAlerts}
                contractRecords={contractRecords}
                onApproveDriver={(id) => void handleApproveDriver(id)}
                onRejectDriver={(id, reason) => void handleRejectDriver(id, reason)}
                onApproveFleet={(id) => void handleApproveFleet(id)}
                onRejectFleet={(id, reason) => void handleRejectFleet(id, reason)}
                onAdminUpdateSubscription={(id, st, days) =>
                  void handleAdminUpdateSubscription(id, st, days)
                }
                onResolveSos={(id) => void handleResolveSos(id)}
              />
            )}

            {((authSession?.role === 'customer' && !loggedInCustomer) ||
              (authSession?.role === 'driver' && !loggedInDriver) ||
              (authSession?.role === 'fleet' && !loggedInFleet)) && (
              <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
                <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-3">
                  <div className="text-base font-extrabold text-slate-950">
                    Hesap Verileri Senkronize Ediliyor
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Sunucu bağlantısı yenilenirken profil bilgileriniz yüklenemedi. Aşağıdan anında tekrar deneyebilirsiniz.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!authToken) return;
                        void apiClient
                          .getState(authToken)
                          .then((st) => applyServerState(st))
                          .catch((err) =>
                            showToast(
                              err instanceof Error ? err.message : 'Veriler yenilenemedi.',
                              'error'
                            )
                          );
                      }}
                      className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-bold"
                    >
                      Verileri Yenile
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="min-h-[42px] px-4 py-2 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold"
                    >
                      Çıkış Yap
                    </button>
                  </div>
                </div>
              </div>
            )}
          </main>

          {/* Full-Screen 5-Warning Block / Son Hak Apology / Permanent Ban Overlay */}
          {authSession?.role === 'driver' &&
            loggedInDriver &&
            (loggedInDriver.accountStatus === 'blocked' ||
              loggedInDriver.accountStatus === 'banned') && (
              <DisciplineOverlayModal
                userName={loggedInDriver.fullName}
                roleLabel="Hizmet Veren / Şoför"
                accountStatus={loggedInDriver.accountStatus}
                warningsCount={loggedInDriver.warningsCount}
                warningHistory={loggedInDriver.warningHistory}
                onAcceptSonHak={() => void handleAcceptSonHak()}
                onLogout={handleLogout}
              />
            )}

          {authSession?.role === 'customer' &&
            loggedInCustomer &&
            (loggedInCustomer.accountStatus === 'blocked' ||
              loggedInCustomer.accountStatus === 'banned') && (
              <DisciplineOverlayModal
                userName={`${loggedInCustomer.firstName} ${loggedInCustomer.lastName}`}
                roleLabel="Müşteri"
                accountStatus={loggedInCustomer.accountStatus}
                warningsCount={loggedInCustomer.warningsCount}
                warningHistory={loggedInCustomer.warningHistory}
                onAcceptSonHak={() => void handleAcceptSonHak()}
                onLogout={handleLogout}
              />
            )}

          {/* Mutual Rating Modal (<3 Stars Mandatory Reason -> Auto Warning) */}
          {activeBooking && ratingModalTarget && (
            <MutualRatingModal
              isOpen={true}
              targetName={
                ratingModalTarget === 'driver'
                  ? activeBooking.driverName
                  : activeBooking.customerName
              }
              targetRoleLabel={ratingModalTarget === 'driver' ? 'Şoför' : 'Müşteri'}
              raterRoleLabel={ratingModalTarget === 'driver' ? 'Müşteri' : 'Şoför'}
              onSubmit={(stars, reason, note) => void handleMutualRatingSubmit(stars, reason, note)}
              onClose={() => setRatingModalTarget(null)}
            />
          )}
        </div>
      </APIProvider>
    </ErrorBoundary>
  );
}
