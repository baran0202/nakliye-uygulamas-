import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  MapMouseEvent,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Bike,
  Car,
  Crosshair,
  Lock,
  MessageCircle,
  Navigation,
  PhoneCall,
  Radar,
  Star,
  Truck,
  Users,
} from 'lucide-react';
import {
  ActiveBooking,
  DRIVER_CATEGORY_LABELS,
  DriverProfile,
  LatLngPoint,
  RouteComputationResult,
  SosAlertRecord,
} from '../types';
import {
  buildTelHref,
  buildWhatsAppHref,
  estimateRoadFallback,
  formatTL,
  interpolatePointOnPath,
} from '../utils/geoAndValidation';

interface LiveOperationsMapProps {
  drivers: DriverProfile[];
  origin: LatLngPoint | null;
  destination: LatLngPoint | null;
  activeBooking: ActiveBooking | null;
  selectedDriverId: string | null;
  onSelectDriver?: (driverId: string) => void;
  onInspectDriver?: (driverId: string) => void;
  onRouteComputed?: (result: RouteComputationResult) => void;
  mapPickMode?: 'origin' | 'destination' | null;
  onMapPickPoint?: (point: LatLngPoint) => void;
  sosAlerts?: SosAlertRecord[];
  showAllAdminDrivers?: boolean;
  driverOnlyId?: string;
  heightClassName?: string;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

function RouteEngineOverlay({
  origin,
  destination,
  onRouteComputed,
}: {
  origin: LatLngPoint | null;
  destination: LatLngPoint | null;
  onRouteComputed?: (result: RouteComputationResult) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ComputeRoutesPromise;
  } | null>(null);
  const onRouteComputedRef = useRef(onRouteComputed);

  useEffect(() => {
    onRouteComputedRef.current = onRouteComputed;
  });

  const originKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const destinationKey = destination
    ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`
    : '';

  useEffect(() => {
    if (!originKey || !destinationKey || !origin || !destination) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      return;
    }

    const requestKey = `${originKey}->${destinationKey}:DRIVING`;

    if (!routesLib || !map) {
      return;
    }

    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: origin.lat, lng: origin.lng },
        destination: { lat: destination.lat, lng: destination.lng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        if (!routes || routes.length === 0) {
          const fallback = estimateRoadFallback(origin, destination);
          onRouteComputedRef.current?.({
            ...fallback,
            source: 'road_estimate_fallback',
          });
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#00B84D',
            strokeWeight: 6,
            strokeOpacity: 0.94,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 64);
        }

        const distanceKm = Number(((primaryRoute.distanceMeters ?? 0) / 1000).toFixed(1));
        const durationMin = Math.max(1, Math.round((primaryRoute.durationMillis ?? 60000) / 60000));

        const extractedPath: google.maps.LatLngLiteral[] = [];
        const rawPath = (primaryRoute.path ?? []) as Array<
          google.maps.LatLng | google.maps.LatLngLiteral
        >;
        rawPath.forEach((pt) => {
          const latVal = typeof pt.lat === 'function' ? pt.lat() : pt.lat;
          const lngVal = typeof pt.lng === 'function' ? pt.lng() : pt.lng;
          if (typeof latVal === 'number' && typeof lngVal === 'number') {
            extractedPath.push({ lat: latVal, lng: lngVal });
          }
        });

        const fallbackPath =
          extractedPath.length >= 2
            ? extractedPath
            : estimateRoadFallback(origin, destination).path;

        onRouteComputedRef.current?.({
          distanceKm: distanceKm > 0 ? distanceKm : estimateRoadFallback(origin, destination).distanceKm,
          durationMin,
          path: fallbackPath,
          source: 'google_routes_api',
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }

        const fallback = estimateRoadFallback(origin, destination);
        try {
          if (typeof google !== 'undefined' && google.maps && map) {
            const fallbackLine = new google.maps.Polyline({
              path: fallback.path,
              strokeColor: '#00B84D',
              strokeWeight: 6,
              strokeOpacity: 0.9,
              map,
            });
            polylinesRef.current = [fallbackLine];

            const bounds = new google.maps.LatLngBounds();
            fallback.path.forEach((p) => bounds.extend(p));
            map.fitBounds(bounds, 64);
          }
        } catch {
          // Tolerate map drawing error when offline or API script is unavailable
        }

        onRouteComputedRef.current?.({
          ...fallback,
          source: 'road_estimate_fallback',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function LiveCameraFollower({
  target,
  enabled,
  recenterSignal,
}: {
  target: { lat: number; lng: number } | null;
  enabled: boolean;
  recenterSignal: number;
}) {
  const map = useMap();
  const lastPannedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!map || !target || !enabled) return;
    const key = `${target.lat.toFixed(5)},${target.lng.toFixed(5)}:${recenterSignal}`;
    if (lastPannedRef.current === key) return;
    lastPannedRef.current = key;
    map.panTo(target);
  }, [map, target?.lat, target?.lng, enabled, recenterSignal]);

  return null;
}

function GeocoderBridge({
  geocoderRef,
}: {
  geocoderRef: React.MutableRefObject<google.maps.Geocoder | null>;
}) {
  const geocodingLib = useMapsLibrary('geocoding');
  useEffect(() => {
    if (geocodingLib) {
      geocoderRef.current = new geocodingLib.Geocoder();
    }
  }, [geocodingLib, geocoderRef]);
  return null;
}

function getCategoryIcon(category: DriverProfile['category']) {
  if (category === 'kurye') return <Bike className="w-3.5 h-3.5" />;
  if (category === 'taksi') return <Car className="w-3.5 h-3.5" />;
  if (category === 'paylasimli') return <Users className="w-3.5 h-3.5" />;
  return <Truck className="w-3.5 h-3.5" />;
}

export const LiveOperationsMap: React.FC<LiveOperationsMapProps> = ({
  drivers,
  origin,
  destination,
  activeBooking,
  selectedDriverId,
  onSelectDriver,
  onInspectDriver,
  onRouteComputed,
  mapPickMode = null,
  onMapPickPoint,
  sosAlerts = [],
  showAllAdminDrivers = false,
  driverOnlyId,
  heightClassName = 'h-[420px] lg:h-full lg:min-h-[600px]',
}) => {
  const [infoDriverId, setInfoDriverId] = useState<string | null>(null);
  const [followVehicle, setFollowVehicle] = useState<boolean>(true);
  const [recenterSignal, setRecenterSignal] = useState<number>(0);
  const geocoderRef = useRef<google.maps.Geocoder | null>(null);

  useEffect(() => {
    if (showAllAdminDrivers && selectedDriverId) {
      setInfoDriverId(selectedDriverId);
      setFollowVehicle(true);
      setRecenterSignal((n) => n + 1);
    }
  }, [showAllAdminDrivers, selectedDriverId]);

  const visibleDrivers = drivers.filter((d) => {
    if (driverOnlyId) {
      return d.id === driverOnlyId;
    }
    if (showAllAdminDrivers) {
      return d.accountStatus !== 'banned';
    }
    return (
      d.approvalStatus === 'approved' &&
      d.isOnline &&
      !d.fakeGpsDetected &&
      (d.subscriptionStatus === 'active' || (d.subscriptionStatus === 'trial' && d.trialDaysLeft > 0)) &&
      (d.accountStatus === 'active' || d.accountStatus === 'last_chance')
    );
  });

  const infoDriver = visibleDrivers.find((d) => d.id === infoDriverId) ?? null;

  const isBookingLive =
    !!activeBooking &&
    activeBooking.status !== 'completed' &&
    activeBooking.status !== 'cancelled';

  const matchingDriverForBooking = activeBooking
    ? drivers.find((d) => d.id === activeBooking.driverId) ?? null
    : null;

  // 100% Gerçek GPS öncelikli anlık araç koordinatı:
  // Şoför cihazından canlı GPS akıyorsa doğrudan gerçek GPS koordinatı gösterilir;
  // yoksa bekleme/yolda aşamasında şoförün son gerçek konumu, rota hareketinde ise güzergah konumu gösterilir.
  let activeVehiclePoint: { lat: number; lng: number } | null = null;
  if (isBookingLive && activeBooking) {
    const liveLoc = activeBooking.driverLiveLocation;
    if (liveLoc && liveLoc.gpsSource === 'live_device') {
      activeVehiclePoint = { lat: liveLoc.lat, lng: liveLoc.lng };
    } else if (
      activeBooking.status === 'in_progress' &&
      activeBooking.routePath.length > 0
    ) {
      activeVehiclePoint = interpolatePointOnPath(
        activeBooking.routePath,
        activeBooking.progressPercent
      );
    } else if (activeBooking.status === 'arrived_pickup') {
      activeVehiclePoint = { lat: activeBooking.origin.lat, lng: activeBooking.origin.lng };
    } else if (liveLoc) {
      activeVehiclePoint = { lat: liveLoc.lat, lng: liveLoc.lng };
    } else if (matchingDriverForBooking) {
      activeVehiclePoint = matchingDriverForBooking.location;
    } else if (activeBooking.routePath.length > 0) {
      activeVehiclePoint = interpolatePointOnPath(
        activeBooking.routePath,
        activeBooking.progressPercent
      );
    }
  }

  const selectedAdminDriverPoint =
    showAllAdminDrivers && selectedDriverId
      ? visibleDrivers.find((d) => d.id === selectedDriverId)?.location ?? null
      : null;

  const cameraTarget =
    selectedAdminDriverPoint ??
    activeVehiclePoint ??
    (driverOnlyId && visibleDrivers[0] ? visibleDrivers[0].location : null);

  const isLiveDeviceGps =
    activeBooking?.driverLiveLocation?.gpsSource === 'live_device' ||
    (!!driverOnlyId && visibleDrivers[0]?.gpsSource === 'live_device');

  const liveAccuracyMeters =
    activeBooking?.driverLiveLocation?.accuracy ??
    matchingDriverForBooking?.gpsAccuracyMeters ??
    (driverOnlyId ? visibleDrivers[0]?.gpsAccuracyMeters : undefined);

  const handleMapClick = (event: MapMouseEvent) => {
    if (!mapPickMode || !onMapPickPoint || !event.detail.latLng) return;
    const { lat, lng } = event.detail.latLng;
    const fallbackLabel = `${lat.toFixed(4)}, ${lng.toFixed(4)} (Harita Seçimi)`;

    if (geocoderRef.current) {
      geocoderRef.current
        .geocode({ location: { lat, lng } })
        .then((res) => {
          const formatted = res.results?.[0]?.formatted_address;
          onMapPickPoint({
            lat,
            lng,
            label: formatted ? formatted.replace(/, Türkiye$/, '') : fallbackLabel,
          });
        })
        .catch(() => {
          onMapPickPoint({ lat, lng, label: fallbackLabel });
        });
    } else {
      onMapPickPoint({ lat, lng, label: fallbackLabel });
    }
  };

  const defaultCenter =
    activeVehiclePoint
      ? activeVehiclePoint
      : origin
      ? { lat: origin.lat, lng: origin.lng }
      : driverOnlyId && visibleDrivers[0]
      ? visibleDrivers[0].location
      : { lat: 41.0122, lng: 29.0155 };

  return (
    <div className={`relative w-full ${heightClassName} rounded-3xl overflow-hidden border border-white/12 bg-[#09090B] shadow-[0_20px_50px_rgba(0,0,0,0.6)]`}>
      {mapPickMode && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-[#09090B]/95 text-[#F5F5F7] border border-[#D4AF37]/40 px-4 py-2.5 rounded-2xl shadow-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap backdrop-blur-md">
          <Navigation className="w-3.5 h-3.5 text-[#D4AF37]" />
          {mapPickMode === 'origin'
            ? 'Alış (Nereden) noktası için haritaya dokunun'
            : 'Varış (Nereye) noktası için haritaya dokunun'}
        </div>
      )}

      {/* Floating Live Trip ETA & Real-Time GPS HUD */}
      {isBookingLive && activeBooking && (
        <div className="absolute top-3 left-3 right-3 sm:right-auto z-20 bg-[#0D0D11]/92 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-2.5 shadow-2xl flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <div className="font-extrabold text-white flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00C853] animate-pulse" />
            <span>
              {activeBooking.status === 'pending_driver'
                ? 'Şoför Onayı Bekleniyor'
                : activeBooking.status === 'driver_en_route'
                ? 'Şoför Alış Noktasına Geliyor'
                : activeBooking.status === 'arrived_pickup'
                ? 'Araç Alış Noktasında'
                : activeBooking.status === 'awaiting_rating'
                ? 'Varış Tamamlandı'
                : 'Canlı Araç Takibi'}
            </span>
          </div>
          <div className="font-mono text-zinc-300 tabular-nums">
            Kalan: <strong className="text-white">{(activeBooking.remainingKm ?? activeBooking.distanceKm).toFixed(1)} km</strong> ·{' '}
            <strong className="text-white">{activeBooking.remainingMin ?? activeBooking.durationMin} dk</strong>
          </div>
          {activeBooking.estimatedArrivalTime && (
            <div className="font-mono font-bold text-[#E5C158] tabular-nums">
              Varış {activeBooking.estimatedArrivalTime}
            </div>
          )}
          <div className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 tabular-nums">
            <Radar className="w-3.5 h-3.5 text-[#00C853]" />
            <span>
              {isLiveDeviceGps
                ? `Gerçek GPS ±${liveAccuracyMeters ?? 6}m`
                : 'Canlı Rota Takibi'}
            </span>
          </div>
        </div>
      )}

      {/* Floating Live Vehicle Follow Toggle */}
      {cameraTarget && (
        <div className="absolute bottom-4 left-3 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFollowVehicle((prev) => !prev);
              setRecenterSignal((n) => n + 1);
            }}
            className={`min-h-[40px] px-3.5 py-2 rounded-2xl text-xs font-extrabold shadow-xl border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap backdrop-blur-md ${
              followVehicle
                ? 'bg-[#09090B]/95 text-[#F5F5F7] border-[#D4AF37]/60'
                : 'bg-[#16161C]/90 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            <Crosshair className={`w-3.5 h-3.5 ${followVehicle ? 'text-[#E5C158]' : 'text-zinc-400'}`} />
            <span>
              {selectedAdminDriverPoint
                ? 'Seçili Araca Odaklandı'
                : activeVehiclePoint
                ? followVehicle
                  ? 'Aracı Canlı Takip Açık'
                  : 'Araca Odaklan'
                : 'Konumuma Odaklan'}
            </span>
          </button>
        </div>
      )}

      <GoogleMap
        mapId="DEMO_MAP_ID"
        colorScheme="DARK"
        defaultCenter={defaultCenter}
        defaultZoom={showAllAdminDrivers ? 10 : 12}
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onClick={handleMapClick}
        onDragstart={() => {
          if (followVehicle) setFollowVehicle(false);
        }}
        style={{ width: '100%', height: '100%' }}
      >
        <GeocoderBridge geocoderRef={geocoderRef} />

        <LiveCameraFollower
          target={cameraTarget}
          enabled={followVehicle && (!!activeVehiclePoint || !!selectedAdminDriverPoint || !!driverOnlyId)}
          recenterSignal={recenterSignal}
        />

        <RouteEngineOverlay
          origin={activeBooking ? activeBooking.origin : origin}
          destination={activeBooking ? activeBooking.destination : destination}
          onRouteComputed={onRouteComputed}
        />

        {/* Origin Marker (A) */}
        {(activeBooking?.origin ?? origin) && (
          <AdvancedMarker
            position={{
              lat: (activeBooking?.origin ?? origin)!.lat,
              lng: (activeBooking?.origin ?? origin)!.lng,
            }}
            zIndex={40}
          >
            <div className="flex flex-col items-center">
              <div className="px-3 py-1.5 rounded-xl bg-slate-950 text-white text-xs font-bold shadow-lg border-2 border-white flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00C853]" />
                <span>Alış</span>
              </div>
              <div className="w-2.5 h-2.5 bg-slate-950 rotate-45 -mt-1.5 border-r border-b border-white" />
            </div>
          </AdvancedMarker>
        )}

        {/* Destination Marker (B) */}
        {(activeBooking?.destination ?? destination) && (
          <AdvancedMarker
            position={{
              lat: (activeBooking?.destination ?? destination)!.lat,
              lng: (activeBooking?.destination ?? destination)!.lng,
            }}
            zIndex={40}
          >
            <div className="flex flex-col items-center">
              <div className="px-3 py-1.5 rounded-xl bg-[#00B248] text-white text-xs font-bold shadow-lg border-2 border-white flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2 h-2 rounded-xs bg-white" />
                <span>Varış</span>
              </div>
              <div className="w-2.5 h-2.5 bg-[#00B248] rotate-45 -mt-1.5 border-r border-b border-white" />
            </div>
          </AdvancedMarker>
        )}

        {/* Active Trip Real-Time Vehicle Marker */}
        {activeVehiclePoint && activeBooking && (
          <AdvancedMarker position={activeVehiclePoint} zIndex={65}>
            <div className="flex flex-col items-center">
              <div className="px-3 py-1.5 rounded-2xl bg-[#0B1315] text-white text-xs font-extrabold shadow-xl border-2 border-[#00C853] flex items-center gap-2 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-[#00C853] animate-ping shrink-0" />
                <Navigation className="w-3.5 h-3.5 text-[#00C853] shrink-0" />
                <span>{activeBooking.driverPlate}</span>
                {activeBooking.liveSpeedKmh && activeBooking.liveSpeedKmh > 0 ? (
                  <span className="font-mono text-[#00C853] tabular-nums">
                    {activeBooking.liveSpeedKmh} km/s
                  </span>
                ) : (
                  <span className="font-mono text-[#00C853] tabular-nums">
                    {isLiveDeviceGps ? 'Canlı GPS' : `%${Math.round(activeBooking.progressPercent)}`}
                  </span>
                )}
              </div>
              <div className="w-2.5 h-2.5 bg-[#0B1315] rotate-45 -mt-1.5 border-r border-b border-[#00C853]" />
            </div>
          </AdvancedMarker>
        )}

        {/* Available / Online Driver Markers (Strictly filtered by caller) */}
        {visibleDrivers.map((driver) => {
          const isSelected = driver.id === selectedDriverId;
          const isMovingOnActiveTrip =
            isBookingLive && activeBooking && activeBooking.driverId === driver.id;
          if (isMovingOnActiveTrip) return null;

          return (
            <AdvancedMarker
              key={driver.id}
              position={driver.location}
              zIndex={isSelected ? 55 : driver.isOnline ? 30 : 20}
              onClick={() => {
                setInfoDriverId(driver.id);
                onSelectDriver?.(driver.id);
              }}
            >
              <button
                type="button"
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-2xl border text-xs font-bold shadow-xl transition-transform hover:scale-105 whitespace-nowrap ${
                  isSelected
                    ? 'bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#09090B] border-white ring-2 ring-[#D4AF37]/40'
                    : driver.isOnline
                    ? 'bg-[#111116]/95 text-[#F5F5F7] border-[#D4AF37]/50'
                    : 'bg-[#18181F]/90 text-zinc-400 border-white/15'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    driver.isOnline ? 'bg-[#00C853]' : 'bg-zinc-500'
                  }`}
                />
                <span className={isSelected ? 'text-[#09090B]' : 'text-[#E5C158]'}>
                  {getCategoryIcon(driver.category)}
                </span>
                <span className="font-mono tabular-nums">
                  {driverOnlyId
                    ? `${driver.vehicle.plate} · Konumunuz`
                    : showAllAdminDrivers
                    ? `${driver.fullName.split(' ')[0]} · ${driver.vehicle.plate}`
                    : `${driver.pricePerKm} TL/km`}
                </span>
              </button>
            </AdvancedMarker>
          );
        })}

        {/* SOS Alert Markers */}
        {sosAlerts
          .filter((a) => a.status === 'open')
          .map((alert) => (
            <AdvancedMarker key={alert.id} position={alert.location} zIndex={70}>
              <div className="px-2.5 py-1.5 rounded-xl bg-red-700 text-white text-xs font-bold shadow-lg border-2 border-white flex items-center gap-1.5 whitespace-nowrap">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>SOS · {alert.reporterName}</span>
              </div>
            </AdvancedMarker>
          ))}

        {/* Selected Driver InfoWindow */}
        {infoDriver && !driverOnlyId && (() => {
          const approvedBookingPhone =
            activeBooking &&
            activeBooking.driverId === infoDriver.id &&
            activeBooking.status !== 'pending_driver' &&
            activeBooking.status !== 'cancelled'
              ? activeBooking.driverPhone
              : '';
          const visiblePhone = infoDriver.phone || approvedBookingPhone;

          return (
            <InfoWindow
              position={infoDriver.location}
              onCloseClick={() => setInfoDriverId(null)}
            >
              <div className="p-1.5 min-w-[235px] text-slate-900 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-extrabold text-sm">{infoDriver.fullName}</div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      infoDriver.isOnline
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {infoDriver.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  {DRIVER_CATEGORY_LABELS[infoDriver.category]} ·{' '}
                  <span className="font-mono font-bold text-slate-900">{infoDriver.vehicle.plate}</span>
                </div>
                <div className="text-xs text-slate-700">
                  {infoDriver.vehicle.brand} {infoDriver.vehicle.model} ({infoDriver.vehicle.year})
                </div>
                {infoDriver.fleetCompanyName && (
                  <div className="text-[11px] font-bold text-amber-800">
                    Filo: {infoDriver.fleetCompanyName}
                  </div>
                )}
                {visiblePhone ? (
                  <div className="text-xs font-mono font-bold text-slate-900">
                    Tel: {visiblePhone}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                    <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>Telefon şoför onayından sonra açılır</span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 text-xs">
                  <span className="font-mono font-bold text-[#00913B] tabular-nums">
                    {formatTL(infoDriver.pricePerKm)}/km
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                    {infoDriver.rating.toFixed(1)}
                  </span>
                </div>
                {visiblePhone && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <a
                      href={buildTelHref(visiblePhone)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#09090B] text-[#E5C158] text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <PhoneCall className="w-3 h-3" />
                      <span>Ara</span>
                    </a>
                    <a
                      href={buildWhatsAppHref(
                        visiblePhone,
                        `Merhaba ${infoDriver.fullName}, KARGA üzerinden ulaşıyorum.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#00B248] text-white text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                )}
                {onInspectDriver && (
                  <button
                    type="button"
                    onClick={() => onInspectDriver(infoDriver.id)}
                    className="w-full mt-1 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c69f28] text-[#09090B] text-xs font-extrabold text-center transition-colors"
                  >
                    360° Profil, Tüm İşler &amp; Evraklar →
                  </button>
                )}
              </div>
            </InfoWindow>
          );
        })()}
      </GoogleMap>
    </div>
  );
};

