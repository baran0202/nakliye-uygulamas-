import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';

type QuickStatusKey = 'on_way' | 'at_door' | 'loading' | 'delivered' | 'waiting_5min';
const VALID_QUICK_STATUS_KEYS: QuickStatusKey[] = [
  'on_way',
  'at_door',
  'loading',
  'delivered',
  'waiting_5min',
];

function sanitizeQuickStatusKey(raw: unknown): QuickStatusKey | undefined {
  return typeof raw === 'string' && VALID_QUICK_STATUS_KEYS.includes(raw as QuickStatusKey)
    ? (raw as QuickStatusKey)
    : undefined;
}

function shouldAutoRequireWaybill(params: {
  serviceType: ServiceType;
  nakliyeScope?: 'sehir_ici' | 'sehirler_arasi';
  vehicleClass?: VehicleClass;
  explicit?: boolean;
}): boolean {
  if (params.explicit) return true;
  if (params.serviceType === 'nakliye') {
    if (params.nakliyeScope === 'sehirler_arasi') return true;
    if (params.vehicleClass === 'kamyon' || params.vehicleClass === 'tir') return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Types (Self-contained so both `tsx server.ts` and `node server.ts` run cleanly)
// ---------------------------------------------------------------------------
type ServiceType = 'nakliye' | 'kurye' | 'taksi' | 'paylasimli';
type VehicleClass =
  | 'moto_kurye'
  | 'panelvan'
  | 'kamyonet'
  | 'kamyon'
  | 'tir'
  | 'binek_taksi';
type ExpenseCategory =
  | 'yakit'
  | 'bakim'
  | 'kopru_otoyol'
  | 'sigorta_vergi'
  | 'yemek_harcirah'
  | 'diger';
type NakliyeSpecialty = 'evden_eve' | 'ticari_yuk';
type DriverLoginSector = 'kurye' | 'evden_eve' | 'ticari_nakliye' | 'taksi_paylasimli';
interface VehicleCapacityState {
  totalKapak: number;
  occupiedSlots: boolean[];
  routeNote?: string;
  updatedAt?: string;
}
type DriverCategory =
  | 'kurye'
  | 'sehir_ici_nakliye'
  | 'sehirler_arasi_nakliye'
  | 'taksi'
  | 'paylasimli';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type SubscriptionStatus = 'trial' | 'active' | 'expired';
type AccountStatus = 'active' | 'blocked' | 'last_chance' | 'banned';
type PaymentMethod = 'Nakit' | 'IBAN / FAST' | 'POS';
type BookingStatus =
  | 'pending_driver'
  | 'driver_en_route'
  | 'arrived_pickup'
  | 'in_progress'
  | 'awaiting_rating'
  | 'completed'
  | 'cancelled';

interface WarningLog {
  id: string;
  date: string;
  stars: number;
  reason: string;
  givenBy: string;
  note?: string;
}

interface ContractAcceptanceRecord {
  id: string;
  userId: string;
  userName: string;
  contractType: 'driver_onboarding_agreement' | 'son_hak_apology_commitment';
  acceptedAt: string;
  deviceInfo: string;
  scrolledToBottom: boolean;
}

interface CustomerRecord {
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
  accountStatus: AccountStatus;
  usedLastChance: boolean;
  warningHistory: WarningLog[];
}

interface DriverRecord {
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
  pricePerKm: number;
  baseFee: number;
  minFare?: number;
  loadingFee: number;
  waitingFeePerMin?: number;
  nightTariffPercent?: number;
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
  subscriptionStatus: SubscriptionStatus;
  trialDaysLeft: number;
  monthlyFeeTL: number;
  lastPaymentDate?: string;
  isOnline: boolean;
  fakeGpsDetected: boolean;
  lastGpsUpdateAt: string;
  gpsAccuracyMeters: number;
  gpsSource?: 'live_device' | 'manual';
  location: { lat: number; lng: number };
  rating: number;
  ratingCount: number;
  completedTrips: number;
  warningsCount: number;
  accountStatus: AccountStatus;
  usedLastChance: boolean;
  warningHistory: WarningLog[];
  reviews: DriverReviewRecord[];
  documents: {
    idFrontName: string;
    idBackName: string;
    liveSelfieName?: string;
    criminalRecordName?: string;
    licenseName: string;
    registrationName: string;
    taxPlateName?: string;
    professionalCertName?: string;
    vehiclePhotos: {
      front: string;
      rear: string;
      side: string;
      cargo: string;
    };
  };
  contractRecord: ContractAcceptanceRecord;
}

interface DriverReviewRecord {
  id: string;
  bookingId: string;
  customerName: string;
  stars: number;
  reason?: string;
  comment?: string;
  serviceType: ServiceType;
  createdAt: string;
}

interface BookingPhotoProofRecord {
  id: string;
  phase: 'pickup' | 'delivery' | 'waybill';
  dataUrl: string;
  capturedAt: string;
  gpsCoords?: { lat: number; lng: number };
  liveCameraVerified?: boolean;
  note?: string;
}

interface BookingMessage {
  id: string;
  senderRole: 'customer' | 'driver' | 'system';
  senderName: string;
  text: string;
  quickStatusKey?: QuickStatusKey;
  timestamp: string;
}

interface LiveVehicleLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  speedKmh?: number;
  updatedAt?: string;
  gpsSource?: 'live_device' | 'route_track';
}

interface OpenJobMessageRecord {
  id: string;
  senderRole: 'customer' | 'driver';
  senderId: string;
  senderName: string;
  text: string;
  quickStatusKey?: QuickStatusKey;
  timestamp: string;
}

interface OpenJobOfferRecord {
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
  origin: { lat: number; lng: number; label: string };
  destination: { lat: number; lng: number; label: string };
  distanceKm: number;
  durationMin: number;
  routePath: { lat: number; lng: number }[];
  cargoDescription: string;
  detailsSummary: string;
  cargoPhotoDataUrl?: string;
  cargoDocumentName?: string;
  cargoDocumentDataUrl?: string;
  needsLoadingHelp: boolean;
  offeredPriceTL: number;
  status: 'open' | 'claimed' | 'cancelled';
  claimedByDriverId?: string;
  messages: OpenJobMessageRecord[];
  createdAt: string;
}

interface ActiveBookingRecord {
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
  origin: { lat: number; lng: number; label: string };
  destination: { lat: number; lng: number; label: string };
  distanceKm: number;
  durationMin: number;
  pricePerKm: number;
  baseFee: number;
  loadingFeeApplied: number;
  totalPrice: number;
  fareBreakdown?: Record<string, unknown>;
  paymentMethods: PaymentMethod[];
  driverIban: string;
  requestDetailsSummary: string;
  cargoPhotoDataUrl?: string;
  cargoDocumentName?: string;
  cargoDocumentDataUrl?: string;
  pickupPhotos: BookingPhotoProofRecord[];
  deliveryPhotos: BookingPhotoProofRecord[];
  waybillPhotos?: BookingPhotoProofRecord[];
  requireWaybill?: boolean;
  hidePriceFromDriver?: boolean;
  driverInstructionNote?: string;
  cargoWeightLabel?: string;
  whatsappLocationUrl?: string;
  requiresPin: boolean;
  pinCode: string;
  pinVerified: boolean;
  status: BookingStatus;
  progressPercent: number;
  remainingKm?: number;
  remainingMin?: number;
  estimatedArrivalTime?: string;
  liveSpeedKmh?: number;
  driverLiveLocation?: LiveVehicleLocation;
  routePath: { lat: number; lng: number }[];
  messages: BookingMessage[];
  customerRatedDriver: boolean;
  driverRatedCustomer: boolean;
  createdAt: string;
  completedAt?: string;
  completedDateKey?: string;
  dismissedByCustomer?: boolean;
  dismissedByDriver?: boolean;
}

interface DriverExpenseRecord {
  id: string;
  driverId: string;
  category: ExpenseCategory;
  amountTL: number;
  description: string;
  dateKey: string;
  receiptPhotoDataUrl?: string;
  createdAt: string;
}

type FleetSector =
  | 'kurye'
  | 'taksi'
  | 'evden_eve'
  | 'ticari_nakliye'
  | 'paylasimli'
  | 'karma';

type FleetCompModel = 'none' | 'percentage' | 'vehicle_rental' | 'salary_plus_bonus';
type FleetRentalPeriod = 'gunluk' | 'haftalik' | 'aylik';

interface FleetCompensationTerms {
  model: FleetCompModel;
  driverSharePercent?: number;
  fleetSharePercent?: number;
  rentalFeeTL?: number;
  rentalPeriod?: FleetRentalPeriod;
  note?: string;
}

const VALID_FLEET_SECTORS: FleetSector[] = [
  'kurye',
  'taksi',
  'evden_eve',
  'ticari_nakliye',
  'paylasimli',
  'karma',
];

const FLEET_SECTOR_LABELS_TR: Record<FleetSector, string> = {
  kurye: 'Kurye Filosu',
  taksi: 'Taksi Filosu',
  evden_eve: 'Evden Eve Nakliye Filosu',
  ticari_nakliye: 'Ticari Nakliye / TIR Filosu',
  paylasimli: 'Paylaşımlı / Transfer Filosu',
  karma: 'Karma / Çoklu Hizmet Filosu',
};

const FLEET_INVITE_PREFIX: Record<FleetSector, string> = {
  kurye: 'KR',
  taksi: 'TK',
  evden_eve: 'EE',
  ticari_nakliye: 'NK',
  paylasimli: 'PY',
  karma: 'FL',
};

interface FleetCompanyDocumentsRecord {
  taxPlateName: string;
  tradeRegistryName: string;
  authSignatureName: string;
  transportCertName: string;
  taxPlateDataUrl?: string;
  tradeRegistryDataUrl?: string;
  authSignatureDataUrl?: string;
  transportCertDataUrl?: string;
}

interface FleetCompanyRecord {
  id: string;
  username: string;
  passwordHash: string;
  companyName: string;
  fleetSector: FleetSector;
  compensation?: FleetCompensationTerms;
  taxNumber: string;
  contactName: string;
  phone: string;
  inviteCode: string;
  approvalStatus: ApprovalStatus;
  rejectionReason?: string;
  documents?: FleetCompanyDocumentsRecord;
  createdAt: string;
}

interface SosAlertRecord {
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

interface AdminAccountRecord {
  username: string;
  passwordHash: string;
}

type SessionInfo =
  | { role: 'customer'; customerId: string }
  | { role: 'driver'; driverId: string }
  | { role: 'fleet'; fleetId: string }
  | { role: 'admin'; adminUsername: string };

interface ActiveSession {
  token: string;
  session: SessionInfo;
  createdAt: number;
}

interface StoreState {
  customers: CustomerRecord[];
  drivers: DriverRecord[];
  fleetCompanies: FleetCompanyRecord[];
  bookings: ActiveBookingRecord[];
  openJobs: OpenJobOfferRecord[];
  expenses: DriverExpenseRecord[];
  sosAlerts: SosAlertRecord[];
  contractRecords: ContractAcceptanceRecord[];
  adminAccount: AdminAccountRecord | null;
  sessions: ActiveSession[];
}

interface AuthedRequest extends Request {
  authSession?: SessionInfo;
  authToken?: string;
}

// ---------------------------------------------------------------------------
// Helpers: Crypto, Time, Validation, Geodesic Fallback
// ---------------------------------------------------------------------------
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days persistent login
const SESSION_COOKIE_NAME = 'yolbir_sid';
const VALID_VEHICLE_CLASSES: VehicleClass[] = [
  'moto_kurye',
  'panelvan',
  'kamyonet',
  'kamyon',
  'tir',
  'binek_taksi',
];

function inferVehicleClass(category: DriverCategory, raw?: unknown): VehicleClass {
  if (typeof raw === 'string' && VALID_VEHICLE_CLASSES.includes(raw as VehicleClass)) {
    return raw as VehicleClass;
  }
  if (category === 'kurye') return 'moto_kurye';
  if (category === 'taksi' || category === 'paylasimli') return 'binek_taksi';
  if (category === 'sehirler_arasi_nakliye') return 'kamyon';
  return 'panelvan';
}

function defaultServiceTypesForClass(category: DriverCategory, vehicleClass: VehicleClass): ServiceType[] {
  if (vehicleClass === 'moto_kurye') return ['kurye'];
  if (category === 'taksi') return ['taksi'];
  if (category === 'paylasimli') return ['paylasimli'];
  if (vehicleClass === 'binek_taksi') return ['taksi'];
  if (category === 'kurye') return ['kurye'];
  return ['nakliye'];
}

const VEHICLE_IMAGES = {
  kurye: '/src/assets/images/vehicle_kurye_moto_1796992807803.jpg',
  taksi: '/src/assets/images/vehicle_taksi_sedan_1796992809322.jpg',
  paylasimli: '/src/assets/images/vehicle_paylasim_suv_1796992808684.jpg',
  nakliye: '/src/assets/images/cargo_bay_interior_1796992810842.jpg',
} as const;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeTurkishPhoneDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith('5') && digits.length === 10) return `0${digits}`;
  return digits;
}

function formatTurkishNow(): string {
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());
}

function formatIstanbulDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function maskPublicCustomerName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || 'Müşteri';
  const lastInitial = parts[parts.length - 1][0]?.toUpperCase() ?? '';
  return `${parts[0]} ${lastInitial}.`;
}

function formatEtaClock(minutesFromNow: number): string {
  const target = new Date(Date.now() + Math.max(0, minutesFromNow) * 60_000);
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    hour: '2-digit',
    minute: '2-digit',
  }).format(target);
}

function generatePinCode(): string {
  return String(crypto.randomInt(1000, 10000));
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function safeNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const LOCAL_DISPATCH_RADIUS_KM = 15;

function isIntercityRadiusExempt(job: {
  serviceType: ServiceType;
  nakliyeScope?: 'sehir_ici' | 'sehirler_arasi';
  detailsSummary?: string;
  distanceKm?: number;
}): boolean {
  if (job.serviceType !== 'nakliye') return false;
  if (job.nakliyeScope === 'sehirler_arasi') return true;
  if (typeof job.detailsSummary === 'string' && job.detailsSummary.includes('Şehirler Arası')) {
    return true;
  }
  if (typeof job.distanceKm === 'number' && job.distanceKm >= 80) return true;
  return false;
}

function sanitizeFleetSector(raw: unknown): FleetSector {
  return typeof raw === 'string' && VALID_FLEET_SECTORS.includes(raw as FleetSector)
    ? (raw as FleetSector)
    : 'karma';
}

function sanitizeFleetCompensation(raw: unknown): FleetCompensationTerms {
  if (!raw || typeof raw !== 'object') {
    return { model: 'none' };
  }
  const obj = raw as Record<string, unknown>;
  const validModels: FleetCompModel[] = ['none', 'percentage', 'vehicle_rental', 'salary_plus_bonus'];
  const model: FleetCompModel =
    typeof obj.model === 'string' && validModels.includes(obj.model as FleetCompModel)
      ? (obj.model as FleetCompModel)
      : 'none';
  const note = clampString(obj.note, 200) || undefined;

  if (model === 'percentage' || model === 'salary_plus_bonus') {
    const driverSharePercent = Math.round(safeNumber(obj.driverSharePercent, 0, 100, 70));
    return {
      model,
      driverSharePercent,
      fleetSharePercent: 100 - driverSharePercent,
      note,
    };
  }
  if (model === 'vehicle_rental') {
    const validPeriods: FleetRentalPeriod[] = ['gunluk', 'haftalik', 'aylik'];
    const rentalPeriod: FleetRentalPeriod =
      typeof obj.rentalPeriod === 'string' && validPeriods.includes(obj.rentalPeriod as FleetRentalPeriod)
        ? (obj.rentalPeriod as FleetRentalPeriod)
        : 'gunluk';
    const rentalFeeTL = Math.round(safeNumber(obj.rentalFeeTL, 0, 500000, 0));
    return {
      model,
      rentalFeeTL,
      rentalPeriod,
      note,
    };
  }
  return { model: 'none', note };
}

function driverMatchesFleetSector(
  driver: { category: DriverCategory; serviceTypes: ServiceType[]; nakliyeSpecialty?: NakliyeSpecialty },
  fleetSector: FleetSector
): boolean {
  if (fleetSector === 'karma') return true;
  if (fleetSector === 'kurye') return driver.category === 'kurye';
  if (fleetSector === 'taksi') return driver.category === 'taksi';
  if (fleetSector === 'paylasimli') return driver.category === 'paylasimli';
  if (fleetSector === 'evden_eve') {
    return driver.serviceTypes.includes('nakliye') && resolveDriverNakliyeSpecialty(driver) === 'evden_eve';
  }
  if (fleetSector === 'ticari_nakliye') {
    return driver.serviceTypes.includes('nakliye') && resolveDriverNakliyeSpecialty(driver) !== 'evden_eve';
  }
  return true;
}

function estimateRoadFallback(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number }
) {
  const straight = haversineKm(origin, destination);
  const distanceKm = Number(Math.max(1.2, straight * 1.28).toFixed(1));
  const durationMin = Math.max(4, Math.round((distanceKm / 38) * 60));
  const steps = 16;
  const path: { lat: number; lng: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const curve = Math.sin(t * Math.PI) * 0.004;
    path.push({
      lat: origin.lat + (destination.lat - origin.lat) * t + curve,
      lng: origin.lng + (destination.lng - origin.lng) * t - curve * 0.6,
    });
  }
  return { distanceKm, durationMin, path };
}

function calculateFareServer(params: {
  distanceKm: number;
  pricePerKm: number;
  baseFee: number;
  loadingFee: number;
  minFare?: number;
  waitingFeePerMin?: number;
  nightTariffPercent?: number;
  serviceType: ServiceType;
  needsLoadingHelp?: boolean;
  deliveryUrgency?: string;
  sharedSeats?: number;
  applyNightTariff?: boolean;
}) {
  const seatMultiplier =
    params.serviceType === 'paylasimli' ? Math.max(1, params.sharedSeats ?? 1) : 1;
  const distanceCost = Number((params.distanceKm * params.pricePerKm).toFixed(2));
  const baseFee = Number((params.baseFee || 0).toFixed(2));
  const loadingFee =
    params.serviceType === 'nakliye' && params.needsLoadingHelp
      ? Number((params.loadingFee || 0).toFixed(2))
      : 0;

  let urgencyFee = 0;
  let urgencyLabel: string | undefined;
  if (params.serviceType === 'kurye') {
    if (params.deliveryUrgency === 'Ekspres (45 dk)') {
      urgencyFee = Number(((distanceCost + baseFee) * 0.2).toFixed(2));
      urgencyLabel = 'Ekspres Teslimat (+%20)';
    } else if (params.deliveryUrgency === 'Acil VIP') {
      urgencyFee = Number(((distanceCost + baseFee) * 0.4).toFixed(2));
      urgencyLabel = 'Acil VIP Kurye (+%40)';
    }
  }

  const baseRideSubtotal = (distanceCost + baseFee) * seatMultiplier + loadingFee + urgencyFee;
  const nightPct = params.applyNightTariff ? Math.max(0, params.nightTariffPercent ?? 0) : 0;
  const nightFee = nightPct > 0 ? Number((baseRideSubtotal * (nightPct / 100)).toFixed(2)) : 0;

  const subtotal = Number((baseRideSubtotal + nightFee).toFixed(2));
  const minFare = Math.max(0, params.minFare ?? 0);
  const minFareApplied = minFare > 0 && subtotal < minFare;
  const minFareAdjustment = minFareApplied ? Number((minFare - subtotal).toFixed(2)) : 0;
  const totalPrice = Number((subtotal + minFareAdjustment).toFixed(2));

  return {
    distanceCost,
    baseFee,
    loadingFee,
    urgencyFee,
    urgencyLabel,
    nightFee,
    nightTariffPercent: nightPct,
    minFareAdjustment,
    minFareApplied,
    seatMultiplier,
    waitingFeePerMin: Math.max(0, params.waitingFeePerMin ?? 3),
    subtotal,
    platformCommission: 0,
    totalPrice,
  };
}

// ---------------------------------------------------------------------------
// Clean Production Initial State (Zero fake/demo users — 100% real accounts)
// ---------------------------------------------------------------------------
function createEmptyStoreState(): StoreState {
  return {
    customers: [],
    drivers: [],
    fleetCompanies: [],
    bookings: [],
    openJobs: [],
    expenses: [],
    sosAlerts: [],
    contractRecords: [],
    adminAccount: null,
    sessions: [],
  };
}

// ---------------------------------------------------------------------------
// Persistent Disk Store (Atomic Write)
// ---------------------------------------------------------------------------
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');

function loadStore(): StoreState {
  try {
    if (!fs.existsSync(STORE_FILE)) {
      const empty = createEmptyStoreState();
      saveStore(empty);
      return empty;
    }
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreState>;
    const normalizedDrivers = Array.isArray(parsed.drivers)
      ? parsed.drivers.map((d) => ({
          ...d,
          vehicleClass: inferVehicleClass(d.category, d.vehicleClass),
          reviews: Array.isArray(d.reviews) ? d.reviews : [],
        }))
      : [];
    const normalizedBookings = Array.isArray(parsed.bookings)
      ? parsed.bookings.map((b) => ({
          ...b,
          pickupPhotos: Array.isArray(b.pickupPhotos) ? b.pickupPhotos : [],
          deliveryPhotos: Array.isArray(b.deliveryPhotos) ? b.deliveryPhotos : [],
        }))
      : [];
    const normalizedOpenJobs = Array.isArray(parsed.openJobs)
      ? parsed.openJobs.map((j) => ({
          ...j,
          messages: Array.isArray(j.messages) ? j.messages : [],
        }))
      : [];
    const now = Date.now();
    const validSessions = Array.isArray(parsed.sessions)
      ? parsed.sessions.filter(
          (s) =>
            s &&
            typeof s.token === 'string' &&
            s.session &&
            typeof s.createdAt === 'number' &&
            now - s.createdAt <= SESSION_TTL_MS
        )
      : [];
    const normalizedFleets = Array.isArray(parsed.fleetCompanies)
      ? parsed.fleetCompanies.map((f) => {
          const partial = f as Partial<FleetCompanyRecord>;
          const approvalStatus: ApprovalStatus =
            partial.approvalStatus === 'pending' ||
            partial.approvalStatus === 'approved' ||
            partial.approvalStatus === 'rejected'
              ? partial.approvalStatus
              : 'approved'; // Legacy already-registered fleets stay approved
          return {
            ...f,
            fleetSector: sanitizeFleetSector(partial.fleetSector),
            approvalStatus,
            documents: partial.documents ?? {
              taxPlateName: 'Vergi Levhası (Doğrulandı)',
              tradeRegistryName: 'Ticaret Sicil Belgesi (Doğrulandı)',
              authSignatureName: 'İmza Sirküleri (Doğrulandı)',
              transportCertName: 'Taşıma Yetki Belgesi (Doğrulandı)',
            },
          };
        })
      : [];
    return {
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      drivers: normalizedDrivers,
      fleetCompanies: normalizedFleets,
      bookings: normalizedBookings,
      openJobs: normalizedOpenJobs,
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      sosAlerts: Array.isArray(parsed.sosAlerts) ? parsed.sosAlerts : [],
      contractRecords: Array.isArray(parsed.contractRecords) ? parsed.contractRecords : [],
      adminAccount: parsed.adminAccount ?? null,
      sessions: validSessions,
    };
  } catch (err) {
    console.error('Store load warning (recovering with clean store):', err);
    try {
      if (fs.existsSync(STORE_FILE)) {
        fs.renameSync(STORE_FILE, `${STORE_FILE}.corrupt.${Date.now()}`);
      }
    } catch {
      // Ignore backup failure
    }
    const empty = createEmptyStoreState();
    saveStore(empty);
    return empty;
  }
}

function saveStore(state: StoreState): void {
  const tmpFile = `${STORE_FILE}.tmp.${process.pid}.${Date.now()}`;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.error('Store save warning (in-memory state preserved):', err);
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // Ignore cleanup failure
    }
  }
}

const store: StoreState = loadStore();

// ---------------------------------------------------------------------------
// Persistent Server Session Store (30-Day Remember-Me) + SSE Real-Time Hub
// ---------------------------------------------------------------------------
const sessions = new Map<string, ActiveSession>();
for (const entry of store.sessions) {
  sessions.set(entry.token, entry);
}

interface SseClient {
  id: string;
  res: Response;
  session: SessionInfo;
}
const sseClients = new Map<string, SseClient>();

function syncSessionsToStore(): void {
  const now = Date.now();
  const active: ActiveSession[] = [];
  for (const [tok, entry] of sessions.entries()) {
    if (now - entry.createdAt > SESSION_TTL_MS) {
      sessions.delete(tok);
    } else {
      active.push(entry);
    }
  }
  store.sessions = active.slice(-500);
}

function createSessionToken(session: SessionInfo): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { token, session, createdAt: Date.now() });
  syncSessionsToStore();
  saveStore(store);
  return token;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function parseSessionCookie(req: Request): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  const parts = raw.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === SESSION_COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
  }
  return undefined;
}

function getSessionFromToken(token: string | undefined): SessionInfo | null {
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > SESSION_TTL_MS) {
    sessions.delete(token);
    syncSessionsToStore();
    return null;
  }
  // Verify referenced account still exists
  const s = entry.session;
  if (s.role === 'customer' && !store.customers.some((c) => c.id === s.customerId)) return null;
  if (s.role === 'driver' && !store.drivers.some((d) => d.id === s.driverId)) return null;
  if (s.role === 'fleet' && !store.fleetCompanies.some((f) => f.id === s.fleetId)) return null;
  return s;
}

function stripCustomerSecret(c: CustomerRecord): Omit<CustomerRecord, 'passwordHash'> {
  const { passwordHash: _pw, ...safe } = c;
  return safe;
}

function defaultKapakCountForClass(vc: VehicleClass): number {
  switch (vc) {
    case 'tir':
      return 6;
    case 'kamyon':
      return 4;
    case 'kamyonet':
      return 3;
    case 'panelvan':
      return 2;
    case 'moto_kurye':
      return 4;
    case 'binek_taksi':
      return 4;
  }
}

function ensureCapacityState(d: DriverRecord): VehicleCapacityState {
  const vc = inferVehicleClass(d.category, d.vehicleClass);
  const expectedTotal = Math.max(
    1,
    Math.min(10, d.capacityState?.totalKapak || defaultKapakCountForClass(vc))
  );
  const existingSlots = Array.isArray(d.capacityState?.occupiedSlots)
    ? d.capacityState!.occupiedSlots
    : [];
  const occupiedSlots: boolean[] = Array.from({ length: expectedTotal }, (_, i) =>
    Boolean(existingSlots[i])
  );
  return {
    totalKapak: expectedTotal,
    occupiedSlots,
    routeNote: d.capacityState?.routeNote,
    updatedAt: d.capacityState?.updatedAt,
  };
}

function sanitizeImageDataUrl(raw: unknown, maxLen = 1_500_000): string | undefined {
  if (typeof raw !== 'string' || raw.length > maxLen) return undefined;
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(raw)) {
    return undefined;
  }
  return raw;
}

function sanitizeDocumentDataUrl(raw: unknown, maxLen = 2_000_000): string | undefined {
  if (typeof raw !== 'string' || raw.length > maxLen) return undefined;
  if (!/^data:(image\/(jpeg|jpg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(raw)) {
    return undefined;
  }
  return raw;
}

function resolveDriverNakliyeSpecialty(
  d: Pick<DriverRecord, 'serviceTypes' | 'nakliyeSpecialty'>
): NakliyeSpecialty | undefined {
  if (!d.serviceTypes.includes('nakliye')) return undefined;
  return d.nakliyeSpecialty === 'evden_eve' ? 'evden_eve' : 'ticari_yuk';
}

function driverMatchesLoginSector(d: DriverRecord, sector: DriverLoginSector): boolean {
  if (sector === 'kurye') return d.category === 'kurye' || d.serviceTypes.includes('kurye');
  if (sector === 'taksi_paylasimli') {
    return (
      d.category === 'taksi' ||
      d.category === 'paylasimli' ||
      d.serviceTypes.includes('taksi') ||
      d.serviceTypes.includes('paylasimli')
    );
  }
  if (sector === 'evden_eve') {
    return d.serviceTypes.includes('nakliye') && resolveDriverNakliyeSpecialty(d) === 'evden_eve';
  }
  if (sector === 'ticari_nakliye') {
    return d.serviceTypes.includes('nakliye') && resolveDriverNakliyeSpecialty(d) === 'ticari_yuk';
  }
  return true;
}

function stripDriverSecret(d: DriverRecord): Omit<DriverRecord, 'passwordHash'> {
  const { passwordHash: _pw, ...safe } = d;
  return {
    ...safe,
    vehicleClass: inferVehicleClass(d.category, d.vehicleClass),
    nakliyeSpecialty: resolveDriverNakliyeSpecialty(d),
    capacityState: ensureCapacityState(d),
  };
}

function stripFleetSecret(f: FleetCompanyRecord): Omit<FleetCompanyRecord, 'passwordHash'> {
  const { passwordHash: _pw, ...safe } = f;
  return safe;
}

function stripDriverForCustomer(d: DriverRecord): Omit<DriverRecord, 'passwordHash'> {
  const { passwordHash: _pw, documents: _docs, ...rest } = d;
  return {
    ...rest,
    vehicleClass: inferVehicleClass(d.category, d.vehicleClass),
    nakliyeSpecialty: resolveDriverNakliyeSpecialty(d),
    capacityState: ensureCapacityState(d),
    reviews: Array.isArray(d.reviews) ? d.reviews : [],
    // Hide phone number while customer is browsing; numbers unlock only after driver approves a booking
    phone: '',
    documents: {
      idFrontName: 'Doğrulandı',
      idBackName: 'Doğrulandı',
      liveSelfieName: 'Doğrulandı',
      licenseName: 'Doğrulandı',
      registrationName: 'Doğrulandı',
      vehiclePhotos: d.documents.vehiclePhotos,
    },
  };
}

function sanitizeBookingForParty(
  b: ActiveBookingRecord,
  role: 'customer' | 'driver' | 'fleet' | 'admin'
): ActiveBookingRecord {
  const normalized: ActiveBookingRecord = {
    ...b,
    pickupPhotos: Array.isArray(b.pickupPhotos) ? b.pickupPhotos : [],
    deliveryPhotos: Array.isArray(b.deliveryPhotos) ? b.deliveryPhotos : [],
    waybillPhotos: Array.isArray(b.waybillPhotos) ? b.waybillPhotos : [],
    requiresPin: true,
    requireWaybill: shouldAutoRequireWaybill({
      serviceType: b.serviceType,
      nakliyeScope: b.nakliyeScope,
      vehicleClass: b.vehicleClass,
      explicit: Boolean(b.requireWaybill),
    }),
  };
  if (role === 'admin') return normalized;
  if (role === 'fleet') {
    return {
      ...normalized,
      pinCode:
        normalized.pinVerified || normalized.sourceType === 'fleet_dispatch'
          ? normalized.pinCode
          : '****',
    };
  }
  const isApproved = normalized.status !== 'pending_driver' && normalized.status !== 'cancelled';
  const hidePrice = role === 'driver' && Boolean(normalized.hidePriceFromDriver);
  return {
    ...normalized,
    totalPrice: hidePrice ? 0 : normalized.totalPrice,
    pricePerKm: hidePrice ? 0 : normalized.pricePerKm,
    baseFee: hidePrice ? 0 : normalized.baseFee,
    loadingFeeApplied: hidePrice ? 0 : normalized.loadingFeeApplied,
    fareBreakdown: hidePrice ? undefined : normalized.fareBreakdown,
    driverPhone: isApproved ? normalized.driverPhone : '',
    customerPhone: isApproved ? normalized.customerPhone : '',
    pinCode: role === 'driver' && !normalized.pinVerified ? '****' : normalized.pinCode,
  };
}

function buildRoleScopedState(session: SessionInfo) {
  if (session.role === 'admin') {
    const activeBooking =
      store.bookings.find(
        (b) => b.status !== 'completed' && b.status !== 'cancelled'
      ) ?? store.bookings[0] ?? null;

    return {
      role: 'admin' as const,
      customers: store.customers.map(stripCustomerSecret),
      drivers: store.drivers.map(stripDriverSecret),
      fleetCompanies: store.fleetCompanies.map(stripFleetSecret),
      bookings: store.bookings.map((b) => sanitizeBookingForParty(b, 'admin')),
      openJobs: store.openJobs,
      expenses: store.expenses,
      activeBooking: activeBooking ? sanitizeBookingForParty(activeBooking, 'admin') : null,
      sosAlerts: store.sosAlerts,
      contractRecords: store.contractRecords,
    };
  }

  if (session.role === 'fleet') {
    const me = store.fleetCompanies.find((f) => f.id === session.fleetId);
    const fleetDrivers = store.drivers
      .filter((d) => d.fleetCompanyId === session.fleetId)
      .map(stripDriverSecret);
    const fleetDriverIds = new Set(fleetDrivers.map((d) => d.id));
    const fleetBookings = store.bookings
      .filter((b) => fleetDriverIds.has(b.driverId))
      .map((b) => sanitizeBookingForParty(b, 'fleet'));
    const fleetExpenses = store.expenses.filter((e) => fleetDriverIds.has(e.driverId));
    const fleetActiveBooking =
      fleetBookings.find(
        (b) => b.status !== 'completed' && b.status !== 'cancelled' && b.status !== 'awaiting_rating'
      ) ?? null;
    const fleetPlates = new Set(fleetDrivers.map((d) => d.vehicle.plate));
    const fleetSos = store.sosAlerts.filter((a) => a.plate && fleetPlates.has(a.plate));

    return {
      role: 'fleet' as const,
      customers: [],
      drivers: fleetDrivers,
      fleetCompanies: me ? [stripFleetSecret(me)] : [],
      bookings: fleetBookings,
      openJobs: [],
      expenses: fleetExpenses,
      activeBooking: fleetActiveBooking,
      sosAlerts: fleetSos,
      contractRecords: [],
    };
  }

  if (session.role === 'customer') {
    const me = store.customers.find((c) => c.id === session.customerId);
    const visibleDrivers = store.drivers
      .filter(
        (d) =>
          d.approvalStatus === 'approved' &&
          (d.accountStatus === 'active' || d.accountStatus === 'last_chance')
      )
      .map(stripDriverForCustomer);
    const myBookings = store.bookings
      .filter((b) => b.customerId === session.customerId)
      .map((b) => sanitizeBookingForParty(b, 'customer'));
    const myActiveBooking =
      myBookings.find((b) => b.status !== 'cancelled' && !b.dismissedByCustomer) ?? null;
    const myOpenJobs = store.openJobs.filter(
      (j) => j.customerId === session.customerId && j.status === 'open'
    );

    return {
      role: 'customer' as const,
      customers: me ? [stripCustomerSecret(me)] : [],
      drivers: visibleDrivers,
      fleetCompanies: [],
      bookings: myBookings,
      openJobs: myOpenJobs,
      expenses: [],
      activeBooking: myActiveBooking,
      sosAlerts: [],
      contractRecords: [],
    };
  }

  // Driver strictly sees ONLY their own profile, expenses, assigned & historical bookings, and open customer offers matching their EXACT serviceType & vehicleClass!
  const me = store.drivers.find((d) => d.id === session.driverId);
  const myBookings = store.bookings
    .filter((b) => b.driverId === session.driverId)
    .map((b) => sanitizeBookingForParty(b, 'driver'));
  const myActiveBooking =
    myBookings.find((b) => b.status !== 'cancelled' && !b.dismissedByDriver) ?? null;
  const myExpenses = store.expenses.filter((e) => e.driverId === session.driverId);

  const isDriverEligibleForOpenJobs =
    Boolean(me) &&
    me!.approvalStatus === 'approved' &&
    !me!.fakeGpsDetected &&
    (me!.subscriptionStatus === 'active' ||
      (me!.subscriptionStatus === 'trial' && me!.trialDaysLeft > 0)) &&
    (me!.accountStatus === 'active' || me!.accountStatus === 'last_chance');

  const myVehicleClass = me ? inferVehicleClass(me.category, me.vehicleClass) : null;
  const mySpecialty = me ? resolveDriverNakliyeSpecialty(me) : undefined;
  const matchingOpenJobs = isDriverEligibleForOpenJobs
    ? store.openJobs
        .filter((j) => {
          if (j.status !== 'open') return false;
          if (!me!.serviceTypes.includes(j.serviceType)) return false;
          if (j.vehicleClass && j.vehicleClass !== myVehicleClass) return false;
          // Strict Evden Eve vs Ticari Nakliye isolation
          if (j.serviceType === 'nakliye' && j.nakliyeSpecialty && mySpecialty) {
            if (j.nakliyeSpecialty !== mySpecialty) return false;
          }
          // Strict 15 km live GPS proximity limit (intercity nakliye exempt)
          if (!isIntercityRadiusExempt(j)) {
            const distKm = haversineKm(me!.location, j.origin);
            if (distKm > LOCAL_DISPATCH_RADIUS_KM) return false;
          }
          return true;
        })
        .map((j) => ({
          ...j,
          customerPhone: '',
          distanceFromDriverKm: Number(haversineKm(me!.location, j.origin).toFixed(1)),
        }))
        .sort(
          (a, b) => (a.distanceFromDriverKm ?? 9999) - (b.distanceFromDriverKm ?? 9999)
        )
    : [];

  return {
    role: 'driver' as const,
    customers: [],
    drivers: me ? [stripDriverSecret(me)] : [],
    fleetCompanies: [],
    bookings: myBookings,
    openJobs: matchingOpenJobs,
    expenses: myExpenses,
    activeBooking: myActiveBooking,
    sosAlerts: [],
    contractRecords: [],
  };
}

function broadcastStateUpdate(): void {
  for (const [clientId, client] of sseClients.entries()) {
    try {
      const payload = buildRoleScopedState(client.session);
      client.res.write(`event: state\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      sseClients.delete(clientId);
    }
  }
}

function persistAndBroadcast(): void {
  saveStore(store);
  broadcastStateUpdate();
}

// ---------------------------------------------------------------------------
// Live Server-Side Telemetry Tick
// Real drivers with live device GPS keep 100% exact device coordinates (ZERO fake jitter!).
// Only trips without live device GPS smoothly advance along the road route.
// ---------------------------------------------------------------------------
setInterval(() => {
  let bookingChanged = false;

  for (const b of store.bookings) {
    if (
      b.status === 'pending_driver' ||
      b.status === 'arrived_pickup' ||
      b.status === 'awaiting_rating' ||
      b.status === 'completed' ||
      b.status === 'cancelled'
    ) {
      continue;
    }

    // If the driver is streaming real live device GPS, NEVER overwrite with simulated progress
    if (b.driverLiveLocation?.gpsSource === 'live_device') {
      continue;
    }

    const step = b.status === 'driver_en_route' ? 3 : 2.5;
    const nextProgress = Math.min(98, Number((b.progressPercent + step).toFixed(1)));
    const remainingRatio = Math.max(0.02, (100 - nextProgress) / 100);

    b.progressPercent = nextProgress;
    b.remainingKm = Number((b.distanceKm * remainingRatio).toFixed(1));
    b.remainingMin = Math.max(1, Math.round(b.durationMin * remainingRatio));
    b.estimatedArrivalTime = formatEtaClock(b.remainingMin);
    b.liveSpeedKmh = Math.round(34 + Math.random() * 14);
    bookingChanged = true;
  }

  if (bookingChanged) {
    saveStore(store);
    if (sseClients.size > 0) {
      broadcastStateUpdate();
    }
  }
}, 2500);

// ---------------------------------------------------------------------------
// Auth Middleware
// ---------------------------------------------------------------------------
function isSessionEntityAlive(session: SessionInfo): boolean {
  if (session.role === 'customer') {
    return store.customers.some((c) => c.id === session.customerId);
  }
  if (session.role === 'driver') {
    return store.drivers.some((d) => d.id === session.driverId);
  }
  if (session.role === 'fleet') {
    return store.fleetCompanies.some((f) => f.id === session.fleetId);
  }
  return Boolean((process.env.ADMIN_PASSCODE || '').trim()) || Boolean(store.adminAccount);
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  let token: string | null = null;
  let viaCookie = false;

  if (header && header.startsWith('Bearer ')) {
    token = header.slice('Bearer '.length).trim();
  } else {
    const cookieToken = parseSessionCookie(req);
    if (cookieToken) {
      token = cookieToken;
      viaCookie = true;
    }
  }

  if (!token) {
    res.status(401).json({ error: 'Oturum doğrulanamadı. Lütfen tekrar giriş yapın.' });
    return;
  }

  // CSRF defense for cookie-authenticated state-changing requests
  const method = req.method.toUpperCase();
  if (viaCookie && method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    if (req.headers['x-requested-with'] !== 'YolBirApp') {
      res.status(403).json({ error: 'Güvenlik doğrulaması başarısız. Lütfen sayfayı yenileyin.' });
      return;
    }
  }

  const session = getSessionFromToken(token);
  if (!session || !isSessionEntityAlive(session)) {
    if (token) {
      sessions.delete(token);
    }
    res.status(401).json({ error: 'Oturum süresi doldu. Lütfen tekrar giriş yapın.' });
    return;
  }
  req.authSession = session;
  req.authToken = token;
  next();
}

function usernameExists(lowerUsername: string): boolean {
  if (store.customers.some((c) => c.username?.toLowerCase() === lowerUsername)) return true;
  if (store.drivers.some((d) => d.username?.toLowerCase() === lowerUsername)) return true;
  if (store.fleetCompanies.some((f) => f.username.toLowerCase() === lowerUsername)) return true;
  if (store.adminAccount?.username.toLowerCase() === lowerUsername) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Express App & API Routes
// ---------------------------------------------------------------------------
async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  // Health & Auth Status (Zero user data exposed)
  app.get('/api/auth/status', (_req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    res.json({
      adminConfigured: Boolean(envPasscode) || Boolean(store.adminAccount),
      usingEnvAdminPasscode: Boolean(envPasscode),
    });
  });

  // Persistent Remember-Me Auto-Restore (HttpOnly cookie or Bearer header)
  app.get('/api/auth/me', (req, res) => {
    const header = req.headers.authorization;
    const token =
      header && header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : parseSessionCookie(req);

    if (!token) {
      res.json({ authenticated: false });
      return;
    }
    const session = getSessionFromToken(token);
    if (!session || !isSessionEntityAlive(session)) {
      sessions.delete(token);
      syncSessionsToStore();
      saveStore(store);
      clearSessionCookie(req, res);
      res.json({ authenticated: false });
      return;
    }
    // Refresh cookie sliding expiry
    setSessionCookie(req, res, token);
    res.json({
      authenticated: true,
      token,
      session,
      state: buildRoleScopedState(session),
    });
  });

  // One-time atomic first-run admin account claim (only when ADMIN_PASSCODE is unset and no admin exists yet)
  app.post('/api/auth/admin-setup', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode || store.adminAccount) {
      res.status(409).json({
        error: 'Yönetici hesabı zaten tanımlanmış. Lütfen mevcut yönetici bilgilerinizle giriş yapın.',
      });
      return;
    }

    const username = clampString(req.body?.username, 40).toLowerCase().replace(/\s+/g, '');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (username.length < 3) {
      res.status(400).json({ error: 'Yönetici kullanıcı adı en az 3 karakter olmalıdır.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Yönetici şifresi en az 6 karakter olmalıdır.' });
      return;
    }
    if (usernameExists(username)) {
      res.status(409).json({ error: 'Bu kullanıcı adı zaten kullanılıyor.' });
      return;
    }

    store.adminAccount = {
      username,
      passwordHash: hashPassword(password),
    };
    saveStore(store);

    const session: SessionInfo = { role: 'admin', adminUsername: username };
    const token = createSessionToken(session);
    setSessionCookie(req, res, token);
    res.status(201).json({ token, session, state: buildRoleScopedState(session) });
  });

  // Unified Private Login (Customer / Driver / Admin)
  app.post('/api/auth/login', (req, res) => {
    const role = req.body?.role;
    const identifier = clampString(req.body?.identifier, 80);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Lütfen kullanıcı adı/telefon ve şifre alanlarını doldurun.' });
      return;
    }

    const lowered = identifier.toLowerCase();
    const enteredPhone = normalizeTurkishPhoneDigits(identifier);

    if (role === 'customer') {
      const matched = store.customers.find((c) => {
        if (!c.passwordHash) return false;
        const matchesUser = c.username && c.username.toLowerCase() === lowered;
        const matchesPhone =
          enteredPhone.length >= 10 && normalizeTurkishPhoneDigits(c.phone) === enteredPhone;
        return (matchesUser || matchesPhone) && verifyPassword(password, c.passwordHash);
      });

      if (!matched) {
        res.status(401).json({
          error:
            'Kullanıcı adı/telefon veya şifre hatalı. Henüz hesabınız yoksa Kayıt Ol bölümünden ücretsiz müşteri hesabı oluşturabilirsiniz.',
        });
        return;
      }

      const session: SessionInfo = { role: 'customer', customerId: matched.id };
      const token = createSessionToken(session);
      setSessionCookie(req, res, token);
      res.json({ token, session, state: buildRoleScopedState(session) });
      return;
    }

    if (role === 'driver') {
      const matched = store.drivers.find((d) => {
        if (!d.passwordHash) return false;
        const matchesUser = d.username && d.username.toLowerCase() === lowered;
        const matchesPhone =
          enteredPhone.length >= 10 && normalizeTurkishPhoneDigits(d.phone) === enteredPhone;
        return (matchesUser || matchesPhone) && verifyPassword(password, d.passwordHash);
      });

      if (!matched) {
        res.status(401).json({
          error:
            'Şoför kullanıcı adı/telefon veya şifre hatalı. Henüz kayıtlı şoför hesabınız yoksa Kayıt Ol bölümünden başvurunuzu oluşturabilirsiniz.',
        });
        return;
      }

      const validSectors: DriverLoginSector[] = [
        'kurye',
        'evden_eve',
        'ticari_nakliye',
        'taksi_paylasimli',
      ];
      const expectedSector = validSectors.includes(req.body?.expectedSector)
        ? (req.body.expectedSector as DriverLoginSector)
        : undefined;
      if (expectedSector && !driverMatchesLoginSector(matched, expectedSector)) {
        const sectorNames: Record<DriverLoginSector, string> = {
          kurye: 'Kurye Paneli',
          evden_eve: 'Evden Eve Nakliye Paneli',
          ticari_nakliye: 'Ticari Nakliye / TIR Paneli',
          taksi_paylasimli: 'Taksi & Paylaşımlı Paneli',
        };
        res.status(403).json({
          error: `Bu hesap "${sectorNames[expectedSector]}" sektörüne kayıtlı değil. Lütfen kendi sektör panelinizden giriş yapın.`,
        });
        return;
      }

      const session: SessionInfo = { role: 'driver', driverId: matched.id };
      const token = createSessionToken(session);
      setSessionCookie(req, res, token);
      res.json({ token, session, state: buildRoleScopedState(session) });
      return;
    }

    if (role === 'fleet') {
      const matched = store.fleetCompanies.find((f) => {
        const matchesUser = f.username.toLowerCase() === lowered;
        const matchesPhone =
          enteredPhone.length >= 10 && normalizeTurkishPhoneDigits(f.phone) === enteredPhone;
        return (matchesUser || matchesPhone) && verifyPassword(password, f.passwordHash);
      });

      if (!matched) {
        res.status(401).json({
          error:
            'Filo şirketi kullanıcı adı/telefon veya şifre hatalı. Kayıt Ol sekmesinden yeni filo hesabı açabilirsiniz.',
        });
        return;
      }

      const session: SessionInfo = { role: 'fleet', fleetId: matched.id };
      const token = createSessionToken(session);
      setSessionCookie(req, res, token);
      res.json({ token, session, state: buildRoleScopedState(session) });
      return;
    }

    if (role === 'admin') {
      const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
      if (envPasscode) {
        if (!constantTimeStringEqual(password, envPasscode)) {
          res.status(401).json({ error: 'Yönetici şifresi hatalı.' });
          return;
        }
        const session: SessionInfo = { role: 'admin', adminUsername: lowered || 'admin' };
        const token = createSessionToken(session);
        setSessionCookie(req, res, token);
        res.json({ token, session, state: buildRoleScopedState(session) });
        return;
      }

      if (!store.adminAccount) {
        res.status(400).json({ error: 'Henüz yönetici hesabı oluşturulmamış.' });
        return;
      }

      if (
        store.adminAccount.username.toLowerCase() !== lowered ||
        !verifyPassword(password, store.adminAccount.passwordHash)
      ) {
        res.status(401).json({ error: 'Yönetici kullanıcı adı veya şifre hatalı.' });
        return;
      }

      const session: SessionInfo = { role: 'admin', adminUsername: store.adminAccount.username };
      const token = createSessionToken(session);
      setSessionCookie(req, res, token);
      res.json({ token, session, state: buildRoleScopedState(session) });
      return;
    }

    res.status(400).json({ error: 'Geçersiz giriş rolü.' });
  });

  // Logout (Clears server session + HttpOnly remember-me cookie)
  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.authToken) {
      sessions.delete(req.authToken);
      syncSessionsToStore();
      saveStore(store);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Register Customer (Free) -> Immediately persisted & broadcast to Admin
  app.post('/api/auth/register-customer', (req, res) => {
    const body = req.body ?? {};
    const firstName = clampString(body.firstName, 50);
    const lastName = clampString(body.lastName, 50);
    const phone = clampString(body.phone, 24);
    const username = clampString(body.username, 40).toLowerCase().replace(/\s+/g, '');
    const password = typeof body.password === 'string' ? body.password : '';
    const tcKimlikMasked = clampString(body.tcKimlikMasked, 20, '***');

    if (!firstName || !lastName) {
      res.status(400).json({ error: 'Ad ve soyad alanları zorunludur.' });
      return;
    }
    if (username.length < 3) {
      res.status(400).json({ error: 'Kullanıcı adı en az 3 karakter olmalıdır.' });
      return;
    }
    if (usernameExists(username)) {
      res.status(409).json({
        error: 'Bu kullanıcı adı zaten kullanılıyor. Lütfen farklı bir kullanıcı adı seçin.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Şifreniz en az 6 karakter olmalıdır.' });
      return;
    }
    const normalizedPhone = normalizeTurkishPhoneDigits(phone);
    if (normalizedPhone.length < 10) {
      res.status(400).json({ error: 'Lütfen geçerli bir cep telefonu numarası girin.' });
      return;
    }
    if (store.customers.some((c) => normalizeTurkishPhoneDigits(c.phone) === normalizedPhone)) {
      res.status(409).json({
        error: 'Bu cep telefonu numarası ile kayıtlı bir müşteri hesabı zaten mevcut.',
      });
      return;
    }

    const newCustomer: CustomerRecord = {
      id: `cust-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      username,
      passwordHash: hashPassword(password),
      firstName,
      lastName,
      phone,
      tcKimlikMasked,
      otpVerified: true,
      identityVerified: true,
      selfieVerified: true,
      rating: 5.0,
      ratingCount: 0,
      warningsCount: 0,
      accountStatus: 'active',
      usedLastChance: false,
      warningHistory: [],
    };

    store.customers.unshift(newCustomer);
    persistAndBroadcast();

    const session: SessionInfo = { role: 'customer', customerId: newCustomer.id };
    const token = createSessionToken(session);
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      session,
      customer: stripCustomerSecret(newCustomer),
      state: buildRoleScopedState(session),
    });
  });

  // Register Fleet Company -> Immediately persisted & ready to track linked drivers
  app.post('/api/auth/register-fleet', (req, res) => {
    const body = req.body ?? {};
    const companyName = clampString(body.companyName, 90);
    const taxNumber = clampString(body.taxNumber, 30);
    const contactName = clampString(body.contactName, 80);
    const phone = clampString(body.phone, 24);
    const username = clampString(body.username, 40).toLowerCase().replace(/\s+/g, '');
    const password = typeof body.password === 'string' ? body.password : '';

    if (!companyName || !contactName) {
      res.status(400).json({ error: 'Şirket adı ve yetkili kişi adı zorunludur.' });
      return;
    }
    if (username.length < 3) {
      res.status(400).json({ error: 'Filo kullanıcı adı en az 3 karakter olmalıdır.' });
      return;
    }
    if (usernameExists(username)) {
      res.status(409).json({
        error: 'Bu kullanıcı adı zaten kullanılıyor. Lütfen farklı bir kullanıcı adı seçin.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Şifreniz en az 6 karakter olmalıdır.' });
      return;
    }
    const normalizedPhone = normalizeTurkishPhoneDigits(phone);
    if (normalizedPhone.length < 10) {
      res.status(400).json({ error: 'Lütfen geçerli bir şirket telefonu girin.' });
      return;
    }

    const rawDocs = body.documents && typeof body.documents === 'object' ? body.documents : {};
    const taxPlateName = clampString(rawDocs.taxPlateName, 140);
    const tradeRegistryName = clampString(rawDocs.tradeRegistryName, 140);
    const authSignatureName = clampString(rawDocs.authSignatureName, 140);
    const transportCertName = clampString(rawDocs.transportCertName, 140);

    const missingFleetDocs: string[] = [];
    if (!taxPlateName) missingFleetDocs.push('Vergi Levhası');
    if (!tradeRegistryName) missingFleetDocs.push('Ticaret Sicil / Faaliyet Belgesi');
    if (!authSignatureName) missingFleetDocs.push('İmza Sirküleri / Yetkili Kimliği');
    if (!transportCertName) missingFleetDocs.push('Taşıma Yetki Belgesi (K1/K2/L1 veya Oda Kaydı)');
    if (missingFleetDocs.length > 0) {
      res.status(400).json({
        error: `Filo kayıt kilidi: Şu kurumsal evraklar zorunludur: ${missingFleetDocs.join(', ')}.`,
      });
      return;
    }

    const fleetDocs: FleetCompanyDocumentsRecord = {
      taxPlateName,
      tradeRegistryName,
      authSignatureName,
      transportCertName,
      taxPlateDataUrl: sanitizeDocumentDataUrl(rawDocs.taxPlateDataUrl),
      tradeRegistryDataUrl: sanitizeDocumentDataUrl(rawDocs.tradeRegistryDataUrl),
      authSignatureDataUrl: sanitizeDocumentDataUrl(rawDocs.authSignatureDataUrl),
      transportCertDataUrl: sanitizeDocumentDataUrl(rawDocs.transportCertDataUrl),
    };

    const fleetSector = sanitizeFleetSector(body.fleetSector);
    const compensation = sanitizeFleetCompensation(body.compensation);
    const prefix = FLEET_INVITE_PREFIX[fleetSector];
    const inviteCode = `${prefix}-${crypto.randomBytes(2).toString('hex').toUpperCase()}${Math.floor(10 + Math.random() * 89)}`;
    const newFleet: FleetCompanyRecord = {
      id: `flt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      username,
      passwordHash: hashPassword(password),
      companyName,
      fleetSector,
      compensation,
      taxNumber: taxNumber || 'Belirtilmedi',
      contactName,
      phone,
      inviteCode,
      approvalStatus: 'pending',
      documents: fleetDocs,
      createdAt: formatTurkishNow(),
    };

    store.fleetCompanies.unshift(newFleet);
    persistAndBroadcast();

    const session: SessionInfo = { role: 'fleet', fleetId: newFleet.id };
    const token = createSessionToken(session);
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      session,
      fleetCompany: stripFleetSecret(newFleet),
      state: buildRoleScopedState(session),
    });
  });

  // Register Driver -> Immediately persisted (pending approval) & broadcast to Admin
  app.post('/api/auth/register-driver', (req, res) => {
    const body = req.body ?? {};
    const fullName = clampString(body.fullName, 80);
    const phone = clampString(body.phone, 24);
    const username = clampString(body.username, 40).toLowerCase().replace(/\s+/g, '');
    const password = typeof body.password === 'string' ? body.password : '';
    const validCategories: DriverCategory[] = [
      'kurye',
      'sehir_ici_nakliye',
      'sehirler_arasi_nakliye',
      'taksi',
      'paylasimli',
    ];
    const category: DriverCategory = validCategories.includes(body.category)
      ? body.category
      : 'sehir_ici_nakliye';

    if (!fullName) {
      res.status(400).json({ error: 'Lütfen ad soyad bilginizi girin.' });
      return;
    }
    if (username.length < 3) {
      res.status(400).json({ error: 'Şoför kullanıcı adı en az 3 karakter olmalıdır.' });
      return;
    }
    if (usernameExists(username)) {
      res.status(409).json({
        error: 'Bu kullanıcı adı zaten kullanılıyor. Lütfen farklı bir kullanıcı adı seçin.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Şifreniz en az 6 karakter olmalıdır.' });
      return;
    }
    const normalizedDriverPhone = normalizeTurkishPhoneDigits(phone);
    if (normalizedDriverPhone.length < 10) {
      res.status(400).json({ error: 'Lütfen geçerli bir cep telefonu numarası girin.' });
      return;
    }
    if (store.drivers.some((d) => normalizeTurkishPhoneDigits(d.phone) === normalizedDriverPhone)) {
      res.status(409).json({
        error: 'Bu cep telefonu numarası ile kayıtlı bir şoför hesabı zaten mevcut.',
      });
      return;
    }

    const vehicleClass: VehicleClass = inferVehicleClass(category, body.vehicleClass);
    const serviceTypes: ServiceType[] = defaultServiceTypesForClass(category, vehicleClass);

    const photoMap =
      vehicleClass === 'moto_kurye' || category === 'kurye'
        ? VEHICLE_IMAGES.kurye
        : category === 'taksi'
        ? VEHICLE_IMAGES.taksi
        : category === 'paylasimli'
        ? VEHICLE_IMAGES.paylasimli
        : VEHICLE_IMAGES.nakliye;

    const sanitizePhoto = (raw: unknown): string =>
      typeof raw === 'string' && raw.startsWith('data:image/') && raw.length < 1_000_000
        ? raw
        : photoMap;

    const profilePhotoUrl =
      typeof body.profilePhotoUrl === 'string' &&
      body.profilePhotoUrl.startsWith('data:image/') &&
      body.profilePhotoUrl.length < 1_000_000
        ? body.profilePhotoUrl
        : undefined;

    const rawFleetCode = clampString(body.fleetInviteCode, 20).toUpperCase();
    const matchedFleet = rawFleetCode
      ? store.fleetCompanies.find((f) => f.inviteCode.toUpperCase() === rawFleetCode)
      : undefined;
    const resolvedSpec: NakliyeSpecialty | undefined = serviceTypes.includes('nakliye')
      ? body.nakliyeSpecialty === 'evden_eve'
        ? 'evden_eve'
        : 'ticari_yuk'
      : undefined;
    if (rawFleetCode && !matchedFleet) {
      res.status(404).json({
        error: 'Girilen filo davet koduna ait bir filo şirketi bulunamadı. Kodu kontrol edin veya boş bırakın.',
      });
      return;
    }
    if (matchedFleet && matchedFleet.approvalStatus !== 'approved') {
      res.status(403).json({
        error: 'Bu filo şirketi henüz yönetici onayını tamamlamadığı için şoför katılımına kapalıdır.',
      });
      return;
    }
    if (
      matchedFleet &&
      !driverMatchesFleetSector(
        { category, serviceTypes, nakliyeSpecialty: resolvedSpec },
        matchedFleet.fleetSector
      )
    ) {
      res.status(400).json({
        error: `Bu davet kodu "${FLEET_SECTOR_LABELS_TR[matchedFleet.fleetSector]}" içindir. Seçtiğiniz şoför kategorisi bu filo türüyle eşleşmiyor.`,
      });
      return;
    }

    const rawVehiclePhotos = body.documents?.vehiclePhotos ?? {};
    const vehiclePhotos = {
      front: sanitizePhoto(rawVehiclePhotos.front),
      rear: sanitizePhoto(rawVehiclePhotos.rear),
      side: sanitizePhoto(rawVehiclePhotos.side),
      cargo: sanitizePhoto(rawVehiclePhotos.cargo),
    };

    const newId = `drv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const contractRecord: ContractAcceptanceRecord = {
      id: `ctr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      userId: newId,
      userName: fullName,
      contractType: 'driver_onboarding_agreement',
      acceptedAt: new Date().toISOString(),
      deviceInfo: clampString(body.contractRecord?.deviceInfo, 250, 'Web Tarayıcı'),
      scrolledToBottom: true,
    };

    const rawDocs = body.documents ?? {};
    // Enforce universal mandatory KYC when documents object is supplied by registration UI
    if (body.documents && typeof body.documents === 'object') {
      const missingDocs: string[] = [];
      if (!clampString(rawDocs.idFrontName, 120)) missingDocs.push('Kimlik Ön Yüz');
      if (!clampString(rawDocs.idBackName, 120)) missingDocs.push('Kimlik Arka Yüz');
      if (!clampString(rawDocs.criminalRecordName, 120)) missingDocs.push('e-Devlet Adli Sicil Kaydı');
      if (!clampString(rawDocs.licenseName, 120)) missingDocs.push('Ehliyet');
      if (!clampString(rawDocs.registrationName, 120)) missingDocs.push('Araç Ruhsatı');
      if (missingDocs.length > 0) {
        res.status(400).json({
          error: `Kayıt kilidi: Tüm kategorilerde şu evraklar zorunludur: ${missingDocs.join(', ')}.`,
        });
        return;
      }
    }

    const plateUpper = clampString(body.vehicle?.plate, 16, '34 YLB 000').toUpperCase();
    const vipCodeSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const newDriver: DriverRecord = {
      id: newId,
      username,
      passwordHash: hashPassword(password),
      fullName,
      phone,
      profilePhotoUrl,
      category,
      vehicleClass,
      nakliyeSpecialty: serviceTypes.includes('nakliye')
        ? body.nakliyeSpecialty === 'evden_eve'
          ? 'evden_eve'
          : 'ticari_yuk'
        : undefined,
      capacityState: {
        totalKapak: Math.max(
          1,
          Math.min(
            10,
            Math.round(
              safeNumber(body.totalKapak, 1, 10, defaultKapakCountForClass(vehicleClass))
            )
          )
        ),
        occupiedSlots: Array.from(
          {
            length: Math.max(
              1,
              Math.min(
                10,
                Math.round(
                  safeNumber(body.totalKapak, 1, 10, defaultKapakCountForClass(vehicleClass))
                )
              )
            ),
          },
          () => false
        ),
        updatedAt: formatTurkishNow(),
      },
      serviceTypes,
      fleetCompanyId: matchedFleet?.id,
      fleetCompanyName: matchedFleet?.companyName,
      fleetCompanySector: matchedFleet?.fleetSector,
      fleetCompensation: matchedFleet?.compensation,
      hasCustomFleetTerms: false,
      taxiStandName:
        category === 'taksi'
          ? clampString(body.taxiStandName, 80, 'Merkez Ticari Taksi Durağı')
          : clampString(body.taxiStandName, 80) || undefined,
      vipDiscountCode: `YLB-${vipCodeSuffix}`,
      pricePerKm: safeNumber(body.pricePerKm, 0, 10000, 15),
      baseFee: safeNumber(body.baseFee, 0, 50000, 0),
      minFare: safeNumber(body.minFare, 0, 50000, 0),
      loadingFee: safeNumber(body.loadingFee, 0, 50000, 0),
      waitingFeePerMin: safeNumber(body.waitingFeePerMin, 0, 1000, 3),
      nightTariffPercent: safeNumber(body.nightTariffPercent, 0, 100, 0),
      vehicle: {
        brand: clampString(body.vehicle?.brand, 40, 'Araç'),
        model: clampString(body.vehicle?.model, 40, 'Standart'),
        year: safeNumber(body.vehicle?.year, 1980, 2030, 2024),
        plate: plateUpper,
        capacity: clampString(body.vehicle?.capacity, 120, 'Standart Taşıma Kapasitesi'),
        features: ['Doğrulanmış Evrak', 'Gerçek GPS Aktif'],
        photoUrl: vehiclePhotos.front,
      },
      iban: clampString(body.iban, 40, 'TR00 0000 0000 0000 0000 0000 00'),
      paymentMethods: ['Nakit', 'IBAN / FAST', 'POS'],
      approvalStatus: 'pending',
      subscriptionStatus: 'trial',
      trialDaysLeft: 60,
      monthlyFeeTL: 500,
      isOnline: false,
      fakeGpsDetected: false,
      lastGpsUpdateAt: 'Onay bekliyor',
      gpsAccuracyMeters: 6,
      location: {
        lat: Number((41.0082 + (Math.random() - 0.5) * 0.04).toFixed(6)),
        lng: Number((29.01 + (Math.random() - 0.5) * 0.05).toFixed(6)),
      },
      rating: 5.0,
      ratingCount: 0,
      completedTrips: 0,
      warningsCount: 0,
      accountStatus: 'active',
      usedLastChance: false,
      warningHistory: [],
      reviews: [],
      documents: {
        idFrontName: clampString(rawDocs.idFrontName, 120, 'kimlik_on.jpg'),
        idBackName: clampString(rawDocs.idBackName, 120, 'kimlik_arka.jpg'),
        liveSelfieName: clampString(rawDocs.liveSelfieName, 120) || undefined,
        criminalRecordName: clampString(rawDocs.criminalRecordName, 120, 'edevlet_adli_sicil.pdf'),
        licenseName: clampString(rawDocs.licenseName, 120, 'ehliyet.jpg'),
        registrationName: clampString(rawDocs.registrationName, 120, 'ruhsat.pdf'),
        taxPlateName: clampString(rawDocs.taxPlateName, 120) || undefined,
        professionalCertName: clampString(rawDocs.professionalCertName, 120) || undefined,
        vehiclePhotos,
      },
      contractRecord,
    };

    store.drivers.unshift(newDriver);
    store.contractRecords.unshift(contractRecord);
    persistAndBroadcast();

    const session: SessionInfo = { role: 'driver', driverId: newDriver.id };
    const token = createSessionToken(session);
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      session,
      driver: stripDriverSecret(newDriver),
      contract: contractRecord,
      state: buildRoleScopedState(session),
    });
  });

  // Role-Scoped Full State Snapshot
  app.get('/api/state', requireAuth, (req: AuthedRequest, res) => {
    res.json(buildRoleScopedState(req.authSession!));
  });

  // Real-Time Server-Sent Events Stream (Role-Scoped, Authenticated via Bearer Header)
  app.get('/api/events', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const clientId = crypto.randomBytes(8).toString('hex');
    sseClients.set(clientId, { id: clientId, res, session });

    // Immediate initial snapshot
    const initialPayload = buildRoleScopedState(session);
    res.write(`event: state\ndata: ${JSON.stringify(initialPayload)}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(clientId);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(clientId);
    });
  });

  // -------------------------------------------------------------------------
  // Customer Open Cargo / Package Offer Pool (First-Come-First-Served Atomic Claim!)
  // -------------------------------------------------------------------------
  app.post('/api/open-jobs', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'customer') {
      res.status(403).json({ error: 'Sadece müşteri hesapları açık yük/paket teklifi yayınlayabilir.' });
      return;
    }
    const customer = store.customers.find((c) => c.id === session.customerId);
    if (!customer) {
      res.status(404).json({ error: 'Müşteri hesabı bulunamadı.' });
      return;
    }
    if (customer.accountStatus === 'blocked' || customer.accountStatus === 'banned') {
      res.status(403).json({ error: 'Hesabınız bloke olduğu için ilan açamazsınız.' });
      return;
    }

    const body = req.body ?? {};
    const validServices: ServiceType[] = ['nakliye', 'kurye', 'taksi', 'paylasimli'];
    const serviceType: ServiceType = validServices.includes(body.serviceType)
      ? body.serviceType
      : 'nakliye';

    const offeredPriceTL = safeNumber(body.offeredPriceTL, 0, 500000, 0);
    if (offeredPriceTL < 20) {
      res.status(400).json({ error: 'Lütfen en az 20 TL geçerli bir teklif tutarı girin.' });
      return;
    }

    const origin = {
      lat: safeNumber(body.origin?.lat, -90, 90, 40.9906),
      lng: safeNumber(body.origin?.lng, -180, 180, 29.0292),
      label: clampString(body.origin?.label, 160, 'Alış Noktası'),
    };
    const destination = {
      lat: safeNumber(body.destination?.lat, -90, 90, 41.0422),
      lng: safeNumber(body.destination?.lng, -180, 180, 29.0083),
      label: clampString(body.destination?.label, 160, 'Varış Noktası'),
    };

    const distanceKm = safeNumber(body.distanceKm, 0.2, 5000, 10);
    const durationMin = Math.round(safeNumber(body.durationMin, 1, 10000, 20));
    const routePath =
      Array.isArray(body.routePath) && body.routePath.length >= 2
        ? body.routePath.slice(0, 300).map((pt: { lat?: unknown; lng?: unknown }) => ({
            lat: safeNumber(pt?.lat, -90, 90, origin.lat),
            lng: safeNumber(pt?.lng, -180, 180, origin.lng),
          }))
        : estimateRoadFallback(origin, destination).path;

    const cargoPhotoDataUrl =
      typeof body.cargoPhotoDataUrl === 'string' &&
      body.cargoPhotoDataUrl.startsWith('data:image/') &&
      body.cargoPhotoDataUrl.length < 2_500_000
        ? body.cargoPhotoDataUrl
        : undefined;

    const cargoDocumentName = clampString(body.cargoDocumentName, 140) || undefined;
    const cargoDocumentDataUrl =
      typeof body.cargoDocumentDataUrl === 'string' &&
      (body.cargoDocumentDataUrl.startsWith('data:image/') ||
        body.cargoDocumentDataUrl.startsWith('data:application/pdf')) &&
      body.cargoDocumentDataUrl.length < 2_500_000
        ? body.cargoDocumentDataUrl
        : undefined;

    const rawVehicleClass: VehicleClass | undefined =
      typeof body.vehicleClass === 'string' &&
      VALID_VEHICLE_CLASSES.includes(body.vehicleClass as VehicleClass)
        ? (body.vehicleClass as VehicleClass)
        : serviceType === 'kurye'
        ? 'moto_kurye'
        : serviceType === 'taksi' || serviceType === 'paylasimli'
        ? 'binek_taksi'
        : 'panelvan';

    const resolvedServiceType: ServiceType =
      rawVehicleClass === 'moto_kurye' ? 'kurye' : serviceType;
    const nakliyeScope: 'sehir_ici' | 'sehirler_arasi' | undefined =
      resolvedServiceType === 'nakliye'
        ? body.nakliyeScope === 'sehirler_arasi' ||
          distanceKm >= 80 ||
          (typeof body.detailsSummary === 'string' && body.detailsSummary.includes('Şehirler Arası'))
          ? 'sehirler_arasi'
          : 'sehir_ici'
        : undefined;
    const nakliyeSpecialty: NakliyeSpecialty | undefined =
      resolvedServiceType === 'nakliye'
        ? body.nakliyeSpecialty === 'evden_eve'
          ? 'evden_eve'
          : 'ticari_yuk'
        : undefined;
    const requestedKapakCount =
      resolvedServiceType === 'nakliye' && body.requestedKapakCount !== undefined
        ? Math.round(safeNumber(body.requestedKapakCount, 1, 10, 1))
        : undefined;

    const newJob: OpenJobOfferRecord = {
      id: `job-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      serviceType: resolvedServiceType,
      vehicleClass: rawVehicleClass,
      nakliyeScope,
      nakliyeSpecialty,
      requestedKapakCount,
      customerId: customer.id,
      customerName: `${customer.firstName} ${customer.lastName}`,
      customerPhone: customer.phone,
      customerRating: customer.rating,
      origin,
      destination,
      distanceKm,
      durationMin,
      routePath,
      cargoDescription: clampString(body.cargoDescription, 280, 'Yük / Paket gönderimi'),
      detailsSummary: clampString(body.detailsSummary, 240, 'Açık Fiyat Teklifi'),
      cargoPhotoDataUrl,
      cargoDocumentName,
      cargoDocumentDataUrl,
      needsLoadingHelp: Boolean(body.needsLoadingHelp),
      offeredPriceTL,
      status: 'open',
      messages: [],
      createdAt: formatTurkishNow(),
    };

    store.openJobs.unshift(newJob);
    persistAndBroadcast();
    res.status(201).json({ openJob: newJob, state: buildRoleScopedState(session) });
  });

  // Pre-Claim Q&A Messaging on Open Job Offers (Drivers & Customer can chat BEFORE taking the cargo!)
  app.post('/api/open-jobs/:id/messages', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    const job = store.openJobs.find((j) => j.id === req.params.id && j.status === 'open');
    if (!job) {
      res.status(404).json({ error: 'Açık ilan bulunamadı veya zaten kabul edildi.' });
      return;
    }
    const text = clampString(req.body?.text, 400);
    if (!text) {
      res.status(400).json({ error: 'Boş mesaj gönderilemez.' });
      return;
    }

    const quickStatusKey = sanitizeQuickStatusKey(req.body?.quickStatusKey);

    if (session.role === 'customer') {
      if (job.customerId !== session.customerId) {
        res.status(403).json({ error: 'Bu ilana mesaj gönderme yetkiniz yok.' });
        return;
      }
      if (!Array.isArray(job.messages)) job.messages = [];
      job.messages.push({
        id: `jmsg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        senderRole: 'customer',
        senderId: session.customerId,
        senderName: job.customerName,
        text,
        quickStatusKey,
        timestamp: formatTurkishNow(),
      });
    } else if (session.role === 'driver') {
      const driver = store.drivers.find((d) => d.id === session.driverId);
      if (!driver || driver.approvalStatus !== 'approved') {
        res.status(403).json({ error: 'Onaylı şoför hesabı gereklidir.' });
        return;
      }
      const drvClass = inferVehicleClass(driver.category, driver.vehicleClass);
      const drvSpec = resolveDriverNakliyeSpecialty(driver);
      if (
        !driver.serviceTypes.includes(job.serviceType) ||
        (job.vehicleClass && job.vehicleClass !== drvClass) ||
        (job.serviceType === 'nakliye' &&
          job.nakliyeSpecialty &&
          drvSpec &&
          job.nakliyeSpecialty !== drvSpec)
      ) {
        res.status(403).json({
          error: 'Bu ilan araç klasmanınız veya nakliye uzmanlık alanınızla eşleşmiyor.',
        });
        return;
      }
      if (!isIntercityRadiusExempt(job)) {
        const distKm = haversineKm(driver.location, job.origin);
        if (distKm > LOCAL_DISPATCH_RADIUS_KM) {
          res.status(403).json({
            error: `Bu gönderi canlı konumunuza ${distKm.toFixed(1)} km uzaklıkta. Şehir içi / kurye / taksi ilanları yalnızca ${LOCAL_DISPATCH_RADIUS_KM} km yarıçap içindeki şoförlere açıktır.`,
          });
          return;
        }
      }
      if (!Array.isArray(job.messages)) job.messages = [];
      job.messages.push({
        id: `jmsg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        senderRole: 'driver',
        senderId: driver.id,
        senderName: `${driver.fullName} (${driver.vehicle.plate})`,
        text,
        quickStatusKey,
        timestamp: formatTurkishNow(),
      });
    } else {
      res.status(403).json({ error: 'Yalnızca müşteri ve ilgili şoförler mesajlaşabilir.' });
      return;
    }

    persistAndBroadcast();
    res.json({ openJob: { ...job, customerPhone: '' }, state: buildRoleScopedState(session) });
  });

  // Atomic First-Come-First-Served Claim: First driver to accept wins the job!
  app.post('/api/open-jobs/:id/accept', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'driver') {
      res.status(403).json({ error: 'Yalnızca onaylı şoförler açık ilanları kabul edebilir.' });
      return;
    }

    const driver = store.drivers.find((d) => d.id === session.driverId);
    if (!driver) {
      res.status(404).json({ error: 'Şoför profili bulunamadı.' });
      return;
    }
    const isSubValid =
      driver.subscriptionStatus === 'active' ||
      (driver.subscriptionStatus === 'trial' && driver.trialDaysLeft > 0);
    if (
      driver.approvalStatus !== 'approved' ||
      !isSubValid ||
      driver.fakeGpsDetected ||
      (driver.accountStatus !== 'active' && driver.accountStatus !== 'last_chance')
    ) {
      res.status(403).json({ error: 'Hesabınız şu anda yeni iş kabul etmek için uygun değil.' });
      return;
    }

    const driverHasActiveTrip = store.bookings.some(
      (b) =>
        b.driverId === driver.id &&
        b.status !== 'completed' &&
        b.status !== 'cancelled' &&
        b.status !== 'awaiting_rating'
    );
    if (driverHasActiveTrip) {
      res.status(409).json({
        error: 'Devam eden aktif bir işiniz varken yeni bir ilan kabul edemezsiniz.',
      });
      return;
    }

    const job = store.openJobs.find((j) => j.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'İlan bulunamadı.' });
      return;
    }
    if (job.status !== 'open') {
      res.status(409).json({
        error: 'Bu yük/paket teklifi az önce başka bir şoför tarafından kabul edildi.',
      });
      return;
    }
    if (!driver.serviceTypes.includes(job.serviceType)) {
      res.status(403).json({ error: 'Bu ilan sizin hizmet kategorinizle eşleşmiyor.' });
      return;
    }
    const driverClass = inferVehicleClass(driver.category, driver.vehicleClass);
    if (job.vehicleClass && job.vehicleClass !== driverClass) {
      res.status(403).json({
        error: 'Bu ilan sizin araç klasmanınızla eşleşmiyor. Yalnızca kendi araç sınıfınızdaki işleri alabilirsiniz.',
      });
      return;
    }
    const driverSpec = resolveDriverNakliyeSpecialty(driver);
    if (job.serviceType === 'nakliye' && job.nakliyeSpecialty && driverSpec && job.nakliyeSpecialty !== driverSpec) {
      res.status(403).json({
        error:
          job.nakliyeSpecialty === 'evden_eve'
            ? 'Bu ilan yalnızca Evden Eve Taşımacılık şoförlerine açıktır.'
            : 'Bu ilan yalnızca Ticari / Parsiyel / Kapak Nakliye şoförlerine açıktır.',
      });
      return;
    }
    if (!isIntercityRadiusExempt(job)) {
      const distKm = haversineKm(driver.location, job.origin);
      if (distKm > LOCAL_DISPATCH_RADIUS_KM) {
        res.status(403).json({
          error: `Bu gönderi canlı konumunuza ${distKm.toFixed(1)} km uzaklıkta. Yanlışlıkla başka il veya uzak bölge paketini almamak için yalnızca ${LOCAL_DISPATCH_RADIUS_KM} km içindeki işler kabul edilebilir (Şehirler arası nakliye hariç).`,
        });
        return;
      }
    }

    // Atomically lock and claim for this driver — vanishes from all other drivers immediately!
    job.status = 'claimed';
    job.claimedByDriverId = driver.id;

    // Archive previous finished bookings from active view while keeping them permanently in history for Admin & Driver Accounting
    for (const prev of store.bookings) {
      if (
        prev.customerId === job.customerId &&
        (prev.status === 'completed' || prev.status === 'awaiting_rating' || prev.status === 'cancelled')
      ) {
        prev.dismissedByCustomer = true;
      }
      if (
        prev.driverId === driver.id &&
        (prev.status === 'completed' || prev.status === 'awaiting_rating' || prev.status === 'cancelled')
      ) {
        prev.dismissedByDriver = true;
      }
    }

    // Universal Security Lock: 4-Digit PIN is mandatory across ALL categories
    const requiresPin = true;
    const pinCode = generatePinCode();
    const requireWaybill = shouldAutoRequireWaybill({
      serviceType: job.serviceType,
      nakliyeScope: job.nakliyeScope,
      vehicleClass: job.vehicleClass ?? driverClass,
    });

    const priorMessages: BookingMessage[] = (job.messages ?? []).map((m) => ({
      id: m.id,
      senderRole: m.senderRole,
      senderName: m.senderName,
      text: m.text,
      quickStatusKey: m.quickStatusKey,
      timestamp: m.timestamp,
    }));

    const newBooking: ActiveBookingRecord = {
      id: `bk-offer-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      serviceType: job.serviceType,
      vehicleClass: job.vehicleClass ?? driverClass,
      nakliyeScope: job.nakliyeScope,
      nakliyeSpecialty: job.nakliyeSpecialty,
      requestedKapakCount: job.requestedKapakCount,
      sourceType: 'open_offer',
      customerId: job.customerId,
      customerName: job.customerName,
      customerPhone: job.customerPhone,
      driverId: driver.id,
      driverName: driver.fullName,
      driverPhone: driver.phone,
      driverPlate: driver.vehicle.plate,
      driverVehicleLabel: `${driver.vehicle.brand} ${driver.vehicle.model}`,
      driverRating: driver.rating,
      driverPhotoUrl: driver.vehicle.photoUrl,
      driverAvatarUrl: driver.profilePhotoUrl,
      origin: job.origin,
      destination: job.destination,
      distanceKm: job.distanceKm,
      durationMin: job.durationMin,
      pricePerKm: Number((job.offeredPriceTL / Math.max(1, job.distanceKm)).toFixed(2)),
      baseFee: 0,
      loadingFeeApplied: 0,
      totalPrice: job.offeredPriceTL,
      fareBreakdown: {
        distanceCost: job.offeredPriceTL,
        baseFee: 0,
        loadingFee: 0,
        urgencyFee: 0,
        nightFee: 0,
        nightTariffPercent: 0,
        minFareAdjustment: 0,
        minFareApplied: false,
        seatMultiplier: 1,
        waitingFeePerMin: driver.waitingFeePerMin ?? 3,
        subtotal: job.offeredPriceTL,
        platformCommission: 0,
        totalPrice: job.offeredPriceTL,
      },
      paymentMethods: driver.paymentMethods,
      driverIban: driver.iban,
      requestDetailsSummary: `${job.detailsSummary} · Müşteri Teklifi: ${job.offeredPriceTL} TL`,
      cargoPhotoDataUrl: job.cargoPhotoDataUrl,
      cargoDocumentName: job.cargoDocumentName,
      cargoDocumentDataUrl: job.cargoDocumentDataUrl,
      pickupPhotos: [],
      deliveryPhotos: [],
      waybillPhotos: [],
      requireWaybill,
      requiresPin,
      pinCode,
      pinVerified: false,
      status: 'driver_en_route',
      progressPercent: 8,
      remainingKm: job.distanceKm,
      remainingMin: job.durationMin,
      estimatedArrivalTime: formatEtaClock(job.durationMin),
      liveSpeedKmh: driver.gpsSource === 'live_device' ? 0 : 38,
      driverLiveLocation: {
        lat: driver.location.lat,
        lng: driver.location.lng,
        accuracy: driver.gpsAccuracyMeters,
        speedKmh: 0,
        updatedAt: driver.lastGpsUpdateAt,
        gpsSource: driver.gpsSource === 'live_device' ? 'live_device' : 'route_track',
      },
      routePath: job.routePath,
      messages: [
        ...priorMessages,
        {
          id: `msg-claim-${Date.now()}`,
          senderRole: 'system',
          senderName: 'Sistem',
          text: `${driver.fullName} (${driver.vehicle.plate}) ${job.offeredPriceTL} TL tutarındaki teklifinizi ilk kabul eden şoför oldu ve işi üzerine aldı! Doğrudan arayabilir veya WhatsApp’tan iletişime geçebilirsiniz.`,
          timestamp: formatTurkishNow(),
        },
      ],
      customerRatedDriver: false,
      driverRatedCustomer: false,
      createdAt: formatTurkishNow(),
    };

    store.bookings.unshift(newBooking);
    persistAndBroadcast();
    res.status(201).json({
      booking: sanitizeBookingForParty(newBooking, session.role),
      state: buildRoleScopedState(session),
    });
  });

  app.delete('/api/open-jobs/:id', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    const job = store.openJobs.find((j) => j.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'İlan bulunamadı.' });
      return;
    }
    if (session.role !== 'admin' && (session.role !== 'customer' || job.customerId !== session.customerId)) {
      res.status(403).json({ error: 'Bu ilanı iptal etme yetkiniz yok.' });
      return;
    }
    job.status = 'cancelled';
    store.openJobs = store.openJobs.filter((j) => j.id !== job.id);
    persistAndBroadcast();
    res.json({ ok: true, state: buildRoleScopedState(session) });
  });

  // -------------------------------------------------------------------------
  // Customer Direct Driver Selection -> Always Starts as `pending_driver` Approval!
  // -------------------------------------------------------------------------
  app.post('/api/bookings', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'customer') {
      res.status(403).json({ error: 'Sadece müşteri hesapları yeni talep oluşturabilir.' });
      return;
    }

    const customer = store.customers.find((c) => c.id === session.customerId);
    if (!customer) {
      res.status(404).json({ error: 'Müşteri hesabı bulunamadı.' });
      return;
    }
    if (customer.accountStatus === 'blocked' || customer.accountStatus === 'banned') {
      res.status(403).json({ error: 'Hesabınız bloke olduğu için talep oluşturamazsınız.' });
      return;
    }

    const customerHasActiveTrip = store.bookings.some(
      (b) =>
        b.customerId === customer.id &&
        b.status !== 'completed' &&
        b.status !== 'cancelled' &&
        b.status !== 'awaiting_rating'
    );
    if (customerHasActiveTrip) {
      res.status(409).json({
        error: 'Zaten devam eden bir talebiniz bulunuyor. Önce mevcut işleminizi tamamlayın.',
      });
      return;
    }

    const body = req.body ?? {};
    const driver = store.drivers.find((d) => d.id === body.driverId);
    const driverSubValid =
      Boolean(driver) &&
      (driver!.subscriptionStatus === 'active' ||
        (driver!.subscriptionStatus === 'trial' && driver!.trialDaysLeft > 0));
    if (
      !driver ||
      driver.approvalStatus !== 'approved' ||
      !driver.isOnline ||
      driver.fakeGpsDetected ||
      !driverSubValid ||
      (driver.accountStatus !== 'active' && driver.accountStatus !== 'last_chance')
    ) {
      res.status(400).json({ error: 'Seçilen şoför şu anda müsait değil.' });
      return;
    }

    const driverBusy = store.bookings.some(
      (b) =>
        b.driverId === driver.id &&
        b.status !== 'completed' &&
        b.status !== 'cancelled' &&
        b.status !== 'awaiting_rating'
    );
    if (driverBusy) {
      res.status(409).json({
        error: 'Seçilen şoför şu anda başka bir taşıma görevinde. Lütfen başka bir şoför seçin.',
      });
      return;
    }

    const validServices: ServiceType[] = ['nakliye', 'kurye', 'taksi', 'paylasimli'];
    const serviceType: ServiceType = validServices.includes(body.serviceType)
      ? body.serviceType
      : driver.serviceTypes[0] ?? 'taksi';

    if (!driver.serviceTypes.includes(serviceType)) {
      res.status(400).json({ error: 'Seçilen şoför bu hizmet kategorisinde görev yapmıyor.' });
      return;
    }

    const origin = {
      lat: safeNumber(body.origin?.lat, -90, 90, 40.9906),
      lng: safeNumber(body.origin?.lng, -180, 180, 29.0292),
      label: clampString(body.origin?.label, 160, 'Alış Noktası'),
    };
    const destination = {
      lat: safeNumber(body.destination?.lat, -90, 90, 41.0422),
      lng: safeNumber(body.destination?.lng, -180, 180, 29.0083),
      label: clampString(body.destination?.label, 160, 'Varış Noktası'),
    };

    const distanceKm = safeNumber(body.distanceKm, 0.2, 5000, 10);
    const durationMin = Math.round(safeNumber(body.durationMin, 1, 10000, 20));
    const routePath =
      Array.isArray(body.routePath) && body.routePath.length >= 2
        ? body.routePath.slice(0, 300).map((pt: { lat?: unknown; lng?: unknown }) => ({
            lat: safeNumber(pt?.lat, -90, 90, origin.lat),
            lng: safeNumber(pt?.lng, -180, 180, origin.lng),
          }))
        : estimateRoadFallback(origin, destination).path;

    const cargoPhotoDataUrl =
      typeof body.cargoPhotoDataUrl === 'string' &&
      body.cargoPhotoDataUrl.startsWith('data:image/') &&
      body.cargoPhotoDataUrl.length < 2_500_000
        ? body.cargoPhotoDataUrl
        : undefined;

    const cargoDocumentName = clampString(body.cargoDocumentName, 140) || undefined;
    const cargoDocumentDataUrl =
      typeof body.cargoDocumentDataUrl === 'string' &&
      (body.cargoDocumentDataUrl.startsWith('data:image/') ||
        body.cargoDocumentDataUrl.startsWith('data:application/pdf')) &&
      body.cargoDocumentDataUrl.length < 2_500_000
        ? body.cargoDocumentDataUrl
        : undefined;

    const pinCode = generatePinCode();
    // Universal Security Lock: 4-Digit PIN mandatory for ALL categories
    const requiresPin = true;

    // Archive previous finished bookings from active view while keeping them permanently in history
    for (const prev of store.bookings) {
      if (
        prev.customerId === customer.id &&
        (prev.status === 'completed' || prev.status === 'awaiting_rating' || prev.status === 'cancelled')
      ) {
        prev.dismissedByCustomer = true;
      }
      if (
        prev.driverId === driver.id &&
        (prev.status === 'completed' || prev.status === 'awaiting_rating' || prev.status === 'cancelled')
      ) {
        prev.dismissedByDriver = true;
      }
    }

    const driverClass = inferVehicleClass(driver.category, driver.vehicleClass);
    const requestedVehicleClass: VehicleClass | undefined =
      typeof body.vehicleClass === 'string' &&
      VALID_VEHICLE_CLASSES.includes(body.vehicleClass as VehicleClass)
        ? (body.vehicleClass as VehicleClass)
        : undefined;
    if (requestedVehicleClass && requestedVehicleClass !== driverClass) {
      res.status(400).json({
        error: 'Seçilen araç klasmanı şoförün kayıtlı araç sınıfı ile eşleşmiyor.',
      });
      return;
    }
    const driverSpec = resolveDriverNakliyeSpecialty(driver);
    const reqSpec: NakliyeSpecialty | undefined =
      serviceType === 'nakliye' && (body.nakliyeSpecialty === 'evden_eve' || body.nakliyeSpecialty === 'ticari_yuk')
        ? body.nakliyeSpecialty
        : undefined;
    if (reqSpec && driverSpec && reqSpec !== driverSpec) {
      res.status(400).json({
        error: 'Seçilen şoför bu nakliye uzmanlık alanına (Evden Eve / Ticari) kayıtlı değil.',
      });
      return;
    }

    const requestedNakliyeScope: 'sehir_ici' | 'sehirler_arasi' | undefined =
      serviceType === 'nakliye'
        ? body.nakliyeScope === 'sehirler_arasi' ||
          distanceKm >= 80 ||
          (typeof body.requestDetailsSummary === 'string' &&
            body.requestDetailsSummary.includes('Şehirler Arası'))
          ? 'sehirler_arasi'
          : 'sehir_ici'
        : undefined;

    if (
      !isIntercityRadiusExempt({
        serviceType,
        nakliyeScope: requestedNakliyeScope,
        detailsSummary:
          typeof body.requestDetailsSummary === 'string' ? body.requestDetailsSummary : undefined,
        distanceKm,
      })
    ) {
      const distKm = haversineKm(driver.location, origin);
      if (distKm > LOCAL_DISPATCH_RADIUS_KM) {
        res.status(400).json({
          error: `Seçilen şoför alış noktanıza ${distKm.toFixed(1)} km uzaklıkta. Şehir içi nakliye, kurye, taksi ve paylaşımlı taleplerde yalnızca ${LOCAL_DISPATCH_RADIUS_KM} km içindeki şoförlere talep gönderilebilir.`,
        });
        return;
      }
    }

    const requestedKapakCount =
      serviceType === 'nakliye' && body.requestedKapakCount !== undefined
        ? Math.round(safeNumber(body.requestedKapakCount, 1, 10, 1))
        : undefined;

    const newBooking: ActiveBookingRecord = {
      id: `bk-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      serviceType,
      vehicleClass: driverClass,
      nakliyeScope: requestedNakliyeScope,
      nakliyeSpecialty: reqSpec ?? (serviceType === 'nakliye' ? driverSpec : undefined),
      requestedKapakCount,
      sourceType: 'direct',
      customerId: customer.id,
      customerName: `${customer.firstName} ${customer.lastName}`,
      customerPhone: customer.phone,
      driverId: driver.id,
      driverName: driver.fullName,
      driverPhone: driver.phone,
      driverPlate: driver.vehicle.plate,
      driverVehicleLabel: `${driver.vehicle.brand} ${driver.vehicle.model}`,
      driverRating: driver.rating,
      driverPhotoUrl: driver.vehicle.photoUrl,
      driverAvatarUrl: driver.profilePhotoUrl,
      origin,
      destination,
      distanceKm,
      durationMin,
      pricePerKm: driver.pricePerKm,
      baseFee: driver.baseFee,
      loadingFeeApplied: safeNumber(body.loadingFeeApplied, 0, 50000, 0),
      totalPrice: safeNumber(body.totalPrice, 0, 1000000, distanceKm * driver.pricePerKm),
      fareBreakdown:
        body.fareBreakdown && typeof body.fareBreakdown === 'object' ? body.fareBreakdown : undefined,
      paymentMethods: driver.paymentMethods,
      driverIban: driver.iban,
      requestDetailsSummary: clampString(body.requestDetailsSummary, 240, 'Standart Talep'),
      cargoPhotoDataUrl,
      cargoDocumentName,
      cargoDocumentDataUrl,
      pickupPhotos: [],
      deliveryPhotos: [],
      waybillPhotos: [],
      requireWaybill: shouldAutoRequireWaybill({
        serviceType,
        nakliyeScope: requestedNakliyeScope,
        vehicleClass: driverClass,
      }),
      requiresPin,
      pinCode,
      pinVerified: false,
      // Always start at pending_driver so the chosen driver explicitly approves or rejects!
      status: 'pending_driver',
      progressPercent: 0,
      remainingKm: distanceKm,
      remainingMin: durationMin,
      estimatedArrivalTime: formatEtaClock(durationMin),
      liveSpeedKmh: 0,
      driverLiveLocation: {
        lat: driver.location.lat,
        lng: driver.location.lng,
        accuracy: driver.gpsAccuracyMeters,
        speedKmh: 0,
        updatedAt: driver.lastGpsUpdateAt,
        gpsSource: driver.gpsSource === 'live_device' ? 'live_device' : 'route_track',
      },
      routePath,
      messages: [
        {
          id: `msg-sys-${Date.now()}`,
          senderRole: 'system',
          senderName: 'Sistem',
          text: `Yük ve rota bilgileriniz ${driver.fullName} şoförüne onay için iletildi. Şoför kabul ettiğinde iletişim numaraları ve canlı araç takibi otomatik olarak açılacaktır.`,
          timestamp: formatTurkishNow(),
        },
      ],
      customerRatedDriver: false,
      driverRatedCustomer: false,
      createdAt: formatTurkishNow(),
    };

    store.bookings.unshift(newBooking);
    persistAndBroadcast();
    res.status(201).json({
      booking: sanitizeBookingForParty(newBooking, session.role),
      state: buildRoleScopedState(session),
    });
  });

  // Helper to verify caller belongs to a booking
  function findAuthorizedBooking(bookingId: string, session: SessionInfo): ActiveBookingRecord | null {
    const b = store.bookings.find((item) => item.id === bookingId);
    if (!b) return null;
    if (session.role === 'admin') return b;
    if (session.role === 'customer' && b.customerId === session.customerId) return b;
    if (session.role === 'driver' && b.driverId === session.driverId) return b;
    return null;
  }

  // Booking Chat Message
  app.post('/api/bookings/:id/messages', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    const booking = findAuthorizedBooking(String(req.params.id), session);
    if (!booking) {
      res.status(404).json({ error: 'İşlem bulunamadı veya yetkiniz yok.' });
      return;
    }

    const text = clampString(req.body?.text, 400);
    if (!text) {
      res.status(400).json({ error: 'Boş mesaj gönderilemez.' });
      return;
    }

    const quickStatusKey = sanitizeQuickStatusKey(req.body?.quickStatusKey);
    const senderRole: 'customer' | 'driver' = session.role === 'driver' ? 'driver' : 'customer';
    booking.messages.push({
      id: `msg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      senderRole,
      senderName: senderRole === 'customer' ? booking.customerName : booking.driverName,
      text,
      quickStatusKey,
      timestamp: formatTurkishNow(),
    });

    persistAndBroadcast();
    res.json({
      booking: sanitizeBookingForParty(booking, session.role),
      state: buildRoleScopedState(session),
    });
  });

  // Driver Uploads Mandatory Pickup (Start) / Delivery (End) Proof Photos (Min 2 Required Per Stage)
  app.post('/api/bookings/:id/photos', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'driver' && session.role !== 'admin') {
      res.status(403).json({ error: 'Teslim alma / bırakma fotoğrafları yalnızca görevli şoför tarafından yüklenebilir.' });
      return;
    }
    const booking = findAuthorizedBooking(String(req.params.id), session);
    if (!booking) {
      res.status(404).json({ error: 'İşlem bulunamadı.' });
      return;
    }
    if (booking.status === 'pending_driver' || booking.status === 'cancelled') {
      res.status(400).json({ error: 'Fotoğraf yüklemek için önce talebi onaylamalısınız.' });
      return;
    }
    if (booking.status === 'completed' || booking.status === 'awaiting_rating') {
      res.status(400).json({ error: 'Tamamlanmış bir işleme yeni fotoğraf eklenemez.' });
      return;
    }

    const rawPhase = req.body?.phase;
    const phase: 'pickup' | 'delivery' | 'waybill' =
      rawPhase === 'delivery' ? 'delivery' : rawPhase === 'waybill' ? 'waybill' : 'pickup';
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    if (!dataUrl.startsWith('data:image/') || dataUrl.length > 2_500_000) {
      res.status(400).json({ error: 'Geçerli bir fotoğraf dosyası seçilmedi veya boyut sınırı aşıldı.' });
      return;
    }

    if (!Array.isArray(booking.pickupPhotos)) booking.pickupPhotos = [];
    if (!Array.isArray(booking.deliveryPhotos)) booking.deliveryPhotos = [];
    if (!Array.isArray(booking.waybillPhotos)) booking.waybillPhotos = [];
    const list =
      phase === 'pickup'
        ? booking.pickupPhotos
        : phase === 'delivery'
        ? booking.deliveryPhotos
        : booking.waybillPhotos;

    if (list.length >= 6) {
      res.status(400).json({ error: 'Bu aşama için en fazla 6 adet fotoğraf yükleyebilirsiniz.' });
      return;
    }

    const rawGps = req.body?.gpsCoords;
    const gpsCoords =
      rawGps && typeof rawGps === 'object' && Number.isFinite(Number(rawGps.lat)) && Number.isFinite(Number(rawGps.lng))
        ? {
            lat: Number(safeNumber(rawGps.lat, -90, 90, 0).toFixed(6)),
            lng: Number(safeNumber(rawGps.lng, -180, 180, 0).toFixed(6)),
          }
        : undefined;

    const photo: BookingPhotoProofRecord = {
      id: `ph-${phase}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      phase,
      dataUrl,
      capturedAt: formatTurkishNow(),
      gpsCoords,
      liveCameraVerified: req.body?.liveCameraVerified !== false,
      note: clampString(req.body?.note, 140) || undefined,
    };
    list.push(photo);

    if (phase === 'waybill' && list.length === 1) {
      booking.messages.push({
        id: `msg-ph-${Date.now()}`,
        senderRole: 'system',
        senderName: 'Sistem',
        text: 'Sevk irsaliyesi / kaşeli teslim evrakı canlı kamera ile yüklendi (İrsaliye Tam).',
        timestamp: formatTurkishNow(),
      });
    } else if (phase !== 'waybill' && list.length === 2) {
      booking.messages.push({
        id: `msg-ph-${Date.now()}`,
        senderRole: 'system',
        senderName: 'Sistem',
        text:
          phase === 'pickup'
            ? 'Şoför alış anında 2 adet GPS & saat damgalı başlangıç kanıt fotoğrafı yükledi. Taşıma başlatılabilir.'
            : 'Şoför teslimat anında 2 adet GPS & saat damgalı bitiş kanıt fotoğrafı yükledi. PIN doğrulaması ile iş kapatılabilir.',
        timestamp: formatTurkishNow(),
      });
    }

    persistAndBroadcast();
    res.status(201).json({
      booking: sanitizeBookingForParty(booking, session.role),
      state: buildRoleScopedState(session),
    });
  });

  app.delete('/api/bookings/:id/photos/:photoId', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'driver' && session.role !== 'admin') {
      res.status(403).json({ error: 'Bu işlem yalnızca görevli şoför tarafından yapılabilir.' });
      return;
    }
    const booking = findAuthorizedBooking(String(req.params.id), session);
    if (!booking) {
      res.status(404).json({ error: 'İşlem bulunamadı.' });
      return;
    }
    if (booking.status === 'completed' || booking.status === 'awaiting_rating') {
      res.status(400).json({ error: 'Tamamlanmış işlemlerdeki kanıt fotoğrafları silinemez.' });
      return;
    }
    const photoId = String(req.params.photoId);
    booking.pickupPhotos = (booking.pickupPhotos ?? []).filter((p) => p.id !== photoId);
    booking.deliveryPhotos = (booking.deliveryPhotos ?? []).filter((p) => p.id !== photoId);
    booking.waybillPhotos = (booking.waybillPhotos ?? []).filter((p) => p.id !== photoId);
    persistAndBroadcast();
    res.json({
      booking: sanitizeBookingForParty(booking, session.role),
      state: buildRoleScopedState(session),
    });
  });

  // Driver Updates Booking Status (Accept / Reject / Arrived / Start)
  app.patch('/api/bookings/:id/status', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'driver' && session.role !== 'admin') {
      res.status(403).json({ error: 'Bu işlem yalnızca görevli şoför tarafından yapılabilir.' });
      return;
    }
    const booking = findAuthorizedBooking(String(req.params.id), session);
    if (!booking) {
      res.status(404).json({ error: 'İşlem bulunamadı.' });
      return;
    }

    const nextStatus = req.body?.status as BookingStatus;
    const allowed: BookingStatus[] = [
      'driver_en_route',
      'arrived_pickup',
      'in_progress',
      'cancelled',
    ];
    if (!allowed.includes(nextStatus)) {
      res.status(400).json({ error: 'Geçersiz durum geçişi.' });
      return;
    }

    if (nextStatus === 'cancelled') {
      booking.status = 'cancelled';
      booking.dismissedByCustomer = true;
      booking.dismissedByDriver = true;
      persistAndBroadcast();
      res.json({ ok: true, state: buildRoleScopedState(session) });
      return;
    }

    // Enforce minimum 2 start/pickup proof photos before starting transport!
    if (nextStatus === 'in_progress' && (booking.pickupPhotos?.length ?? 0) < 2) {
      res.status(400).json({
        error:
          'İşi başlatmadan önce yükü/gönderiyi alırken en az 2 adet başlangıç fotoğrafı çekmelisiniz.',
      });
      return;
    }

    const statusNotes: Partial<Record<BookingStatus, string>> = {
      driver_en_route:
        'Şoför işi onayladı ve alış noktasına doğru yola çıktı. Müşteri ve şoför telefon numaraları ile WhatsApp iletişimi açıldı.',
      arrived_pickup:
        'Şoför alış noktasına vardı. İş başlangıcı için en az 2 adet alış fotoğrafı bekleniyor.',
      in_progress: 'Başlangıç fotoğrafları kaydedildi ve taşıma başlatıldı. Canlı rota aktif.',
    };

    booking.status = nextStatus;
    if (nextStatus === 'driver_en_route') booking.progressPercent = Math.max(booking.progressPercent, 8);
    if (nextStatus === 'arrived_pickup') booking.progressPercent = 20;
    if (nextStatus === 'in_progress') booking.progressPercent = Math.max(booking.progressPercent, 25);
    booking.liveSpeedKmh = nextStatus === 'arrived_pickup' ? 0 : 42;

    if (statusNotes[nextStatus]) {
      booking.messages.push({
        id: `msg-st-${Date.now()}`,
        senderRole: 'system',
        senderName: 'Sistem',
        text: statusNotes[nextStatus]!,
        timestamp: formatTurkishNow(),
      });
    }

    persistAndBroadcast();
    res.json({
      booking: sanitizeBookingForParty(booking, session.role),
      state: buildRoleScopedState(session),
    });
  });

  // Verify 4-Digit Delivery PIN & Complete (Driver or Admin Only)
  app.post('/api/bookings/:id/verify-pin', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'driver' && session.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'PIN doğrulaması yalnızca görevli şoför tarafından yapılır.' });
      return;
    }
    const booking = findAuthorizedBooking(String(req.params.id), session);
    if (!booking) {
      res.status(404).json({ ok: false, error: 'Aktif işlem bulunamadı.' });
      return;
    }
    if (booking.status === 'pending_driver') {
      res.status(400).json({ ok: false, error: 'Önce talebi kabul etmelisiniz.' });
      return;
    }
    if (
      booking.status === 'awaiting_rating' ||
      booking.status === 'completed' ||
      booking.status === 'cancelled'
    ) {
      res.status(400).json({ ok: false, error: 'Bu işlem zaten tamamlandı veya iptal edildi.' });
      return;
    }

    // Enforce minimum 2 delivery/end proof photos before closing the trip!
    if ((booking.deliveryPhotos?.length ?? 0) < 2) {
      res.status(400).json({
        ok: false,
        error:
          'İşi bitirmeden önce teslimat anında canlı kamera ile en az 2 adet bitiş fotoğrafı çekmelisiniz.',
      });
      return;
    }

    const needsWaybill = shouldAutoRequireWaybill({
      serviceType: booking.serviceType,
      nakliyeScope: booking.nakliyeScope,
      vehicleClass: booking.vehicleClass,
      explicit: Boolean(booking.requireWaybill),
    });
    if (needsWaybill && (booking.waybillPhotos?.length ?? 0) < 1) {
      res.status(400).json({
        ok: false,
        error:
          'Bu taşıma için Sevk İrsaliyesi / Kaşeli Teslim Evrakı fotoğrafı zorunludur. Canlı kamera ile irsaliye fotoğrafını yükleyin.',
      });
      return;
    }

    const enteredPin = clampString(req.body?.pin, 8);
    if (enteredPin !== booking.pinCode) {
      res.status(400).json({
        ok: false,
        error: '4 haneli güvenlik kodu (PIN) eşleşmedi! Müşteri ekranındaki kodu kontrol edin.',
      });
      return;
    }

    booking.pinVerified = true;
    booking.progressPercent = 100;
    booking.remainingKm = 0;
    booking.remainingMin = 0;
    booking.status = 'awaiting_rating';
    booking.completedAt = formatTurkishNow();
    booking.completedDateKey = formatIstanbulDateKey();
    booking.messages.push({
      id: `msg-pin-${Date.now()}`,
      senderRole: 'system',
      senderName: 'Sistem',
      text: needsWaybill
        ? 'Teslimat fotoğrafları, sevk irsaliyesi ve 4 haneli güvenlik kodu (PIN) doğrulandı. İşlem tamamlandı.'
        : 'Teslimat fotoğrafları ve 4 haneli güvenlik kodu (PIN) doğrulandı. İşlem tamamlandı, karşılıklı puanlama açıldı.',
      timestamp: formatTurkishNow(),
    });

    const drv = store.drivers.find((d) => d.id === booking.driverId);
    if (drv) drv.completedTrips += 1;

    persistAndBroadcast();
    res.json({
      ok: true,
      booking: sanitizeBookingForParty(booking, session.role),
      state: buildRoleScopedState(session),
    });
  });

  // Universal Security Policy: 4-Digit PIN is mandatory across ALL categories
  app.post('/api/bookings/:id/complete', requireAuth, (_req: AuthedRequest, res) => {
    res.status(400).json({
      error: 'Evrensel güvenlik kuralı gereği tüm kategorilerde 4 haneli PIN kodu doğrulaması zorunludur.',
    });
  });
  // (Complete without PIN disabled — all trips close via /api/bookings/:id/verify-pin)

  // Mutual Rating & Auto 5-Warning / Son Hak / Ban Discipline Engine
  function applyRatingToDriver(
    driverId: string,
    stars: number,
    reason: string,
    givenBy: string,
    note?: string
  ) {
    const d = store.drivers.find((item) => item.id === driverId);
    if (!d) return;
    const newCount = d.ratingCount + 1;
    d.rating = Number(((d.rating * d.ratingCount + stars) / newCount).toFixed(2));
    d.ratingCount = newCount;

    if (stars < 3) {
      d.warningsCount += 1;
      d.warningHistory.push({
        id: `w-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        date: formatTurkishNow(),
        stars,
        reason,
        givenBy,
        note,
      });

      if (d.accountStatus === 'last_chance') {
        d.accountStatus = 'banned';
        d.isOnline = false;
      } else if (d.warningsCount >= 5) {
        d.accountStatus = 'blocked';
        d.isOnline = false;
      }
    }
  }

  function applyRatingToCustomer(
    customerId: string,
    stars: number,
    reason: string,
    givenBy: string,
    note?: string
  ) {
    const c = store.customers.find((item) => item.id === customerId);
    if (!c) return;
    const newCount = c.ratingCount + 1;
    c.rating = Number(((c.rating * c.ratingCount + stars) / newCount).toFixed(2));
    c.ratingCount = newCount;

    if (stars < 3) {
      c.warningsCount += 1;
      c.warningHistory.push({
        id: `wc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        date: formatTurkishNow(),
        stars,
        reason,
        givenBy,
        note,
      });

      if (c.accountStatus === 'last_chance') {
        c.accountStatus = 'banned';
      } else if (c.warningsCount >= 5) {
        c.accountStatus = 'blocked';
      }
    }
  }

  app.post('/api/bookings/:id/rate', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    const booking = findAuthorizedBooking(String(req.params.id), session);
    if (!booking) {
      res.status(404).json({ error: 'İşlem bulunamadı.' });
      return;
    }
    if (booking.status !== 'awaiting_rating' && booking.status !== 'completed') {
      res.status(400).json({ error: 'Değerlendirme yalnızca işlem tamamlandıktan sonra yapılabilir.' });
      return;
    }

    const target = req.body?.target === 'customer' ? 'customer' : 'driver';
    const stars = Math.round(safeNumber(req.body?.stars, 1, 5, 5));
    const reason = clampString(req.body?.reason, 160, 'Memnuniyet değerlendirmesi');
    const note = clampString(req.body?.note, 300) || undefined;

    if (stars < 3 && !clampString(req.body?.reason, 160)) {
      res.status(400).json({ error: '3 yıldız altı puanlamalarda sebep seçimi zorunludur.' });
      return;
    }

    if (target === 'driver' && session.role === 'customer') {
      if (booking.customerRatedDriver) {
        res.status(409).json({ error: 'Bu işlem için değerlendirmenizi zaten gönderdiniz.' });
        return;
      }
      applyRatingToDriver(
        booking.driverId,
        stars,
        reason,
        `${booking.customerName} (Müşteri)`,
        note
      );
      // Save public customer review & star rating on the driver profile so other customers can read it!
      const ratedDriver = store.drivers.find((d) => d.id === booking.driverId);
      if (ratedDriver) {
        if (!Array.isArray(ratedDriver.reviews)) ratedDriver.reviews = [];
        ratedDriver.reviews.unshift({
          id: `rev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          bookingId: booking.id,
          customerName: maskPublicCustomerName(booking.customerName),
          stars,
          reason: stars < 3 ? reason : undefined,
          comment: note || (stars >= 4 ? 'Hızlı ve güvenli taşıma için teşekkürler.' : reason),
          serviceType: booking.serviceType,
          createdAt: formatTurkishNow(),
        });
      }
      booking.customerRatedDriver = true;
      if (booking.driverRatedCustomer) booking.status = 'completed';
    } else if (target === 'customer' && session.role === 'driver') {
      if (booking.driverRatedCustomer) {
        res.status(409).json({ error: 'Bu işlem için değerlendirmenizi zaten gönderdiniz.' });
        return;
      }
      applyRatingToCustomer(
        booking.customerId,
        stars,
        reason,
        `${booking.driverName} (Şoför)`,
        note
      );
      booking.driverRatedCustomer = true;
      if (booking.customerRatedDriver) booking.status = 'completed';
    } else {
      res.status(403).json({ error: 'Bu değerlendirmeyi yapma yetkiniz yok.' });
      return;
    }

    persistAndBroadcast();
    res.json({
      booking: sanitizeBookingForParty(booking, session.role),
      state: buildRoleScopedState(session),
    });
  });

  // Dismiss Completed Booking or Cancel Pending Request (Preserves Archive for Admin & Driver Accounting!)
  app.delete('/api/bookings/:id', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    const booking = findAuthorizedBooking(String(req.params.id), session);
    if (!booking) {
      res.status(404).json({ error: 'İşlem bulunamadı.' });
      return;
    }

    if (booking.status === 'pending_driver') {
      booking.status = 'cancelled';
      booking.dismissedByCustomer = true;
      booking.dismissedByDriver = true;
    } else if (session.role === 'customer') {
      booking.dismissedByCustomer = true;
    } else if (session.role === 'driver') {
      booking.dismissedByDriver = true;
    } else {
      booking.dismissedByCustomer = true;
      booking.dismissedByDriver = true;
    }

    persistAndBroadcast();
    res.json({ ok: true, state: buildRoleScopedState(session) });
  });

  // -------------------------------------------------------------------------
  // Driver Operational Endpoints (Strictly Own Driver Account Only)
  // -------------------------------------------------------------------------
  function getAuthedDriver(req: AuthedRequest, res: Response): DriverRecord | null {
    const session = req.authSession!;
    if (session.role !== 'driver') {
      res.status(403).json({ error: 'Bu işlem yalnızca şoför hesapları içindir.' });
      return null;
    }
    const driver = store.drivers.find((d) => d.id === session.driverId);
    if (!driver) {
      res.status(404).json({ error: 'Şoför profili bulunamadı.' });
      return null;
    }
    return driver;
  }

  app.patch('/api/driver/tariff', requireAuth, (req: AuthedRequest, res) => {
    const driver = getAuthedDriver(req, res);
    if (!driver) return;
    const body = req.body ?? {};
    driver.pricePerKm = safeNumber(body.pricePerKm, 0, 10000, driver.pricePerKm);
    driver.baseFee = safeNumber(body.baseFee, 0, 50000, driver.baseFee);
    driver.minFare = safeNumber(body.minFare, 0, 50000, driver.minFare ?? 0);
    driver.loadingFee = safeNumber(body.loadingFee, 0, 50000, driver.loadingFee);
    driver.waitingFeePerMin = safeNumber(body.waitingFeePerMin, 0, 1000, driver.waitingFeePerMin ?? 3);
    driver.nightTariffPercent = safeNumber(
      body.nightTariffPercent,
      0,
      100,
      driver.nightTariffPercent ?? 0
    );
    driver.iban = clampString(body.iban, 40, driver.iban);
    if (typeof body.taxiStandName === 'string') {
      driver.taxiStandName = clampString(body.taxiStandName, 80) || undefined;
    }
    const validPM: PaymentMethod[] = ['Nakit', 'IBAN / FAST', 'POS'];
    if (Array.isArray(body.paymentMethods)) {
      const cleaned = body.paymentMethods.filter((m: unknown): m is PaymentMethod =>
        validPM.includes(m as PaymentMethod)
      );
      if (cleaned.length > 0) driver.paymentMethods = cleaned;
    }
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  app.patch('/api/driver/online', requireAuth, (req: AuthedRequest, res) => {
    const driver = getAuthedDriver(req, res);
    if (!driver) return;
    const nextOnline = Boolean(req.body?.isOnline);
    const isSubValid =
      driver.subscriptionStatus === 'active' ||
      (driver.subscriptionStatus === 'trial' && driver.trialDaysLeft > 0);
    const canGoOnline =
      driver.approvalStatus === 'approved' &&
      isSubValid &&
      !driver.fakeGpsDetected &&
      (driver.accountStatus === 'active' || driver.accountStatus === 'last_chance');

    if (nextOnline && !canGoOnline) {
      driver.isOnline = false;
      persistAndBroadcast();
      const reason =
        driver.approvalStatus !== 'approved'
          ? "Evrensel Kayıt Kilidi: Zorunlu belgeler (Kimlik Ön/Arka, e-Devlet Adli Sicil, Ehliyet, Ruhsat) yönetici tarafından 'Onaylı' yapılmadan çevrimiçi olunamaz."
          : driver.fakeGpsDetected
          ? 'Sahte konum (Fake GPS) ihlali çözülmeden çevrimiçi olunamaz.'
          : !isSubValid
          ? 'Abonelik veya deneme süreniz dolmuş. Çevrimiçi olmak için yenileyin.'
          : 'Hesabınız şu an askıda veya kapalı olduğu için çevrimiçi olunamaz.';
      res.status(403).json({ error: reason });
      return;
    }

    driver.isOnline = nextOnline;
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  // Real-time Anti-Fake-GPS velocity tracker (detects impossible teleportation jumps > 350 km/h)
  const lastLiveGpsByDriver = new Map<string, { lat: number; lng: number; at: number }>();

  app.patch('/api/driver/location', requireAuth, (req: AuthedRequest, res) => {
    const driver = getAuthedDriver(req, res);
    if (!driver) return;
    if (driver.fakeGpsDetected) {
      res.status(403).json({
        error: 'Sahte konum ihlali aktif. Önce gerçek GPS sinyalinizi doğrulayın.',
      });
      return;
    }

    const nextLat = Number(safeNumber(req.body?.lat, -90, 90, driver.location.lat).toFixed(6));
    const nextLng = Number(safeNumber(req.body?.lng, -180, 180, driver.location.lng).toFixed(6));
    const accuracy = Math.round(safeNumber(req.body?.accuracy, 1, 500, 5));
    const speedKmh =
      req.body?.speedKmh !== undefined && req.body?.speedKmh !== null
        ? Math.round(safeNumber(req.body.speedKmh, 0, 220, 0))
        : undefined;
    const gpsSource = req.body?.gpsSource === 'manual' ? 'manual' : 'live_device';
    const nowMs = Date.now();
    const nowLabel = formatTurkishNow();

    // Automatic Fake GPS / Mock Location speed-jump anomaly check
    const prevFix = lastLiveGpsByDriver.get(driver.id);
    if (gpsSource === 'live_device' && prevFix) {
      const elapsedSec = (nowMs - prevFix.at) / 1000;
      const jumpKm = haversineKm(prevFix, { lat: nextLat, lng: nextLng });
      if (elapsedSec > 0 && elapsedSec <= 60 && jumpKm > 2) {
        const impliedSpeedKmh = (jumpKm / elapsedSec) * 3600;
        if (impliedSpeedKmh > 350) {
          driver.fakeGpsDetected = true;
          driver.isOnline = false;
          const active = store.bookings.find(
            (b) => b.driverId === driver.id && b.status !== 'completed' && b.status !== 'cancelled'
          );
          if (active) {
            active.messages.push({
              id: `msg-fakegps-${Date.now()}`,
              senderRole: 'system',
              senderName: 'Güvenlik Sistemi',
              text: 'DİKKAT: Şoför cihazında olağandışı konum sıçraması (Fake GPS) tespit edildi! İşlem durduruldu.',
              timestamp: nowLabel,
            });
          }
          persistAndBroadcast();
          res.status(422).json({
            error: 'Sahte konum (Fake GPS) sıçraması tespit edildi! Hesabınız geçici olarak pasife alındı.',
            state: buildRoleScopedState(req.authSession!),
          });
          return;
        }
      }
    }

    if (gpsSource === 'live_device') {
      lastLiveGpsByDriver.set(driver.id, { lat: nextLat, lng: nextLng, at: nowMs });
    }

    driver.location = { lat: nextLat, lng: nextLng };
    driver.gpsAccuracyMeters = accuracy;
    driver.gpsSource = gpsSource;
    driver.lastGpsUpdateAt = nowLabel;

    // Propagate 100% exact live GPS coordinate into any active booking for this driver
    for (const b of store.bookings) {
      if (b.driverId !== driver.id || b.status === 'completed' || b.status === 'cancelled') {
        continue;
      }
      const targetPt =
        b.status === 'pending_driver' || b.status === 'driver_en_route' ? b.origin : b.destination;
      const directKm = haversineKm({ lat: nextLat, lng: nextLng }, targetPt);
      const roadRemainingKm = Number(Math.max(0.1, directKm * 1.24).toFixed(1));
      const estSpeed = speedKmh && speedKmh >= 8 ? speedKmh : 36;
      const roadRemainingMin = Math.max(1, Math.round((roadRemainingKm / estSpeed) * 60));

      b.driverLiveLocation = {
        lat: nextLat,
        lng: nextLng,
        accuracy,
        speedKmh: speedKmh ?? 0,
        updatedAt: nowLabel,
        gpsSource: 'live_device',
      };
      b.remainingKm = roadRemainingKm;
      b.remainingMin = roadRemainingMin;
      b.estimatedArrivalTime = formatEtaClock(roadRemainingMin);
      b.liveSpeedKmh = speedKmh ?? 0;

      if (b.status === 'in_progress' && b.distanceKm > 0) {
        const ratioDone = Math.max(0.05, Math.min(0.99, 1 - roadRemainingKm / b.distanceKm));
        b.progressPercent = Math.round(ratioDone * 100);
      }
    }

    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  // Real GPS Re-Verification / Reset Fake GPS Lockout
  app.patch('/api/driver/fake-gps', requireAuth, (req: AuthedRequest, res) => {
    const driver = getAuthedDriver(req, res);
    if (!driver) return;
    const isFake = Boolean(req.body?.isFake);
    driver.fakeGpsDetected = isFake;
    if (!isFake) {
      lastLiveGpsByDriver.delete(driver.id);
    } else {
      driver.isOnline = false;
    }
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  app.post('/api/driver/subscription/pay', requireAuth, (req: AuthedRequest, res) => {
    const driver = getAuthedDriver(req, res);
    if (!driver) return;
    driver.subscriptionStatus = 'active';
    driver.trialDaysLeft = 0;
    driver.lastPaymentDate = formatTurkishNow().split(' ')[0];
    driver.isOnline =
      driver.approvalStatus === 'approved' &&
      !driver.fakeGpsDetected &&
      (driver.accountStatus === 'active' || driver.accountStatus === 'last_chance');
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  // Accept "Son Hak" Apology Commitment (Customer or Driver)
  app.post('/api/discipline/son-hak', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    const deviceInfo = clampString(req.body?.deviceInfo, 250, 'Web Tarayıcı');

    if (session.role === 'driver') {
      const driver = store.drivers.find((d) => d.id === session.driverId);
      if (!driver || driver.accountStatus !== 'blocked') {
        res.status(400).json({ error: 'Son Hak onayı yalnızca bloke hesaplar için geçerlidir.' });
        return;
      }
      driver.accountStatus = 'last_chance';
      driver.usedLastChance = true;
      store.contractRecords.unshift({
        id: `ctr-sonhak-${Date.now()}`,
        userId: driver.id,
        userName: driver.fullName,
        contractType: 'son_hak_apology_commitment',
        acceptedAt: new Date().toISOString(),
        deviceInfo,
        scrolledToBottom: true,
      });
      persistAndBroadcast();
      res.json({ state: buildRoleScopedState(session) });
      return;
    }

    if (session.role === 'customer') {
      const customer = store.customers.find((c) => c.id === session.customerId);
      if (!customer || customer.accountStatus !== 'blocked') {
        res.status(400).json({ error: 'Son Hak onayı yalnızca bloke hesaplar için geçerlidir.' });
        return;
      }
      customer.accountStatus = 'last_chance';
      customer.usedLastChance = true;
      store.contractRecords.unshift({
        id: `ctr-csonhak-${Date.now()}`,
        userId: customer.id,
        userName: `${customer.firstName} ${customer.lastName}`,
        contractType: 'son_hak_apology_commitment',
        acceptedAt: new Date().toISOString(),
        deviceInfo,
        scrolledToBottom: true,
      });
      persistAndBroadcast();
      res.json({ state: buildRoleScopedState(session) });
      return;
    }

    res.status(403).json({ error: 'Geçersiz rol.' });
  });

  // Trigger SOS Alert -> Immediately visible to Admin!
  app.post('/api/sos', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    const note = clampString(req.body?.note, 300, 'Acil durum (SOS) çağrısı.');
    const reporterRole: 'customer' | 'driver' =
      session.role === 'driver' ? 'driver' : 'customer';

    let reporterName = 'Kullanıcı';
    let loc = { lat: 41.0122, lng: 29.0155 };
    let bookingId: string | undefined;
    let plate: string | undefined;

    if (session.role === 'customer') {
      const c = store.customers.find((item) => item.id === session.customerId);
      if (c) reporterName = `${c.firstName} ${c.lastName}`;
      const b = store.bookings.find((item) => item.customerId === session.customerId);
      if (b) {
        bookingId = b.id;
        plate = b.driverPlate;
        loc = { lat: b.origin.lat, lng: b.origin.lng };
      }
    } else if (session.role === 'driver') {
      const d = store.drivers.find((item) => item.id === session.driverId);
      if (d) {
        reporterName = d.fullName;
        plate = d.vehicle.plate;
        loc = { lat: d.location.lat, lng: d.location.lng };
      }
      const b = store.bookings.find((item) => item.driverId === session.driverId);
      if (b) bookingId = b.id;
    } else if (session.role === 'fleet') {
      const fc = store.fleetCompanies.find((item) => item.id === session.fleetId);
      reporterName = fc ? `Filo (${fc.companyName})` : 'Filo Yetkilisi';
    } else {
      reporterName = `Yönetici (@${session.adminUsername})`;
    }

    const alert: SosAlertRecord = {
      id: `sos-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      reporterRole,
      reporterName,
      bookingId,
      plate,
      location: loc,
      note,
      status: 'open',
      createdAt: formatTurkishNow(),
    };

    store.sosAlerts.unshift(alert);
    persistAndBroadcast();
    res.status(201).json({ alert, state: buildRoleScopedState(session) });
  });

  // -------------------------------------------------------------------------
  // Admin Endpoints (Strictly Admin Role Only)
  // -------------------------------------------------------------------------
  function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
    if (req.authSession?.role !== 'admin') {
      res.status(403).json({ error: 'Bu işlem yalnızca Yönetici yetkisi gerektirir.' });
      return;
    }
    next();
  }

  app.post('/api/admin/drivers/:id/approve', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const driver = store.drivers.find((d) => d.id === req.params.id);
    if (!driver) {
      res.status(404).json({ error: 'Şoför bulunamadı.' });
      return;
    }
    driver.approvalStatus = 'approved';
    driver.rejectionReason = undefined;
    driver.subscriptionStatus = 'trial';
    driver.trialDaysLeft = 60;
    driver.isOnline = true;
    driver.lastGpsUpdateAt = formatTurkishNow();
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  app.post('/api/admin/drivers/:id/reject', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const driver = store.drivers.find((d) => d.id === req.params.id);
    if (!driver) {
      res.status(404).json({ error: 'Şoför bulunamadı.' });
      return;
    }
    driver.approvalStatus = 'rejected';
    driver.rejectionReason = clampString(
      req.body?.reason,
      240,
      'Evraklar eksik veya okunaksız.'
    );
    driver.isOnline = false;
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  app.patch(
    '/api/admin/drivers/:id/subscription',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const driver = store.drivers.find((d) => d.id === req.params.id);
      if (!driver) {
        res.status(404).json({ error: 'Şoför bulunamadı.' });
        return;
      }
      const validSub: SubscriptionStatus[] = ['trial', 'active', 'expired'];
      const status: SubscriptionStatus = validSub.includes(req.body?.status)
        ? req.body.status
        : 'trial';
      const trialDaysLeft = Math.round(safeNumber(req.body?.trialDaysLeft, 0, 365, 60));
      driver.subscriptionStatus = status;
      driver.trialDaysLeft = trialDaysLeft;
      if (status === 'expired') {
        driver.isOnline = false;
      } else if (
        driver.approvalStatus === 'approved' &&
        !driver.fakeGpsDetected &&
        (driver.accountStatus === 'active' || driver.accountStatus === 'last_chance')
      ) {
        driver.isOnline = true;
      }
      persistAndBroadcast();
      res.json({ state: buildRoleScopedState(req.authSession!) });
    }
  );

  app.post('/api/admin/fleets/:id/approve', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const fleet = store.fleetCompanies.find((f) => f.id === req.params.id);
    if (!fleet) {
      res.status(404).json({ error: 'Filo şirketi bulunamadı.' });
      return;
    }
    fleet.approvalStatus = 'approved';
    fleet.rejectionReason = undefined;
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  app.post('/api/admin/fleets/:id/reject', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const fleet = store.fleetCompanies.find((f) => f.id === req.params.id);
    if (!fleet) {
      res.status(404).json({ error: 'Filo şirketi bulunamadı.' });
      return;
    }
    fleet.approvalStatus = 'rejected';
    fleet.rejectionReason = clampString(
      req.body?.reason,
      240,
      'Kurumsal filo evrakları eksik veya okunaksız.'
    );
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  app.post('/api/admin/sos/:id/resolve', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const alert = store.sosAlerts.find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: 'SOS kaydı bulunamadı.' });
      return;
    }
    alert.status = 'resolved';
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(req.authSession!) });
  });

  // -------------------------------------------------------------------------
  // Driver Profile Photo, Optional Pre-Accounting Expenses & Fleet Linking
  // -------------------------------------------------------------------------
  app.patch('/api/driver/profile-photo', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'driver') {
      res.status(403).json({ error: 'Sadece şoförler profil fotoğrafını güncelleyebilir.' });
      return;
    }
    const driver = store.drivers.find((d) => d.id === session.driverId);
    if (!driver) {
      res.status(404).json({ error: 'Şoför profili bulunamadı.' });
      return;
    }
    const raw = req.body?.profilePhotoUrl;
    if (typeof raw !== 'string' || !raw.startsWith('data:image/') || raw.length > 1_200_000) {
      res.status(400).json({ error: 'Lütfen 1 MB altında geçerli bir profil fotoğrafı yükleyin.' });
      return;
    }
    driver.profilePhotoUrl = raw;
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(session) });
  });

  app.post('/api/driver/expenses', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'driver') {
      res.status(403).json({ error: 'Gider kaydı yalnızca şoför panelinden eklenebilir.' });
      return;
    }
    const validCats: ExpenseCategory[] = [
      'yakit',
      'bakim',
      'kopru_otoyol',
      'sigorta_vergi',
      'yemek_harcirah',
      'diger',
    ];
    const category: ExpenseCategory = validCats.includes(req.body?.category)
      ? req.body.category
      : 'yakit';
    const amountTL = Math.round(safeNumber(req.body?.amountTL, 0, 500000, 0));
    if (amountTL <= 0) {
      res.status(400).json({ error: 'Lütfen 0 TL üzeri geçerli bir gider tutarı girin.' });
      return;
    }
    const description = clampString(req.body?.description, 180, 'Araç / İş Gideri');
    const dateKey =
      typeof req.body?.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dateKey)
        ? req.body.dateKey
        : formatIstanbulDateKey();
    const receiptPhotoDataUrl = sanitizeImageDataUrl(req.body?.receiptPhotoDataUrl, 1_500_000);

    const expense: DriverExpenseRecord = {
      id: `exp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      driverId: session.driverId,
      category,
      amountTL,
      description,
      dateKey,
      receiptPhotoDataUrl,
      createdAt: formatTurkishNow(),
    };
    store.expenses.unshift(expense);
    persistAndBroadcast();
    res.status(201).json({ expense, state: buildRoleScopedState(session) });
  });

  // Live Vehicle Kapak / Occupancy Management (Driver self-update)
  app.patch('/api/driver/capacity', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'driver') {
      res.status(403).json({ error: 'Araç doluluk bilgisini yalnızca şoför güncelleyebilir.' });
      return;
    }
    const driver = store.drivers.find((d) => d.id === session.driverId);
    if (!driver) {
      res.status(404).json({ error: 'Şoför profili bulunamadı.' });
      return;
    }
    const current = ensureCapacityState(driver);
    const incoming = req.body?.occupiedSlots;
    const nextSlots =
      Array.isArray(incoming) && incoming.length >= 1 && incoming.length <= 10
        ? incoming.map((v: unknown) => Boolean(v))
        : current.occupiedSlots;
    const routeNote =
      typeof req.body?.routeNote === 'string'
        ? clampString(req.body.routeNote, 140)
        : current.routeNote;

    driver.capacityState = {
      totalKapak: nextSlots.length,
      occupiedSlots: nextSlots,
      routeNote: routeNote || undefined,
      updatedAt: formatTurkishNow(),
    };
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(session) });
  });

  // Fleet Manager updates Kapak / Occupancy of one of its own linked drivers
  app.patch('/api/fleet/drivers/:driverId/capacity', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'fleet' && session.role !== 'admin') {
      res.status(403).json({ error: 'Yetkisiz işlem.' });
      return;
    }
    const driver = store.drivers.find((d) => d.id === req.params.driverId);
    if (!driver) {
      res.status(404).json({ error: 'Şoför bulunamadı.' });
      return;
    }
    if (session.role === 'fleet' && driver.fleetCompanyId !== session.fleetId) {
      res.status(403).json({ error: 'Bu şoför sizin filonuza bağlı değil.' });
      return;
    }
    const current = ensureCapacityState(driver);
    const incoming = req.body?.occupiedSlots;
    const nextSlots =
      Array.isArray(incoming) && incoming.length >= 1 && incoming.length <= 10
        ? incoming.map((v: unknown) => Boolean(v))
        : current.occupiedSlots;
    const routeNote =
      typeof req.body?.routeNote === 'string'
        ? clampString(req.body.routeNote, 140)
        : current.routeNote;

    driver.capacityState = {
      totalKapak: nextSlots.length,
      occupiedSlots: nextSlots,
      routeNote: routeNote || undefined,
      updatedAt: formatTurkishNow(),
    };
    persistAndBroadcast();
    res.json({ state: buildRoleScopedState(session) });
  });

  // Fleet Company External Job Dispatch: Assign an external customer job directly to one of its linked drivers!
  app.post('/api/fleet/dispatch', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'fleet') {
      res.status(403).json({ error: 'Dışarıdan iş atama yalnızca filo şirketi hesabından yapılabilir.' });
      return;
    }
    const fleet = store.fleetCompanies.find((f) => f.id === session.fleetId);
    if (!fleet) {
      res.status(404).json({ error: 'Filo şirketi hesabı bulunamadı.' });
      return;
    }
    if (fleet.approvalStatus !== 'approved') {
      res.status(403).json({
        error:
          'Filo onay kilidi: Kurumsal evraklarınız yönetici tarafından onaylanmadan dışarıdan iş atayamazsınız.',
      });
      return;
    }
    const body = req.body ?? {};
    const driver = store.drivers.find((d) => d.id === body.driverId);
    if (!driver || driver.fleetCompanyId !== fleet.id) {
      res.status(403).json({ error: 'Yalnızca kendi filonuza bağlı şoförlere dışarıdan iş atayabilirsiniz.' });
      return;
    }
    const driverBusy = store.bookings.some(
      (b) =>
        b.driverId === driver.id &&
        b.status !== 'completed' &&
        b.status !== 'cancelled' &&
        b.status !== 'awaiting_rating'
    );
    if (driverBusy) {
      res.status(409).json({
        error: 'Seçilen filo şoförünün şu an devam eden aktif bir seferi bulunuyor.',
      });
      return;
    }

    const customerName = clampString(body.customerName, 100);
    const customerPhone = clampString(body.customerPhone, 24);
    if (!customerName || normalizeTurkishPhoneDigits(customerPhone).length < 10) {
      res.status(400).json({ error: 'Lütfen dış müşteri/alıcı adını ve geçerli telefon numarasını girin.' });
      return;
    }
    const agreedPriceTL = Math.round(safeNumber(body.agreedPriceTL, 0, 500000, 0));
    if (agreedPriceTL < 20) {
      res.status(400).json({ error: 'Lütfen en az 20 TL geçerli bir taşıma ücreti girin.' });
      return;
    }

    const origin = {
      lat: safeNumber(body.origin?.lat, -90, 90, 40.9906),
      lng: safeNumber(body.origin?.lng, -180, 180, 29.0292),
      label: clampString(body.origin?.label, 160, 'Alış Noktası'),
    };
    const destination = {
      lat: safeNumber(body.destination?.lat, -90, 90, 41.0422),
      lng: safeNumber(body.destination?.lng, -180, 180, 29.0083),
      label: clampString(body.destination?.label, 160, 'Varış Noktası'),
    };
    const distanceKm = safeNumber(body.distanceKm, 0.2, 5000, 15);
    const durationMin = Math.round(safeNumber(body.durationMin, 1, 10000, 30));
    const routePath =
      Array.isArray(body.routePath) && body.routePath.length >= 2
        ? body.routePath.slice(0, 300).map((pt: { lat?: unknown; lng?: unknown }) => ({
            lat: safeNumber(pt?.lat, -90, 90, origin.lat),
            lng: safeNumber(pt?.lng, -180, 180, origin.lng),
          }))
        : estimateRoadFallback(origin, destination).path;

    const cargoPhotoDataUrl = sanitizeImageDataUrl(body.cargoPhotoDataUrl, 2_000_000);
    const driverClass = inferVehicleClass(driver.category, driver.vehicleClass);
    const serviceType: ServiceType = driver.serviceTypes[0] ?? 'nakliye';
    const cargoDescription = clampString(body.cargoDescription, 280, 'Filo dış sevkiyat görevi');
    const cargoWeightLabel = clampString(body.cargoWeightLabel, 60) || undefined;
    const whatsappLocationUrl = clampString(body.whatsappLocationUrl, 300) || undefined;
    const hidePriceFromDriver = Boolean(body.hidePriceFromDriver);
    const driverInstructionNote = clampString(body.driverInstructionNote, 260) || undefined;
    const requireWaybill = shouldAutoRequireWaybill({
      serviceType,
      vehicleClass: driverClass,
      explicit: Boolean(body.requireWaybill),
    });
    const requestedKapakCount =
      body.requestedKapakCount !== undefined
        ? Math.round(safeNumber(body.requestedKapakCount, 1, 10, 1))
        : undefined;

    for (const prev of store.bookings) {
      if (
        prev.driverId === driver.id &&
        (prev.status === 'completed' || prev.status === 'awaiting_rating' || prev.status === 'cancelled')
      ) {
        prev.dismissedByDriver = true;
      }
    }

    const pinCode = generatePinCode();
    const newBooking: ActiveBookingRecord = {
      id: `bk-fleet-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      serviceType,
      vehicleClass: driverClass,
      nakliyeSpecialty:
        body.nakliyeSpecialty === 'evden_eve' || body.nakliyeSpecialty === 'ticari_yuk'
          ? body.nakliyeSpecialty
          : resolveDriverNakliyeSpecialty(driver),
      requestedKapakCount,
      sourceType: 'fleet_dispatch',
      customerId: `ext-${fleet.id}`,
      customerName: `${customerName} (Filo: ${fleet.companyName})`,
      customerPhone,
      driverId: driver.id,
      driverName: driver.fullName,
      driverPhone: driver.phone,
      driverPlate: driver.vehicle.plate,
      driverVehicleLabel: `${driver.vehicle.brand} ${driver.vehicle.model}`,
      driverRating: driver.rating,
      driverPhotoUrl: driver.vehicle.photoUrl,
      driverAvatarUrl: driver.profilePhotoUrl,
      origin,
      destination,
      distanceKm,
      durationMin,
      pricePerKm: Number((agreedPriceTL / Math.max(1, distanceKm)).toFixed(2)),
      baseFee: 0,
      loadingFeeApplied: 0,
      totalPrice: agreedPriceTL,
      paymentMethods: driver.paymentMethods,
      driverIban: driver.iban,
      requestDetailsSummary: `Filo Dış İş Emri (${fleet.companyName}) · ${cargoDescription}${
        cargoWeightLabel ? ` · ${cargoWeightLabel}` : ''
      }${requestedKapakCount ? ` · ${requestedKapakCount} Kapak` : ''}`,
      cargoPhotoDataUrl,
      pickupPhotos: [],
      deliveryPhotos: [],
      waybillPhotos: [],
      requireWaybill,
      hidePriceFromDriver,
      driverInstructionNote,
      cargoWeightLabel,
      whatsappLocationUrl,
      requiresPin: true,
      pinCode,
      pinVerified: false,
      status: 'driver_en_route',
      progressPercent: 4,
      remainingKm: distanceKm,
      remainingMin: durationMin,
      routePath,
      messages: [
        {
          id: `msg-sys-${Date.now()}`,
          senderRole: 'system',
          senderName: fleet.companyName,
          text: `Filo yönetiminden yeni dış görev atandı: ${origin.label} → ${destination.label}. Yükü alırken en az 2, teslim ederken en az 2 fotoğraf çekiniz.`,
          timestamp: formatTurkishNow(),
        },
      ],
      customerRatedDriver: false,
      driverRatedCustomer: false,
      createdAt: formatTurkishNow(),
    };

    store.bookings.unshift(newBooking);
    persistAndBroadcast();
    res.status(201).json({ booking: newBooking, state: buildRoleScopedState(session) });
  });

  app.delete('/api/driver/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    const exp = store.expenses.find((e) => e.id === req.params.id);
    if (!exp) {
      res.status(404).json({ error: 'Gider kaydı bulunamadı.' });
      return;
    }
    if (session.role !== 'admin' && (session.role !== 'driver' || exp.driverId !== session.driverId)) {
      res.status(403).json({ error: 'Bu gider kaydını silme yetkiniz yok.' });
      return;
    }
    store.expenses = store.expenses.filter((e) => e.id !== exp.id);
    persistAndBroadcast();
    res.json({ ok: true, state: buildRoleScopedState(session) });
  });

  // Public lightweight fleet invite preview (no phone/tax/drivers leaked)
  app.get('/api/fleet/invite-preview/:code', (req, res) => {
    const code = clampString(req.params.code, 20).toUpperCase();
    const fleet = store.fleetCompanies.find((f) => f.inviteCode.toUpperCase() === code);
    if (!fleet) {
      res.status(404).json({ error: 'Bu davet koduna ait filo bulunamadı.' });
      return;
    }
    res.json({
      companyName: fleet.companyName,
      fleetSector: fleet.fleetSector,
      compensation: fleet.compensation,
      inviteCode: fleet.inviteCode,
    });
  });

  // Fleet Manager updates Fleet Sector and Default Compensation / Vehicle Rental Terms
  app.patch('/api/fleet/settings', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'fleet') {
      res.status(403).json({ error: 'Yalnızca filo şirketi kendi ayarlarını güncelleyebilir.' });
      return;
    }
    const fleet = store.fleetCompanies.find((f) => f.id === session.fleetId);
    if (!fleet) {
      res.status(404).json({ error: 'Filo şirketi hesabı bulunamadı.' });
      return;
    }
    const nextSector = sanitizeFleetSector(req.body?.fleetSector ?? fleet.fleetSector);
    const nextComp = sanitizeFleetCompensation(req.body?.compensation);
    const applyToAll = Boolean(req.body?.applyToAllDrivers);

    fleet.fleetSector = nextSector;
    fleet.compensation = nextComp;

    for (const d of store.drivers) {
      if (d.fleetCompanyId === fleet.id) {
        d.fleetCompanySector = nextSector;
        if (applyToAll || !d.hasCustomFleetTerms) {
          d.fleetCompensation = nextComp;
          if (applyToAll) d.hasCustomFleetTerms = false;
        }
      }
    }

    persistAndBroadcast();
    res.json({
      fleetCompany: stripFleetSecret(fleet),
      state: buildRoleScopedState(session),
    });
  });

  // Fleet Manager sets custom percentage share or vehicle rental terms for a specific linked driver
  app.patch('/api/fleet/drivers/:driverId/terms', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'fleet' && session.role !== 'admin') {
      res.status(403).json({ error: 'Yetkisiz işlem.' });
      return;
    }
    const driver = store.drivers.find((d) => d.id === req.params.driverId);
    if (!driver) {
      res.status(404).json({ error: 'Şoför bulunamadı.' });
      return;
    }
    if (session.role === 'fleet' && driver.fleetCompanyId !== session.fleetId) {
      res.status(403).json({ error: 'Bu şoför sizin filonuza bağlı değil.' });
      return;
    }
    const fleet = store.fleetCompanies.find((f) => f.id === driver.fleetCompanyId);
    if (req.body?.compensation === null) {
      driver.fleetCompensation = fleet?.compensation;
      driver.hasCustomFleetTerms = false;
    } else {
      driver.fleetCompensation = sanitizeFleetCompensation(req.body?.compensation);
      driver.hasCustomFleetTerms = true;
    }
    persistAndBroadcast();
    res.json({ ok: true, state: buildRoleScopedState(session) });
  });

  // Fleet Manager uploads or re-uploads corporate verification documents (re-enters pending review if rejected)
  app.patch('/api/fleet/documents', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'fleet') {
      res.status(403).json({ error: 'Yalnızca filo şirketi kendi evraklarını güncelleyebilir.' });
      return;
    }
    const fleet = store.fleetCompanies.find((f) => f.id === session.fleetId);
    if (!fleet) {
      res.status(404).json({ error: 'Filo şirketi hesabı bulunamadı.' });
      return;
    }
    const rawDocs = req.body?.documents && typeof req.body.documents === 'object' ? req.body.documents : {};
    const taxPlateName = clampString(rawDocs.taxPlateName, 140);
    const tradeRegistryName = clampString(rawDocs.tradeRegistryName, 140);
    const authSignatureName = clampString(rawDocs.authSignatureName, 140);
    const transportCertName = clampString(rawDocs.transportCertName, 140);
    if (!taxPlateName || !tradeRegistryName || !authSignatureName || !transportCertName) {
      res.status(400).json({
        error: 'Lütfen 4 zorunlu filo belgesinin (Vergi Levhası, Ticaret Sicil, İmza Sirküleri, Yetki Belgesi) tamamını yükleyin.',
      });
      return;
    }
    fleet.documents = {
      taxPlateName,
      tradeRegistryName,
      authSignatureName,
      transportCertName,
      taxPlateDataUrl: sanitizeDocumentDataUrl(rawDocs.taxPlateDataUrl) ?? fleet.documents?.taxPlateDataUrl,
      tradeRegistryDataUrl: sanitizeDocumentDataUrl(rawDocs.tradeRegistryDataUrl) ?? fleet.documents?.tradeRegistryDataUrl,
      authSignatureDataUrl: sanitizeDocumentDataUrl(rawDocs.authSignatureDataUrl) ?? fleet.documents?.authSignatureDataUrl,
      transportCertDataUrl: sanitizeDocumentDataUrl(rawDocs.transportCertDataUrl) ?? fleet.documents?.transportCertDataUrl,
    };
    if (fleet.approvalStatus === 'rejected') {
      fleet.approvalStatus = 'pending';
      fleet.rejectionReason = undefined;
    }
    persistAndBroadcast();
    res.json({
      fleetCompany: stripFleetSecret(fleet),
      state: buildRoleScopedState(session),
    });
  });

  app.post('/api/driver/join-fleet', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'driver') {
      res.status(403).json({ error: 'Yalnızca şoförler filo şirketine bağlanabilir.' });
      return;
    }
    const driver = store.drivers.find((d) => d.id === session.driverId);
    if (!driver) {
      res.status(404).json({ error: 'Şoför profili bulunamadı.' });
      return;
    }
    const code = clampString(req.body?.inviteCode, 20).toUpperCase();
    if (!code) {
      driver.fleetCompanyId = undefined;
      driver.fleetCompanyName = undefined;
      driver.fleetCompanySector = undefined;
      driver.fleetCompensation = undefined;
      driver.hasCustomFleetTerms = false;
      persistAndBroadcast();
      res.json({ ok: true, state: buildRoleScopedState(session) });
      return;
    }
    const fleet = store.fleetCompanies.find((f) => f.inviteCode.toUpperCase() === code);
    if (!fleet) {
      res.status(404).json({ error: 'Bu davet koduna ait bir filo şirketi bulunamadı.' });
      return;
    }
    if (fleet.approvalStatus !== 'approved') {
      res.status(403).json({
        error: 'Bu filo şirketi henüz yönetici onayını tamamlamadığı için şoför katılımına kapalıdır.',
      });
      return;
    }
    if (!driverMatchesFleetSector(driver, fleet.fleetSector)) {
      res.status(400).json({
        error: `Bu davet kodu "${FLEET_SECTOR_LABELS_TR[fleet.fleetSector]}" içindir. Kendi şoför branşınızla yalnızca uyumlu veya Karma filolara katılabilirsiniz.`,
      });
      return;
    }
    driver.fleetCompanyId = fleet.id;
    driver.fleetCompanyName = fleet.companyName;
    driver.fleetCompanySector = fleet.fleetSector;
    driver.fleetCompensation = fleet.compensation;
    driver.hasCustomFleetTerms = false;
    persistAndBroadcast();
    res.json({ ok: true, fleetName: fleet.companyName, state: buildRoleScopedState(session) });
  });

  app.delete('/api/fleet/drivers/:driverId', requireAuth, (req: AuthedRequest, res) => {
    const session = req.authSession!;
    if (session.role !== 'fleet' && session.role !== 'admin') {
      res.status(403).json({ error: 'Yetkisiz işlem.' });
      return;
    }
    const driver = store.drivers.find((d) => d.id === req.params.driverId);
    if (!driver) {
      res.status(404).json({ error: 'Şoför bulunamadı.' });
      return;
    }
    if (session.role === 'fleet' && driver.fleetCompanyId !== session.fleetId) {
      res.status(403).json({ error: 'Bu şoför sizin filonuza bağlı değil.' });
      return;
    }
    driver.fleetCompanyId = undefined;
    driver.fleetCompanyName = undefined;
    driver.fleetCompanySector = undefined;
    driver.fleetCompensation = undefined;
    driver.hasCustomFleetTerms = false;
    persistAndBroadcast();
    res.json({ ok: true, state: buildRoleScopedState(session) });
  });

  // Server-Side 4-Language (TR, EN, AR, DE) Listing & Chat Translator (Gemini + Instant Logistics Fallback)
  const TRANSLATION_PHRASEBOOK: Array<Record<'tr' | 'en' | 'ar' | 'de', string>> = [
    { tr: 'Yola çıktım', en: 'On my way', ar: 'أنا في الطريق', de: 'Ich bin unterwegs' },
    { tr: 'Kapıdayım', en: "I'm at the door", ar: 'أنا عند الباب', de: 'Ich bin an der Tür' },
    { tr: 'Yükü teslim aldım', en: 'Cargo picked up', ar: 'تم استلام الشحنة', de: 'Fracht abgeholt' },
    { tr: 'Teslim ettim', en: 'Delivered', ar: 'تم التسليم', de: 'Zugestellt' },
    { tr: '5 dk içinde oradayım', en: 'Arriving in 5 mins', ar: 'سأصل خلال 5 دقائق', de: 'In 5 Minuten da' },
    { tr: 'Merhaba', en: 'Hello', ar: 'مرحباً', de: 'Hallo' },
    { tr: 'Teşekkürler', en: 'Thank you', ar: 'شكراً لك', de: 'Danke' },
    { tr: 'Acil paket', en: 'Urgent parcel', ar: 'طرد عاجل', de: 'Eilpaket' },
    { tr: 'Kırılabilir', en: 'Fragile', ar: 'قابل للكسر', de: 'Zerbrechlich' },
    { tr: 'Evden eve', en: 'Home moving', ar: 'نقل أثاث منزلي', de: 'Umzug' },
    { tr: 'Şehir içi', en: 'Intra-city', ar: 'داخل المدينة', de: 'Innerstädtisch' },
    { tr: 'Şehirler arası', en: 'Intercity', ar: 'بين المدن', de: 'Fernverkehr' },
    { tr: 'Yükleme destekli', en: 'With loading help', ar: 'مع مساعدة التحميل', de: 'Mit Ladehilfe' },
    { tr: 'Yükleme desteksiz', en: 'No loading help', ar: 'بدون مساعدة تحميل', de: 'Ohne Ladehilfe' },
    { tr: 'Kapak', en: 'Trailer slot', ar: 'بوابة مقطورة', de: 'Ladeplatz' },
    { tr: 'İrsaliye', en: 'Waybill', ar: 'بوليصة شحن', de: 'Frachtbrief' },
    { tr: 'Havaalanı transferi', en: 'Airport transfer', ar: 'توصيل المطار', de: 'Flughafentransfer' },
    { tr: 'koli', en: 'boxes', ar: 'صناديق', de: 'Kartons' },
    { tr: 'palet', en: 'pallets', ar: 'منصات شحن', de: 'Paletten' },
    { tr: 'ev eşyası', en: 'household furniture', ar: 'أثاث منزلي', de: 'Hausrat' },
  ];

  const translationCache = new Map<string, string>();
  const MAX_TRANSLATION_CACHE = 4000;

  function cacheTranslation(key: string, value: string): void {
    if (translationCache.size >= MAX_TRANSLATION_CACHE) {
      const oldestKey = translationCache.keys().next().value;
      if (oldestKey) translationCache.delete(oldestKey);
    }
    translationCache.set(key, value);
  }

  async function translateSingleText(
    text: string,
    targetLang: 'tr' | 'en' | 'ar' | 'de'
  ): Promise<{ translatedText: string; source: string }> {
    const clean = text.trim();
    if (!clean) return { translatedText: text, source: 'empty' };

    const cacheKey = `${targetLang}::${clean}`;
    const cached = translationCache.get(cacheKey);
    if (cached) return { translatedText: cached, source: 'cache' };

    // 1. Exact phrasebook hit (instant, zero latency)
    const lowerText = clean.toLowerCase();
    for (const entry of TRANSLATION_PHRASEBOOK) {
      if (Object.values(entry).some((v) => v.toLowerCase() === lowerText)) {
        cacheTranslation(cacheKey, entry[targetLang]);
        return { translatedText: entry[targetLang], source: 'phrasebook' };
      }
    }

    // 2. Real Neural Translation via pinned Google Translate endpoint (fast, accurate across TR/EN/AR/DE)
    try {
      const url = new URL('https://translate.googleapis.com/translate_a/single');
      url.searchParams.set('client', 'gtx');
      url.searchParams.set('sl', 'auto');
      url.searchParams.set('tl', targetLang);
      url.searchParams.set('dt', 't');
      url.searchParams.set('q', clean);
      const resp = await fetch(url.toString(), {
        method: 'GET',
        headers: { 'User-Agent': 'YolBir-Translator/1.0' },
        signal: AbortSignal.timeout(4500),
      });
      if (resp.ok) {
        const data = (await resp.json()) as unknown;
        if (Array.isArray(data) && Array.isArray(data[0])) {
          const joined = (data[0] as unknown[])
            .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
            .join('')
            .trim();
          if (joined) {
            cacheTranslation(cacheKey, joined);
            return { translatedText: joined, source: 'neural' };
          }
        }
      }
    } catch {
      // Fall through cleanly to Gemini / glossary fallback
    }

    // 3. Gemini fallback when server API key is configured
    const langNames: Record<'tr' | 'en' | 'ar' | 'de', string> = {
      tr: 'Turkish',
      en: 'English',
      ar: 'Arabic',
      de: 'German',
    };
    const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
    if (apiKey && apiKey.trim().length > 10) {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: `Translate the following logistics/transport text into natural ${langNames[targetLang]}. Return ONLY the translated text without quotes or explanations:\n\n${clean}`,
        });
        const out = (response.text || '').trim();
        if (out) {
          cacheTranslation(cacheKey, out);
          return { translatedText: out, source: 'gemini' };
        }
      } catch {
        // Fall through cleanly to offline glossary fallback
      }
    }

    // 4. Deterministic logistics fallback
    let replaced = clean;
    for (const entry of TRANSLATION_PHRASEBOOK) {
      for (const srcLang of ['tr', 'en', 'ar', 'de'] as const) {
        if (srcLang === targetLang) continue;
        const term = entry[srcLang];
        if (term.length >= 4) {
          const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          replaced = replaced.replace(new RegExp(escaped, 'gi'), entry[targetLang]);
        }
      }
    }
    return { translatedText: replaced, source: 'glossary' };
  }

  app.post('/api/translate', async (req, res) => {
    const text = clampString(req.body?.text, 800);
    const rawTarget = String(req.body?.targetLang || 'tr').toLowerCase();
    const targetLang: 'tr' | 'en' | 'ar' | 'de' =
      rawTarget === 'en' || rawTarget === 'ar' || rawTarget === 'de' ? rawTarget : 'tr';

    if (!text) {
      res.status(400).json({ error: 'Çevrilecek metin boş olamaz.' });
      return;
    }

    const result = await translateSingleText(text, targetLang);
    res.json({ translatedText: result.translatedText, targetLang, source: result.source });
  });

  // High-speed batched UI translation endpoint (up to 60 short UI strings in 1 request, cached on server)
  app.post('/api/translate-batch', async (req, res) => {
    const rawTarget = String(req.body?.targetLang || 'tr').toLowerCase();
    const targetLang: 'tr' | 'en' | 'ar' | 'de' =
      rawTarget === 'en' || rawTarget === 'ar' || rawTarget === 'de' ? rawTarget : 'tr';
    const rawTexts = Array.isArray(req.body?.texts) ? req.body.texts : [];

    const uniqueTexts: string[] = [];
    const seen = new Set<string>();
    for (const item of rawTexts) {
      if (typeof item !== 'string') continue;
      const clean = clampString(item, 420);
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      uniqueTexts.push(clean);
      if (uniqueTexts.length >= 60) break;
    }

    if (uniqueTexts.length === 0) {
      res.json({ translations: {}, targetLang });
      return;
    }

    const translations: Record<string, string> = {};
    const uncached: string[] = [];

    for (const txt of uniqueTexts) {
      const hit = translationCache.get(`${targetLang}::${txt}`);
      if (hit) {
        translations[txt] = hit;
      } else {
        uncached.push(txt);
      }
    }

    // Batch translate uncached strings via newline-delimited chunks (15 per request -> ultra fast)
    const CHUNK_SIZE = 15;
    const DELIM = '\n§§§\n';
    for (let i = 0; i < uncached.length; i += CHUNK_SIZE) {
      const chunk = uncached.slice(i, i + CHUNK_SIZE);
      const joinedInput = chunk.join(DELIM);
      let chunkDone = false;
      try {
        const url = new URL('https://translate.googleapis.com/translate_a/single');
        url.searchParams.set('client', 'gtx');
        url.searchParams.set('sl', 'tr');
        url.searchParams.set('tl', targetLang);
        url.searchParams.set('dt', 't');
        url.searchParams.set('q', joinedInput);
        const resp = await fetch(url.toString(), {
          method: 'GET',
          headers: { 'User-Agent': 'YolBir-Translator/1.0' },
          signal: AbortSignal.timeout(4500),
        });
        if (resp.ok) {
          const data = (await resp.json()) as unknown;
          if (Array.isArray(data) && Array.isArray(data[0])) {
            const fullOut = (data[0] as unknown[])
              .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
              .join('');
            const parts = fullOut.split(/\s*§§§\s*/);
            if (parts.length === chunk.length) {
              for (let j = 0; j < chunk.length; j++) {
                const outStr = (parts[j] || '').trim() || chunk[j];
                translations[chunk[j]] = outStr;
                cacheTranslation(`${targetLang}::${chunk[j]}`, outStr);
              }
              chunkDone = true;
            }
          }
        }
      } catch {
        // Fall back to parallel individual translation below
      }

      if (!chunkDone) {
        const results = await Promise.all(
          chunk.map(async (txt) => {
            const r = await translateSingleText(txt, targetLang);
            return [txt, r.translatedText] as const;
          })
        );
        for (const [src, dst] of results) {
          translations[src] = dst;
        }
      }
    }

    res.json({ translations, targetLang });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Unknown API routes always return clean JSON instead of SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'İstenen sunucu uç noktası bulunamadı.' });
  });

  // Global Express Error Handler (tolerates malformed JSON, oversized payloads, and unexpected exceptions safely)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const errObj = err as { type?: string; status?: number; statusCode?: number; message?: string };
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({
        error: 'Gönderilen dosya veya fotoğraf boyutu çok büyük. Lütfen daha küçük bir görsel seçin.',
      });
      return;
    }
    if (err instanceof SyntaxError && errObj?.status === 400) {
      res.status(400).json({ error: 'Geçersiz istek formatı (JSON).' });
      return;
    }
    console.error('Express route error:', errObj?.message ?? err);
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Sunucu tarafında geçici bir hata oluştu. Lütfen tekrar deneyin.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Vite Middleware (Dev) or Static Dist (Production)
  // -------------------------------------------------------------------------
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });

    // Vite 8 still injects /@vite/client and attempts a WebSocket connection even with hmr: false.
    // Serve a clean no-WebSocket shim that preserves CSS updateStyle/removeStyle and hot-context stubs.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`YolBir live multi-user server running on http://0.0.0.0:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection (tolerated):', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception (tolerated):', err);
});

void startServer();
