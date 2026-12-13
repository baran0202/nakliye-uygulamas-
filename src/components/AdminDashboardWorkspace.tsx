import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  Building2,
  Camera,
  CheckCircle2,
  CreditCard,
  Eye,
  FileCheck2,
  FileText,
  Map as MapIcon,
  Navigation,
  Package,
  PhoneCall,
  Search,
  ShieldAlert,
  Truck,
  Users,
  Wallet,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import {
  ActiveBooking,
  ContractAcceptanceRecord,
  CustomerProfile,
  DRIVER_CATEGORY_LABELS,
  DriverExpenseRecord,
  DriverProfile,
  EXPENSE_CATEGORY_LABELS,
  FLEET_SECTOR_LABELS,
  FleetCompanyProfile,
  formatFleetCompensationSummary,
  NAKLIYE_SPECIALTY_LABELS,
  OpenJobOffer,
  SERVICE_TYPE_LABELS,
  ServiceType,
  SosAlertRecord,
  VEHICLE_CLASS_LABELS,
  VehicleClass,
} from '../types';
import { buildTelHref, formatTL } from '../utils/geoAndValidation';
import { AdminEntityInspectorModal, InspectedEntity } from './AdminEntityInspectorModal';
import { LiveOperationsMap } from './LiveOperationsMap';
import { normalizeCapacityForClass } from './VehicleKapakVisualizer';

interface AdminDashboardWorkspaceProps {
  drivers: DriverProfile[];
  customers: CustomerProfile[];
  fleetCompanies: FleetCompanyProfile[];
  bookings: ActiveBooking[];
  openJobs: OpenJobOffer[];
  expenses: DriverExpenseRecord[];
  activeBooking: ActiveBooking | null;
  sosAlerts: SosAlertRecord[];
  contractRecords: ContractAcceptanceRecord[];
  onApproveDriver: (driverId: string) => void;
  onRejectDriver: (driverId: string, reason: string) => void;
  onApproveFleet?: (fleetId: string) => void;
  onRejectFleet?: (fleetId: string, reason: string) => void;
  onAdminUpdateSubscription: (
    driverId: string,
    status: 'trial' | 'active' | 'expired',
    trialDaysLeft: number
  ) => void;
  onResolveSos: (alertId: string) => void;
}

type AdminTab =
  | 'operations'
  | 'approvals'
  | 'cargos'
  | 'fleets'
  | 'live_map'
  | 'subscriptions'
  | 'discipline'
  | 'sos';

export const AdminDashboardWorkspace: React.FC<AdminDashboardWorkspaceProps> = ({
  drivers,
  customers,
  fleetCompanies,
  bookings,
  openJobs,
  expenses,
  activeBooking,
  sosAlerts,
  contractRecords,
  onApproveDriver,
  onRejectDriver,
  onApproveFleet,
  onRejectFleet,
  onAdminUpdateSubscription,
  onResolveSos,
}) => {
  const [adminTab, setAdminTab] = useState<AdminTab>('operations');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectingFleetId, setRejectingFleetId] = useState<string | null>(null);
  const [rejectFleetReason, setRejectFleetReason] = useState('');
  const [subFilter, setSubFilter] = useState<'all' | 'trial' | 'active' | 'expired'>('all');
  const [discFilter, setDiscFilter] = useState<
    'all' | 'warned' | 'blocked' | 'last_chance' | 'banned'
  >('all');
  const [cargoFilter, setCargoFilter] = useState<'all' | 'active' | 'completed' | 'cancelled'>(
    'all'
  );
  const [cargoSearch, setCargoSearch] = useState('');
  const [directorySearch, setDirectorySearch] = useState('');
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  // 360° Click-to-Inspect Modal State (Driver or Fleet)
  const [inspectedEntity, setInspectedEntity] = useState<InspectedEntity | null>(null);

  // General Live Map State
  const [mapFocusedDriverId, setMapFocusedDriverId] = useState<string | null>(null);
  const [mapSearch, setMapSearch] = useState('');
  const [mapStatusFilter, setMapStatusFilter] = useState<
    'all' | 'online' | 'kurye' | 'taksi' | 'nakliye' | 'paylasimli'
  >('all');
  const [mapFleetFilter, setMapFleetFilter] = useState<string>('all');

  const openDriverInspector = (driverId: string) => {
    setInspectedEntity({ type: 'driver', id: driverId });
  };

  const openFleetInspector = (fleetId: string) => {
    setInspectedEntity({ type: 'fleet', id: fleetId });
  };

  const focusDriverOnGeneralMap = (driverId: string) => {
    setInspectedEntity(null);
    setMapStatusFilter('all');
    setMapFleetFilter('all');
    setMapSearch('');
    setMapFocusedDriverId(driverId);
    setAdminTab('live_map');
  };

  const pendingDrivers = useMemo(
    () => drivers.filter((d) => d.approvalStatus === 'pending'),
    [drivers]
  );

  const pendingFleets = useMemo(
    () => fleetCompanies.filter((f) => f.approvalStatus === 'pending'),
    [fleetCompanies]
  );

  const totalPendingApprovals = pendingDrivers.length + pendingFleets.length;

  const openSosCount = useMemo(
    () => sosAlerts.filter((a) => a.status === 'open').length,
    [sosAlerts]
  );

  const onlineDriversCount = useMemo(
    () =>
      drivers.filter(
        (d) =>
          d.approvalStatus === 'approved' &&
          d.isOnline &&
          !d.fakeGpsDetected &&
          (d.subscriptionStatus === 'active' ||
            (d.subscriptionStatus === 'trial' && d.trialDaysLeft > 0)) &&
          (d.accountStatus === 'active' || d.accountStatus === 'last_chance')
      ).length,
    [drivers]
  );

  const filteredSubDrivers = useMemo(() => {
    const approved = drivers.filter((d) => d.approvalStatus === 'approved');
    if (subFilter === 'all') return approved;
    return approved.filter((d) => d.subscriptionStatus === subFilter);
  }, [drivers, subFilter]);

  const disciplineRows = useMemo(() => {
    const rows = [
      ...customers.map((c) => ({
        id: c.id,
        entityType: 'customer' as const,
        phone: c.phone,
        name: `${c.firstName} ${c.lastName}`,
        role: 'Müşteri',
        warningsCount: c.warningsCount,
        accountStatus: c.accountStatus,
        usedLastChance: c.usedLastChance,
        fakeGps: false,
        lastWarning: c.warningHistory[c.warningHistory.length - 1]?.reason ?? '—',
      })),
      ...drivers.map((d) => ({
        id: d.id,
        entityType: 'driver' as const,
        phone: d.phone,
        name: d.fullName,
        role: DRIVER_CATEGORY_LABELS[d.category],
        warningsCount: d.warningsCount,
        accountStatus: d.accountStatus,
        usedLastChance: d.usedLastChance,
        fakeGps: d.fakeGpsDetected,
        lastWarning: d.warningHistory[d.warningHistory.length - 1]?.reason ?? '—',
      })),
    ];

    if (discFilter === 'all') return rows;
    if (discFilter === 'warned') return rows.filter((r) => r.warningsCount > 0);
    return rows.filter((r) => r.accountStatus === discFilter);
  }, [drivers, customers, discFilter]);

  const kpiTrialCount = drivers.filter(
    (d) => d.approvalStatus === 'approved' && d.subscriptionStatus === 'trial'
  ).length;
  const kpiPaidCount = drivers.filter(
    (d) => d.approvalStatus === 'approved' && d.subscriptionStatus === 'active'
  ).length;
  const kpiDisciplinaryCount =
    drivers.filter((d) => d.accountStatus !== 'active').length +
    customers.filter((c) => c.accountStatus !== 'active').length;

  const cargoStats = useMemo(() => {
    const isFinished = (s: ActiveBooking['status']) =>
      s === 'completed' || s === 'awaiting_rating';
    const completed = bookings.filter((b) => isFinished(b.status));
    const active = bookings.filter(
      (b) => !isFinished(b.status) && b.status !== 'cancelled'
    );
    const totalVolumeTL = bookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((acc, b) => acc + (b.totalPrice || 0), 0);
    const completedVolumeTL = completed.reduce((acc, b) => acc + (b.totalPrice || 0), 0);
    const openOffersCount = openJobs.filter((j) => j.status === 'open').length;
    const totalExpensesTL = expenses.reduce((acc, e) => acc + (e.amountTL || 0), 0);
    return {
      total: bookings.length,
      completedCount: completed.length,
      activeCount: active.length,
      totalVolumeTL,
      completedVolumeTL,
      openOffersCount,
      totalExpensesTL,
    };
  }, [bookings, openJobs, expenses]);

  const ongoingBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.status !== 'completed' && b.status !== 'cancelled'
      ),
    [bookings]
  );

  const branchAnalytics = useMemo(() => {
    const branches: {
      serviceType: ServiceType;
      driverCategories: DriverProfile['category'][];
      label: string;
    }[] = [
      {
        serviceType: 'nakliye',
        driverCategories: ['sehir_ici_nakliye', 'sehirler_arasi_nakliye'],
        label: 'Nakliye & Lojistik',
      },
      { serviceType: 'kurye', driverCategories: ['kurye'], label: 'Kurye & Paket' },
      { serviceType: 'taksi', driverCategories: ['taksi'], label: 'Taksi' },
      {
        serviceType: 'paylasimli',
        driverCategories: ['paylasimli'],
        label: 'Paylaşımlı Yolculuk',
      },
    ];

    return branches.map((br) => {
      const branchDrivers = drivers.filter((d) => br.driverCategories.includes(d.category));
      const onlineCount = branchDrivers.filter(
        (d) => d.approvalStatus === 'approved' && d.isOnline && !d.fakeGpsDetected
      ).length;
      const branchBookings = bookings.filter(
        (b) => b.serviceType === br.serviceType && b.status !== 'cancelled'
      );
      const activeCount = branchBookings.filter(
        (b) => b.status !== 'completed' && b.status !== 'awaiting_rating'
      ).length;
      const completed = branchBookings.filter(
        (b) => b.status === 'completed' || b.status === 'awaiting_rating'
      );
      const revenueTL = branchBookings.reduce((acc, b) => acc + (b.totalPrice || 0), 0);
      const avgFareTL = branchBookings.length > 0 ? Math.round(revenueTL / branchBookings.length) : 0;
      const openOfferCount = openJobs.filter(
        (j) => j.serviceType === br.serviceType && j.status === 'open'
      ).length;

      return {
        ...br,
        totalDrivers: branchDrivers.length,
        onlineCount,
        activeCount,
        completedCount: completed.length,
        totalJobs: branchBookings.length,
        revenueTL,
        avgFareTL,
        openOfferCount,
      };
    });
  }, [drivers, bookings, openJobs]);

  const vehicleClassAnalytics = useMemo(() => {
    const classes: VehicleClass[] = [
      'moto_kurye',
      'panelvan',
      'kamyonet',
      'kamyon',
      'tir',
      'binek_taksi',
    ];
    return classes.map((vc) => {
      const vcDrivers = drivers.filter((d) => d.vehicleClass === vc);
      const online = vcDrivers.filter(
        (d) => d.approvalStatus === 'approved' && d.isOnline
      ).length;
      const vcBookings = bookings.filter(
        (b) => b.vehicleClass === vc && b.status !== 'cancelled'
      );
      const revenueTL = vcBookings.reduce((acc, b) => acc + (b.totalPrice || 0), 0);
      const openOffers = openJobs.filter((j) => j.vehicleClass === vc && j.status === 'open').length;
      return {
        vehicleClass: vc,
        label: VEHICLE_CLASS_LABELS[vc],
        driverCount: vcDrivers.length,
        onlineCount: online,
        bookingCount: vcBookings.length,
        openOffers,
        revenueTL,
      };
    });
  }, [drivers, bookings, openJobs]);

  const fleetSummaries = useMemo(() => {
    return fleetCompanies.map((fc) => {
      const linkedDrivers = drivers.filter((d) => d.fleetCompanyId === fc.id);
      const linkedDriverIds = new Set(linkedDrivers.map((d) => d.id));
      const fleetBookings = bookings.filter(
        (b) => linkedDriverIds.has(b.driverId) && b.status !== 'cancelled'
      );
      const fleetExpenses = expenses.filter((e) => linkedDriverIds.has(e.driverId));
      const revenueTL = fleetBookings.reduce((acc, b) => acc + (b.totalPrice || 0), 0);
      const expenseTL = fleetExpenses.reduce((acc, e) => acc + (e.amountTL || 0), 0);
      const onlineCount = linkedDrivers.filter(
        (d) => d.approvalStatus === 'approved' && d.isOnline
      ).length;
      return {
        company: fc,
        linkedDrivers,
        onlineCount,
        bookingCount: fleetBookings.length,
        revenueTL,
        expenseTL,
        netTL: revenueTL - expenseTL,
      };
    });
  }, [fleetCompanies, drivers, bookings, expenses]);

  const filteredBookings = useMemo(() => {
    const q = cargoSearch.trim().toLocaleLowerCase('tr-TR');
    return bookings.filter((b) => {
      const isFinished = b.status === 'completed' || b.status === 'awaiting_rating';
      if (cargoFilter === 'active' && (isFinished || b.status === 'cancelled')) {
        return false;
      }
      if (cargoFilter === 'completed' && !isFinished) return false;
      if (cargoFilter === 'cancelled' && b.status !== 'cancelled') return false;
      if (!q) return true;
      const haystack = [
        b.customerName,
        b.driverName,
        b.driverPlate,
        b.origin.label,
        b.destination.label,
        b.requestDetailsSummary,
        SERVICE_TYPE_LABELS[b.serviceType],
      ]
        .join(' ')
        .toLocaleLowerCase('tr-TR');
      return haystack.includes(q);
    });
  }, [bookings, cargoFilter, cargoSearch]);

  const filteredDirectoryDrivers = useMemo(() => {
    const q = directorySearch.trim().toLocaleLowerCase('tr-TR');
    if (!q) return drivers;
    return drivers.filter((d) =>
      [
        d.fullName,
        d.vehicle.plate,
        d.phone,
        d.fleetCompanyName ?? '',
        DRIVER_CATEGORY_LABELS[d.category],
        VEHICLE_CLASS_LABELS[d.vehicleClass],
      ]
        .join(' ')
        .toLocaleLowerCase('tr-TR')
        .includes(q)
    );
  }, [drivers, directorySearch]);

  const filteredDirectoryFleets = useMemo(() => {
    const q = directorySearch.trim().toLocaleLowerCase('tr-TR');
    if (!q) return fleetCompanies;
    return fleetCompanies.filter((f) =>
      [f.companyName, f.contactName, f.phone, f.inviteCode, FLEET_SECTOR_LABELS[f.fleetSector ?? 'karma']]
        .join(' ')
        .toLocaleLowerCase('tr-TR')
        .includes(q)
    );
  }, [fleetCompanies, directorySearch]);

  const filteredMapDrivers = useMemo(() => {
    const q = mapSearch.trim().toLocaleLowerCase('tr-TR');
    return drivers.filter((d) => {
      if (d.accountStatus === 'banned') return false;
      if (mapStatusFilter === 'online' && !d.isOnline) return false;
      if (mapStatusFilter === 'kurye' && d.category !== 'kurye') return false;
      if (mapStatusFilter === 'taksi' && d.category !== 'taksi') return false;
      if (mapStatusFilter === 'paylasimli' && d.category !== 'paylasimli') return false;
      if (
        mapStatusFilter === 'nakliye' &&
        d.category !== 'sehir_ici_nakliye' &&
        d.category !== 'sehirler_arasi_nakliye'
      ) {
        return false;
      }
      if (mapFleetFilter !== 'all' && d.fleetCompanyId !== mapFleetFilter) return false;
      if (!q) return true;
      return [
        d.fullName,
        d.vehicle.plate,
        d.phone,
        d.fleetCompanyName ?? '',
        DRIVER_CATEGORY_LABELS[d.category],
      ]
        .join(' ')
        .toLocaleLowerCase('tr-TR')
        .includes(q);
    });
  }, [drivers, mapSearch, mapStatusFilter, mapFleetFilter]);

  const getStatusLabel = (status: ActiveBooking['status']) => {
    switch (status) {
      case 'pending_driver':
        return { text: 'Şoför Onayı Bekliyor', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
      case 'driver_en_route':
        return { text: 'Şoför Yolda', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' };
      case 'arrived_pickup':
        return { text: 'Alış Noktasında', cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' };
      case 'in_progress':
        return { text: 'Taşıma Devam Ediyor', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
      case 'awaiting_rating':
        return { text: 'Teslim Edildi (Puanlama)', cls: 'bg-[#D4AF37]/15 text-[#E5C158] border-[#D4AF37]/35' };
      case 'completed':
        return { text: 'Tamamlandı', cls: 'bg-white/10 text-zinc-200 border-white/15' };
      case 'cancelled':
        return { text: 'İptal / Reddedildi', cls: 'bg-red-500/15 text-red-300 border-red-500/30' };
      default:
        return { text: status, cls: 'bg-white/10 text-zinc-300 border-white/15' };
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 text-[#F5F5F7]">
      {/* Header & KPI Row */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#D4AF37]">
              KARGA YÖNETİM MERKEZİ
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5">
              KARGA Yönetim (Admin) Kontrol Paneli
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Herhangi bir şoför veya filo adına tıklayarak tüm işleri, fotoğrafları, evrakları, canlı konumu inceleyin ve tek tıkla arayın.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setAdminTab('live_map')}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E5C158] hover:brightness-110 text-[#09090B] text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shadow-[0_8px_24px_rgba(212,175,55,0.22)]"
            >
              <MapIcon className="w-4 h-4" />
              Genel Canlı Harita ({drivers.length})
            </button>
            {openSosCount > 0 && (
              <button
                type="button"
                onClick={() => setAdminTab('sos')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap"
              >
                <AlertOctagon className="w-4 h-4" />
                {openSosCount} Açık SOS
              </button>
            )}
          </div>
        </div>

        {/* Clean 4-Column VIP KPI Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#111114] border border-white/10 rounded-2xl p-4">
            <div className="text-xs text-zinc-400">Evrak Onayı Bekleyen</div>
            <div className="text-2xl font-extrabold font-mono text-[#E5C158] mt-1 tabular-nums">
              {totalPendingApprovals}
            </div>
            <div className="text-[11px] text-zinc-400 mt-1">
              {pendingDrivers.length} şoför · {pendingFleets.length} filo şirketi
            </div>
          </div>

          <div className="bg-[#111114] border border-white/10 rounded-2xl p-4">
            <div className="text-xs text-zinc-400">Haritada Aktif Şoför / Yükler</div>
            <div className="text-2xl font-extrabold font-mono text-[#00D256] mt-1 tabular-nums">
              {onlineDriversCount}
            </div>
            <div className="text-[11px] text-zinc-400 mt-1">
              {cargoStats.total} kayıtlı yük · {formatTL(cargoStats.totalVolumeTL)} hacim
            </div>
          </div>

          <div className="bg-[#111114] border border-white/10 rounded-2xl p-4">
            <div className="text-xs text-zinc-400">Abonelik Dağılımı</div>
            <div className="text-2xl font-extrabold font-mono text-white mt-1 tabular-nums">
              {kpiTrialCount} / {kpiPaidCount}
            </div>
            <div className="text-[11px] text-zinc-400 mt-1">
              Deneme (60g) · 500 TL Ödeyen
            </div>
          </div>

          <div className="bg-[#111114] border border-white/10 rounded-2xl p-4">
            <div className="text-xs text-zinc-400">Bloke / Son Hak / Ban</div>
            <div className="text-2xl font-extrabold font-mono text-amber-400 mt-1 tabular-nums">
              {kpiDisciplinaryCount}
            </div>
            <div className="text-[11px] text-zinc-400 mt-1">
              Açık SOS: <span className="font-mono font-bold text-red-400">{openSosCount}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Admin Sub-Navigation Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            {
              id: 'operations',
              label: 'Tüm Operasyon & Branş Analizi',
              icon: <BarChart3 className="w-4 h-4" />,
            },
            {
              id: 'live_map',
              label: `Genel Canlı Harita (${drivers.length})`,
              icon: <MapIcon className="w-4 h-4" />,
            },
            {
              id: 'approvals',
              label: `Evrak Onayları (${totalPendingApprovals})`,
              icon: <FileCheck2 className="w-4 h-4" />,
            },
            {
              id: 'cargos',
              label: `Yükler & Fotoğraflar (${bookings.length})`,
              icon: <Package className="w-4 h-4" />,
            },
            {
              id: 'fleets',
              label: `Filo Şirketleri (${fleetCompanies.length})`,
              icon: <Building2 className="w-4 h-4" />,
            },
            {
              id: 'subscriptions',
              label: 'Abonelikler',
              icon: <CreditCard className="w-4 h-4" />,
            },
            {
              id: 'discipline',
              label: 'Disiplin & Ban',
              icon: <ShieldAlert className="w-4 h-4" />,
            },
            {
              id: 'sos',
              label: `SOS (${openSosCount})`,
              icon: <AlertTriangle className="w-4 h-4" />,
            },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setAdminTab(item.id)}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 border ${
              adminTab === item.id
                ? 'bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#09090B] border-[#E5C158] shadow-[0_6px_18px_rgba(212,175,55,0.2)]'
                : 'bg-[#111114] text-zinc-300 border-white/10 hover:bg-[#18181E] hover:text-white'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 0: COMPLETE OPERATIONS & BRANCH ANALYTICS COMMAND CENTER */}
      {adminTab === 'operations' && (
        <div className="space-y-5">
          {/* Platform-wide Operations & Accounting Balance */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-gradient-to-br from-[#16161C] to-[#0E0E12] border border-[#D4AF37]/30 rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-semibold text-[#E5C158] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#00D256]" />
                Toplam Operasyon Hacmi
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#00D256] tabular-nums">
                {formatTL(cargoStats.totalVolumeTL)}
              </div>
              <div className="text-[11px] text-zinc-400">
                {cargoStats.activeCount} canlı · {cargoStats.completedCount} biten ·{' '}
                {cargoStats.openOffersCount} açık teklif
              </div>
            </div>

            <div className="bg-[#111114] border border-white/10 rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#E5C158]" />
                Şoför Ön Muhasebe Giderleri
              </div>
              <div className="text-2xl font-extrabold font-mono text-white tabular-nums">
                {formatTL(cargoStats.totalExpensesTL)}
              </div>
              <div className="text-[11px] text-zinc-400">
                {expenses.length} kayıtlı gider kalemi
              </div>
            </div>

            <div className="bg-[#111114] border border-white/10 rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#00D256]" />
                Filo Şirketleri
              </div>
              <div className="text-2xl font-extrabold font-mono text-white tabular-nums">
                {fleetCompanies.length}
              </div>
              <div className="text-[11px] text-zinc-400">
                {drivers.filter((d) => Boolean(d.fleetCompanyId)).length} şoför filoya bağlı
              </div>
            </div>

            <div className="bg-[#111114] border border-white/10 rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-sky-400" />
                Kayıtlı Kullanıcılar
              </div>
              <div className="text-2xl font-extrabold font-mono text-white tabular-nums">
                {customers.length + drivers.length}
              </div>
              <div className="text-[11px] text-zinc-400">
                {customers.length} müşteri · {drivers.length} şoför
              </div>
            </div>
          </div>

          {/* QUICK 360° DIRECTORY: CLICK ANY DRIVER OR FLEET NAME TO INSPECT & CALL */}
          <div className="bg-[#111114] border border-[#D4AF37]/25 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#E5C158]" />
                  Şoför &amp; Filo 360° Hızlı Erişim Rehberi
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  İsme tıklayarak tüm işlerini, yük fotoğraflarını, evraklarını ve anlık konumunu inceleyin veya direkt arayın.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                  placeholder="Şoför, filo, plaka veya telefon ara..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#18181E] border border-white/12 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* All Drivers Quick Cards */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-300">
                  Şoförler / Kuryeler / Taksiler ({filteredDirectoryDrivers.length})
                </div>
                {filteredDirectoryDrivers.length === 0 ? (
                  <div className="text-xs text-zinc-500 py-5 text-center bg-[#16161C] rounded-xl border border-dashed border-white/10">
                    Aramayla eşleşen şoför bulunamadı.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {filteredDirectoryDrivers.map((d) => {
                      const dJobs = bookings.filter((b) => b.driverId === d.id).length;
                      return (
                        <div
                          key={d.id}
                          className="p-3 rounded-xl bg-[#16161C] border border-white/10 hover:border-[#D4AF37]/40 transition-colors flex items-center justify-between gap-2.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => openDriverInspector(d.id)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                          >
                            {d.profilePhotoUrl ? (
                              <img
                                src={d.profilePhotoUrl}
                                alt={d.fullName}
                                className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-[#22222B] text-[#E5C158] font-extrabold flex items-center justify-center shrink-0 border border-[#D4AF37]/30">
                                {d.fullName.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-extrabold text-white group-hover:text-[#E5C158] underline decoration-white/25 underline-offset-2 truncate">
                                  {d.fullName}
                                </span>
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    d.isOnline ? 'bg-[#00D256]' : 'bg-zinc-500'
                                  }`}
                                />
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                <span className="font-mono text-zinc-200">{d.vehicle.plate}</span> ·{' '}
                                {DRIVER_CATEGORY_LABELS[d.category]} · {dJobs} iş
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => focusDriverOnGeneralMap(d.id)}
                              title="Canlı haritada odakla"
                              className="w-9 h-9 rounded-xl bg-[#1E1E26] hover:bg-[#282834] border border-white/10 text-[#E5C158] inline-flex items-center justify-center"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                            </button>
                            {d.phone && (
                              <a
                                href={buildTelHref(d.phone)}
                                title={`${d.fullName} direkt ara`}
                                className="min-h-[36px] px-2.5 rounded-xl bg-[#00B248] hover:bg-[#009e40] text-white font-bold inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Ara</span>
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* All Fleet Companies Quick Cards */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-300">
                  Filo Şirketleri ({filteredDirectoryFleets.length})
                </div>
                {filteredDirectoryFleets.length === 0 ? (
                  <div className="text-xs text-zinc-500 py-5 text-center bg-[#16161C] rounded-xl border border-dashed border-white/10">
                    Aramayla eşleşen filo şirketi bulunamadı.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {filteredDirectoryFleets.map((fc) => {
                      const fleetDriverCount = drivers.filter((d) => d.fleetCompanyId === fc.id).length;
                      return (
                        <div
                          key={fc.id}
                          className="p-3 rounded-xl bg-[#16161C] border border-white/10 hover:border-[#D4AF37]/40 transition-colors flex items-center justify-between gap-2.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => openFleetInspector(fc.id)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                          >
                            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#E5C158] flex items-center justify-center shrink-0">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-extrabold text-white group-hover:text-[#E5C158] underline decoration-white/25 underline-offset-2 truncate">
                                {fc.companyName}
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                {FLEET_SECTOR_LABELS[fc.fleetSector ?? 'karma']} · {fleetDriverCount} araç ·{' '}
                                <span className="font-mono text-zinc-300">{fc.contactName}</span>
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openFleetInspector(fc.id)}
                              className="min-h-[36px] px-2.5 rounded-xl bg-[#1E1E26] hover:bg-[#282834] border border-[#D4AF37]/30 text-[#E5C158] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>İncele</span>
                            </button>
                            {fc.phone && (
                              <a
                                href={buildTelHref(fc.phone)}
                                title={`${fc.companyName} direkt ara`}
                                className="min-h-[36px] px-2.5 rounded-xl bg-[#00B248] hover:bg-[#009e40] text-white font-bold inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Ara</span>
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Branch-by-Branch Analytics Table */}
          <div className="bg-[#111114] border border-white/10 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Branş Bazlı Operasyon &amp; Gelir Analizi
                </h2>
                <p className="text-xs text-zinc-400">
                  Nakliye, Kurye, Taksi ve Paylaşımlı branşlarının anlık şoför, iş hacmi ve ortalama ücret kırılımı
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#16161C] border-b border-white/10 text-zinc-400">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Branş</th>
                    <th className="py-3 px-4 font-semibold text-right">Çevrimiçi / Toplam Şoför</th>
                    <th className="py-3 px-4 font-semibold text-right">Aktif İş</th>
                    <th className="py-3 px-4 font-semibold text-right">Açık İlan</th>
                    <th className="py-3 px-4 font-semibold text-right">Tamamlanan</th>
                    <th className="py-3 px-4 font-semibold text-right">Ortalama Ücret</th>
                    <th className="py-3 px-4 font-semibold text-right">Toplam Hacim</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {branchAnalytics.map((br) => (
                    <tr key={br.serviceType} className="hover:bg-white/[0.03]">
                      <td className="py-3 px-4 font-bold text-white whitespace-nowrap">
                        {br.label}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-300">
                        <span className="font-bold text-[#00D256]">{br.onlineCount}</span> /{' '}
                        {br.totalDrivers}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-sky-400 tabular-nums">
                        {br.activeCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#E5C158] tabular-nums">
                        {br.openOfferCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-zinc-300 tabular-nums">
                        {br.completedCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-zinc-300 tabular-nums">
                        {formatTL(br.avgFareTL)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-extrabold text-white tabular-nums">
                        {formatTL(br.revenueTL)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vehicle Class Distribution Grid */}
          <div className="bg-[#111114] border border-white/10 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#E5C158]" />
                  Araç Klasmanı Dağılımı (Sıkı Eşleşme)
                </h3>
                <p className="text-xs text-zinc-400">
                  Her şoför yalnızca kendi klasmanındaki ilan ve talepleri görür (Moto Kurye → TIR)
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {vehicleClassAnalytics.map((vc) => (
                <div
                  key={vc.vehicleClass}
                  className="bg-[#16161C] border border-white/10 rounded-2xl p-3 space-y-1"
                >
                  <div className="text-[11px] font-extrabold text-white truncate">
                    {vc.label}
                  </div>
                  <div className="text-xs text-zinc-400 font-mono tabular-nums">
                    Şoför: <strong className="text-[#00D256]">{vc.onlineCount}</strong>/{vc.driverCount}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono tabular-nums">
                    İş: <strong className="text-zinc-200">{vc.bookingCount}</strong> · Açık: {vc.openOffers}
                  </div>
                  <div className="text-xs font-mono font-extrabold text-[#E5C158] tabular-nums pt-0.5 border-t border-white/10">
                    {formatTL(vc.revenueTL)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Live All-Operations Activity Feed */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#111114] border border-white/10 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-white">
                  Canlı Operasyon Akışı (Son Taşımalar &amp; İlanlar)
                </h3>
                <button
                  type="button"
                  onClick={() => setAdminTab('cargos')}
                  className="text-xs font-bold text-[#E5C158] hover:underline"
                >
                  Tümünü Gör →
                </button>
              </div>
              {bookings.length === 0 && openJobs.length === 0 ? (
                <div className="text-xs text-zinc-500 py-6 text-center bg-[#16161C] rounded-xl border border-dashed border-white/10">
                  Henüz canlı operasyon akışı oluşmadı.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {bookings.slice(0, 8).map((b) => {
                    const badge = getStatusLabel(b.status);
                    return (
                      <div
                        key={b.id}
                        className="p-3 rounded-xl bg-[#16161C] border border-white/10 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${badge.cls}`}
                            >
                              {badge.text}
                            </span>
                            <span className="font-bold text-zinc-200 truncate">
                              {b.customerName} →{' '}
                            </span>
                            <button
                              type="button"
                              onClick={() => openDriverInspector(b.driverId)}
                              className="font-extrabold text-[#E5C158] hover:underline truncate"
                            >
                              {b.driverName}
                            </button>
                            {b.vehicleClass && (
                              <span className="px-1.5 py-0.5 rounded bg-white/8 border border-white/10 text-[10px] font-semibold text-zinc-300">
                                {VEHICLE_CLASS_LABELS[b.vehicleClass]}
                              </span>
                            )}
                            {b.nakliyeSpecialty && (
                              <span className="text-[10px] font-semibold text-zinc-400">
                                · {NAKLIYE_SPECIALTY_LABELS[b.nakliyeSpecialty]}
                              </span>
                            )}
                            {b.sourceType === 'fleet_dispatch' && (
                              <span className="px-1.5 py-0.5 rounded bg-[#D4AF37]/20 text-[#E5C158] border border-[#D4AF37]/30 text-[10px] font-bold">
                                Filo Dış İş Emri
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {b.origin.label} → {b.destination.label} ({b.distanceKm.toFixed(1)} km)
                          </div>
                        </div>
                        <div className="font-mono font-extrabold text-[#00D256] shrink-0 tabular-nums">
                          {formatTL(b.totalPrice)}
                        </div>
                      </div>
                    );
                  })}
                  {openJobs
                    .filter((j) => j.status === 'open')
                    .slice(0, 5)
                    .map((j) => (
                      <div
                        key={j.id}
                        className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/35">
                              Açık Teklif
                            </span>
                            <span className="font-bold text-white truncate">
                              {j.customerName} ·{' '}
                              {j.vehicleClass
                                ? VEHICLE_CLASS_LABELS[j.vehicleClass]
                                : SERVICE_TYPE_LABELS[j.serviceType]}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {j.origin.label} → {j.destination.label}
                          </div>
                        </div>
                        <div className="font-mono font-extrabold text-[#E5C158] shrink-0 tabular-nums">
                          {formatTL(j.offeredPriceTL)}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="bg-[#111114] border border-white/10 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-white">
                Şoför Ön Muhasebe Gider Akışı ({expenses.length})
              </h3>
              {expenses.length === 0 ? (
                <div className="text-xs text-zinc-500 py-6 text-center bg-[#16161C] rounded-xl border border-dashed border-white/10">
                  Şoförler henüz isteğe bağlı gider kaydı girmedi.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {expenses.slice(0, 12).map((exp) => {
                    const expDriver = drivers.find((d) => d.id === exp.driverId);
                    return (
                      <div
                        key={exp.id}
                        className="p-3 rounded-xl bg-[#16161C] border border-white/10 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {exp.receiptPhotoDataUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: exp.receiptPhotoDataUrl!,
                                  title: `${expDriver ? expDriver.fullName : 'Şoför'} — ${EXPENSE_CATEGORY_LABELS[exp.category]} Fişi (${formatTL(exp.amountTL)})`,
                                })
                              }
                              title="Fiş fotoğrafını büyüt"
                              className="w-10 h-10 rounded-lg overflow-hidden border border-white/15 shrink-0"
                            >
                              <img
                                src={exp.receiptPhotoDataUrl}
                                alt="Gider fişi"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">
                              {expDriver ? (
                                <button
                                  type="button"
                                  onClick={() => openDriverInspector(expDriver.id)}
                                  className="text-[#E5C158] hover:underline font-extrabold"
                                >
                                  {expDriver.fullName}
                                </button>
                              ) : (
                                'Şoför'
                              )}{' '}
                              ·{' '}
                              <span className="text-amber-300">
                                {EXPENSE_CATEGORY_LABELS[exp.category]}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              {exp.description || 'Açıklama yok'} · {exp.dateKey}
                            </div>
                          </div>
                        </div>
                        <div className="font-mono font-extrabold text-red-400 shrink-0 tabular-nums">
                          -{formatTL(exp.amountTL)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: FLEET COMPANIES OVERSIGHT */}
      {adminTab === 'fleets' && (
        <div className="space-y-4">
          {fleetSummaries.length === 0 ? (
            <div className="bg-[#111114] border border-white/10 rounded-2xl p-8 text-center space-y-2">
              <Building2 className="w-8 h-8 text-zinc-500 mx-auto" />
              <div className="text-sm font-bold text-white">
                Henüz kayıtlı filo şirketi bulunmuyor.
              </div>
              <p className="text-xs text-zinc-400">
                Filo şirketleri kayıt olduğunda davet kodları, bağlı şoförleri ve gelir-gider dengesi anlık burada görünür.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {fleetSummaries.map(
                ({ company, linkedDrivers, onlineCount, bookingCount, revenueTL, expenseTL, netTL }) => (
                  <div
                    key={company.id}
                    className="bg-[#111114] border border-white/10 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/10">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openFleetInspector(company.id)}
                            className="text-base font-extrabold text-[#E5C158] hover:underline text-left"
                          >
                            {company.companyName}
                          </button>
                          <span
                            className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold border ${
                              company.approvalStatus === 'approved'
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-[#00D256]'
                                : company.approvalStatus === 'rejected'
                                ? 'bg-red-500/15 border-red-500/30 text-red-300'
                                : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                            }`}
                          >
                            {company.approvalStatus === 'approved'
                              ? 'Onaylı Filo ✓'
                              : company.approvalStatus === 'rejected'
                              ? 'Reddedildi'
                              : 'Onay Bekliyor'}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-lg bg-[#1A1A22] border border-[#D4AF37]/30 text-[#E5C158] text-xs font-extrabold">
                            {FLEET_SECTOR_LABELS[company.fleetSector ?? 'karma']}
                          </span>
                          <span
                            data-no-translate="true"
                            className="px-2.5 py-0.5 rounded-lg bg-white/10 text-white font-mono text-xs font-bold"
                          >
                            Kod: {company.inviteCode}
                          </span>
                          {company.compensation && company.compensation.model !== 'none' && (
                            <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[#00D256] text-xs font-bold">
                              {formatFleetCompensationSummary(company.compensation)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>
                            Yetkili: <strong className="text-white">{company.contactName}</strong> · Tel:{' '}
                            <span className="font-mono text-zinc-200">{company.phone}</span>
                          </span>
                          {company.taxNumber && <span>· Vergi No: {company.taxNumber}</span>}
                          {company.compensation?.note && <span>· Not: {company.compensation.note}</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-2.5">
                          <button
                            type="button"
                            onClick={() => openFleetInspector(company.id)}
                            className="min-h-[36px] px-3 py-1 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#09090B] text-xs font-extrabold inline-flex items-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            360° Filo &amp; Tüm İşleri İncele
                          </button>
                          {company.phone && (
                            <a
                              href={buildTelHref(company.phone)}
                              className="min-h-[36px] px-3 py-1 rounded-xl bg-[#00B248] hover:bg-[#009e40] text-white text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                              Yetkiliyi Ara
                            </a>
                          )}
                          {company.approvalStatus !== 'approved' && onApproveFleet && onRejectFleet && (
                            <>
                              <button
                                type="button"
                                onClick={() => onApproveFleet(company.id)}
                                className="min-h-[36px] px-3 py-1 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Filoyu Onayla
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setRejectingFleetId(rejectingFleetId === company.id ? null : company.id)
                                }
                                className="min-h-[36px] px-3 py-1 rounded-xl border border-red-500/40 text-red-300 hover:bg-red-500/15 text-xs font-bold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reddet
                              </button>
                            </>
                          )}
                        </div>
                        {rejectingFleetId === company.id && onRejectFleet && (
                          <div className="flex flex-col sm:flex-row gap-2 bg-red-500/10 border border-red-500/30 rounded-xl p-2.5 mt-2">
                            <input
                              type="text"
                              value={rejectFleetReason}
                              onChange={(e) => setRejectFleetReason(e.target.value)}
                              placeholder="Reddetme gerekçesi (örn: Vergi levhası eksik)..."
                              className="flex-1 min-h-[38px] px-3 rounded-lg border border-red-500/40 bg-[#09090B] text-xs text-white placeholder:text-zinc-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onRejectFleet(
                                  company.id,
                                  rejectFleetReason.trim() || 'Kurumsal filo evrakları eksik veya okunaksız.'
                                );
                                setRejectingFleetId(null);
                                setRejectFleetReason('');
                              }}
                              className="min-h-[38px] px-3.5 rounded-lg bg-red-600 text-white text-xs font-bold whitespace-nowrap"
                            >
                              Reddetmeyi Onayla
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 shrink-0 text-center">
                        <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2">
                          <div className="text-[10px] font-semibold text-emerald-300">Gelir</div>
                          <div className="text-xs font-mono font-extrabold text-[#00D256] tabular-nums">
                            {formatTL(revenueTL)}
                          </div>
                        </div>
                        <div className="bg-red-500/10 border border-red-500/25 rounded-xl px-3 py-2">
                          <div className="text-[10px] font-semibold text-red-300">Gider</div>
                          <div className="text-xs font-mono font-extrabold text-red-400 tabular-nums">
                            {formatTL(expenseTL)}
                          </div>
                        </div>
                        <div className="bg-[#16161C] border border-white/10 rounded-xl px-3 py-2">
                          <div className="text-[10px] font-semibold text-zinc-400">Net</div>
                          <div className="text-xs font-mono font-extrabold text-white tabular-nums">
                            {formatTL(netTL)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-bold text-zinc-300">
                        Bağlı Şoförler ({linkedDrivers.length} şoför · {onlineCount} çevrimiçi ·{' '}
                        {bookingCount} taşıma)
                      </div>
                      {linkedDrivers.length === 0 ? (
                        <div className="text-xs text-zinc-500 bg-[#16161C] rounded-xl p-3 border border-dashed border-white/10">
                          Bu filoya henüz şoför bağlanmadı.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {linkedDrivers.map((d) => {
                            const cap = normalizeCapacityForClass(d.vehicleClass, d.capacityState);
                            const emptyKapak = cap.occupiedSlots.filter((o) => !o).length;
                            return (
                              <div
                                key={d.id}
                                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#16161C] border border-white/10 hover:border-[#D4AF37]/40 transition-colors text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={() => openDriverInspector(d.id)}
                                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                                >
                                  {d.profilePhotoUrl ? (
                                    <img
                                      src={d.profilePhotoUrl}
                                      alt={d.fullName}
                                      className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-full bg-[#22222B] text-[#E5C158] font-extrabold flex items-center justify-center shrink-0">
                                      {d.fullName.charAt(0).toUpperCase()}
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <div className="font-bold text-white group-hover:text-[#E5C158] underline decoration-white/20 underline-offset-2 truncate">
                                      {d.fullName}
                                    </div>
                                    <div className="text-[11px] text-zinc-400 truncate">
                                      {VEHICLE_CLASS_LABELS[d.vehicleClass]} ·{' '}
                                      <span className="font-mono text-zinc-200">{d.vehicle.plate}</span>
                                    </div>
                                    <div className="text-[10px] font-semibold text-zinc-400">
                                      {d.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'} ·{' '}
                                      <span className="font-mono text-[#00D256]">
                                        {emptyKapak}/{cap.totalKapak} {cap.unitLabel} Boş
                                      </span>
                                    </div>
                                  </div>
                                </button>
                                {d.phone && (
                                  <a
                                    href={buildTelHref(d.phone)}
                                    title={`${d.fullName} ara`}
                                    className="w-8 h-8 rounded-lg bg-[#00B248] hover:bg-[#009e40] text-white inline-flex items-center justify-center shrink-0"
                                  >
                                    <PhoneCall className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: FLEET & DRIVER DOCUMENT APPROVALS */}
      {adminTab === 'approvals' && (
        <div className="space-y-5">
          {/* Pending Fleet Companies Corporate Document Verification */}
          {pendingFleets.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                <Building2 className="w-4 h-4 text-[#E5C158]" />
                <span>Onay Bekleyen Filo Şirketleri ({pendingFleets.length})</span>
              </div>
              {pendingFleets.map((fl) => (
                <div
                  key={fl.id}
                  className="bg-[#111114] border border-amber-500/40 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-white/10">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-extrabold">
                          Filo Başvurusu
                        </span>
                        <button
                          type="button"
                          onClick={() => openFleetInspector(fl.id)}
                          className="text-base font-extrabold text-[#E5C158] hover:underline"
                        >
                          {fl.companyName}
                        </button>
                        <span className="px-2 py-0.5 rounded-lg bg-white/10 text-zinc-200 text-[11px] font-bold">
                          {FLEET_SECTOR_LABELS[fl.fleetSector ?? 'karma']}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-400 mt-1">
                        Yetkili: <strong className="text-white">{fl.contactName}</strong> · Tel:{' '}
                        <span className="font-mono text-zinc-200">{fl.phone}</span> · Vergi No:{' '}
                        <span className="font-mono text-zinc-200">{fl.taxNumber}</span> · Başvuru: {fl.createdAt}
                      </div>
                    </div>

                    {onApproveFleet && onRejectFleet && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {fl.phone && (
                          <a
                            href={buildTelHref(fl.phone)}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#18181E] border border-white/15 text-white hover:border-[#D4AF37]/40 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <PhoneCall className="w-4 h-4 text-[#00D256]" />
                            Ara
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onApproveFleet(fl.id)}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Filo Evraklarını Onayla &amp; Aktifleştir
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRejectingFleetId(rejectingFleetId === fl.id ? null : fl.id)
                          }
                          className="min-h-[44px] px-4 py-2 rounded-xl border border-red-500/40 text-red-300 hover:bg-red-500/15 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <XCircle className="w-4 h-4" />
                          Reddet
                        </button>
                      </div>
                    )}
                  </div>

                  {rejectingFleetId === fl.id && onRejectFleet && (
                    <div className="flex flex-col sm:flex-row gap-2 bg-red-500/10 border border-red-500/30 rounded-xl p-3">
                      <input
                        type="text"
                        value={rejectFleetReason}
                        onChange={(e) => setRejectFleetReason(e.target.value)}
                        placeholder="Filo reddetme gerekçesini yazın (örn: Vergi levhası güncel değil)..."
                        className="flex-1 min-h-[40px] px-3 rounded-lg border border-red-500/40 bg-[#09090B] text-xs text-white placeholder:text-zinc-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onRejectFleet(
                            fl.id,
                            rejectFleetReason.trim() || 'Kurumsal filo evrakları eksik veya okunaksız.'
                          );
                          setRejectingFleetId(null);
                          setRejectFleetReason('');
                        }}
                        className="min-h-[40px] px-4 rounded-lg bg-red-600 text-white text-xs font-bold whitespace-nowrap"
                      >
                        Reddetmeyi Onayla
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs font-bold text-zinc-300">
                      Yüklenen Zorunlu Kurumsal Filo Belgeleri (4 Belge)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                      {(
                        [
                          {
                            label: 'Vergi Levhası',
                            name: fl.documents?.taxPlateName,
                            url: fl.documents?.taxPlateDataUrl,
                          },
                          {
                            label: 'Ticaret Sicil / Oda Kaydı',
                            name: fl.documents?.tradeRegistryName,
                            url: fl.documents?.tradeRegistryDataUrl,
                          },
                          {
                            label: 'İmza Sirküleri & Yetkili Kimlik',
                            name: fl.documents?.authSignatureName,
                            url: fl.documents?.authSignatureDataUrl,
                          },
                          {
                            label: 'Taşıma Yetki Belgesi',
                            name: fl.documents?.transportCertName,
                            url: fl.documents?.transportCertDataUrl,
                          },
                        ] as const
                      ).map((docItem) => (
                        <div
                          key={docItem.label}
                          className="p-3 rounded-xl bg-[#16161C] border border-white/10 space-y-1.5"
                        >
                          <div className="font-bold text-white">{docItem.label}</div>
                          <div className="font-mono text-[11px] text-zinc-400 truncate">
                            {docItem.name || 'Eksik'}
                          </div>
                          {docItem.url?.startsWith('data:image/') ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: docItem.url!,
                                  title: `${fl.companyName} — ${docItem.label}`,
                                })
                              }
                              className="text-[11px] font-bold text-[#E5C158] hover:underline inline-flex items-center gap-1"
                            >
                              <ZoomIn className="w-3.5 h-3.5" />
                              Görseli İncele
                            </button>
                          ) : docItem.url ? (
                            <a
                              href={docItem.url}
                              download={docItem.name || 'belge.pdf'}
                              className="text-[11px] font-bold text-[#E5C158] hover:underline inline-flex items-center gap-1"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              PDF İndir / Aç
                            </a>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {pendingDrivers.length === 0 && pendingFleets.length === 0 ? (
            <div className="bg-[#111114] border border-white/10 rounded-2xl p-8 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-[#00D256] mx-auto" />
              <div className="text-sm font-bold text-white">
                Onay bekleyen yeni şoför veya filo başvurusu bulunmuyor.
              </div>
              <p className="text-xs text-zinc-400">
                Yeni şoför ve filo şirketi başvuruları yapıldığında evrak inceleme ve onay için anlık olarak burada listelenir.
              </p>
            </div>
          ) : pendingDrivers.length === 0 ? null : (
            <div className="space-y-4">
              {pendingDrivers.map((d) => (
                <div
                  key={d.id}
                  className="bg-[#111114] border border-white/10 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-white/10">
                    <div className="flex items-start gap-3">
                      {d.profilePhotoUrl ? (
                        <img
                          src={d.profilePhotoUrl}
                          alt={d.fullName}
                          className="w-12 h-12 rounded-2xl object-cover border border-white/15 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-2xl bg-[#22222B] text-[#E5C158] font-extrabold text-sm flex items-center justify-center shrink-0">
                          {d.fullName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openDriverInspector(d.id)}
                            className="text-base font-extrabold text-[#E5C158] hover:underline text-left"
                          >
                            {d.fullName}
                          </button>
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[#00D256] text-[11px] font-bold">
                            {VEHICLE_CLASS_LABELS[d.vehicleClass]}
                          </span>
                          {d.fleetCompanyName && d.fleetCompanyId && (
                            <button
                              type="button"
                              onClick={() => openFleetInspector(d.fleetCompanyId!)}
                              className="px-2 py-0.5 rounded-lg bg-white/8 border border-white/12 text-zinc-200 hover:text-[#E5C158] text-[11px] font-semibold"
                            >
                              Filo: {d.fleetCompanyName}
                            </button>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 mt-0.5">
                          {DRIVER_CATEGORY_LABELS[d.category]} · {d.vehicle.brand} {d.vehicle.model}{' '}
                          ({d.vehicle.year}) ·{' '}
                          <span className="font-mono font-semibold text-white">
                            {d.vehicle.plate}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-400 mt-1 font-mono tabular-nums">
                          Tarife: {formatTL(d.pricePerKm)}/km · Açılış: {formatTL(d.baseFee)} ·
                          Yükleme: {formatTL(d.loadingFee)} · Tel: {d.phone}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {d.phone && (
                        <a
                          href={buildTelHref(d.phone)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#18181E] border border-white/15 text-white hover:border-[#D4AF37]/40 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <PhoneCall className="w-4 h-4 text-[#00D256]" />
                          Ara
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onApproveDriver(d.id)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Evrakları Onayla (60 Gün Ücretsiz Başlat)
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingId(rejectingId === d.id ? null : d.id)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-red-500/40 text-red-300 hover:bg-red-500/15 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <XCircle className="w-4 h-4" />
                        Reddet
                      </button>
                    </div>
                  </div>

                  {rejectingId === d.id && (
                    <div className="flex flex-col sm:flex-row gap-2 bg-red-500/10 border border-red-500/30 rounded-xl p-3">
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Reddetme sebebini yazın (örn: Ruhsat okunaksız)..."
                        className="flex-1 min-h-[40px] px-3 rounded-lg border border-red-500/40 bg-[#09090B] text-xs text-white placeholder:text-zinc-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onRejectDriver(d.id, rejectReason.trim() || 'Evrak eksik veya okunaksız.');
                          setRejectingId(null);
                          setRejectReason('');
                        }}
                        className="min-h-[40px] px-4 rounded-lg bg-red-600 text-white text-xs font-bold whitespace-nowrap"
                      >
                        Reddetmeyi Onayla
                      </button>
                    </div>
                  )}

                  {/* Uploaded Documents & Vehicle Photos Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-7 space-y-2">
                      <div className="text-xs font-bold text-zinc-300">Yüklenen Zorunlu Evraklar</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="px-3 py-2 bg-[#16161C] border border-white/10 rounded-lg">
                          <span className="text-zinc-400">Kimlik Ön: </span>
                          <span className="font-mono font-medium text-white">{d.documents.idFrontName}</span>
                        </div>
                        <div className="px-3 py-2 bg-[#16161C] border border-white/10 rounded-lg">
                          <span className="text-zinc-400">Kimlik Arka: </span>
                          <span className="font-mono font-medium text-white">{d.documents.idBackName}</span>
                        </div>
                        {d.documents.liveSelfieName && (
                          <div className="px-3 py-2 bg-[#16161C] border border-white/10 rounded-lg">
                            <span className="text-zinc-400">Canlı Selfie: </span>
                            <span className="font-mono font-medium text-white">{d.documents.liveSelfieName}</span>
                          </div>
                        )}
                        <div className="px-3 py-2 bg-emerald-500/10 border border-emerald-500/25 rounded-lg">
                          <span className="text-emerald-300">e-Devlet Adli Sicil: </span>
                          <span className="font-mono font-medium text-white">
                            {d.documents.criminalRecordName || 'Doğrulandı'}
                          </span>
                        </div>
                        <div className="px-3 py-2 bg-[#16161C] border border-white/10 rounded-lg">
                          <span className="text-zinc-400">Ehliyet: </span>
                          <span className="font-mono font-medium text-white">{d.documents.licenseName}</span>
                        </div>
                        <div className="px-3 py-2 bg-[#16161C] border border-white/10 rounded-lg">
                          <span className="text-zinc-400">Araç Ruhsatı: </span>
                          <span className="font-mono font-medium text-white">{d.documents.registrationName}</span>
                        </div>
                        <div className="px-3 py-2 bg-[#16161C] border border-white/10 rounded-lg">
                          <span className="text-zinc-400">Vergi / SRC / K1-K2: </span>
                          <span className="font-mono font-medium text-white">
                            {d.documents.taxPlateName || d.documents.professionalCertName || 'Belirtilmedi'}
                          </span>
                        </div>
                      </div>

                      {/* Immutable Contract Audit Record */}
                      <div className="mt-2 px-3.5 py-2.5 bg-[#16161C] border border-white/10 rounded-lg text-[11px] font-mono text-zinc-400 space-y-0.5">
                        <div className="font-sans font-bold text-white text-xs">
                          Sözleşme Onay Kaydı (En Aşağıya Kaydırıldı ✓)
                        </div>
                        <div>Zaman Damgası: {d.contractRecord.acceptedAt}</div>
                        <div className="break-all">Cihaz: {d.contractRecord.deviceInfo}</div>
                      </div>
                    </div>

                    <div className="lg:col-span-5 space-y-2">
                      <div className="text-xs font-bold text-zinc-300">
                        Araç Fotoğrafları (Ön / Arka / Yan / Kasa İçi)
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { label: 'Ön', src: d.documents.vehiclePhotos.front },
                            { label: 'Arka', src: d.documents.vehiclePhotos.rear },
                            { label: 'Yan', src: d.documents.vehiclePhotos.side },
                            { label: 'Kasa İçi', src: d.documents.vehiclePhotos.cargo },
                          ] as const
                        ).map((photo) => (
                          <button
                            key={photo.label}
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: photo.src,
                                title: `${d.fullName} — Araç ${photo.label}`,
                              })
                            }
                            className="relative h-24 rounded-lg overflow-hidden border border-white/12 bg-[#16161C] block"
                          >
                            <img
                              src={photo.src}
                              alt={`Araç ${photo.label}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[10px] font-semibold px-2 py-0.5 text-left">
                              {photo.label}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Signed Legal Agreements Audit Log */}
          <div className="bg-[#111114] border border-white/10 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10">
              <h3 className="text-sm font-bold text-white">
                Zaman Damgalı Sözleşme ve Özür Taahhüt Kayıtları ({contractRecords.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#16161C] border-b border-white/10 text-zinc-400">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Kullanıcı</th>
                    <th className="py-2.5 px-4 font-semibold">Belge Türü</th>
                    <th className="py-2.5 px-4 font-semibold">Onay Zaman Damgası</th>
                    <th className="py-2.5 px-4 font-semibold">Cihaz Bilgisi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {contractRecords.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 px-4 text-center text-xs text-zinc-500">
                        Henüz onaylanmış sözleşme veya taahhüt kaydı bulunmuyor.
                      </td>
                    </tr>
                  ) : (
                    contractRecords.slice(0, 20).map((c) => (
                      <tr key={c.id} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 px-4 font-semibold text-white whitespace-nowrap">
                          {c.userName}
                        </td>
                        <td className="py-2.5 px-4 text-zinc-300 whitespace-nowrap">
                          {c.contractType === 'driver_onboarding_agreement'
                            ? 'Hizmet Veren Kural Sözleşmesi'
                            : 'Son Hak Özür ve Taahhüt Metni'}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-zinc-400 whitespace-nowrap tabular-nums">
                          {c.acceptedAt}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-zinc-500 max-w-xs truncate">
                          {c.deviceInfo}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ALL CARGOS, PRICES & MANDATORY PHOTO PROOF ARCHIVE */}
      {adminTab === 'cargos' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#111114] border border-white/10 rounded-2xl p-4">
              <div className="text-[11px] font-semibold text-zinc-400">Toplam Taşıma Kaydı</div>
              <div className="text-xl font-extrabold font-mono text-white mt-1 tabular-nums">
                {cargoStats.total}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">
                {cargoStats.activeCount} aktif · {cargoStats.completedCount} tamamlanan
              </div>
            </div>
            <div className="bg-[#111114] border border-white/10 rounded-2xl p-4">
              <div className="text-[11px] font-semibold text-zinc-400">Tamamlanan Taşıma Hacmi</div>
              <div className="text-xl font-extrabold font-mono text-[#00D256] mt-1 tabular-nums">
                {formatTL(cargoStats.completedVolumeTL)}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">Şoförlere %0 komisyon net gelir</div>
            </div>
            <div className="bg-[#111114] border border-white/10 rounded-2xl p-4">
              <div className="text-[11px] font-semibold text-zinc-400">Toplam Aktif + Biten Hacim</div>
              <div className="text-xl font-extrabold font-mono text-white mt-1 tabular-nums">
                {formatTL(cargoStats.totalVolumeTL)}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">İptaller hariç tüm kayıtlar</div>
            </div>
            <div className="bg-[#111114] border border-white/10 rounded-2xl p-4">
              <div className="text-[11px] font-semibold text-zinc-400">Açık Müşteri Teklifleri</div>
              <div className="text-xl font-extrabold font-mono text-[#E5C158] mt-1 tabular-nums">
                {cargoStats.openOffersCount}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">Şoför bekleyen aktif ilanlar</div>
            </div>
          </div>

          {/* Search & Status Filters */}
          <div className="bg-[#111114] border border-white/10 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={cargoSearch}
                onChange={(e) => setCargoSearch(e.target.value)}
                placeholder="Müşteri, şoför, plaka, adres veya yük ara..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-white/12 bg-[#18181E] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#18181E] border border-white/10 rounded-xl text-xs overflow-x-auto">
              {(
                [
                  { id: 'all', label: `Tümü (${bookings.length})` },
                  { id: 'active', label: `Aktif (${cargoStats.activeCount})` },
                  { id: 'completed', label: `Tamamlanan (${cargoStats.completedCount})` },
                  { id: 'cancelled', label: 'İptal' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCargoFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
                    cargoFilter === f.id
                      ? 'bg-[#D4AF37] text-[#09090B]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bookings & Photo Proof Cards */}
          {filteredBookings.length === 0 ? (
            <div className="bg-[#111114] border border-white/10 rounded-2xl p-8 text-center space-y-2">
              <Package className="w-8 h-8 text-zinc-500 mx-auto" />
              <div className="text-sm font-bold text-white">
                Bu filtrede kayıtlı yük veya taşıma bulunmuyor.
              </div>
              <p className="text-xs text-zinc-400">
                Müşteriler ve şoförler taşıma başlattığında tüm fiyat, belge, alış ve teslimat fotoğrafları kalıcı olarak burada arşivlenir.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredBookings.map((b) => {
                const statusBadge = getStatusLabel(b.status);
                const pickupPhotos = b.pickupPhotos ?? [];
                const deliveryPhotos = b.deliveryPhotos ?? [];
                const isDocImage = Boolean(
                  b.cargoDocumentDataUrl && b.cargoDocumentDataUrl.startsWith('data:image/')
                );

                return (
                  <div
                    key={b.id}
                    className="bg-[#111114] border border-white/10 rounded-2xl p-5 space-y-4"
                  >
                    {/* Top Row: Parties, Route & Price */}
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-white/10">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${statusBadge.cls}`}
                          >
                            {statusBadge.text}
                          </span>
                          <span className="text-xs font-extrabold text-white">
                            {SERVICE_TYPE_LABELS[b.serviceType]}
                          </span>
                          <span className="text-xs text-zinc-500">·</span>
                          <span className="text-[11px] font-mono text-zinc-400">
                            Oluşturma: {b.createdAt}
                            {b.completedAt ? ` · Bitiş: ${b.completedAt}` : ''}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                          <div className="bg-[#16161C] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[10px] font-semibold text-zinc-400">MÜŞTERİ</div>
                              <div className="font-bold text-white truncate">{b.customerName}</div>
                              <div className="font-mono text-[11px] text-zinc-400">{b.customerPhone}</div>
                            </div>
                            {b.customerPhone && (
                              <a
                                href={buildTelHref(b.customerPhone)}
                                title="Müşteriyi Ara"
                                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center shrink-0"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                          <div className="bg-[#16161C] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => openDriverInspector(b.driverId)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                            >
                              {b.driverAvatarUrl ? (
                                <img
                                  src={b.driverAvatarUrl}
                                  alt={b.driverName}
                                  className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-[#22222B] text-[#E5C158] text-xs font-extrabold flex items-center justify-center shrink-0">
                                  {b.driverName.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-[10px] font-semibold text-zinc-400">
                                  ŞOFÖR / ARAÇ{' '}
                                  {b.vehicleClass ? `· ${VEHICLE_CLASS_LABELS[b.vehicleClass]}` : ''}
                                </div>
                                <div className="font-extrabold text-[#E5C158] group-hover:underline truncate">
                                  {b.driverName}{' '}
                                  <span className="font-mono text-zinc-300">({b.driverPlate})</span>
                                </div>
                                <div className="font-mono text-[11px] text-zinc-400">
                                  {b.driverPhone}
                                </div>
                              </div>
                            </button>
                            {b.driverPhone && (
                              <a
                                href={buildTelHref(b.driverPhone)}
                                title="Şoförü Ara"
                                className="w-8 h-8 rounded-lg bg-[#00B248] hover:bg-[#009e40] text-white inline-flex items-center justify-center shrink-0"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="text-xs text-zinc-300 space-y-0.5 pt-1">
                          <div>
                            <strong className="text-white">Güzergah:</strong> {b.origin.label}{' '}
                            → {b.destination.label} ({b.distanceKm.toFixed(1)} km)
                          </div>
                          <div>
                            <strong className="text-white">Yük / Detay:</strong>{' '}
                            {b.requestDetailsSummary}
                          </div>
                        </div>
                      </div>

                      <div className="lg:text-right shrink-0 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl px-4 py-3">
                        <div className="text-[11px] font-semibold text-emerald-300">
                          Taşıma Ücreti (%0 Komisyon)
                        </div>
                        <div className="text-2xl font-extrabold font-mono text-[#00D256] tabular-nums">
                          {formatTL(b.totalPrice)}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                          PIN: {b.pinCode} · {b.sourceType === 'open_offer' ? 'Açık Teklif' : 'Direkt Talep'}
                        </div>
                      </div>
                    </div>

                    {/* 3-Column Photo & Document Proof Archive Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {/* 1. Customer Cargo Photo & Document */}
                      <div className="bg-[#16161C] border border-white/10 rounded-2xl p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-zinc-200">
                          <span className="inline-flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-[#E5C158]" />
                            Müşteri Yük Fotosu &amp; Belge
                          </span>
                        </div>

                        {b.cargoPhotoDataUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: b.cargoPhotoDataUrl!,
                                title: `${b.customerName} — Müşteri Yük Fotoğrafı`,
                              })
                            }
                            className="group relative w-full h-28 rounded-xl overflow-hidden border border-white/12 bg-black block"
                          >
                            <img
                              src={b.cargoPhotoDataUrl}
                              alt="Müşteri yük fotoğrafı"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                              <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                          </button>
                        ) : (
                          <div className="h-16 rounded-xl border border-dashed border-white/12 flex items-center justify-center text-[11px] text-zinc-500">
                            Müşteri yük fotoğrafı eklemedi
                          </div>
                        )}

                        {b.cargoDocumentName && (
                          <div className="pt-1">
                            {isDocImage && b.cargoDocumentDataUrl ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: b.cargoDocumentDataUrl!,
                                    title: `Yük Belgesi: ${b.cargoDocumentName}`,
                                  })
                                }
                                className="w-full px-2.5 py-2 rounded-xl bg-[#111114] border border-white/12 hover:border-[#D4AF37]/40 text-[11px] font-semibold text-zinc-200 flex items-center justify-between gap-2"
                              >
                                <span className="truncate">{b.cargoDocumentName}</span>
                                <span className="text-[#E5C158] shrink-0">Önizle</span>
                              </button>
                            ) : b.cargoDocumentDataUrl ? (
                              <a
                                href={b.cargoDocumentDataUrl}
                                download={b.cargoDocumentName}
                                className="w-full px-2.5 py-2 rounded-xl bg-[#111114] border border-white/12 hover:border-[#D4AF37]/40 text-[11px] font-semibold text-zinc-200 flex items-center justify-between gap-2"
                              >
                                <span className="truncate">{b.cargoDocumentName}</span>
                                <span className="text-[#E5C158] shrink-0">İndir</span>
                              </a>
                            ) : (
                              <div className="text-[11px] text-zinc-400 truncate">
                                Belge: {b.cargoDocumentName}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 2. Driver Pickup Photos */}
                      <div className="bg-[#16161C] border border-white/10 rounded-2xl p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-zinc-200">
                          <span className="inline-flex items-center gap-1.5">
                            <Camera className="w-3.5 h-3.5 text-[#00D256]" />
                            Alış Kanıt Fotoğrafları
                          </span>
                          <span
                            className={`font-mono text-[11px] ${
                              pickupPhotos.length >= 2 ? 'text-[#00D256]' : 'text-amber-300'
                            }`}
                          >
                            {pickupPhotos.length} adet
                          </span>
                        </div>

                        {pickupPhotos.length === 0 ? (
                          <div className="h-28 rounded-xl border border-dashed border-white/12 flex items-center justify-center text-[11px] text-zinc-500 text-center px-3">
                            Henüz alış fotoğrafı yüklenmedi
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            {pickupPhotos.map((p, idx) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: p.dataUrl,
                                    title: `Alış Fotoğrafı #${idx + 1} · ${b.driverName} (${p.capturedAt})`,
                                  })
                                }
                                className="group relative h-24 rounded-xl overflow-hidden border border-white/12 bg-black"
                              >
                                <img
                                  src={p.dataUrl}
                                  alt={`Alış kanıt ${idx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[10px] font-mono px-1.5 py-0.5 truncate">
                                  #{idx + 1} · {p.capturedAt}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* 3. Driver Delivery Photos */}
                      <div className="bg-[#16161C] border border-white/10 rounded-2xl p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-zinc-200">
                          <span className="inline-flex items-center gap-1.5">
                            <Camera className="w-3.5 h-3.5 text-[#E5C158]" />
                            Teslimat Kanıt Fotoğrafları
                          </span>
                          <span
                            className={`font-mono text-[11px] ${
                              deliveryPhotos.length >= 2 ? 'text-[#00D256]' : 'text-amber-300'
                            }`}
                          >
                            {deliveryPhotos.length} adet
                          </span>
                        </div>

                        {deliveryPhotos.length === 0 ? (
                          <div className="h-28 rounded-xl border border-dashed border-white/12 flex items-center justify-center text-[11px] text-zinc-500 text-center px-3">
                            Henüz teslimat fotoğrafı yüklenmedi
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            {deliveryPhotos.map((p, idx) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: p.dataUrl,
                                    title: `Teslimat Fotoğrafı #${idx + 1} · ${b.driverName} (${p.capturedAt})`,
                                  })
                                }
                                className="group relative h-24 rounded-xl overflow-hidden border border-white/12 bg-black"
                              >
                                <img
                                  src={p.dataUrl}
                                  alt={`Teslimat kanıt ${idx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[10px] font-mono px-1.5 py-0.5 truncate">
                                  #{idx + 1} · {p.capturedAt}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Open Customer Offers Archive */}
          {openJobs.length > 0 && (
            <div className="bg-[#111114] border border-white/10 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-white">
                Müşteri Açık İlanları &amp; Fiyat Teklifleri ({openJobs.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {openJobs.map((job) => (
                  <div
                    key={job.id}
                    className="border border-white/10 rounded-2xl p-3.5 bg-[#16161C] space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-white">
                          {job.customerName} · {SERVICE_TYPE_LABELS[job.serviceType]}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400">
                          {job.customerPhone} · {job.createdAt}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-extrabold text-[#00D256]">
                          {formatTL(job.offeredPriceTL)}
                        </div>
                        <div className="text-[10px] font-bold text-zinc-400 uppercase">
                          {job.status === 'open'
                            ? 'Açık'
                            : job.status === 'claimed'
                              ? 'Kabul Edildi'
                              : 'İptal'}
                        </div>
                      </div>
                    </div>
                    <div className="text-zinc-300">
                      {job.origin.label} → {job.destination.label} ({job.distanceKm.toFixed(1)} km)
                    </div>
                    <div className="text-zinc-400">{job.cargoDescription}</div>
                    {job.cargoPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: job.cargoPhotoDataUrl!,
                            title: `Açık İlan Fotoğrafı · ${job.customerName}`,
                          })
                        }
                        className="w-full h-24 rounded-xl overflow-hidden border border-white/12 block"
                      >
                        <img
                          src={job.cargoPhotoDataUrl}
                          alt="Açık ilan fotoğrafı"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: GENERAL LIVE FLEET & DRIVER MAP (ALL DRIVERS & FLEETS) */}
      {adminTab === 'live_map' && (
        <div className="space-y-4">
          {/* Map Filter Bar */}
          <div className="bg-[#111114] border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={mapSearch}
                  onChange={(e) => setMapSearch(e.target.value)}
                  placeholder="Haritada şoför, plaka, telefon veya filo ara..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#18181E] border border-white/12 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(
                  [
                    { id: 'all', label: `Herkes (${drivers.length})` },
                    { id: 'online', label: `Çevrimiçi (${onlineDriversCount})` },
                    { id: 'kurye', label: 'Kurye' },
                    { id: 'taksi', label: 'Taksi' },
                    { id: 'nakliye', label: 'Nakliye' },
                    { id: 'paylasimli', label: 'Paylaşımlı' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMapStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition-colors ${
                      mapStatusFilter === f.id
                        ? 'bg-[#D4AF37] text-[#09090B] border-[#E5C158]'
                        : 'bg-[#18181E] text-zinc-300 border-white/10 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {fleetCompanies.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-white/8 text-xs">
                <span className="text-[11px] font-bold text-zinc-400 shrink-0 mr-1">
                  Filo Filtresi:
                </span>
                <button
                  type="button"
                  onClick={() => setMapFleetFilter('all')}
                  className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap ${
                    mapFleetFilter === 'all'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Tüm Filolar
                </button>
                {fleetCompanies.map((fc) => (
                  <div key={fc.id} className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setMapFleetFilter(mapFleetFilter === fc.id ? 'all' : fc.id)
                      }
                      className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap border ${
                        mapFleetFilter === fc.id
                          ? 'bg-[#D4AF37]/20 text-[#E5C158] border-[#D4AF37]/40'
                          : 'bg-[#18181E] text-zinc-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {fc.companyName}
                    </button>
                    <button
                      type="button"
                      onClick={() => openFleetInspector(fc.id)}
                      title={`${fc.companyName} 360° incele`}
                      className="w-7 h-7 rounded-lg bg-[#18181E] border border-white/10 text-[#E5C158] hover:border-[#D4AF37]/50 inline-flex items-center justify-center"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 12-Col General Live Map + Interactive Live Roster */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8">
              <LiveOperationsMap
                drivers={filteredMapDrivers}
                origin={activeBooking?.origin ?? null}
                destination={activeBooking?.destination ?? null}
                activeBooking={activeBooking}
                selectedDriverId={mapFocusedDriverId}
                onSelectDriver={(driverId) => setMapFocusedDriverId(driverId)}
                onInspectDriver={(driverId) => openDriverInspector(driverId)}
                sosAlerts={sosAlerts}
                showAllAdminDrivers={true}
                heightClassName="h-[460px] lg:h-[580px]"
              />
            </div>

            <div className="lg:col-span-4 bg-[#111114] border border-white/10 rounded-3xl p-4 flex flex-col max-h-[580px]">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div>
                  <div className="text-sm font-extrabold text-white">
                    Canlı Araç &amp; Şoför Listesi
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {filteredMapDrivers.length} araç gösteriliyor · İsme tıklayın: 360° Panel
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pt-3 pr-1">
                {filteredMapDrivers.length === 0 ? (
                  <div className="text-xs text-zinc-500 py-8 text-center">
                    Bu filtrede haritada görüntülenecek şoför bulunmuyor.
                  </div>
                ) : (
                  filteredMapDrivers.map((d) => {
                    const isFocused = mapFocusedDriverId === d.id;
                    return (
                      <div
                        key={d.id}
                        className={`p-3 rounded-2xl border transition-colors space-y-2 text-xs ${
                          isFocused
                            ? 'bg-[#1A1A24] border-[#D4AF37]/60'
                            : 'bg-[#16161C] border-white/10 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openDriverInspector(d.id)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                          >
                            {d.profilePhotoUrl ? (
                              <img
                                src={d.profilePhotoUrl}
                                alt={d.fullName}
                                className="w-9 h-9 rounded-xl object-cover border border-white/15 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-xl bg-[#22222B] text-[#E5C158] font-extrabold flex items-center justify-center shrink-0">
                                {d.fullName.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-extrabold text-[#E5C158] group-hover:underline truncate">
                                {d.fullName}
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                <span className="font-mono text-white">{d.vehicle.plate}</span> ·{' '}
                                {DRIVER_CATEGORY_LABELS[d.category]}
                              </div>
                            </div>
                          </button>

                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                              d.isOnline
                                ? 'bg-emerald-500/15 text-[#00D256] border border-emerald-500/30'
                                : 'bg-white/8 text-zinc-400 border border-white/10'
                            }`}
                          >
                            {d.isOnline ? 'Canlı' : 'Pasif'}
                          </span>
                        </div>

                        <div className="text-[10px] font-mono text-zinc-500 flex items-center justify-between gap-2">
                          <span>
                            GPS: {d.location.lat.toFixed(4)}, {d.location.lng.toFixed(4)}
                          </span>
                          {d.fleetCompanyName && (
                            <span className="text-zinc-400 truncate max-w-[120px]">
                              {d.fleetCompanyName}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setMapFocusedDriverId(d.id)}
                            className="flex-1 min-h-[34px] px-2.5 rounded-xl bg-white/8 hover:bg-white/15 text-white font-bold inline-flex items-center justify-center gap-1"
                          >
                            <Navigation className="w-3 h-3 text-[#E5C158]" />
                            Odakla
                          </button>
                          <button
                            type="button"
                            onClick={() => openDriverInspector(d.id)}
                            className="flex-1 min-h-[34px] px-2.5 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/35 text-[#E5C158] font-bold inline-flex items-center justify-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            360°
                          </button>
                          {d.phone && (
                            <a
                              href={buildTelHref(d.phone)}
                              className="min-h-[34px] px-3 rounded-xl bg-[#00B248] hover:bg-[#009e40] text-white font-bold inline-flex items-center justify-center gap-1"
                            >
                              <PhoneCall className="w-3 h-3" />
                              Ara
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* All Ongoing Active Trips */}
          <div className="bg-[#111114] border border-white/10 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Devam Eden Tüm Canlı Taşımalar ({ongoingBookings.length})
            </h3>
            {ongoingBookings.length > 0 ? (
              <div className="divide-y divide-white/8">
                {ongoingBookings.map((bk) => (
                  <div
                    key={bk.id}
                    className="flex flex-wrap items-center justify-between gap-4 text-xs py-3 first:pt-1"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-white flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => openDriverInspector(bk.driverId)}
                          className="text-[#E5C158] hover:underline font-extrabold"
                        >
                          {bk.driverName}
                        </button>
                        <span className="font-mono text-zinc-400">({bk.driverPlate})</span>
                        <span className="text-zinc-500">→</span>
                        <span>{bk.customerName}</span>
                      </div>
                      <div className="text-zinc-400">
                        {bk.origin.label} → {bk.destination.label}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="font-mono text-right tabular-nums">
                        <div className="font-bold text-[#00D256]">{formatTL(bk.totalPrice)}</div>
                        <div className="text-zinc-400">
                          İlerleme: %{Math.round(bk.progressPercent)} · PIN: {bk.pinCode}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMapFocusedDriverId(bk.driverId)}
                        className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold inline-flex items-center gap-1"
                      >
                        <Navigation className="w-3.5 h-3.5 text-[#E5C158]" />
                        Takip Et
                      </button>
                      {bk.driverPhone && (
                        <a
                          href={buildTelHref(bk.driverPhone)}
                          className="min-h-[36px] px-3 rounded-xl bg-[#00B248] hover:bg-[#009e40] text-white font-bold inline-flex items-center gap-1"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          Ara
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                Şu an devam eden aktif bir taşıma yok. Yeni bir talep başlatıldığında araç haritada anlık hareket edecektir.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SUBSCRIPTION MANAGEMENT (60 DAYS FREE + 500 TL/MONTH) */}
      {adminTab === 'subscriptions' && (
        <div className="bg-[#111114] border border-white/10 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Hizmet Veren Abonelik Yönetimi (60 Gün Ücretsiz · Aylık 500 TL)
              </h2>
              <p className="text-xs text-zinc-400">
                Süresi dolan hesaplar haritadan otomatik gizlenir; ödeme onaylandığında anında aktifleşir.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#18181E] border border-white/10 rounded-lg text-xs">
              {(
                [
                  { id: 'all', label: 'Tümü' },
                  { id: 'trial', label: '60 Gün Ücretsiz' },
                  { id: 'active', label: '500 TL Aktif' },
                  { id: 'expired', label: 'Süresi Doldu' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSubFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    subFilter === f.id
                      ? 'bg-[#D4AF37] text-[#09090B]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#16161C] border-b border-white/10 text-zinc-400">
                <tr>
                  <th className="py-3 px-4 font-semibold">Şoför / Plaka</th>
                  <th className="py-3 px-4 font-semibold">Kategori</th>
                  <th className="py-3 px-4 font-semibold">Durum</th>
                  <th className="py-3 px-4 font-semibold text-right">Kalan Deneme</th>
                  <th className="py-3 px-4 font-semibold text-right">Tarife</th>
                  <th className="py-3 px-4 font-semibold text-right">Yönetim İşlemi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredSubDrivers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-xs text-zinc-500">
                      Bu filtrede kayıtlı şoför hesabı bulunmuyor.
                    </td>
                  </tr>
                ) : (
                  filteredSubDrivers.map((d) => (
                    <tr key={d.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => openDriverInspector(d.id)}
                          className="font-extrabold text-[#E5C158] hover:underline text-left"
                        >
                          {d.fullName}
                        </button>
                        <div className="font-mono text-[11px] text-zinc-400">{d.vehicle.plate}</div>
                      </td>
                      <td className="py-3 px-4 text-zinc-300 whitespace-nowrap">
                        {DRIVER_CATEGORY_LABELS[d.category]}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold">
                        {d.subscriptionStatus === 'trial' && (
                          <span className="text-[#00D256]">2 Ay Ücretsiz Deneme</span>
                        )}
                        {d.subscriptionStatus === 'active' && (
                          <span className="text-[#E5C158]">500 TL Aktif Abone</span>
                        )}
                        {d.subscriptionStatus === 'expired' && (
                          <span className="text-red-400">Süresi Doldu (Haritadan Gizli)</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-300">
                        {d.subscriptionStatus === 'trial' ? `${d.trialDaysLeft} gün` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-white">
                        {formatTL(d.pricePerKm)}/km
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        {d.phone && (
                          <a
                            href={buildTelHref(d.phone)}
                            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold inline-flex items-center gap-1"
                          >
                            <PhoneCall className="w-3 h-3 text-[#00D256]" />
                            Ara
                          </a>
                        )}
                        {d.subscriptionStatus !== 'active' && (
                          <button
                            type="button"
                            onClick={() => onAdminUpdateSubscription(d.id, 'active', 0)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                          >
                            500 TL Aktifleştir
                          </button>
                        )}
                        {d.subscriptionStatus !== 'expired' && (
                          <button
                            type="button"
                            onClick={() => onAdminUpdateSubscription(d.id, 'expired', 0)}
                            className="px-3 py-1.5 rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/15 font-semibold"
                          >
                            Pasife Al
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: 5-WARNING DISCIPLINE, SON HAK & PERMANENT BAN TRACKING */}
      {adminTab === 'discipline' && (
        <div className="bg-[#111114] border border-white/10 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Disiplin, 5 Uyarı, Son Hak ve Kalıcı Ban Takibi
              </h2>
              <p className="text-xs text-zinc-400">
                3 yıldız altı puan alanlar, 5 uyarıda bloke olanlar, özür metnini onaylayıp Son Hak kullananlar ve kalıcı banlananlar
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#18181E] border border-white/10 rounded-lg text-xs">
              {(
                [
                  { id: 'all', label: 'Tümü' },
                  { id: 'warned', label: 'Uyarı Alanlar' },
                  { id: 'blocked', label: 'Bloke (5/5)' },
                  { id: 'last_chance', label: 'Son Hak' },
                  { id: 'banned', label: 'Kalıcı Ban' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDiscFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    discFilter === f.id
                      ? 'bg-[#D4AF37] text-[#09090B]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#16161C] border-b border-white/10 text-zinc-400">
                <tr>
                  <th className="py-3 px-4 font-semibold">Kullanıcı</th>
                  <th className="py-3 px-4 font-semibold">Rol</th>
                  <th className="py-3 px-4 font-semibold text-right">Uyarı Sayısı</th>
                  <th className="py-3 px-4 font-semibold">Hesap Statüsü</th>
                  <th className="py-3 px-4 font-semibold">Fake GPS</th>
                  <th className="py-3 px-4 font-semibold">Son Uyarı Sebebi</th>
                  <th className="py-3 px-4 font-semibold text-right">İletişim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {disciplineRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 px-4 text-center text-xs text-zinc-500">
                      Bu kategoride disiplin veya uyarı kaydı bulunmuyor.
                    </td>
                  </tr>
                ) : (
                  disciplineRows.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 px-4 font-bold text-white whitespace-nowrap">
                        {row.entityType === 'driver' ? (
                          <button
                            type="button"
                            onClick={() => openDriverInspector(row.id)}
                            className="text-[#E5C158] hover:underline font-extrabold"
                          >
                            {row.name}
                          </button>
                        ) : (
                          row.name
                        )}
                      </td>
                      <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">{row.role}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-white">
                        {row.warningsCount} / 5
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-bold">
                        {row.accountStatus === 'active' && (
                          <span className="text-[#00D256]">Aktif</span>
                        )}
                        {row.accountStatus === 'blocked' && (
                          <span className="text-amber-300">Bloke — Özür Onayı Bekliyor</span>
                        )}
                        {row.accountStatus === 'last_chance' && (
                          <span className="text-orange-400">Son Hak Kullanılıyor (Özür Onaylı)</span>
                        )}
                        {row.accountStatus === 'banned' && (
                          <span className="text-red-400">Kalıcı Banlandı</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold">
                        {row.fakeGps ? (
                          <span className="text-red-400">SAHTE GPS İHLALİ</span>
                        ) : (
                          <span className="text-zinc-500">Temiz</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-zinc-400 max-w-xs truncate">
                        {row.lastWarning}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {row.phone && (
                          <a
                            href={buildTelHref(row.phone)}
                            className="px-2.5 py-1 rounded-lg bg-[#00B248] hover:bg-[#009e40] text-white font-bold inline-flex items-center gap-1"
                          >
                            <PhoneCall className="w-3 h-3" />
                            Ara
                          </a>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: REAL-TIME EMERGENCY SOS CENTER */}
      {adminTab === 'sos' && (
        <div className="bg-[#111114] border border-white/10 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Acil Durum (SOS) Bildirim Merkezi
              </h2>
              <p className="text-xs text-zinc-400">
                Yolculuk veya taşıma sırasında gönderilen acil yardım çağrıları canlı konumla anında burada görünür.
              </p>
            </div>
          </div>

          <div className="divide-y divide-white/8">
            {sosAlerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                Şu an aktif veya geçmiş acil durum (SOS) bildirimi bulunmuyor.
              </div>
            ) : (
              sosAlerts.map((alert) => {
                const matchedDriver =
                  alert.reporterRole === 'driver'
                    ? drivers.find(
                        (d) =>
                          d.fullName === alert.reporterName ||
                          (alert.plate && d.vehicle.plate === alert.plate)
                      )
                    : null;
                return (
                  <div
                    key={alert.id}
                    className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      alert.status === 'open' ? 'bg-red-500/10' : 'bg-[#111114]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-bold text-white">
                        <AlertOctagon
                          className={`w-4 h-4 shrink-0 ${
                            alert.status === 'open' ? 'text-red-400' : 'text-zinc-500'
                          }`}
                        />
                        {matchedDriver ? (
                          <button
                            type="button"
                            onClick={() => openDriverInspector(matchedDriver.id)}
                            className="text-[#E5C158] hover:underline"
                          >
                            {alert.reporterName} (Şoför)
                          </button>
                        ) : (
                          <span>
                            {alert.reporterName} ({alert.reporterRole === 'customer' ? 'Müşteri' : 'Şoför'})
                          </span>
                        )}
                        {alert.plate && (
                          <span className="font-mono text-xs text-zinc-400">· {alert.plate}</span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-300">{alert.note}</p>
                      <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
                        GPS: {alert.location.lat.toFixed(5)}, {alert.location.lng.toFixed(5)} · Saat:{' '}
                        {alert.createdAt}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {matchedDriver?.phone && (
                        <a
                          href={buildTelHref(matchedDriver.phone)}
                          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#00B248] hover:bg-[#009e40] text-white text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <PhoneCall className="w-4 h-4" />
                          Ara
                        </a>
                      )}
                      {alert.status === 'open' ? (
                        <button
                          type="button"
                          onClick={() => onResolveSos(alert.id)}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap"
                        >
                          Müdahale Edildi / Çözüldü İşaretle
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-[#00D256]">Çözüldü ✓</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 360° Driver & Fleet Inspector Modal */}
      <AdminEntityInspectorModal
        entity={inspectedEntity}
        drivers={drivers}
        fleetCompanies={fleetCompanies}
        bookings={bookings}
        expenses={expenses}
        sosAlerts={sosAlerts}
        onClose={() => setInspectedEntity(null)}
        onSelectEntity={(next) => setInspectedEntity(next)}
        onFocusOnGeneralMap={focusDriverOnGeneralMap}
        onApproveDriver={onApproveDriver}
        onRejectDriver={onRejectDriver}
        onApproveFleet={onApproveFleet}
        onRejectFleet={onRejectFleet}
        onAdminUpdateSubscription={onAdminUpdateSubscription}
        onOpenLightbox={(img) => setLightboxImage(img)}
      />

      {/* Fullscreen Photo / Document Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-4xl w-full bg-[#111114] border border-white/15 rounded-3xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-white truncate">{lightboxImage.title}</div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center shrink-0"
                aria-label="Görseli kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center bg-black max-h-[80vh]">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-w-full max-h-[72vh] object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
