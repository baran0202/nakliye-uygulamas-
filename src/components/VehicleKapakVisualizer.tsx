import React, { useEffect, useState } from 'react';
import { Check, MapPin, Save, Truck } from 'lucide-react';
import {
  DEFAULT_KAPAK_BY_CLASS,
  VEHICLE_CLASS_LABELS,
  VehicleCapacityState,
  VehicleClass,
} from '../types';

interface VehicleKapakVisualizerProps {
  vehicleClass?: VehicleClass;
  capacityState?: VehicleCapacityState;
  interactive?: boolean;
  compact?: boolean;
  onSaveCapacity?: (payload: {
    occupiedSlots: boolean[];
    routeNote?: string;
  }) => Promise<void> | void;
  title?: string;
}

export interface NormalizedVehicleCapacity extends VehicleCapacityState {
  unitLabel: string;
}

export function normalizeCapacityForClass(
  vehicleClass: VehicleClass = 'panelvan',
  capacityState?: VehicleCapacityState
): NormalizedVehicleCapacity {
  const def = DEFAULT_KAPAK_BY_CLASS[vehicleClass] ?? { count: 2, unitLabel: 'Bölüm' };
  const totalKapak =
    capacityState && capacityState.totalKapak >= 1 && capacityState.totalKapak <= 10
      ? capacityState.totalKapak
      : def.count;
  const occupiedSlots = Array.from({ length: totalKapak }, (_, idx) =>
    Boolean(capacityState?.occupiedSlots?.[idx])
  );
  return {
    totalKapak,
    occupiedSlots,
    unitLabel: def.unitLabel,
    routeNote: capacityState?.routeNote,
    updatedAt: capacityState?.updatedAt,
  };
}

export const VehicleKapakVisualizer: React.FC<VehicleKapakVisualizerProps> = ({
  vehicleClass = 'panelvan',
  capacityState,
  interactive = false,
  compact = false,
  onSaveCapacity,
  title,
}) => {
  const normalized = normalizeCapacityForClass(vehicleClass, capacityState);
  const [draftSlots, setDraftSlots] = useState<boolean[]>(normalized.occupiedSlots);
  const [draftNote, setDraftNote] = useState<string>(normalized.routeNote ?? '');
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  const slotsSignature = normalized.occupiedSlots.map((v) => (v ? '1' : '0')).join('');
  useEffect(() => {
    setDraftSlots(normalized.occupiedSlots);
    setDraftNote(normalized.routeNote ?? '');
  }, [slotsSignature, normalized.routeNote, normalized.totalKapak]);

  const activeSlots = interactive ? draftSlots : normalized.occupiedSlots;
  const total = activeSlots.length;
  const occupiedCount = activeSlots.filter(Boolean).length;
  const emptyCount = total - occupiedCount;
  const emptyPercent = total > 0 ? Math.round((emptyCount / total) * 100) : 0;

  const isTruckLike =
    vehicleClass === 'tir' ||
    vehicleClass === 'kamyon' ||
    vehicleClass === 'kamyonet' ||
    vehicleClass === 'panelvan';

  const hasUnsavedChanges =
    interactive &&
    (draftSlots.some((v, idx) => v !== normalized.occupiedSlots[idx]) ||
      draftNote.trim() !== (normalized.routeNote ?? '').trim());

  const handleToggleSlot = (index: number) => {
    if (!interactive) return;
    setDraftSlots((prev) => prev.map((v, i) => (i === index ? !v : v)));
    setSavedOk(false);
  };

  const applyPreset = (mode: 'empty' | 'half' | 'full') => {
    if (!interactive) return;
    if (mode === 'empty') {
      setDraftSlots(Array.from({ length: total }, () => false));
    } else if (mode === 'full') {
      setDraftSlots(Array.from({ length: total }, () => true));
    } else {
      const half = Math.floor(total / 2);
      setDraftSlots(Array.from({ length: total }, (_, idx) => idx < half));
    }
    setSavedOk(false);
  };

  const handleSave = async () => {
    if (!onSaveCapacity) return;
    setSaving(true);
    setSavedOk(false);
    try {
      await onSaveCapacity({
        occupiedSlots: draftSlots,
        routeNote: draftNote.trim() || undefined,
      });
      setSavedOk(true);
      window.setTimeout(() => setSavedOk(false), 2600);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border ${
        compact
          ? 'bg-[#14141A] border-white/10 p-3 space-y-2'
          : 'bg-[#111116] border-white/12 p-4 space-y-3'
      }`}
    >
      {/* Header Summary Line (Tabular Numerals, Explicit Empty/Full Status) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Truck className="w-4 h-4 text-[#E5C158] shrink-0" />
          <div className="text-xs font-extrabold text-white truncate">
            {title ?? `${VEHICLE_CLASS_LABELS[vehicleClass]} Kapak / Doluluk Durumu`}
          </div>
        </div>
        <div className="font-mono tabular-nums text-xs font-extrabold">
          {emptyCount > 0 ? (
            <span className="text-[#00D256]">
              {emptyCount} / {total} {normalized.unitLabel} Boş (%{emptyPercent} Müsait)
            </span>
          ) : (
            <span className="text-red-400">
              0 / {total} {normalized.unitLabel} Boş (Tam Dolu)
            </span>
          )}
        </div>
      </div>

      {/* Side-Profile Vehicle Kapak Schematic */}
      <div className="flex items-stretch gap-1.5">
        {/* Main Cargo Trailer / Compartment Frame */}
        <div className="flex-1 bg-[#0A0A0D] border border-white/12 rounded-xl p-1.5">
          <div
            className="grid gap-1"
            style={{
              gridTemplateColumns: `repeat(${Math.min(total, 6)}, minmax(0, 1fr))`,
            }}
          >
            {activeSlots.map((isOccupied, idx) => {
              const slotNum = idx + 1;
              const baseClass = isOccupied
                ? 'bg-red-500/20 border-red-500/50 text-red-200'
                : 'bg-emerald-500/15 border-[#00C853]/70 text-[#00E676]';
              return (
                <button
                  key={slotNum}
                  type="button"
                  disabled={!interactive}
                  onClick={() => handleToggleSlot(idx)}
                  title={`${normalized.unitLabel} ${slotNum}: ${isOccupied ? 'DOLU' : 'BOŞ'}${
                    interactive ? ' (Değiştirmek için tıklayın)' : ''
                  }`}
                  className={`rounded-lg border flex flex-col items-center justify-center transition-all select-none ${
                    compact ? 'py-1.5 px-1 min-h-[42px]' : 'py-2.5 px-1.5 min-h-[58px]'
                  } ${baseClass} ${
                    interactive
                      ? 'cursor-pointer hover:brightness-110 active:scale-[0.98]'
                      : 'cursor-default'
                  }`}
                >
                  <span
                    className={`font-mono font-bold tabular-nums leading-none ${
                      compact ? 'text-[9px]' : 'text-[10px]'
                    } ${isOccupied ? 'text-red-300' : 'text-emerald-300'}`}
                  >
                    {normalized.unitLabel.slice(0, 1)}
                    {slotNum}
                  </span>
                  <span
                    className={`font-extrabold tracking-tight leading-none mt-1 ${
                      compact ? 'text-[10px]' : 'text-[11px]'
                    }`}
                  >
                    {isOccupied ? 'DOLU' : 'BOŞ'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Trailer Chassis & Wheels Visual Baseline */}
          {isTruckLike && (
            <div className="flex items-center justify-between px-3 pt-1.5">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-zinc-900 border-2 border-zinc-500 inline-block" />
                {vehicleClass === 'tir' && (
                  <span className="w-3 h-3 rounded-full bg-zinc-900 border-2 border-zinc-500 inline-block" />
                )}
              </div>
              <div className="flex-1 h-0.5 bg-zinc-700 mx-2" />
              <span className="w-3 h-3 rounded-full bg-zinc-900 border-2 border-zinc-500 inline-block" />
            </div>
          )}
        </div>

        {/* Tractor / Truck Cab Silhouette on Right for Cargo Vehicles */}
        {isTruckLike && (
          <div
            className={`shrink-0 bg-[#181820] text-zinc-200 rounded-r-2xl rounded-l-md border border-[#D4AF37]/30 flex flex-col justify-between items-center p-1.5 ${
              compact ? 'w-11' : 'w-14'
            }`}
            aria-hidden="true"
          >
            <div className="w-full h-4 bg-zinc-700/80 rounded-tr-xl rounded-tl-sm border border-zinc-600" />
            <div className="text-[8px] font-mono text-[#E5C158] tracking-tight uppercase">
              KABİN
            </div>
            <span className="w-3 h-3 rounded-full bg-zinc-900 border-2 border-zinc-500 inline-block" />
          </div>
        )}
      </div>

      {/* Corridor / Route Empty Space Note (Read-Only Display) */}
      {!interactive && normalized.routeNote && (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300 pt-0.5">
          <MapPin className="w-3.5 h-3.5 text-[#00D256] shrink-0" />
          <span className="truncate">{normalized.routeNote}</span>
        </div>
      )}

      {/* Interactive Controls for Driver & Fleet Manager */}
      {interactive && (
        <div className="space-y-2.5 pt-2 border-t border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-zinc-400">
              Herhangi bir {normalized.unitLabel.toLowerCase()} kutusuna tıklayarak <strong className="text-white">BOŞ / DOLU</strong> durumunu değiştirin.
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('empty')}
                className="px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-[#00D256] font-bold"
              >
                Tamamı Boş
              </button>
              <button
                type="button"
                onClick={() => applyPreset('half')}
                className="px-2.5 py-1 rounded-lg border border-white/12 bg-white/8 hover:bg-white/15 text-zinc-200 font-bold"
              >
                Yarı Dolu
              </button>
              <button
                type="button"
                onClick={() => applyPreset('full')}
                className="px-2.5 py-1 rounded-lg border border-red-500/35 bg-red-500/15 hover:bg-red-500/25 text-red-300 font-bold"
              >
                Tam Dolu
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={draftNote}
              onChange={(e) => {
                setDraftNote(e.target.value);
                setSavedOk(false);
              }}
              placeholder="Güzergah / boş kapak notu (Örn: İstanbul → Ankara, 3 kapak boş)"
              className="flex-1 min-h-[40px] px-3 rounded-xl border border-white/12 bg-[#18181E] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
            />
            {onSaveCapacity && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  hasUnsavedChanges
                    ? 'bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#09090B] shadow-sm'
                    : 'bg-white/10 hover:bg-white/15 text-white border border-white/12'
                }`}
              >
                {savedOk ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#00D256]" />
                    <span>Canlı Güncellendi</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'Kaydediliyor...' : 'Doluluğu Kaydet'}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
