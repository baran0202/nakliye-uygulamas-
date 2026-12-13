import { LatLngPoint } from '../types';

/**
 * Resmi 11 haneli T.C. Kimlik Numarası algoritma doğrulaması.
 */
export function validateTurkishIdNumber(tc: string): { valid: boolean; reason?: string } {
  const cleaned = tc.replace(/\D/g, '');
  if (cleaned.length !== 11) {
    return { valid: false, reason: 'T.C. Kimlik No 11 haneli olmalıdır.' };
  }
  if (cleaned[0] === '0') {
    return { valid: false, reason: 'T.C. Kimlik No 0 ile başlayamaz.' };
  }
  const digits = cleaned.split('').map(Number);
  const oddSum = digits[0] + digits[2] + digits[4] + digits[6] + digits[8];
  const evenSum = digits[1] + digits[3] + digits[5] + digits[7];
  const check10 = ((oddSum * 7 - evenSum) % 10 + 10) % 10;
  if (check10 !== digits[9]) {
    return { valid: false, reason: 'T.C. Kimlik No doğrulama hanesi (10. hane) geçersiz.' };
  }
  const sumFirst10 = digits.slice(0, 10).reduce((acc, v) => acc + v, 0);
  if (sumFirst10 % 10 !== digits[10]) {
    return { valid: false, reason: 'T.C. Kimlik No son hanesi geçersiz.' };
  }
  return { valid: true };
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Karayolu tahmini (Google Routes API yanıt vermezse veya kota dolarsa fallback).
 */
export function estimateRoadFallback(
  origin: LatLngPoint,
  destination: LatLngPoint
): { distanceKm: number; durationMin: number; path: google.maps.LatLngLiteral[] } {
  const straightKm = haversineKm(origin, destination);
  // Şehir içi / şehirler arası ortalama karayolu katsayısı
  const roadFactor = straightKm > 80 ? 1.24 : 1.28;
  const distanceKm = Math.max(1.2, Number((straightKm * roadFactor).toFixed(1)));
  const avgSpeedKmh = distanceKm > 80 ? 85 : 32;
  const durationMin = Math.max(5, Math.round((distanceKm / avgSpeedKmh) * 60));

  // Yumuşak eğrili ara noktalar üret
  const steps = 24;
  const path: google.maps.LatLngLiteral[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const curve = Math.sin(t * Math.PI) * Math.min(0.015, straightKm * 0.0005);
    path.push({
      lat: origin.lat + (destination.lat - origin.lat) * t + curve,
      lng: origin.lng + (destination.lng - origin.lng) * t - curve * 0.6,
    });
  }
  return { distanceKm, durationMin, path };
}

export function estimateDriverEtaMinutes(
  driverLoc: { lat: number; lng: number },
  pickupLoc: { lat: number; lng: number }
): number {
  const km = haversineKm(driverLoc, pickupLoc) * 1.25;
  return Math.max(2, Math.min(45, Math.round((km / 28) * 60)));
}

export function formatTL(amount: number): string {
  return new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount) + ' TL';
}

export function normalizeTurkishPhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 11) return `90${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('5')) return `90${digits}`;
  return digits;
}

export function buildTelHref(phone: string): string {
  const intl = normalizeTurkishPhoneDigits(phone);
  return intl ? `tel:+${intl}` : `tel:${phone.replace(/\s+/g, '')}`;
}

export function buildWhatsAppHref(phone: string, message?: string): string {
  const intl = normalizeTurkishPhoneDigits(phone);
  const base = `https://wa.me/${intl}`;
  if (!message) return base;
  return `${base}?text=${encodeURIComponent(message)}`;
}

export async function hashSecret(secret: string): Promise<string> {
  const normalized = `yolbir::v1::${secret}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv-${(hash >>> 0).toString(16)}`;
}

export function generatePinCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function collectDeviceFingerprint(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'UnknownUA';
  const lang = typeof navigator !== 'undefined' ? navigator.language : 'tr-TR';
  const screenStr =
    typeof window !== 'undefined' ? `${window.screen.width}x${window.screen.height}` : 'unknown';
  const platform =
    typeof navigator !== 'undefined' ? (navigator.platform || 'Web') : 'Web';
  return `${platform} · ${screenStr} · ${lang} · ${ua.slice(0, 120)}`;
}

export function formatTurkishNow(): string {
  return new Intl.DateTimeFormat('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());
}

export function isNightTariffHour(date = new Date()): boolean {
  const hour = date.getHours();
  return hour >= 22 || hour < 6;
}

export function formatEtaClock(minutesFromNow: number): string {
  const target = new Date(Date.now() + Math.max(0, minutesFromNow) * 60_000);
  return new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(target);
}

export function buildGoogleMapsNavHref(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number }
): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${destination.lat},${destination.lng}&travelmode=driving`;
}

export function interpolatePointOnPath(
  path: google.maps.LatLngLiteral[],
  progressPercent: number
): google.maps.LatLngLiteral | null {
  if (!path || path.length === 0) return null;
  if (path.length === 1) return path[0];
  const clamped = Math.max(0, Math.min(100, progressPercent)) / 100;
  const scaled = clamped * (path.length - 1);
  const idx = Math.floor(scaled);
  const nextIdx = Math.min(path.length - 1, idx + 1);
  const frac = scaled - idx;
  const a = path[idx];
  const b = path[nextIdx];
  return {
    lat: a.lat + (b.lat - a.lat) * frac,
    lng: a.lng + (b.lng - a.lng) * frac,
  };
}

/**
 * Şoför odaklı profesyonel ücret hesaplama motoru (%0 platform komisyonu).
 * Mesafe, açılış, yükleme desteği, aciliyet, gece tarifesi ve minimum ücret korumasını şeffaf hesaplar.
 */
export function calculateProfessionalFare(params: {
  distanceKm: number;
  pricePerKm: number;
  baseFee: number;
  loadingFee: number;
  minFare?: number;
  waitingFeePerMin?: number;
  nightTariffPercent?: number;
  serviceType: 'nakliye' | 'kurye' | 'taksi' | 'paylasimli';
  needsLoadingHelp?: boolean;
  deliveryUrgency?: 'Standart' | 'Ekspres (45 dk)' | 'Acil VIP';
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

/**
 * Clipboard copy helper that tolerates iframe/HTTP permission restrictions without unhandled rejections.
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback to textarea selection below
  }

  try {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Compresses large phone camera photos into lightweight JPEG Data URLs so uploads never hit payload limits or fail silently.
 */
export function compressImageToDataUrl(
  file: File,
  maxDimension = 1024,
  quality = 0.78
): Promise<string | undefined> {
  return new Promise((resolve) => {
    if (!file || !file.type.startsWith('image/')) {
      resolve(undefined);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => resolve(undefined);
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : undefined;
      if (!rawDataUrl) {
        resolve(undefined);
        return;
      }

      // If already small (<250KB), use directly without re-encoding
      if (rawDataUrl.length < 340_000) {
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => {
        // Fallback to raw only if within server size cap
        resolve(rawDataUrl.length < 1_800_000 ? rawDataUrl : undefined);
      };
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            const scale = Math.min(maxDimension / width, maxDimension / height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl.length < 1_800_000 ? rawDataUrl : undefined);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed.length < 1_800_000 ? compressed : undefined);
        } catch {
          resolve(rawDataUrl.length < 1_800_000 ? rawDataUrl : undefined);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
