import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, MapPin, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  drawGpsTimestampWatermark,
  formatIstanbulTimestamp,
  stampImageFileWithGps,
  WatermarkCoords,
} from '../utils/cameraWatermark';

interface LiveCameraModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  facingMode?: 'environment' | 'user';
  fallbackCoords?: { lat: number; lng: number } | null;
  onCapture: (watermarkedDataUrl: string, meta: { timestamp: string; gps: WatermarkCoords | null }) => Promise<void> | void;
  onClose: () => void;
}

/**
 * Live-camera-only capture modal with real-time GPS & Istanbul timestamp watermarking.
 * Disables gallery browsing and stamps date/time + GPS directly onto the captured JPEG.
 */
export const LiveCameraModal: React.FC<LiveCameraModalProps> = ({
  isOpen,
  title,
  subtitle,
  facingMode = 'environment',
  fallbackCoords = null,
  onCapture,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [gpsCoords, setGpsCoords] = useState<WatermarkCoords | null>(fallbackCoords);
  const [nowClock, setNowClock] = useState<string>(() => formatIstanbulTimestamp());
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Live clock tick
  useEffect(() => {
    if (!isOpen) return;
    const id = window.setInterval(() => setNowClock(formatIstanbulTimestamp()), 1000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  // Acquire live GPS coordinates
  useEffect(() => {
    if (!isOpen) return;
    if (fallbackCoords) setGpsCoords(fallbackCoords);
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGpsCoords({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracy: pos.coords.accuracy,
          });
        },
        () => {
          // Keep fallbackCoords if GPS permission unavailable
        },
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 10000 }
      );
    }
  }, [isOpen, fallbackCoords]);

  // Open live camera stream (no gallery allowed)
  useEffect(() => {
    if (!isOpen || previewDataUrl) return;
    let cancelled = false;
    setCameraReady(false);
    setCameraError(null);

    const startStream = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Cihazınızda canlı kamera akışı desteklenmiyor. Aşağıdaki doğrudan kamera çekim butonunu kullanabilirsiniz.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Canlı kamera izni alınamadı veya cihazda kamera bulunamadı. Aşağıdaki kamera çekim butonuyla devam edebilirsiniz (galeri seçimi kapalıdır).'
          );
        }
      }
    };

    void startStream();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, facingMode, previewDataUrl]);

  if (!isOpen) return null;

  const handleSnapLiveFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const maxDim = 1080;
    let w = video.videoWidth;
    let h = video.videoHeight;
    if (w > maxDim || h > maxDim) {
      const ratio = maxDim / Math.max(w, h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    drawGpsTimestampWatermark(ctx, w, h, gpsCoords, title);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setPreviewDataUrl(dataUrl);
  };

  const handleNativeCameraFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const stamped = await stampImageFileWithGps(file, gpsCoords, title);
      setPreviewDataUrl(stamped);
    } catch {
      setCameraError('Fotoğraf işlenemedi, lütfen tekrar çekin.');
    }
    e.target.value = '';
  };

  const handleConfirmUpload = async () => {
    if (!previewDataUrl) return;
    setSaving(true);
    try {
      await onCapture(previewDataUrl, {
        timestamp: formatIstanbulTimestamp(),
        gps: gpsCoords,
      });
      setPreviewDataUrl(null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-[#0F172A] text-white rounded-3xl shadow-2xl border border-slate-700/80"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-extrabold flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#00E676] shrink-0" strokeWidth={1.75} />
              <span className="truncate">{title}</span>
            </div>
            {subtitle && <div className="text-[11px] text-slate-400 mt-0.5">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 shrink-0"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live GPS + Timestamp Security Bar */}
        <div className="px-5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <span className="inline-flex items-center gap-1.5 text-[#00E676] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            Galeri Kapalı · Yalnızca Canlı Kamera
          </span>
          <span className="text-slate-300 tabular-nums">{nowClock}</span>
        </div>

        {/* Viewfinder or Stamped Preview */}
        <div className="p-4 space-y-3">
          {previewDataUrl ? (
            <div className="space-y-3">
              <img
                src={previewDataUrl}
                alt={title}
                className="w-full max-h-[54vh] object-contain rounded-2xl border border-slate-700 bg-black"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPreviewDataUrl(null)}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" />
                  Yeniden Çek
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleConfirmUpload()}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {saving ? 'Kaydediliyor...' : 'Damgalı Fotoğrafı Kaydet'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {!cameraError ? (
                <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3] border border-slate-700">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-cover"
                  />
                  {/* Live GPS Overlay Preview */}
                  <div className="absolute inset-x-0 bottom-0 bg-slate-950/80 px-3 py-2 text-[10px] font-mono text-slate-200 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 text-[#00E676] shrink-0" />
                      {gpsCoords
                        ? `${gpsCoords.lat.toFixed(5)}, ${gpsCoords.lng.toFixed(5)}`
                        : 'GPS Konumu Doğrulanıyor...'}
                    </span>
                    <span className="tabular-nums shrink-0">{nowClock}</span>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200 leading-relaxed">
                  {cameraError}
                </div>
              )}

              <div className="flex flex-col gap-2">
                {cameraReady && !cameraError && (
                  <button
                    type="button"
                    onClick={handleSnapLiveFrame}
                    className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg"
                  >
                    <Camera className="w-5 h-5" />
                    Fotoğraf Çek (GPS &amp; Saat Damgalı)
                  </button>
                )}

                {/* Direct hardware camera trigger (strictly capture="environment" / "user", no gallery multiple) */}
                <label className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors">
                  <Camera className="w-4 h-4 text-[#00E676]" />
                  <span>
                    {cameraError
                      ? 'Cihaz Kamerası ile Doğrudan Çek (GPS Damgalı)'
                      : 'Alternatif: Cihaz Kamerasını Aç'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture={facingMode}
                    className="hidden"
                    onChange={(e) => void handleNativeCameraFallback(e)}
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
