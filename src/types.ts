export type AppViewMode = 'customer' | 'driver' | 'fleet' | 'register' | 'admin';

export type ServiceType = 'nakliye' | 'kurye' | 'taksi' | 'paylasimli';

export type VehicleClass =
  | 'moto_kurye'
  | 'panelvan'
  | 'kamyonet'
  | 'kamyon'
  | 'tir'
  | 'binek_taksi';

export type ExpenseCategory =
  | 'yakit'
  | 'bakim'
  | 'kopru_otoyol'
  | 'sigorta_vergi'
  | 'yemek_harcirah'
  | 'diger';

export type NakliyeSpecialty = 'evden_eve' | 'ticari_yuk';

export const LOCAL_DISPATCH_RADIUS_KM = 15;

export type DriverLoginSector =
  | 'kurye'
  | 'evden_eve'
  | 'ticari_nakliye'
  | 'taksi_paylasimli';

export interface VehicleCapacityState {
  totalKapak: number;
  occupiedSlots: boolean[]; // true = Dolu, false = Boş
  routeNote?: string;
  updatedAt?: string;
}

export type DriverCategory =
  | 'kurye'
  | 'sehir_ici_nakliye'
  | 'sehirler_arasi_nakliye'
  | 'taksi'
  | 'paylasimli';

export type AccountDisciplineStatus = 'active' | 'blocked' | 'last_chance' | 'banned';

export type SubscriptionStatus = 'trial' | 'active' | 'expired';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type PaymentMethod = 'Nakit' | 'IBAN / FAST' | 'POS';

export interface DriverExpenseRecord {
  id: string;
  driverId: string;
  category: ExpenseCategory;
  amountTL: number;
  description: string;
  dateKey: string;
  receiptPhotoDataUrl?: string;
  createdAt: string;
}

export type FleetSector =
  | 'kurye'
  | 'taksi'
  | 'evden_eve'
  | 'ticari_nakliye'
  | 'paylasimli'
  | 'karma';

export type FleetCompModel = 'none' | 'percentage' | 'vehicle_rental' | 'salary_plus_bonus';
export type FleetRentalPeriod = 'gunluk' | 'haftalik' | 'aylik';

export interface FleetCompensationTerms {
  model: FleetCompModel;
  driverSharePercent?: number;
  fleetSharePercent?: number;
  rentalFeeTL?: number;
  rentalPeriod?: FleetRentalPeriod;
  note?: string;
}

export interface FleetCompanyDocuments {
  taxPlateName: string; // Vergi Levhası
  tradeRegistryName: string; // Ticaret Sicil / Faaliyet Belgesi
  authSignatureName: string; // İmza Sirküleri & Yetkili Kimliği
  transportCertName: string; // Yetki Belgesi (K1/K2/L1/P1 veya Oda Kaydı)
  taxPlateDataUrl?: string;
  tradeRegistryDataUrl?: string;
  authSignatureDataUrl?: string;
  transportCertDataUrl?: string;
}

export interface FleetCompanyProfile {
  id: string;
  username: string;
  companyName: string;
  fleetSector: FleetSector;
  compensation?: FleetCompensationTerms;
  taxNumber: string;
  contactName: string;
  phone: string;
  inviteCode: string;
  approvalStatus: ApprovalStatus;
  rejectionReason?: string;
  documents?: FleetCompanyDocuments;
  createdAt: string;
}

export interface OpenJobMessage {
  id: string;
  senderRole: 'customer' | 'driver';
  senderId: string;
  senderName: string;
  text: string;
  quickStatusKey?: 'on_way' | 'at_door' | 'loading' | 'delivered' | 'waiting_5min';
  timestamp: string;
}

export interface LatLngPoint {
  lat: number;
  lng: number;
  label: string;
}

export interface WarningLog {
  id: string;
  date: string;
  stars: number;
  reason: string;
  givenBy: string;
  note?: string;
}

export interface DriverReview {
  id: string;
  bookingId: string;
  customerName: string;
  stars: number;
  reason?: string;
  comment?: string;
  serviceType: ServiceType;
  createdAt: string;
}

export interface BookingPhotoProof {
  id: string;
  phase: 'pickup' | 'delivery' | 'waybill';
  dataUrl: string;
  capturedAt: string;
  gpsCoords?: { lat: number; lng: number };
  liveCameraVerified?: boolean;
  note?: string;
}

export interface ContractAcceptanceRecord {
  id: string;
  userId: string;
  userName: string;
  contractType: 'driver_onboarding_agreement' | 'son_hak_apology_commitment';
  acceptedAt: string;
  deviceInfo: string;
  scrolledToBottom: boolean;
}

export interface DriverDocuments {
  idFrontName: string;
  idBackName: string;
  liveSelfieName?: string;
  criminalRecordName?: string; // e-Devlet Adli Sicil Kaydı
  licenseName: string;
  registrationName: string;
  taxPlateName?: string;
  professionalCertName?: string; // SRC, K1/K2
  vehiclePhotos: {
    front: string;
    rear: string;
    side: string;
    cargo: string;
  };
}

export interface DriverProfile {
  id: string;
  username?: string;
  passwordHash?: string;
  fullName: string;
  phone: string;
  profilePhotoUrl?: string;
  category: DriverCategory;
  vehicleClass: VehicleClass;
  nakliyeSpecialty?: NakliyeSpecialty;
  capacityState?: VehicleCapacityState;
  serviceTypes: ServiceType[];
  fleetCompanyId?: string;
  fleetCompanyName?: string;
  fleetCompanySector?: FleetSector;
  fleetCompensation?: FleetCompensationTerms;
  hasCustomFleetTerms?: boolean;
  taxiStandName?: string;
  vipDiscountCode?: string;
  // Şoför odaklı dinamik fiyatlandırma (Tamamen şoför belirler)
  pricePerKm: number; // TL / km
  baseFee: number; // Sabit açılış ücreti (TL)
  loadingFee: number; // Yükleme / indirme desteği ücreti (TL)
  minFare?: number; // Minimum kısa mesafe ücreti (TL)
  waitingFeePerMin?: number; // İlk 5 dk sonrası bekleme ücreti (TL/dk)
  nightTariffPercent?: number; // Gece tarifesi farkı (%) 22:00-06:00
  vehicle: {
    brand: string;
    model: string;
    year: number;
    plate: string;
    capacity: string;
    features: string[];
    photoUrl: string;
  };
  iban: string;
  paymentMethods: PaymentMethod[];
  approvalStatus: ApprovalStatus;
  rejectionReason?: string;
  // Sadece hizmet verenlere özel abonelik (60 gün ücretsiz + aylık 500 TL)
  subscriptionStatus: SubscriptionStatus;
  trialDaysLeft: number; // 0..60
  monthlyFeeTL: number; // 500 TL sabit
  lastPaymentDate?: string;
  // Gerçek zamanlı GPS & Güvenlik
  isOnline: boolean;
  fakeGpsDetected: boolean;
  lastGpsUpdateAt: string;
  gpsAccuracyMeters: number;
  location: {
    lat: number;
    lng: number;
  };
  gpsSource?: 'live_device' | 'manual';
  // Puanlama & 5 Uyarı / Son Hak disiplini
  rating: number;
  ratingCount: number;
  completedTrips: number;
  warningsCount: number;
  accountStatus: AccountDisciplineStatus;
  usedLastChance: boolean;
  warningHistory: WarningLog[];
  reviews?: DriverReview[];
  documents: DriverDocuments;
  contractRecord: ContractAcceptanceRecord;
}

export interface CustomerProfile {
  id: string;
  username?: string;
  passwordHash?: string;
  firstName: string;
  lastName: string;
  phone: string;
  tcKimlikMasked: string;
  otpVerified: boolean;
  identityVerified: boolean;
  selfieVerified: boolean;
  rating: number;
  ratingCount: number;
  warningsCount: number;
  accountStatus: AccountDisciplineStatus;
  usedLastChance: boolean;
  warningHistory: WarningLog[];
}

export interface ServiceRequestDetails {
  // Araç Klasmanı (Müşteri seçimi -> Sadece seçilen klasmandaki araçlara düşer)
  vehicleClass: VehicleClass;
  // Nakliye
  nakliyeScope: 'sehir_ici' | 'sehirler_arasi';
  nakliyeSpecialty?: NakliyeSpecialty;
  requestedKapakCount?: number;
  needsLoadingHelp: boolean;
  cargoDescription: string;
  cargoPhotoName?: string;
  cargoPhotoDataUrl?: string;
  cargoDocumentName?: string;
  cargoDocumentDataUrl?: string;
  // Kurye
  packageSize: 'Zarf / Evrak' | 'Küçük Kutu (5 kg)' | 'Orta Kutu (15 kg)' | 'Büyük Paket (30 kg+)';
  packageFragility: 'Standart' | 'Kırılabilir' | 'Soğuk Zincir' | 'Değerli Evrak';
  deliveryUrgency: 'Standart' | 'Ekspres (45 dk)' | 'Acil VIP';
  // Taksi
  taxiTiming: 'Anlık' | 'İleri Tarihli';
  scheduledDateTime: string;
  passengerCount: number;
  // Paylaşımlı Yolculuk
  sharedSeats: number;
  sharedDepartureTime: string;
}

export interface ChatMessage {
  id: string;
  senderRole: 'customer' | 'driver' | 'system';
  senderName: string;
  text: string;
  quickStatusKey?: 'on_way' | 'at_door' | 'loading' | 'delivered' | 'waiting_5min';
  timestamp: string;
}

export interface FareBreakdown {
  distanceCost: number;
  baseFee: number;
  loadingFee: number;
  urgencyFee: number;
  urgencyLabel?: string;
  nightFee: number;
  nightTariffPercent: number;
  minFareAdjustment: number;
  minFareApplied: boolean;
  seatMultiplier: number;
  waitingFeePerMin: number;
  subtotal: number;
  platformCommission: number; // Daima 0 TL (%0 komisyon)
  totalPrice: number;
}

export interface LiveVehicleLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  speedKmh?: number;
  updatedAt?: string;
  gpsSource?: 'live_device' | 'route_track';
}

export interface OpenJobOffer {
  id: string;
  serviceType: ServiceType;
  vehicleClass?: VehicleClass;
  nakliyeScope?: 'sehir_ici' | 'sehirler_arasi';
  nakliyeSpecialty?: NakliyeSpecialty;
  requestedKapakCount?: number;
  distanceFromDriverKm?: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerRating: number;
  origin: LatLngPoint;
  destination: LatLngPoint;
  distanceKm: number;
  durationMin: number;
  routePath: google.maps.LatLngLiteral[];
  cargoDescription: string;
  detailsSummary: string;
  cargoPhotoDataUrl?: string;
  cargoDocumentName?: string;
  cargoDocumentDataUrl?: string;
  needsLoadingHelp: boolean;
  offeredPriceTL: number;
  status: 'open' | 'claimed' | 'cancelled';
  claimedByDriverId?: string;
  messages?: OpenJobMessage[];
  createdAt: string;
}

export interface ActiveBooking {
  id: string;
  serviceType: ServiceType;
  vehicleClass?: VehicleClass;
  nakliyeScope?: 'sehir_ici' | 'sehirler_arasi';
  nakliyeSpecialty?: NakliyeSpecialty;
  requestedKapakCount?: number;
  sourceType?: 'direct' | 'open_offer' | 'fleet_dispatch';
  customerId: string;
  customerName: string;
  customerPhone: string;
  driverId: string;
  driverName: string;
  driverPhone: string;
  driverPlate: string;
  driverVehicleLabel: string;
  driverRating?: number;
  driverPhotoUrl?: string;
  driverAvatarUrl?: string;
  origin: LatLngPoint;
  destination: LatLngPoint;
  distanceKm: number;
  durationMin: number;
  pricePerKm: number;
  baseFee: number;
  loadingFeeApplied: number;
  totalPrice: number;
  fareBreakdown?: FareBreakdown;
  paymentMethods: PaymentMethod[];
  driverIban: string;
  requestDetailsSummary: string;
  cargoPhotoDataUrl?: string;
  cargoDocumentName?: string;
  cargoDocumentDataUrl?: string;
  pickupPhotos?: BookingPhotoProof[];
  deliveryPhotos?: BookingPhotoProof[];
  waybillPhotos?: BookingPhotoProof[];
  requireWaybill?: boolean;
  hidePriceFromDriver?: boolean;
  driverInstructionNote?: string;
  cargoWeightLabel?: string;
  whatsappLocationUrl?: string;
  // 4 haneli güvenlik kodu (PIN) — Tüm kategorilerde zorunlu
  requiresPin: boolean;
  pinCode: string;
  pinVerified: boolean;
  status:
    | 'pending_driver'
    | 'driver_en_route'
    | 'arrived_pickup'
    | 'in_progress'
    | 'awaiting_rating'
    | 'completed'
    | 'cancelled';
  progressPercent: number; // 0..100 live route progress
  remainingKm?: number;
  remainingMin?: number;
  estimatedArrivalTime?: string;
  liveSpeedKmh?: number;
  driverLiveLocation?: LiveVehicleLocation;
  routePath: google.maps.LatLngLiteral[];
  messages: ChatMessage[];
  customerRatedDriver: boolean;
  driverRatedCustomer: boolean;
  createdAt: string;
  completedAt?: string;
  completedDateKey?: string;
  dismissedByCustomer?: boolean;
  dismissedByDriver?: boolean;
}

export interface SosAlertRecord {
  id: string;
  reporterRole: 'customer' | 'driver';
  reporterName: string;
  bookingId?: string;
  plate?: string;
  location: { lat: number; lng: number };
  note: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface RouteComputationResult {
  distanceKm: number;
  durationMin: number;
  path: google.maps.LatLngLiteral[];
  source: 'google_routes_api' | 'road_estimate_fallback';
}

export const LOW_RATING_REASONS = [
  'Geç kalma / Belirtilen saatte gelmeme',
  'Eşyaya / pakete özensiz yaklaşım',
  'Kaba veya saygısız iletişim',
  'Güzergah veya tarife anlaşmazlığı',
  'Araç temizliği veya güvenlik yetersizliği',
  'Konum / teslimat kurallarına uymama',
] as const;

export const DRIVER_CATEGORY_LABELS: Record<DriverCategory, string> = {
  kurye: 'Kurye',
  sehir_ici_nakliye: 'Şehir İçi Nakliye',
  sehirler_arasi_nakliye: 'Şehirler Arası Nakliye',
  taksi: 'Taksi',
  paylasimli: 'Paylaşımlı Yolculuk',
};

export const VEHICLE_CLASS_LABELS: Record<VehicleClass, string> = {
  moto_kurye: 'Moto Kurye',
  panelvan: 'Panelvan / Doblo',
  kamyonet: 'Kamyonet',
  kamyon: 'Kamyon',
  tir: 'TIR / Çekici',
  binek_taksi: 'Binek / Taksi',
};

export const VEHICLE_CLASS_SPECS: Record<VehicleClass, string> = {
  moto_kurye: 'Ufak paket / zarf · 0–25 kg',
  panelvan: 'Normal boyut · 25 kg – 1.5 Ton',
  kamyonet: 'Orta yük / ev eşyası · 1.5 – 3.5 Ton',
  kamyon: 'Büyük yük / palet · 3.5 – 15 Ton',
  tir: 'Ağır / uzun lojistik · 15+ Ton',
  binek_taksi: '1–4 yolcu binek araç',
};

export const CARGO_VEHICLE_CLASSES: VehicleClass[] = [
  'moto_kurye',
  'panelvan',
  'kamyonet',
  'kamyon',
  'tir',
];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  yakit: 'Yakıt / Akaryakıt',
  bakim: 'Bakım & Tamir',
  kopru_otoyol: 'Köprü / Otoyol / HGS',
  sigorta_vergi: 'Sigorta / MTV / Evrak',
  yemek_harcirah: 'Yemek & Harcırah',
  diger: 'Diğer Gider',
};

export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  nakliye: 'Nakliye',
  kurye: 'Kurye',
  taksi: 'Taksi',
  paylasimli: 'Paylaşımlı Yolculuk',
};

export const NAKLIYE_SPECIALTY_LABELS: Record<NakliyeSpecialty, string> = {
  evden_eve: 'Evden Eve Taşımacılık',
  ticari_yuk: 'Ticari / Parsiyel / Kapak Yük',
};

export const DEFAULT_KAPAK_BY_CLASS: Record<
  VehicleClass,
  { count: number; unitLabel: string; shortLabel: string }
> = {
  tir: { count: 6, unitLabel: 'Kapak (TIR Dorsesi)', shortLabel: 'Kapak' },
  kamyon: { count: 4, unitLabel: 'Kapak (Kamyon Kasası)', shortLabel: 'Kapak' },
  kamyonet: { count: 3, unitLabel: 'Kapak / Bölme', shortLabel: 'Kapak' },
  panelvan: { count: 2, unitLabel: 'Yük Bölümü', shortLabel: 'Bölüm' },
  moto_kurye: { count: 4, unitLabel: 'Paket Slotu (Çanta)', shortLabel: 'Paket Slotu' },
  binek_taksi: { count: 4, unitLabel: 'Yolcu Koltuğu', shortLabel: 'Koltuk' },
};

export const FLEET_SECTOR_LABELS: Record<FleetSector, string> = {
  kurye: 'Kurye Filosu',
  taksi: 'Taksi Filosu',
  evden_eve: 'Evden Eve Nakliye Filosu',
  ticari_nakliye: 'Ticari Nakliye / TIR Filosu',
  paylasimli: 'Paylaşımlı / Transfer Filosu',
  karma: 'Karma / Çoklu Hizmet Filosu',
};

export const FLEET_SECTOR_DESCRIPTIONS: Record<FleetSector, string> = {
  kurye: 'Moto kurye & şehir içi paket dağıtım filosu',
  taksi: 'Ticari taksi, plaka veya araç kiralama & şoför filosu',
  evden_eve: 'Ev ve ofis taşımacılığı yapan nakliye filosu',
  ticari_nakliye: 'Panelvan, kamyon, TIR ve kapak lojistik filosu',
  paylasimli: 'Yolcu transferi ve paylaşımlı yolculuk filosu',
  karma: 'Birden fazla branşta şoför ve araç yöneten filo',
};

export const FLEET_COMP_MODEL_LABELS: Record<FleetCompModel, string> = {
  none: 'Serbest / Belirtilmedi',
  percentage: 'Yüzdelik Pay (% Şoför / % Filo)',
  vehicle_rental: 'Araç Kiralama (Sabit Kira)',
  salary_plus_bonus: 'Maaş + Yüzde Prim',
};

export const FLEET_RENTAL_PERIOD_LABELS: Record<FleetRentalPeriod, string> = {
  gunluk: 'Günlük',
  haftalik: 'Haftalık',
  aylik: 'Aylık',
};

export function formatFleetCompensationSummary(terms?: FleetCompensationTerms): string {
  if (!terms || terms.model === 'none') {
    return 'Serbest / Özel Anlaşma';
  }
  if (terms.model === 'percentage') {
    const drv = terms.driverSharePercent ?? 70;
    const flt = terms.fleetSharePercent ?? 100 - drv;
    return `Şoför %${drv} / Filo %${flt}`;
  }
  if (terms.model === 'salary_plus_bonus') {
    const drv = terms.driverSharePercent ?? 20;
    return `Maaş + %${drv} Prim`;
  }
  if (terms.model === 'vehicle_rental') {
    const fee = terms.rentalFeeTL ?? 0;
    const per = FLEET_RENTAL_PERIOD_LABELS[terms.rentalPeriod ?? 'gunluk'];
    return fee > 0 ? `Araç Kiralama · ${fee.toLocaleString('tr-TR')} TL / ${per}` : `Araç Kiralama (${per})`;
  }
  return 'Serbest / Özel Anlaşma';
}
