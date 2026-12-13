import React, { useRef, useState } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  FileCheck2,
  FileText,
  Lock,
  ShieldCheck,
  Smartphone,
  Upload,
  UserCheck,
} from 'lucide-react';
import { DRIVER_LEGAL_CONTRACT_PARAGRAPHS } from '../constants/platformConstants';
import {
  ContractAcceptanceRecord,
  DEFAULT_KAPAK_BY_CLASS,
  DRIVER_CATEGORY_LABELS,
  DriverCategory,
  DriverLoginSector,
  FLEET_COMP_MODEL_LABELS,
  FLEET_RENTAL_PERIOD_LABELS,
  FLEET_SECTOR_DESCRIPTIONS,
  FLEET_SECTOR_LABELS,
  FleetCompModel,
  FleetCompensationTerms,
  FleetRentalPeriod,
  FleetSector,
  formatFleetCompensationSummary,
  NAKLIYE_SPECIALTY_LABELS,
  NakliyeSpecialty,
  VEHICLE_CLASS_LABELS,
  VEHICLE_CLASS_SPECS,
  VehicleClass,
} from '../types';
import { apiClient, AuthSuccessResponse } from '../utils/apiClient';
import {
  collectDeviceFingerprint,
  compressImageToDataUrl,
  validateTurkishIdNumber,
} from '../utils/geoAndValidation';

function allowedVehicleClassesForCategory(category: DriverCategory): VehicleClass[] {
  if (category === 'kurye') return ['moto_kurye'];
  if (category === 'taksi' || category === 'paylasimli') return ['binek_taksi'];
  return ['panelvan', 'kamyonet', 'kamyon', 'tir'];
}

interface RegistrationFlowWorkspaceProps {
  initialAccountType?: 'customer' | 'driver' | 'fleet';
  initialSector?: DriverLoginSector;
  onAuthSuccess: (auth: AuthSuccessResponse) => void;
  onBackToLogin: () => void;
}

export const RegistrationFlowWorkspace: React.FC<RegistrationFlowWorkspaceProps> = ({
  initialAccountType,
  initialSector,
  onAuthSuccess,
  onBackToLogin,
}) => {
  const [tab, setTab] = useState<'customer' | 'driver' | 'fleet'>(
    initialAccountType ?? (initialSector ? 'driver' : 'customer')
  );
  const [createdCustomerAuth, setCreatedCustomerAuth] = useState<AuthSuccessResponse | null>(null);
  const [createdDriverAuth, setCreatedDriverAuth] = useState<AuthSuccessResponse | null>(null);
  const [createdFleetAuth, setCreatedFleetAuth] = useState<AuthSuccessResponse | null>(null);
  const [submittingCustomer, setSubmittingCustomer] = useState(false);
  const [submittingDriver, setSubmittingDriver] = useState(false);
  const [submittingFleet, setSubmittingFleet] = useState(false);

  // --- Customer Registration State ---
  const [cFirstName, setCFirstName] = useState('');
  const [cLastName, setCLastName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cUsername, setCUsername] = useState('');
  const [cPassword, setCPassword] = useState('');
  const [cPasswordConfirm, setCPasswordConfirm] = useState('');
  const [cFormError, setCFormError] = useState<string | null>(null);
  const [otpSentCode, setOtpSentCode] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [tcInput, setTcInput] = useState('');
  const [tcError, setTcError] = useState<string | null>(null);
  const [tcVerified, setTcVerified] = useState(false);
  const [cRegisteredDone, setCRegisteredDone] = useState(false);

  // --- Driver Registration State ---
  const [dFullName, setDFullName] = useState('');
  const [dPhone, setDPhone] = useState('');
  const [dUsername, setDUsername] = useState('');
  const [dPassword, setDPassword] = useState('');
  const [dPasswordConfirm, setDPasswordConfirm] = useState('');
  const [dCategory, setDCategory] = useState<DriverCategory>(() => {
    if (initialSector === 'kurye') return 'kurye';
    if (initialSector === 'evden_eve') return 'sehir_ici_nakliye';
    if (initialSector === 'ticari_nakliye') return 'sehirler_arasi_nakliye';
    if (initialSector === 'taksi_paylasimli') return 'taksi';
    return 'sehir_ici_nakliye';
  });
  const [dVehicleClass, setDVehicleClass] = useState<VehicleClass>(() => {
    if (initialSector === 'kurye') return 'moto_kurye';
    if (initialSector === 'evden_eve') return 'kamyonet';
    if (initialSector === 'ticari_nakliye') return 'tir';
    if (initialSector === 'taksi_paylasimli') return 'binek_taksi';
    return 'panelvan';
  });
  const [dNakliyeSpecialty, setDNakliyeSpecialty] = useState<NakliyeSpecialty>(
    initialSector === 'evden_eve' ? 'evden_eve' : 'ticari_yuk'
  );
  const [dTotalKapak, setDTotalKapak] = useState<number>(() => {
    if (initialSector === 'kurye') return DEFAULT_KAPAK_BY_CLASS.moto_kurye.count;
    if (initialSector === 'evden_eve') return DEFAULT_KAPAK_BY_CLASS.kamyonet.count;
    if (initialSector === 'ticari_nakliye') return DEFAULT_KAPAK_BY_CLASS.tir.count;
    if (initialSector === 'taksi_paylasimli') return DEFAULT_KAPAK_BY_CLASS.binek_taksi.count;
    return DEFAULT_KAPAK_BY_CLASS.panelvan.count;
  });
  const [dProfilePhotoUrl, setDProfilePhotoUrl] = useState<string | null>(null);
  const [dFleetInviteCode, setDFleetInviteCode] = useState('');
  const [invitePreview, setInvitePreview] = useState<{
    companyName: string;
    fleetSector: FleetSector;
    compensation?: FleetCompensationTerms;
  } | null>(null);
  const [invitePreviewError, setInvitePreviewError] = useState<string | null>(null);
  const [dPricePerKm, setDPricePerKm] = useState('18');
  const [dBaseFee, setDBaseFee] = useState('50');
  const [dLoadingFee, setDLoadingFee] = useState('250');
  const [dIban, setDIban] = useState('');
  const [dTaxiStandName, setDTaxiStandName] = useState('');

  // --- Fleet Company Registration State ---
  const [fCompanyName, setFCompanyName] = useState('');
  const [fSector, setFSector] = useState<FleetSector>('taksi');
  const [fCompModel, setFCompModel] = useState<FleetCompModel>('percentage');
  const [fDriverSharePct, setFDriverSharePct] = useState('70');
  const [fRentalFeeTL, setFRentalFeeTL] = useState('1500');
  const [fRentalPeriod, setFRentalPeriod] = useState<FleetRentalPeriod>('gunluk');
  const [fCompNote, setFCompNote] = useState('');
  const [fTaxNumber, setFTaxNumber] = useState('');
  const [fContactName, setFContactName] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fUsername, setFUsername] = useState('');
  const [fPassword, setFPassword] = useState('');
  const [fPasswordConfirm, setFPasswordConfirm] = useState('');
  const [fDocs, setFDocs] = useState<{
    taxPlateName: string;
    tradeRegistryName: string;
    authSignatureName: string;
    transportCertName: string;
    taxPlateDataUrl?: string;
    tradeRegistryDataUrl?: string;
    authSignatureDataUrl?: string;
    transportCertDataUrl?: string;
  }>({
    taxPlateName: '',
    tradeRegistryName: '',
    authSignatureName: '',
    transportCertName: '',
  });
  const [fFormError, setFFormError] = useState<string | null>(null);
  const [fRegisteredDone, setFRegisteredDone] = useState(false);

  const handleFleetDocUpload = (
    field: 'taxPlate' | 'tradeRegistry' | 'authSignature' | 'transportCert',
    file: File
  ) => {
    const nameKey = `${field}Name` as const;
    const urlKey = `${field}DataUrl` as const;
    setFDocs((prev) => ({ ...prev, [nameKey]: file.name }));
    if (file.type.startsWith('image/')) {
      void compressImageToDataUrl(file, 1024, 0.78).then((url) => {
        if (url) setFDocs((prev) => ({ ...prev, [urlKey]: url }));
      });
    } else if (file.type === 'application/pdf' && file.size <= 1_400_000) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setFDocs((prev) => ({ ...prev, [urlKey]: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Vehicle profile
  const [vBrand, setVBrand] = useState('');
  const [vModel, setVModel] = useState('');
  const [vYear, setVYear] = useState('2024');
  const [vPlate, setVPlate] = useState('');
  const [vCapacity, setVCapacity] = useState('');

  // Mandatory documents (Universal across ALL categories)
  const [docs, setDocs] = useState({
    idFrontName: '',
    idBackName: '',
    criminalRecordName: '',
    licenseName: '',
    registrationName: '',
    taxPlateName: '',
    professionalCertName: '',
    vehicleFront: '',
    vehicleRear: '',
    vehicleSide: '',
    vehicleCargo: '',
  });
  const [vehiclePhotoDataUrls, setVehiclePhotoDataUrls] = useState<{
    front?: string;
    rear?: string;
    side?: string;
    cargo?: string;
  }>({});

  // Mandatory Scrolled Contract Agreement
  const contractScrollRef = useRef<HTMLDivElement>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState(false);
  const [contractAcceptedRecord, setContractAcceptedRecord] =
    useState<ContractAcceptanceRecord | null>(null);
  const [driverSubmitDone, setDriverSubmitDone] = useState(false);
  const [driverFormError, setDriverFormError] = useState<string | null>(null);

  // Customer Handlers
  const handleSendOtp = () => {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setOtpSentCode(code);
    setOtpVerified(false);
  };

  const handleVerifyOtp = () => {
    if (otpSentCode && otpInput.trim() === otpSentCode) {
      setOtpVerified(true);
    }
  };

  const handleVerifyTc = () => {
    const res = validateTurkishIdNumber(tcInput);
    if (!res.valid) {
      setTcError(res.reason ?? 'Geçersiz T.C. Kimlik Numarası.');
      setTcVerified(false);
    } else {
      setTcError(null);
      setTcVerified(true);
    }
  };

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCFormError(null);
    const normalizedUsername = cUsername.trim().toLowerCase();
    if (normalizedUsername.length < 3) {
      setCFormError('Kullanıcı adı en az 3 karakter olmalıdır.');
      return;
    }
    if (cPassword.length < 6) {
      setCFormError('Şifreniz en az 6 karakter olmalıdır.');
      return;
    }
    if (cPassword !== cPasswordConfirm) {
      setCFormError('Girilen şifreler eşleşmiyor.');
      return;
    }
    if (cPhone.replace(/\D/g, '').length < 10) {
      setCFormError('Lütfen geçerli bir cep telefonu numarası girin.');
      return;
    }
    if (!cFirstName.trim() || !cLastName.trim() || !otpVerified || !tcVerified) {
      setCFormError('Lütfen tüm adımları (SMS OTP ve T.C. Kimlik Doğrulaması) tamamlayın.');
      return;
    }

    const cleanTc = tcInput.replace(/\D/g, '');
    setSubmittingCustomer(true);
    try {
      const authRes = await apiClient.registerCustomer({
        firstName: cFirstName.trim(),
        lastName: cLastName.trim(),
        phone: cPhone.trim(),
        username: normalizedUsername,
        password: cPassword,
        tcKimlikMasked: `${cleanTc.slice(0, 3)}*****${cleanTc.slice(-3)}`,
      });
      setCreatedCustomerAuth(authRes);
      setCRegisteredDone(true);
    } catch (err) {
      setCFormError(err instanceof Error ? err.message : 'Kayıt işlemi tamamlanamadı.');
    } finally {
      setSubmittingCustomer(false);
    }
  };

  // Driver Contract Scroll Tracker
  const handleContractScroll = () => {
    const el = contractScrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 0) {
      setScrollProgress(100);
      setHasScrolledToBottom(true);
      return;
    }
    const pct = Math.min(100, Math.round((el.scrollTop / maxScroll) * 100));
    setScrollProgress(pct);
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 16) {
      setHasScrolledToBottom(true);
    }
  };

  const handleAcceptContract = () => {
    if (!hasScrolledToBottom) return;
    const rec: ContractAcceptanceRecord = {
      id: `ctr-${Date.now()}`,
      userId: `drv-${Date.now()}`,
      userName: dFullName.trim() || 'Yeni Hizmet Veren',
      contractType: 'driver_onboarding_agreement',
      acceptedAt: new Date().toISOString(),
      deviceInfo: collectDeviceFingerprint(),
      scrolledToBottom: true,
    };
    setContractAcceptedRecord(rec);
  };

  const handleVehiclePhotoUpload = (
    key: 'vehicleFront' | 'vehicleRear' | 'vehicleSide' | 'vehicleCargo',
    file: File
  ) => {
    setDocs((prev) => ({ ...prev, [key]: file.name }));
    const slot =
      key === 'vehicleFront'
        ? 'front'
        : key === 'vehicleRear'
        ? 'rear'
        : key === 'vehicleSide'
        ? 'side'
        : 'cargo';
    void compressImageToDataUrl(file, 1024, 0.76).then((compressedUrl) => {
      if (compressedUrl) {
        setVehiclePhotoDataUrls((prev) => ({ ...prev, [slot]: compressedUrl }));
      }
    });
  };

  const mandatoryDocsComplete =
    Boolean(docs.idFrontName) &&
    Boolean(docs.idBackName) &&
    Boolean(docs.criminalRecordName) &&
    Boolean(docs.licenseName) &&
    Boolean(docs.registrationName) &&
    Boolean(docs.vehicleFront) &&
    Boolean(docs.vehicleRear) &&
    Boolean(docs.vehicleSide) &&
    Boolean(docs.vehicleCargo);

  const handleSelectDriverCategory = (cat: DriverCategory) => {
    setDCategory(cat);
    const allowed = allowedVehicleClassesForCategory(cat);
    if (!allowed.includes(dVehicleClass)) {
      const nextVc = cat === 'sehirler_arasi_nakliye' ? 'kamyon' : allowed[0];
      setDVehicleClass(nextVc);
      setDTotalKapak(DEFAULT_KAPAK_BY_CLASS[nextVc].count);
    }
  };

  const handleLookupFleetInvite = async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    setDFleetInviteCode(clean);
    setInvitePreviewError(null);
    if (clean.length < 5) {
      setInvitePreview(null);
      return;
    }
    try {
      const info = await apiClient.previewFleetInvite(clean);
      setInvitePreview({
        companyName: info.companyName,
        fleetSector: info.fleetSector,
        compensation: info.compensation,
      });
    } catch {
      setInvitePreview(null);
      setInvitePreviewError('Bu davet koduna ait filo bulunamadı.');
    }
  };

  const handleFleetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFFormError(null);
    const normalizedUsername = fUsername.trim().toLowerCase();
    if (fCompanyName.trim().length < 2) {
      setFFormError('Filo / şirket adı en az 2 karakter olmalıdır.');
      return;
    }
    if (fContactName.trim().length < 2) {
      setFFormError('Yetkili ad soyad zorunludur.');
      return;
    }
    if (fPhone.replace(/\D/g, '').length < 10) {
      setFFormError('Geçerli bir yetkili cep telefonu girin.');
      return;
    }
    if (normalizedUsername.length < 3) {
      setFFormError('Filo kullanıcı adı en az 3 karakter olmalıdır.');
      return;
    }
    if (fPassword.length < 6) {
      setFFormError('Şifre en az 6 karakter olmalıdır.');
      return;
    }
    if (fPassword !== fPasswordConfirm) {
      setFFormError('Girilen şifreler eşleşmiyor.');
      return;
    }
    if (
      !fDocs.taxPlateName ||
      !fDocs.tradeRegistryName ||
      !fDocs.authSignatureName ||
      !fDocs.transportCertName
    ) {
      setFFormError(
        'Filo kaydı için 4 zorunlu kurumsal belgenin (Vergi Levhası, Ticaret Sicil, İmza Sirküleri, Yetki Belgesi) tamamını yüklemelisiniz.'
      );
      return;
    }

    const parsedShare = Math.max(0, Math.min(100, Math.round(Number(fDriverSharePct) || 70)));
    const parsedRental = Math.max(0, Math.round(Number(fRentalFeeTL) || 0));
    const compensation: FleetCompensationTerms =
      fCompModel === 'percentage' || fCompModel === 'salary_plus_bonus'
        ? {
            model: fCompModel,
            driverSharePercent: parsedShare,
            fleetSharePercent: 100 - parsedShare,
            note: fCompNote.trim() || undefined,
          }
        : fCompModel === 'vehicle_rental'
        ? {
            model: 'vehicle_rental',
            rentalFeeTL: parsedRental,
            rentalPeriod: fRentalPeriod,
            note: fCompNote.trim() || undefined,
          }
        : {
            model: 'none',
            note: fCompNote.trim() || undefined,
          };

    setSubmittingFleet(true);
    try {
      const authRes = await apiClient.registerFleet({
        companyName: fCompanyName.trim(),
        fleetSector: fSector,
        compensation,
        taxNumber: fTaxNumber.trim(),
        contactName: fContactName.trim(),
        phone: fPhone.trim(),
        username: normalizedUsername,
        password: fPassword,
        documents: fDocs,
      });
      setCreatedFleetAuth(authRes);
      setFRegisteredDone(true);
    } catch (err) {
      setFFormError(err instanceof Error ? err.message : 'Filo hesabı oluşturulamadı.');
    } finally {
      setSubmittingFleet(false);
    }
  };

  const handleDriverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDriverFormError(null);
    const normalizedUsername = dUsername.trim().toLowerCase();
    if (!dFullName.trim()) {
      setDriverFormError('Lütfen ad soyad bilginizi girin.');
      return;
    }
    if (normalizedUsername.length < 3) {
      setDriverFormError('Şoför kullanıcı adı en az 3 karakter olmalıdır.');
      return;
    }
    if (dPassword.length < 6) {
      setDriverFormError('Şifreniz en az 6 karakter olmalıdır.');
      return;
    }
    if (dPassword !== dPasswordConfirm) {
      setDriverFormError('Girilen şifreler eşleşmiyor.');
      return;
    }
    if (dPhone.replace(/\D/g, '').length < 10) {
      setDriverFormError('Lütfen geçerli bir cep telefonu numarası girin.');
      return;
    }
    if (!mandatoryDocsComplete) {
      setDriverFormError(
        'Lütfen tüm zorunlu evrakları (kimlik ön/arka, e-Devlet adli sicil, ehliyet, ruhsat) ve 4 araç fotoğrafını yükleyin.'
      );
      return;
    }
    if (!contractAcceptedRecord) {
      setDriverFormError(
        'Kayıt tamamlanmadan önce Zorunlu Kural ve Uyarı Sözleşmesini en aşağıya kadar kaydırıp onaylamanız gerekir.'
      );
      return;
    }

    setSubmittingDriver(true);
    try {
      const authRes = await apiClient.registerDriver({
        fullName: dFullName.trim(),
        phone: dPhone.trim(),
        username: normalizedUsername,
        password: dPassword,
        category: dCategory,
        vehicleClass: dVehicleClass,
        nakliyeSpecialty:
          dCategory === 'sehir_ici_nakliye' || dCategory === 'sehirler_arasi_nakliye'
            ? dNakliyeSpecialty
            : undefined,
        totalKapak: dTotalKapak,
        profilePhotoUrl: dProfilePhotoUrl ?? undefined,
        fleetInviteCode: dFleetInviteCode.trim().toUpperCase() || undefined,
        taxiStandName: dCategory === 'taksi' ? dTaxiStandName.trim() || 'Merkez Ticari Taksi Durağı' : undefined,
        pricePerKm: Math.max(0, Number(dPricePerKm) || 15),
        baseFee: Math.max(0, Number(dBaseFee) || 0),
        loadingFee: Math.max(0, Number(dLoadingFee) || 0),
        iban: dIban.trim() || 'TR00 0000 0000 0000 0000 0000 00',
        vehicle: {
          brand: vBrand.trim() || 'Araç',
          model: vModel.trim() || 'Standart',
          year: Number(vYear) || 2024,
          plate: vPlate.trim().toUpperCase() || '34 YLB 000',
          capacity: vCapacity.trim() || VEHICLE_CLASS_SPECS[dVehicleClass],
        },
        documents: {
          idFrontName: docs.idFrontName,
          idBackName: docs.idBackName,
          criminalRecordName: docs.criminalRecordName,
          licenseName: docs.licenseName,
          registrationName: docs.registrationName,
          taxPlateName: docs.taxPlateName || undefined,
          professionalCertName: docs.professionalCertName || undefined,
          vehiclePhotos: vehiclePhotoDataUrls,
        },
        contractRecord: {
          deviceInfo: contractAcceptedRecord.deviceInfo,
        },
      });
      setCreatedDriverAuth(authRes);
      setDriverSubmitDone(true);
    } catch (err) {
      setDriverFormError(err instanceof Error ? err.message : 'Başvuru gönderilemedi.');
    } finally {
      setSubmittingDriver(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Role Segmented Switch */}
      <div className="bg-[#111114] border border-white/10 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-white tracking-tight">
            Kayıt ve Gerçek Kimlik Doğrulama Merkezi
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Müşteri, araç klasmanlı şoför veya filo şirketi hesabınızı oluşturun — oturumunuz otomatik hatırlanır
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-[#181820] rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setTab('customer')}
            className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              tab === 'customer'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Müşteri Kaydı
          </button>
          <button
            type="button"
            onClick={() => setTab('driver')}
            className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              tab === 'driver'
                ? 'bg-[#00B248] text-white shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Şoför Başvurusu
          </button>
          <button
            type="button"
            onClick={() => setTab('fleet')}
            className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1 ${
              tab === 'fleet'
                ? 'bg-[#14141A] text-white shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>Filo Şirketi</span>
          </button>
        </div>
      </div>

      {/* TAB 1: CUSTOMER REGISTRATION (100% FREE) */}
      {tab === 'customer' && (
        <div className="bg-[#111114] border border-white/10 rounded-3xl p-6 space-y-6">
          {cRegisteredDone ? (
            <div className="py-8 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 text-[#00B248] mx-auto" />
              <h2 className="text-xl font-bold text-white">
                Müşteri Hesabınız Doğrulandı ve Aktif Edildi
              </h2>
              <p className="text-sm text-zinc-400 max-w-md mx-auto">
                SMS OTP ve T.C. Kimlik No doğrulamanız tamamlandı. Artık kendi kullanıcı adınız (<strong>{cUsername.trim().toLowerCase()}</strong>) ve şifrenizle güvenle giriş yapabilirsiniz.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (createdCustomerAuth) onAuthSuccess(createdCustomerAuth);
                }}
                className="min-h-[46px] px-6 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-sm font-extrabold"
              >
                Müşteri Ekranına Gir ve Araç Çağır
              </button>
            </div>
          ) : (
            <form onSubmit={handleCustomerSubmit} className="space-y-6">
              <div className="pb-4 border-b border-white/8">
                <h2 className="text-base font-bold text-white">
                  Normal Kullanıcı (Müşteri) Kaydı — Tamamen Ücretsiz
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Abonelik yok · Hizmet komisyonu yok · Kendi kullanıcı adınız ve şifrenizle yalnızca size özel hesabınızı oluşturun.
                </p>
              </div>

              {cFormError && (
                <div className="p-3 rounded-xl bg-red-500/12 border border-red-500/35 text-xs font-semibold text-red-300">
                  {cFormError}
                </div>
              )}

              {/* Basic Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">Ad</label>
                  <input
                    type="text"
                    required
                    value={cFirstName}
                    onChange={(e) => setCFirstName(e.target.value)}
                    placeholder="Adınız"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">Soyad</label>
                  <input
                    type="text"
                    required
                    value={cLastName}
                    onChange={(e) => setCLastName(e.target.value)}
                    placeholder="Soyadınız"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Cep Telefonu Numarası
                  </label>
                  <input
                    type="tel"
                    required
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    placeholder="05XX XXX XX XX"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm font-mono text-white"
                  />
                </div>
              </div>

              {/* Private Account Login Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-[#16161C] border border-white/10">
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Kullanıcı Adı
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={cUsername}
                    onChange={(e) => setCUsername(e.target.value.replace(/\s+/g, ''))}
                    placeholder="Örn: kullanici_adi"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Şifre (En az 6 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={cPassword}
                    onChange={(e) => setCPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Şifre Tekrar
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={cPasswordConfirm}
                    onChange={(e) => setCPasswordConfirm(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-sm text-white"
                  />
                </div>
              </div>

              {/* Step 1: SMS OTP Verification */}
              <div className="p-4 rounded-xl bg-[#16161C] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <Smartphone className="w-4 h-4 text-[#00B248]" />
                    <span>1. SMS (OTP) Doğrulaması</span>
                  </div>
                  {otpVerified && (
                    <span className="text-xs font-bold text-[#00D256] inline-flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Doğrulandı
                    </span>
                  )}
                </div>

                {!otpVerified && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleSendOtp}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      {otpSentCode ? 'Yeni SMS Kodu Gönder' : 'SMS Doğrulama Kodu Gönder'}
                    </button>

                    {otpSentCode && (
                      <>
                        <input
                          type="text"
                          maxLength={6}
                          inputMode="numeric"
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                          placeholder="6 haneli kod"
                          className="w-36 min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-center text-sm font-bold"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyOtp}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#00B248] hover:bg-[#00913B] text-white text-xs font-bold"
                        >
                          Kodu Onayla
                        </button>
                        <span className="text-xs text-zinc-400 font-mono">
                          (SMS Doğrulama Kodu: <strong>{otpSentCode}</strong>)
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Step 2: T.C. Kimlik No Verification */}
              <div className="p-4 rounded-xl bg-[#16161C] border border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <UserCheck className="w-4 h-4 text-[#00B248]" />
                    <span>2. T.C. Kimlik No Doğrulaması</span>
                  </div>
                  {tcVerified && (
                    <span className="text-xs font-bold text-[#00D256] inline-flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Kimlik Onaylı
                    </span>
                  )}
                </div>

                <div className="space-y-2 max-w-md">
                  <label className="text-xs font-semibold text-zinc-400 block">
                    T.C. Kimlik Numarası (11 Hane)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={11}
                      inputMode="numeric"
                      value={tcInput}
                      onChange={(e) => {
                        setTcInput(e.target.value.replace(/\D/g, ''));
                        setTcVerified(false);
                        setTcError(null);
                      }}
                      placeholder="11 haneli T.C. Kimlik No"
                      className="flex-1 min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-sm text-white"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyTc}
                      className="min-h-[42px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      Doğrula
                    </button>
                  </div>
                  {tcError && <div className="text-xs text-red-300 font-medium">{tcError}</div>}
                  {tcVerified && (
                    <div className="text-xs text-[#00D256] font-semibold">
                      T.C. Kimlik algoritması ve kimlik eşleşmesi doğrulandı.
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={
                  submittingCustomer ||
                  !cFirstName.trim() ||
                  !cLastName.trim() ||
                  !cUsername.trim() ||
                  cPassword.length < 6 ||
                  !otpVerified ||
                  !tcVerified
                }
                className={`w-full min-h-[48px] px-5 py-3 rounded-xl text-sm font-bold transition-colors ${
                  !submittingCustomer &&
                  cFirstName.trim() &&
                  cLastName.trim() &&
                  cUsername.trim() &&
                  cPassword.length >= 6 &&
                  otpVerified &&
                  tcVerified
                    ? 'bg-[#00B248] hover:bg-[#00913B] text-white'
                    : 'bg-white/10 text-zinc-400 cursor-not-allowed'
                }`}
              >
                {submittingCustomer ? 'Hesap Oluşturuluyor...' : 'Ücretsiz Müşteri Hesabını Oluştur'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: DRIVER / PROVIDER REGISTRATION WITH MANDATORY SCROLLED CONTRACT */}
      {tab === 'driver' && (
        <div className="bg-[#111114] border border-white/10 rounded-3xl p-6 space-y-6">
          {driverSubmitDone ? (
            <div className="py-8 text-center space-y-4">
              <ShieldCheck className="w-12 h-12 text-[#00B248] mx-auto" />
              <h2 className="text-xl font-bold text-white">
                Hizmet Veren Başvurunuz ve Sözleşme Kaydınız Alındı
              </h2>
              <p className="text-sm text-zinc-400 max-w-lg mx-auto">
                Yüklediğiniz kimlik, ehliyet, ruhsat, araç fotoğrafları ile birlikte <strong>zaman damgalı ve cihaz bilgili sözleşme onayınız</strong> veritabanına kaydedildi. Admin Panelinden onayladığınız anda <strong>60 gün ücretsiz deneme</strong> süreniz başlar.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {createdDriverAuth && (
                  <button
                    type="button"
                    onClick={() => onAuthSuccess(createdDriverAuth)}
                    className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-sm font-extrabold"
                  >
                    Şoför Panelime Git
                  </button>
                )}
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl border border-white/15 text-zinc-300 text-sm font-semibold hover:bg-white/[0.06]"
                >
                  Giriş Ekranına Dön
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleDriverSubmit} className="space-y-7">
              {/* 1. Category & Driver Info */}
              <div className="space-y-4">
                <h2 className="text-base font-bold text-white pb-2 border-b border-white/8">
                  1. Hizmet Kategorisi ve Şoför Bilgileri
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(Object.keys(DRIVER_CATEGORY_LABELS) as DriverCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleSelectDriverCategory(cat)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                        dCategory === cat
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-[#111114] text-zinc-300 border-white/10 hover:bg-white/[0.06]'
                      }`}
                    >
                      {DRIVER_CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>

                {/* Mandatory Strict Vehicle Class Selection */}
                <div className="p-4 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-emerald-200">
                      Araç Klasmanınızı Seçin (Zorunlu · Klasman Kilitli)
                    </span>
                    <span className="text-[11px] font-semibold text-[#00D256]">
                      Yalnızca seçtiğiniz klasmandaki işleri görebilir ve kabul edebilirsiniz
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {allowedVehicleClassesForCategory(dCategory).map((vc) => (
                      <button
                        key={vc}
                        type="button"
                        onClick={() => {
                          setDVehicleClass(vc);
                          setDTotalKapak(DEFAULT_KAPAK_BY_CLASS[vc].count);
                        }}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          dVehicleClass === vc
                            ? 'bg-[#00B248] text-white border-[#00B248] shadow-sm'
                            : 'bg-[#111114] text-zinc-100 border-emerald-500/30 hover:border-[#00B248]'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{VEHICLE_CLASS_LABELS[vc]}</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            dVehicleClass === vc ? 'text-emerald-50' : 'text-zinc-400'
                          }`}
                        >
                          {VEHICLE_CLASS_SPECS[vc]}
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Nakliye Specialty (Evden Eve vs Ticari/Kapak) & Total Kapak Count */}
                  {(dCategory === 'sehir_ici_nakliye' || dCategory === 'sehirler_arasi_nakliye') && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-emerald-500/30">
                      <div className="sm:col-span-8 space-y-1.5">
                        <div className="text-xs font-extrabold text-emerald-200">
                          Nakliye Uzmanlık Alanınız (Sektör Paneli Kilidi)
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {(['evden_eve', 'ticari_yuk'] as const).map((spec) => (
                            <button
                              key={spec}
                              type="button"
                              onClick={() => setDNakliyeSpecialty(spec)}
                              className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors text-left ${
                                dNakliyeSpecialty === spec
                                  ? 'bg-[#14141A] text-white border-[#0B1315]'
                                  : 'bg-[#111114] text-zinc-100 border-emerald-500/30 hover:border-[#D4AF37]/45'
                              }`}
                            >
                              {NAKLIYE_SPECIALTY_LABELS[spec]}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="sm:col-span-4 space-y-1.5">
                        <label className="text-xs font-extrabold text-emerald-200 block">
                          Toplam Kapak / Bölüm Sayısı
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={dTotalKapak}
                          onChange={(e) =>
                            setDTotalKapak(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-emerald-500/30 bg-[#111114] font-mono text-sm font-extrabold text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Driver Profile Photo (Visible to Customers) + Optional Fleet Invite Code */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-[#16161C] border border-white/10 flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-full bg-white/10 border border-white/15 overflow-hidden shrink-0 flex items-center justify-center">
                      {dProfilePhotoUrl ? (
                        <img
                          src={dProfilePhotoUrl}
                          alt="Şoför profil önizleme"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Camera className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-bold text-white">
                        Şoför Profil Fotoğrafı (Müşterilere Görünür)
                      </div>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111114] border border-white/15 hover:border-slate-500 text-xs font-semibold text-zinc-100 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{dProfilePhotoUrl ? 'Fotoğrafı Değiştir' : 'Profil Fotoğrafı Seç'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            void compressImageToDataUrl(f, 360, 0.8).then((url) => {
                              if (url) setDProfilePhotoUrl(url);
                            });
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#16161C] border border-white/10 flex flex-col justify-center space-y-1.5">
                    <label className="text-xs font-bold text-white block">
                      Filo Şirketi Davet Kodu (Varsa / Opsiyonel)
                    </label>
                    <input
                      type="text"
                      value={dFleetInviteCode}
                      onChange={(e) => void handleLookupFleetInvite(e.target.value)}
                      placeholder="Örn: TK-7K2M veya KR-4B12 (Bağımsızsanız boş bırakın)"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs font-mono uppercase text-white"
                    />
                    {invitePreview && (
                      <div className="text-[11px] font-semibold text-[#00D256] bg-emerald-500/12 border border-emerald-500/30 rounded-lg px-2.5 py-1.5">
                        <strong>{invitePreview.companyName}</strong> ·{' '}
                        {FLEET_SECTOR_LABELS[invitePreview.fleetSector]}
                        {invitePreview.compensation && invitePreview.compensation.model !== 'none' && (
                          <> · {formatFleetCompensationSummary(invitePreview.compensation)}</>
                        )}
                      </div>
                    )}
                    {invitePreviewError && (
                      <div className="text-[11px] font-semibold text-red-300">
                        {invitePreviewError}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Ad Soyad
                    </label>
                    <input
                      type="text"
                      required
                      value={dFullName}
                      onChange={(e) => setDFullName(e.target.value)}
                      placeholder="Adınız ve soyadınız"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Cep Telefonu
                    </label>
                    <input
                      type="tel"
                      required
                      value={dPhone}
                      onChange={(e) => setDPhone(e.target.value)}
                      placeholder="05XX XXX XX XX"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Km Ücretiniz (TL/km)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={dPricePerKm}
                      onChange={(e) => setDPricePerKm(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm font-mono font-bold text-white"
                    />
                  </div>
                </div>

                {/* Private Driver Login Credentials */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-[#16161C] border border-white/10">
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Şoför Kullanıcı Adı
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={dUsername}
                      onChange={(e) => setDUsername(e.target.value.replace(/\s+/g, ''))}
                      placeholder="Örn: sofor_kullanici"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Şifre (En az 6 karakter)
                    </label>
                    <input
                      type="password"
                      required
                      autoComplete="new-password"
                      value={dPassword}
                      onChange={(e) => setDPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Şifre Tekrar
                    </label>
                    <input
                      type="password"
                      required
                      autoComplete="new-password"
                      value={dPasswordConfirm}
                      onChange={(e) => setDPasswordConfirm(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-sm text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Açılış Ücreti (TL, Opsiyonel)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={dBaseFee}
                      onChange={(e) => setDBaseFee(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Yükleme Desteği Ücreti (TL)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={dLoadingFee}
                      onChange={(e) => setDLoadingFee(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      IBAN (Doğrudan FAST Ödeme)
                    </label>
                    <input
                      type="text"
                      value={dIban}
                      onChange={(e) => setDIban(e.target.value)}
                      placeholder="TR00 0000 0000 0000 0000 0000 00"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-xs font-mono text-white"
                    />
                  </div>
                </div>
              </div>

              {/* 2. Vehicle Profile */}
              <div className="space-y-4">
                <h2 className="text-base font-bold text-white pb-2 border-b border-white/8">
                  2. Araç Profili ve Kapasite
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">Marka</label>
                    <input
                      type="text"
                      value={vBrand}
                      onChange={(e) => setVBrand(e.target.value)}
                      placeholder="Örn: Ford"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">Model</label>
                    <input
                      type="text"
                      value={vModel}
                      onChange={(e) => setVModel(e.target.value)}
                      placeholder="Örn: Transit"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">Yıl</label>
                    <input
                      type="number"
                      value={vYear}
                      onChange={(e) => setVYear(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">Plaka</label>
                    <input
                      type="text"
                      value={vPlate}
                      onChange={(e) => setVPlate(e.target.value)}
                      placeholder="34 ABC 123"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 text-sm font-mono uppercase"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Kapasite / Özellik
                    </label>
                    <input
                      type="text"
                      value={vCapacity}
                      onChange={(e) => setVCapacity(e.target.value)}
                      placeholder="Örn: 12 m³ · Kapalı Kasa"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 text-xs"
                    />
                  </div>
                </div>
                {dCategory === 'taksi' && (
                  <div>
                    <label className="text-xs font-semibold text-zinc-400 block mb-1">
                      Ticari Taksi Durağı / Çalışma Bölgesi
                    </label>
                    <input
                      type="text"
                      value={dTaxiStandName}
                      onChange={(e) => setDTaxiStandName(e.target.value)}
                      placeholder="Örn: Kadıköy Rıhtım Taksi Durağı"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 text-sm"
                    />
                  </div>
                )}
              </div>

              {/* 3. Universal Mandatory KYC Documents + 4 Vehicle Photos */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/8">
                  <h2 className="text-base font-bold text-white">
                    3. Evrensel Güvenlik Evrakları (Tüm Kategorilerde Zorunlu)
                  </h2>
                  <span className="text-xs text-zinc-400">
                    Admin onayı olmadan hiçbir kategori aktif olup iş alamaz
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(
                    [
                      { key: 'idFrontName', label: 'Kimlik Ön Yüzü *', isVehiclePhoto: false },
                      { key: 'idBackName', label: 'Kimlik Arka Yüzü *', isVehiclePhoto: false },
                      { key: 'criminalRecordName', label: 'e-Devlet Adli Sicil Kaydı *', isVehiclePhoto: false },
                      { key: 'licenseName', label: 'Ehliyet Fotoğrafı *', isVehiclePhoto: false },
                      { key: 'registrationName', label: 'Araç Ruhsatı *', isVehiclePhoto: false },
                      { key: 'taxPlateName', label: 'Vergi Levhası (Varsa)', isVehiclePhoto: false },
                      { key: 'professionalCertName', label: 'SRC / K1 / K2 Belgesi (Varsa)', isVehiclePhoto: false },
                      { key: 'vehicleFront', label: 'Araç Foto: Ön Görünüm *', isVehiclePhoto: true },
                      { key: 'vehicleRear', label: 'Araç Foto: Arka Görünüm *', isVehiclePhoto: true },
                      { key: 'vehicleSide', label: 'Araç Foto: Yan Görünüm *', isVehiclePhoto: true },
                      { key: 'vehicleCargo', label: 'Araç Foto: Kasa / İç Mekan *', isVehiclePhoto: true },
                    ] as const
                  ).map((item) => {
                    const fileVal = docs[item.key];
                    return (
                      <label
                        key={item.key}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border cursor-pointer text-xs transition-colors ${
                          fileVal
                            ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-200'
                            : 'border-dashed border-white/15 hover:border-slate-500 text-zinc-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{item.label}</div>
                          <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {fileVal || 'Dosya seçilmedi'}
                          </div>
                        </div>
                        {fileVal ? (
                          <FileCheck2 className="w-4 h-4 text-[#00D256] shrink-0" />
                        ) : (
                          <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <input
                          type="file"
                          accept={item.isVehiclePhoto ? 'image/*' : 'image/*,.pdf'}
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            if (item.isVehiclePhoto) {
                              handleVehiclePhotoUpload(item.key, f);
                            } else {
                              setDocs((prev) => ({ ...prev, [item.key]: f.name }));
                            }
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 4. CRITICAL: Mandatory Scroll-to-Bottom Legal Contract with Timestamp & Device Info */}
              <div className="space-y-3 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-5 h-5 text-[#00B248]" />
                    <h2 className="text-base font-bold text-white">
                      4. Zorunlu Kural ve Uyarı Sözleşmesi Onayı
                    </h2>
                  </div>
                  <div className="text-xs font-mono font-semibold text-zinc-400 tabular-nums">
                    Okuma İlerlemesi: %{scrollProgress}
                    {hasScrolledToBottom ? ' · Sona Ulaşıldı' : ' · En Aşağıya Kaydırın'}
                  </div>
                </div>

                <div
                  ref={contractScrollRef}
                  onScroll={handleContractScroll}
                  className="h-60 overflow-y-auto rounded-xl border border-white/15 bg-[#16161C] p-4 space-y-4 text-xs text-zinc-300 leading-relaxed"
                >
                  {DRIVER_LEGAL_CONTRACT_PARAGRAPHS.map((sec) => (
                    <div key={sec.title} className="space-y-1">
                      <h3 className="font-bold text-white text-sm">{sec.title}</h3>
                      <p>{sec.body}</p>
                    </div>
                  ))}
                  <div className="pt-3 border-t border-white/10 text-xs font-bold text-white">
                    --- SÖZLEŞME METNİNİN SONU ---
                  </div>
                </div>

                {contractAcceptedRecord ? (
                  <div className="p-4 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-200 space-y-1">
                    <div className="font-bold flex items-center gap-1.5 text-sm">
                      <CheckCircle2 className="w-4 h-4 text-[#00D256]" />
                      Sözleşme Zaman Damgası ve Cihaz Bilgisi ile Onaylandı
                    </div>
                    <div className="font-mono text-[11px] text-[#00D256]">
                      Zaman Damgası: {contractAcceptedRecord.acceptedAt}
                    </div>
                    <div className="font-mono text-[11px] text-[#00D256] break-all">
                      Cihaz Bilgisi: {contractAcceptedRecord.deviceInfo}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!hasScrolledToBottom}
                    onClick={handleAcceptContract}
                    className={`w-full min-h-[48px] px-5 py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                      hasScrolledToBottom
                        ? 'bg-slate-900 hover:bg-slate-800 text-white'
                        : 'bg-white/10 text-zinc-400 cursor-not-allowed'
                    }`}
                  >
                    {!hasScrolledToBottom && <Lock className="w-4 h-4" />}
                    {hasScrolledToBottom
                      ? 'Okudum, Anladım ve Kabul Ediyorum (Zaman Damgalı Onayla)'
                      : 'Onaylamak için sözleşme metnini en aşağıya kadar kaydırın'}
                  </button>
                )}
              </div>

              {driverFormError && (
                <div className="p-3.5 rounded-xl bg-red-500/12 border border-red-500/35 text-xs font-semibold text-red-300">
                  {driverFormError}
                </div>
              )}

              <button
                type="submit"
                disabled={!contractAcceptedRecord || submittingDriver}
                className={`w-full min-h-[50px] px-6 py-3 rounded-2xl text-sm font-extrabold transition-colors ${
                  contractAcceptedRecord && !submittingDriver
                    ? 'bg-[#00B248] hover:bg-[#00913B] text-white'
                    : 'bg-white/10 text-zinc-400 cursor-not-allowed'
                }`}
              >
                {submittingDriver
                  ? 'Başvuru Sunucuya Gönderiliyor...'
                  : 'Evrakları ve Onaylı Sözleşmeyi Gönder (Admin Onayına İlet)'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: FLEET COMPANY REGISTRATION */}
      {tab === 'fleet' && (
        <div className="bg-[#111114] border border-white/10 rounded-3xl p-6 space-y-6">
          {fRegisteredDone && createdFleetAuth ? (
            <div className="py-8 text-center space-y-4">
              <Building2 className="w-12 h-12 text-[#00B248] mx-auto" />
              <h2 className="text-xl font-bold text-white">
                Filo Şirketi Hesabınız Oluşturuldu
              </h2>
              <div className="inline-flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
                <span className="px-3 py-1 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-[#00913B]">
                  {FLEET_SECTOR_LABELS[createdFleetAuth.fleetCompany?.fleetSector ?? fSector]}
                </span>
                {createdFleetAuth.fleetCompany?.compensation &&
                  createdFleetAuth.fleetCompany.compensation.model !== 'none' && (
                    <span className="px-3 py-1 rounded-xl bg-[#181820] border border-white/10 text-zinc-100">
                      {formatFleetCompensationSummary(createdFleetAuth.fleetCompany.compensation)}
                    </span>
                  )}
              </div>
              <p className="text-sm text-zinc-400 max-w-md mx-auto">
                Sektörünüze özel şoför davet kodunuz hazırlandı. Şoförleriniz kayıt olurken veya şoför panelinden bu kodu girerek doğrudan filonuza bağlanabilir.
              </p>
              {createdFleetAuth.fleetCompany?.inviteCode && (
                <div className="inline-block px-6 py-3 rounded-2xl bg-slate-950 text-white font-mono text-lg font-extrabold tracking-widest">
                  {createdFleetAuth.fleetCompany.inviteCode}
                </div>
              )}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onAuthSuccess(createdFleetAuth)}
                  className="min-h-[46px] px-6 py-2.5 rounded-2xl bg-[#00B248] hover:bg-[#00913B] text-white text-sm font-extrabold"
                >
                  Filo Yönetim Paneline Gir
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleFleetSubmit} className="space-y-6">
              <div className="pb-4 border-b border-white/8">
                <h2 className="text-base font-bold text-white">
                  Filo / Lojistik Şirketi Kaydı
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Filonuzun türünü (Taksi, Kurye, Evden Eve, Ticari Nakliye vb.) ve isteğe bağlı şoför yüzde/araç kiralama şartlarınızı belirleyin; sektörünüze özel davet koduyla şoförlerinizi kolayca toplayın.
                </p>
              </div>

              {fFormError && (
                <div className="p-3 rounded-xl bg-red-500/12 border border-red-500/35 text-xs font-semibold text-red-300">
                  {fFormError}
                </div>
              )}

              {/* 1. Fleet Sector Selection */}
              <div className="p-4 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-emerald-200">
                    1. Filo Türünü / Sektörünü Seçin (Zorunlu)
                  </span>
                  <span className="text-[11px] font-semibold text-[#00D256]">
                    Davet kodunuz sadece seçtiğiniz branştaki şoförlerle eşleşir (Karma hariç)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {(Object.keys(FLEET_SECTOR_LABELS) as FleetSector[]).map((sec) => {
                    const active = fSector === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setFSector(sec)}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          active
                            ? 'bg-[#14141A] text-white border-[#0B1315] shadow-sm'
                            : 'bg-[#111114] text-zinc-100 border-emerald-500/30 hover:border-[#00B248]'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{FLEET_SECTOR_LABELS[sec]}</div>
                        <div
                          className={`text-[11px] mt-0.5 leading-snug ${
                            active ? 'text-slate-300' : 'text-zinc-400'
                          }`}
                        >
                          {FLEET_SECTOR_DESCRIPTIONS[sec]}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Optional Driver Share % / Vehicle Rental Model */}
              <div className="p-4 rounded-2xl bg-[#16161C] border border-white/10 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">
                    2. Şoför Yüzdelik Pay / Araç Kiralama Modeli (İsteğe Bağlı)
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    Sonradan filo panelinden veya şoför bazlı değiştirebilirsiniz
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(Object.keys(FLEET_COMP_MODEL_LABELS) as FleetCompModel[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setFCompModel(m)}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors text-left ${
                        fCompModel === m
                          ? 'bg-[#00B248] text-white border-[#00B248] shadow-sm'
                          : 'bg-[#111114] text-zinc-300 border-white/10 hover:border-[#D4AF37]/45'
                      }`}
                    >
                      {FLEET_COMP_MODEL_LABELS[m]}
                    </button>
                  ))}
                </div>

                {(fCompModel === 'percentage' || fCompModel === 'salary_plus_bonus') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-xs font-semibold text-zinc-300 block mb-1">
                        {fCompModel === 'percentage'
                          ? 'Şoföre Verilecek Yüzde (%)'
                          : 'Maaş Üzeri Şoför Prim Yüzdesi (%)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={fDriverSharePct}
                        onChange={(e) => setFDriverSharePct(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-sm font-extrabold text-white"
                      />
                    </div>
                    <div className="rounded-xl bg-[#111114] border border-white/10 px-3.5 py-2.5 flex items-center justify-between">
                      <div>
                        <div className="text-[11px] text-zinc-400">
                          {fCompModel === 'percentage' ? 'Otomatik Paylaşım Özeti' : 'Prim Özeti'}
                        </div>
                        <div className="text-xs font-extrabold text-[#0B1315] mt-0.5 font-mono">
                          {fCompModel === 'percentage'
                            ? `Şoför %${Math.max(0, Math.min(100, Math.round(Number(fDriverSharePct) || 0)))} · Filo %${100 - Math.max(0, Math.min(100, Math.round(Number(fDriverSharePct) || 0)))}`
                            : `Sabit Maaş + %${Math.max(0, Math.min(100, Math.round(Number(fDriverSharePct) || 0)))} Sefer Primi`}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {fCompModel === 'vehicle_rental' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-xs font-semibold text-zinc-300 block mb-1">
                        Araç Kiralama Bedeli (TL)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="50"
                        value={fRentalFeeTL}
                        onChange={(e) => setFRentalFeeTL(e.target.value)}
                        placeholder="Örn: 1500"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] font-mono text-sm font-extrabold text-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-zinc-300 block mb-1">
                        Kira Periyodu
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['gunluk', 'haftalik', 'aylik'] as const).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setFRentalPeriod(p)}
                            className={`min-h-[42px] rounded-xl border text-xs font-bold transition-colors ${
                              fRentalPeriod === p
                                ? 'bg-[#14141A] text-white border-[#0B1315]'
                                : 'bg-[#111114] text-zinc-300 border-white/15'
                            }`}
                          >
                            {FLEET_RENTAL_PERIOD_LABELS[p]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Anlaşma / Çalışma Şartı Notu (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={fCompNote}
                    onChange={(e) => setFCompNote(e.target.value)}
                    placeholder="Örn: Yakıt şoföre ait, araç bakımı ve sigorta filomuza aittir."
                    className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 bg-[#111114] text-xs text-white"
                  />
                </div>
              </div>

              {/* 3. Company Contact & Login Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Filo / Şirket Ünvanı *
                  </label>
                  <input
                    type="text"
                    required
                    value={fCompanyName}
                    onChange={(e) => setFCompanyName(e.target.value)}
                    placeholder="Örn: Marmara Ekspres Taksi / Lojistik A.Ş."
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Vergi Numarası (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    value={fTaxNumber}
                    onChange={(e) => setFTaxNumber(e.target.value)}
                    placeholder="10 haneli vergi no"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm font-mono text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Yetkili Ad Soyad *
                  </label>
                  <input
                    type="text"
                    required
                    value={fContactName}
                    onChange={(e) => setFContactName(e.target.value)}
                    placeholder="Operasyon yetkilisi adı"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Yetkili Cep Telefonu *
                  </label>
                  <input
                    type="tel"
                    required
                    value={fPhone}
                    onChange={(e) => setFPhone(e.target.value)}
                    placeholder="05XX XXX XX XX"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 text-sm font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-[#16161C] border border-white/10">
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Filo Kullanıcı Adı *
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={fUsername}
                    onChange={(e) => setFUsername(e.target.value.replace(/\s+/g, ''))}
                    placeholder="Örn: marmara_filo"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Şifre (En az 6 karakter) *
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={fPassword}
                    onChange={(e) => setFPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-400 block mb-1">
                    Şifre Tekrar *
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={fPasswordConfirm}
                    onChange={(e) => setFPasswordConfirm(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#111114] text-sm text-white"
                  />
                </div>
              </div>

              {/* 4. Mandatory Corporate Fleet Documents for Admin Approval */}
              <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-amber-200">
                    4. Zorunlu Kurumsal Filo Evrakları (Yönetici Onay Kilidi)
                  </span>
                  <span className="text-[11px] font-semibold text-amber-200">
                    Evraklar yönetici tarafından onaylanmadan davet kodu ve iş atama açılmaz
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      {
                        key: 'taxPlate',
                        nameKey: 'taxPlateName',
                        label: 'Vergi Levhası *',
                        hint: 'Güncel şirket vergi levhası (JPG/PNG/PDF)',
                      },
                      {
                        key: 'tradeRegistry',
                        nameKey: 'tradeRegistryName',
                        label: 'Ticaret Sicil / Oda Kayıt Belgesi *',
                        hint: 'Faaliyet veya sicil gazetesi',
                      },
                      {
                        key: 'authSignature',
                        nameKey: 'authSignatureName',
                        label: 'İmza Sirküleri & Yetkili Kimliği *',
                        hint: 'Şirket yetkilisinin kimlik ve imza belgesi',
                      },
                      {
                        key: 'transportCert',
                        nameKey: 'transportCertName',
                        label: 'Taşıma Yetki Belgesi (K1/K2/L1/P1) *',
                        hint: 'Sektörünüze uygun yetki veya durak/oda belgesi',
                      },
                    ] as const
                  ).map((docItem) => {
                    const uploadedName = fDocs[docItem.nameKey];
                    return (
                      <label
                        key={docItem.key}
                        className={`block p-3 rounded-xl border cursor-pointer transition-colors ${
                          uploadedName
                            ? 'bg-emerald-500/12 border-emerald-500/30'
                            : 'bg-[#111114] border-amber-500/30 hover:border-amber-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">{docItem.label}</span>
                          <span
                            className={`text-[10px] font-extrabold ${
                              uploadedName ? 'text-[#00913B]' : 'text-[#E5C158]'
                            }`}
                          >
                            {uploadedName ? 'Yüklendi ✓' : 'Dosya Seç'}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5 truncate">
                          {uploadedName || docItem.hint}
                        </div>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleFleetDocUpload(docItem.key, f);
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingFleet}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#14141A] hover:bg-slate-800 text-white text-sm font-extrabold transition-colors"
              >
                {submittingFleet
                  ? 'Filo Başvurusu Gönderiliyor...'
                  : `${FLEET_SECTOR_LABELS[fSector]} Başvurusunu Yönetici Onayına Gönder`}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
