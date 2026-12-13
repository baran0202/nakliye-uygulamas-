import React, { useCallback, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Crosshair, Loader2, LocateFixed, MapPin, RotateCcw } from 'lucide-react';
import { usePlaceAutocomplete } from '../hooks/usePlaceAutocomplete';
import { LatLngPoint } from '../types';

interface PlaceSearchInputProps {
  label: string;
  placeholder: string;
  value: LatLngPoint | null;
  onSelect: (point: LatLngPoint) => void;
  onPickFromMap: () => void;
  isPickingMap: boolean;
  markerTag: 'A' | 'B';
  onUseCurrentLocation?: () => void;
  locatingGps?: boolean;
}

export const PlaceSearchInput: React.FC<PlaceSearchInputProps> = ({
  label,
  placeholder,
  value,
  onSelect,
  onPickFromMap,
  isPickingMap,
  markerTag,
  onUseCurrentLocation,
  locatingGps = false,
}) => {
  const placesLib = useMapsLibrary('places');
  const [queryText, setQueryText] = useState(value?.label ?? '');
  const [isOpen, setIsOpen] = useState(false);

  // Sync display text when parent updates value via preset, GPS, or map click
  React.useEffect(() => {
    if (value?.label && value.label !== queryText && !isOpen) {
      setQueryText(value.label);
    }
  }, [value?.label, isOpen]);

  const { suggestions, isLoading, error, retry, resetSession } = usePlaceAutocomplete(
    isOpen ? queryText : ''
  );

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        const loc = place.location;
        if (loc) {
          const formatted =
            place.formattedAddress ||
            place.displayName ||
            suggestion.placePrediction.text.text;
          const pt: LatLngPoint = {
            lat: loc.lat(),
            lng: loc.lng(),
            label: formatted,
          };
          setQueryText(formatted);
          setIsOpen(false);
          onSelect(pt);
          resetSession();
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Place fetchFields error:', err);
      }
    },
    [placesLib, onSelect, resetSession]
  );

  return (
    <div className="relative">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label className="text-xs font-semibold text-zinc-400">{label}</label>
        <div className="flex items-center gap-3">
          {onUseCurrentLocation && (
            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={locatingGps}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#00D256] hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
            >
              {locatingGps ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LocateFixed className="w-3.5 h-3.5" />
              )}
              <span>Konumum</span>
            </button>
          )}
          <button
            type="button"
            onClick={onPickFromMap}
            className={`inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isPickingMap
                ? 'text-[#E5C158] font-bold underline'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            {isPickingMap ? 'Haritaya Dokunun...' : 'Haritadan Seç'}
          </button>
        </div>
      </div>

      <div
        className={`flex items-center gap-2.5 bg-[#16161C] border rounded-2xl px-3.5 min-h-[48px] transition-colors ${
          isPickingMap
            ? 'border-[#D4AF37] bg-[#1A1A22] ring-2 ring-[#D4AF37]/25'
            : 'border-white/12 focus-within:border-[#D4AF37] focus-within:bg-[#1A1A22]'
        }`}
      >
        <span
          className={`w-6 h-6 rounded-full text-[11px] font-extrabold font-mono flex items-center justify-center shrink-0 ${
            markerTag === 'A'
              ? 'bg-[#D4AF37] text-[#09090B]'
              : 'bg-[#00B248] text-white'
          }`}
        >
          {markerTag}
        </span>
        <input
          type="text"
          value={queryText}
          onFocus={() => setIsOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setIsOpen(false), 200);
          }}
          onChange={(e) => {
            setQueryText(e.target.value);
            setIsOpen(true);
          }}
          placeholder={placeholder}
          className="w-full text-sm font-medium text-white placeholder:text-zinc-500 bg-transparent focus:outline-none py-2"
        />
        {isLoading && <Loader2 className="w-4 h-4 text-zinc-400 animate-spin shrink-0" />}
      </div>

      {isOpen && (suggestions.length > 0 || error) && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-[#141419] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
          {error && (
            <div className="p-3 text-xs text-amber-300 bg-amber-500/10 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={retry}
                className="inline-flex items-center gap-1 font-semibold underline shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Tekrar Dene
              </button>
            </div>
          )}
          {suggestions.length > 0 && (
            <ul className="divide-y divide-white/8 max-h-56 overflow-y-auto">
              {suggestions.map((suggestion) => {
                const pred = suggestion.placePrediction;
                if (!pred) return null;
                return (
                  <li key={pred.placeId || pred.text.text}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void handleSelectSuggestion(suggestion)}
                      className="w-full text-left px-3 py-2.5 hover:bg-white/[0.06] flex items-start gap-2.5 transition-colors"
                    >
                      <MapPin className="w-4 h-4 text-[#E5C158] shrink-0 mt-0.5" />
                      <span className="text-sm text-zinc-200 leading-snug">
                        {pred.text.text}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
