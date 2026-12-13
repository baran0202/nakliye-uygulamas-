/**
 * Utilities for GPS + Timestamp camera watermarking and WhatsApp/Google Maps location link parsing.
 */

export interface WatermarkCoords {
  lat: number;
  lng: number;
  accuracy?: number;
}

export function formatIstanbulTimestamp(date = new Date()): string {
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

/**
 * Draws a tamper-evident dark verification strip with Date, Time, and GPS coordinates
 * directly onto a Canvas 2D context before exporting JPEG bytes.
 */
export function drawGpsTimestampWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  coords: WatermarkCoords | null,
  label = 'KARGA Canlı Kamera Doğrulaması'
): void {
  const stampTime = formatIstanbulTimestamp();
  const gpsText = coords
    ? `GPS: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}${
        coords.accuracy ? ` (±${Math.round(coords.accuracy)}m)` : ''
      }`
    : 'GPS: Cihaz Konumu Alınıyor';

  const barHeight = Math.max(54, Math.round(height * 0.11));
  ctx.fillStyle = 'rgba(11, 19, 21, 0.80)';
  ctx.fillRect(0, height - barHeight, width, barHeight);

  const fontSizeMain = Math.max(13, Math.round(width * 0.022));
  const fontSizeSub = Math.max(11, Math.round(width * 0.018));

  ctx.fillStyle = '#00E676';
  ctx.font = `700 ${fontSizeSub}px "JetBrains Mono", monospace`;
  ctx.fillText(`● ${label}`, 16, height - barHeight + fontSizeSub + 10);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 ${fontSizeMain}px "JetBrains Mono", monospace`;
  ctx.fillText(
    `${stampTime}  |  ${gpsText}`,
    16,
    height - Math.max(12, Math.round(barHeight * 0.22))
  );
}

/**
 * Stamps a camera-captured image File with GPS + Timestamp onto a compressed JPEG dataUrl.
 */
export async function stampImageFileWithGps(
  file: File,
  coords: WatermarkCoords | null,
  label = 'KARGA Canlı Kamera',
  maxDimension = 1080
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Görsel okunamadı.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Görsel işlenemedi.'));
      img.onload = () => {
        let w = img.naturalWidth || 960;
        let h = img.naturalHeight || 720;
        if (w > maxDimension || h > maxDimension) {
          const scale = maxDimension / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(typeof reader.result === 'string' ? reader.result : '');
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        drawGpsTimestampWatermark(ctx, w, h, coords, label);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Parses WhatsApp / Google Maps / Apple Maps / raw coordinate links into { lat, lng, label }.
 * Examples supported:
 *  - https://maps.google.com/?q=41.0082,28.9784
 *  - https://www.google.com/maps/@40.9906,29.0292,17z
 *  - https://www.google.com/maps/place/.../@41.0422,29.0083,15z
 *  - https://maps.google.com/maps?q=41.015137%2C28.979530&z=17
 *  - 41.0082, 28.9784
 */
export function parseWhatsAppLocationLink(
  rawInput: string
): { lat: number; lng: number; label: string } | null {
  const text = decodeURIComponent(String(rawInput || '').trim());
  if (!text) return null;

  const patterns = [
    /[?&](?:q|ll|query|destination)=([+-]?\d{1,2}\.\d{3,8})\s*,\s*([+-]?\d{1,3}\.\d{3,8})/i,
    /@([+-]?\d{1,2}\.\d{3,8})\s*,\s*([+-]?\d{1,3}\.\d{3,8})/,
    /!3d([+-]?\d{1,2}\.\d{3,8})!4d([+-]?\d{1,3}\.\d{3,8})/,
    /\b([+-]?\d{1,2}\.\d{3,8})\s*,\s*([+-]?\d{1,3}\.\d{3,8})\b/,
  ];

  for (const regex of patterns) {
    const match = text.match(regex);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        return {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          label: `WhatsApp Konumu (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        };
      }
    }
  }
  return null;
}
