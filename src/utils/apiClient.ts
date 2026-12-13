import type {
  ActiveBooking,
  ContractAcceptanceRecord,
  CustomerProfile,
  DriverCategory,
  DriverExpenseRecord,
  DriverLoginSector,
  DriverProfile,
  ExpenseCategory,
  FareBreakdown,
  FleetCompanyProfile,
  FleetCompensationTerms,
  FleetSector,
  LatLngPoint,
  NakliyeSpecialty,
  OpenJobOffer,
  PaymentMethod,
  ServiceType,
  SosAlertRecord,
  VehicleClass,
} from '../types';

export type ServerAuthSession =
  | { role: 'customer'; customerId: string }
  | { role: 'driver'; driverId: string }
  | { role: 'fleet'; fleetId: string }
  | { role: 'admin'; adminUsername: string };

export interface ServerScopedState {
  role: 'customer' | 'driver' | 'fleet' | 'admin';
  customers: CustomerProfile[];
  drivers: DriverProfile[];
  fleetCompanies: FleetCompanyProfile[];
  bookings: ActiveBooking[];
  openJobs: OpenJobOffer[];
  expenses: DriverExpenseRecord[];
  activeBooking: ActiveBooking | null;
  sosAlerts: SosAlertRecord[];
  contractRecords: ContractAcceptanceRecord[];
}

export interface AuthStatusResponse {
  adminConfigured: boolean;
  usingEnvAdminPasscode: boolean;
}

export interface AuthSuccessResponse {
  token: string;
  session: ServerAuthSession;
  state: ServerScopedState;
  customer?: CustomerProfile;
  driver?: DriverProfile;
  fleetCompany?: FleetCompanyProfile;
  contract?: ContractAcceptanceRecord;
}

export interface RestoreSessionResponse {
  authenticated: boolean;
  token?: string;
  session?: ServerAuthSession;
  state?: ServerScopedState;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? 2 : 1;
  const timeoutMs = options.timeoutMs ?? 15_000;

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const headers: Record<string, string> = {
      'X-Requested-With': 'YolBirApp',
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method,
        headers,
        credentials: 'include',
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') || '';
      let parsedData: ({ error?: string } & T) | null = null;
      if (contentType.includes('application/json')) {
        parsedData = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
      } else {
        const rawText = await res.text().catch(() => '');
        if (rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
          try {
            parsedData = JSON.parse(rawText) as { error?: string } & T;
          } catch {
            parsedData = null;
          }
        }
      }

      if (!res.ok) {
        const isTransient = res.status === 502 || res.status === 503 || res.status === 504;
        if (isTransient && attempt < maxAttempts) {
          await new Promise((r) => window.setTimeout(r, 600));
          continue;
        }
        throw new ApiError(
          parsedData?.error ||
            (res.status === 413
              ? 'Gönderilen dosya boyutu çok büyük. Lütfen daha küçük bir görsel seçin.'
              : `Sunucu hatası (${res.status})`),
          res.status
        );
      }

      if (!parsedData || typeof parsedData !== 'object') {
        if (attempt < maxAttempts) {
          await new Promise((r) => window.setTimeout(r, 600));
          continue;
        }
        throw new Error('Sunucudan geçersiz yanıt alındı. Bağlantı yeniden deneniyor.');
      }

      return parsedData;
    } catch (err) {
      lastError = err;
      if (err instanceof ApiError) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => window.setTimeout(r, 600));
        continue;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error(
          'İnternet bağlantınız kesildi. Bağlantınız geri geldiğinde tekrar deneyin.'
        );
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Sunucu yanıt süresi doldu. Lütfen tekrar deneyin.');
      }
      throw new Error(
        'Sunucuya şu an ulaşılamıyor. İnternet bağlantınızı kontrol edip tekrar deneyin.'
      );
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Beklenmeyen bir ağ hatası oluştu.');
}

export const apiClient = {
  getAuthStatus: () => apiRequest<AuthStatusResponse>('/api/auth/status'),

  restoreSession: () => apiRequest<RestoreSessionResponse>('/api/auth/me'),

  setupAdmin: (username: string, password: string) =>
    apiRequest<AuthSuccessResponse>('/api/auth/admin-setup', {
      method: 'POST',
      body: { username, password },
    }),

  login: (
    role: 'customer' | 'driver' | 'fleet' | 'admin',
    identifier: string,
    password: string,
    expectedSector?: DriverLoginSector
  ) =>
    apiRequest<AuthSuccessResponse>('/api/auth/login', {
      method: 'POST',
      body: { role, identifier, password, expectedSector },
    }),

  logout: (token: string) =>
    apiRequest<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      token,
    }),

  registerCustomer: (payload: {
    firstName: string;
    lastName: string;
    phone: string;
    username: string;
    password: string;
    tcKimlikMasked: string;
  }) =>
    apiRequest<AuthSuccessResponse>('/api/auth/register-customer', {
      method: 'POST',
      body: payload,
    }),

  registerFleet: (payload: {
    companyName: string;
    fleetSector: FleetSector;
    compensation?: FleetCompensationTerms;
    taxNumber: string;
    contactName: string;
    phone: string;
    username: string;
    password: string;
    documents: {
      taxPlateName: string;
      tradeRegistryName: string;
      authSignatureName: string;
      transportCertName: string;
      taxPlateDataUrl?: string;
      tradeRegistryDataUrl?: string;
      authSignatureDataUrl?: string;
      transportCertDataUrl?: string;
    };
  }) =>
    apiRequest<AuthSuccessResponse>('/api/auth/register-fleet', {
      method: 'POST',
      body: payload,
    }),

  previewFleetInvite: (code: string) =>
    apiRequest<{
      companyName: string;
      fleetSector: FleetSector;
      compensation?: FleetCompensationTerms;
      inviteCode: string;
    }>(`/api/fleet/invite-preview/${encodeURIComponent(code)}`),

  registerDriver: (payload: {
    fullName: string;
    phone: string;
    username: string;
    password: string;
    category: DriverCategory;
    vehicleClass: VehicleClass;
    nakliyeSpecialty?: NakliyeSpecialty;
    totalKapak?: number;
    profilePhotoUrl?: string;
    fleetInviteCode?: string;
    taxiStandName?: string;
    pricePerKm: number;
    baseFee: number;
    loadingFee: number;
    iban: string;
    vehicle: {
      brand: string;
      model: string;
      year: number;
      plate: string;
      capacity: string;
    };
    documents: {
      idFrontName: string;
      idBackName: string;
      liveSelfieName?: string;
      criminalRecordName: string;
      licenseName: string;
      registrationName: string;
      taxPlateName?: string;
      professionalCertName?: string;
      vehiclePhotos?: {
        front?: string;
        rear?: string;
        side?: string;
        cargo?: string;
      };
    };
    contractRecord: {
      deviceInfo: string;
    };
  }) =>
    apiRequest<AuthSuccessResponse>('/api/auth/register-driver', {
      method: 'POST',
      body: payload,
    }),

  getState: (token: string) => apiRequest<ServerScopedState>('/api/state', { token }),

  createBooking: (
    token: string,
    payload: {
      driverId: string;
      serviceType: ServiceType;
      vehicleClass?: VehicleClass;
      nakliyeScope?: 'sehir_ici' | 'sehirler_arasi';
      nakliyeSpecialty?: NakliyeSpecialty;
      requestedKapakCount?: number;
      origin: LatLngPoint;
      destination: LatLngPoint;
      distanceKm: number;
      durationMin: number;
      routePath: { lat: number; lng: number }[];
      loadingFeeApplied: number;
      totalPrice: number;
      fareBreakdown: FareBreakdown;
      requestDetailsSummary: string;
      cargoPhotoDataUrl?: string;
      cargoDocumentName?: string;
      cargoDocumentDataUrl?: string;
    }
  ) =>
    apiRequest<{ booking: ActiveBooking; state: ServerScopedState }>('/api/bookings', {
      method: 'POST',
      token,
      body: payload,
    }),

  createOpenJob: (
    token: string,
    payload: {
      serviceType: ServiceType;
      vehicleClass?: VehicleClass;
      nakliyeScope?: 'sehir_ici' | 'sehirler_arasi';
      nakliyeSpecialty?: NakliyeSpecialty;
      requestedKapakCount?: number;
      origin: LatLngPoint;
      destination: LatLngPoint;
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
    }
  ) =>
    apiRequest<{ openJob: OpenJobOffer; state: ServerScopedState }>('/api/open-jobs', {
      method: 'POST',
      token,
      body: payload,
    }),

  sendOpenJobMessage: (
    token: string,
    jobId: string,
    text: string,
    quickStatusKey?: 'on_way' | 'at_door' | 'loading' | 'delivered' | 'waiting_5min'
  ) =>
    apiRequest<{ openJob: OpenJobOffer; state: ServerScopedState }>(
      `/api/open-jobs/${encodeURIComponent(jobId)}/messages`,
      { method: 'POST', token, body: { text, quickStatusKey } }
    ),

  acceptOpenJob: (token: string, jobId: string) =>
    apiRequest<{ booking: ActiveBooking; state: ServerScopedState }>(
      `/api/open-jobs/${encodeURIComponent(jobId)}/accept`,
      { method: 'POST', token }
    ),

  cancelOpenJob: (token: string, jobId: string) =>
    apiRequest<{ ok: boolean; state: ServerScopedState }>(
      `/api/open-jobs/${encodeURIComponent(jobId)}`,
      { method: 'DELETE', token }
    ),

  uploadBookingPhoto: (
    token: string,
    bookingId: string,
    payload: {
      phase: 'pickup' | 'delivery' | 'waybill';
      dataUrl: string;
      note?: string;
      gpsCoords?: { lat: number; lng: number } | null;
      liveCameraVerified?: boolean;
    }
  ) =>
    apiRequest<{ booking: ActiveBooking; state: ServerScopedState }>(
      `/api/bookings/${encodeURIComponent(bookingId)}/photos`,
      { method: 'POST', token, body: payload }
    ),

  deleteBookingPhoto: (token: string, bookingId: string, photoId: string) =>
    apiRequest<{ booking: ActiveBooking; state: ServerScopedState }>(
      `/api/bookings/${encodeURIComponent(bookingId)}/photos/${encodeURIComponent(photoId)}`,
      { method: 'DELETE', token }
    ),

  sendMessage: (
    token: string,
    bookingId: string,
    text: string,
    quickStatusKey?: 'on_way' | 'at_door' | 'loading' | 'delivered' | 'waiting_5min'
  ) =>
    apiRequest<{ booking: ActiveBooking; state: ServerScopedState }>(
      `/api/bookings/${encodeURIComponent(bookingId)}/messages`,
      { method: 'POST', token, body: { text, quickStatusKey } }
    ),

  updateBookingStatus: (token: string, bookingId: string, status: ActiveBooking['status']) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/bookings/${encodeURIComponent(bookingId)}/status`,
      { method: 'PATCH', token, body: { status } }
    ),

  verifyBookingPin: async (
    token: string,
    bookingId: string,
    pin: string
  ): Promise<{ ok: boolean; error?: string; state?: ServerScopedState }> => {
    try {
      const res = await apiRequest<{ ok: boolean; state: ServerScopedState }>(
        `/api/bookings/${encodeURIComponent(bookingId)}/verify-pin`,
        { method: 'POST', token, body: { pin } }
      );
      return { ok: res.ok, state: res.state };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Güvenlik kodu doğrulanamadı.',
      };
    }
  },

  completeBookingWithoutPin: (token: string, bookingId: string) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/bookings/${encodeURIComponent(bookingId)}/complete`,
      { method: 'POST', token }
    ),

  submitRating: (
    token: string,
    bookingId: string,
    payload: { target: 'driver' | 'customer'; stars: number; reason: string; note: string }
  ) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/bookings/${encodeURIComponent(bookingId)}/rate`,
      { method: 'POST', token, body: payload }
    ),

  dismissBooking: (token: string, bookingId: string) =>
    apiRequest<{ ok: boolean; state: ServerScopedState }>(
      `/api/bookings/${encodeURIComponent(bookingId)}`,
      { method: 'DELETE', token }
    ),

  updateDriverTariff: (
    token: string,
    payload: {
      pricePerKm: number;
      baseFee: number;
      minFare: number;
      loadingFee: number;
      waitingFeePerMin: number;
      nightTariffPercent: number;
      iban: string;
      taxiStandName?: string;
      paymentMethods: PaymentMethod[];
    }
  ) =>
    apiRequest<{ state: ServerScopedState }>('/api/driver/tariff', {
      method: 'PATCH',
      token,
      body: payload,
    }),

  toggleDriverOnline: (token: string, isOnline: boolean) =>
    apiRequest<{ state: ServerScopedState }>('/api/driver/online', {
      method: 'PATCH',
      token,
      body: { isOnline },
    }),

  updateDriverLocation: (
    token: string,
    lat: number,
    lng: number,
    meta?: { accuracy?: number; speedKmh?: number; gpsSource?: 'live_device' | 'manual' }
  ) =>
    apiRequest<{ state: ServerScopedState }>('/api/driver/location', {
      method: 'PATCH',
      token,
      body: {
        lat,
        lng,
        accuracy: meta?.accuracy,
        speedKmh: meta?.speedKmh,
        gpsSource: meta?.gpsSource ?? 'live_device',
      },
    }),

  toggleDriverFakeGps: (token: string, isFake: boolean) =>
    apiRequest<{ state: ServerScopedState }>('/api/driver/fake-gps', {
      method: 'PATCH',
      token,
      body: { isFake },
    }),

  payDriverSubscription: (token: string) =>
    apiRequest<{ state: ServerScopedState }>('/api/driver/subscription/pay', {
      method: 'POST',
      token,
    }),

  acceptSonHak: (token: string, deviceInfo: string) =>
    apiRequest<{ state: ServerScopedState }>('/api/discipline/son-hak', {
      method: 'POST',
      token,
      body: { deviceInfo },
    }),

  triggerSos: (token: string, note: string) =>
    apiRequest<{ state: ServerScopedState }>('/api/sos', {
      method: 'POST',
      token,
      body: { note },
    }),

  approveDriver: (token: string, driverId: string) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/admin/drivers/${encodeURIComponent(driverId)}/approve`,
      { method: 'POST', token }
    ),

  rejectDriver: (token: string, driverId: string, reason: string) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/admin/drivers/${encodeURIComponent(driverId)}/reject`,
      { method: 'POST', token, body: { reason } }
    ),

  adminUpdateSubscription: (
    token: string,
    driverId: string,
    status: 'trial' | 'active' | 'expired',
    trialDaysLeft: number
  ) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/admin/drivers/${encodeURIComponent(driverId)}/subscription`,
      { method: 'PATCH', token, body: { status, trialDaysLeft } }
    ),

  updateDriverProfilePhoto: (token: string, profilePhotoUrl: string) =>
    apiRequest<{ state: ServerScopedState }>('/api/driver/profile-photo', {
      method: 'PATCH',
      token,
      body: { profilePhotoUrl },
    }),

  addDriverExpense: (
    token: string,
    payload: {
      category: ExpenseCategory;
      amountTL: number;
      description: string;
      dateKey?: string;
      receiptPhotoDataUrl?: string;
    }
  ) =>
    apiRequest<{ expense: DriverExpenseRecord; state: ServerScopedState }>('/api/driver/expenses', {
      method: 'POST',
      token,
      body: payload,
    }),

  deleteDriverExpense: (token: string, expenseId: string) =>
    apiRequest<{ ok: boolean; state: ServerScopedState }>(
      `/api/driver/expenses/${encodeURIComponent(expenseId)}`,
      { method: 'DELETE', token }
    ),

  updateDriverCapacity: (
    token: string,
    payload: { occupiedSlots: boolean[]; routeNote?: string }
  ) =>
    apiRequest<{ state: ServerScopedState }>('/api/driver/capacity', {
      method: 'PATCH',
      token,
      body: payload,
    }),

  updateFleetDriverCapacity: (
    token: string,
    driverId: string,
    payload: { occupiedSlots: boolean[]; routeNote?: string }
  ) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/fleet/drivers/${encodeURIComponent(driverId)}/capacity`,
      {
        method: 'PATCH',
        token,
        body: payload,
      }
    ),

  dispatchFleetJob: (
    token: string,
    payload: {
      driverId: string;
      customerName: string;
      customerPhone: string;
      origin: LatLngPoint;
      destination: LatLngPoint;
      distanceKm: number;
      durationMin: number;
      routePath?: { lat: number; lng: number }[];
      agreedPriceTL: number;
      cargoDescription: string;
      cargoWeightLabel?: string;
      whatsappLocationUrl?: string;
      hidePriceFromDriver?: boolean;
      driverInstructionNote?: string;
      requireWaybill?: boolean;
      needsLoadingHelp?: boolean;
      requestedKapakCount?: number;
      nakliyeSpecialty?: NakliyeSpecialty;
      cargoPhotoDataUrl?: string;
    }
  ) =>
    apiRequest<{ booking: ActiveBooking; state: ServerScopedState }>('/api/fleet/dispatch', {
      method: 'POST',
      token,
      body: payload,
    }),

  joinFleetCompany: (token: string, inviteCode: string) =>
    apiRequest<{ ok: boolean; fleetName?: string; state: ServerScopedState }>(
      '/api/driver/join-fleet',
      { method: 'POST', token, body: { inviteCode } }
    ),

  removeDriverFromFleet: (token: string, driverId: string) =>
    apiRequest<{ ok: boolean; state: ServerScopedState }>(
      `/api/fleet/drivers/${encodeURIComponent(driverId)}`,
      { method: 'DELETE', token }
    ),

  updateFleetSettings: (
    token: string,
    payload: {
      fleetSector: FleetSector;
      compensation: FleetCompensationTerms;
      applyToAllDrivers?: boolean;
    }
  ) =>
    apiRequest<{ fleetCompany: FleetCompanyProfile; state: ServerScopedState }>(
      '/api/fleet/settings',
      { method: 'PATCH', token, body: payload }
    ),

  updateFleetDriverTerms: (
    token: string,
    driverId: string,
    payload: {
      compensation: FleetCompensationTerms | null;
    }
  ) =>
    apiRequest<{ ok: boolean; state: ServerScopedState }>(
      `/api/fleet/drivers/${encodeURIComponent(driverId)}/terms`,
      { method: 'PATCH', token, body: payload }
    ),

  updateFleetDocuments: (
    token: string,
    documents: {
      taxPlateName: string;
      tradeRegistryName: string;
      authSignatureName: string;
      transportCertName: string;
      taxPlateDataUrl?: string;
      tradeRegistryDataUrl?: string;
      authSignatureDataUrl?: string;
      transportCertDataUrl?: string;
    }
  ) =>
    apiRequest<{ fleetCompany: FleetCompanyProfile; state: ServerScopedState }>(
      '/api/fleet/documents',
      { method: 'PATCH', token, body: { documents } }
    ),

  approveFleet: (token: string, fleetId: string) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/admin/fleets/${encodeURIComponent(fleetId)}/approve`,
      { method: 'POST', token }
    ),

  rejectFleet: (token: string, fleetId: string, reason: string) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/admin/fleets/${encodeURIComponent(fleetId)}/reject`,
      { method: 'POST', token, body: { reason } }
    ),

  resolveSos: (token: string, alertId: string) =>
    apiRequest<{ state: ServerScopedState }>(
      `/api/admin/sos/${encodeURIComponent(alertId)}/resolve`,
      { method: 'POST', token }
    ),
};

/**
 * Authenticated real-time SSE subscriber using Fetch Streaming + Bearer header
 * (keeps token strictly in JS memory, never in URL query params or localStorage).
 */
export function subscribeToLiveState(
  token: string,
  onState: (state: ServerScopedState) => void,
  onUnauthorized?: () => void
): () => void {
  let closed = false;
  let controller: AbortController | null = null;
  let reconnectTimer: number | null = null;
  let retryDelayMs = 2000;

  const scheduleReconnect = () => {
    if (closed) return;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    reconnectTimer = window.setTimeout(() => {
      void connect();
    }, retryDelayMs);
    retryDelayMs = Math.min(10_000, retryDelayMs + 2000);
  };

  const connect = async () => {
    if (closed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      scheduleReconnect();
      return;
    }

    controller?.abort();
    controller = new AbortController();

    try {
      const response = await fetch('/api/events', {
        method: 'GET',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });

      if (response.status === 401) {
        closed = true;
        onUnauthorized?.();
        return;
      }

      if (!response.ok || !response.body) {
        throw new Error(`Stream error ${response.status}`);
      }

      // Connected cleanly — reset backoff
      retryDelayMs = 2000;

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundaryIdx = buffer.indexOf('\n\n');
        while (boundaryIdx !== -1) {
          const chunk = buffer.slice(0, boundaryIdx);
          buffer = buffer.slice(boundaryIdx + 2);

          const lines = chunk.split('\n');
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trimStart());
            }
          }
          if (dataLines.length > 0) {
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as ServerScopedState;
              if (
                parsed &&
                typeof parsed === 'object' &&
                Array.isArray(parsed.drivers) &&
                Array.isArray(parsed.customers)
              ) {
                onState(parsed);
              }
            } catch {
              // Ignore malformed heartbeat frames
            }
          }
          boundaryIdx = buffer.indexOf('\n\n');
        }
      }
    } catch {
      // Fall through to progressive reconnect
    }

    scheduleReconnect();
  };

  const handleOnline = () => {
    if (closed) return;
    retryDelayMs = 2000;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    void connect();
    void apiClient
      .getState(token)
      .then((state) => {
        if (
          !closed &&
          state &&
          Array.isArray(state.drivers) &&
          Array.isArray(state.customers)
        ) {
          onState(state);
        }
      })
      .catch((err) => {
        if (!closed && err instanceof ApiError && err.status === 401) {
          closed = true;
          onUnauthorized?.();
        }
      });
  };

  window.addEventListener('online', handleOnline);
  void connect();

  // Safety background sync every 6 seconds in case an intermediary proxy buffers SSE chunks
  const fallbackInterval = window.setInterval(() => {
    if (closed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    void apiClient
      .getState(token)
      .then((state) => {
        if (
          !closed &&
          state &&
          Array.isArray(state.drivers) &&
          Array.isArray(state.customers)
        ) {
          onState(state);
        }
      })
      .catch((err) => {
        if (!closed && err instanceof ApiError && err.status === 401) {
          closed = true;
          onUnauthorized?.();
        }
      });
  }, 6000);

  return () => {
    closed = true;
    window.removeEventListener('online', handleOnline);
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    window.clearInterval(fallbackInterval);
    controller?.abort();
  };
}
