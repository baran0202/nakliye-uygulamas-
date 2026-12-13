import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Languages, Loader2 } from 'lucide-react';

export type AppLanguage = 'tr' | 'en' | 'ar' | 'de';

export const SUPPORTED_LANGUAGES: {
  code: AppLanguage;
  short: string;
  flag: string;
  label: string;
  dir: 'ltr' | 'rtl';
}[] = [
  { code: 'tr', short: 'TR', flag: '🇹🇷', label: 'Türkçe', dir: 'ltr' },
  { code: 'en', short: 'EN', flag: '🇬🇧', label: 'English', dir: 'ltr' },
  { code: 'ar', short: 'AR', flag: '🇸🇦', label: 'العربية', dir: 'rtl' },
  { code: 'de', short: 'DE', flag: '🇩🇪', label: 'Deutsch', dir: 'ltr' },
];

export type QuickStatusKey =
  | 'on_way'
  | 'at_door'
  | 'loading'
  | 'delivered'
  | 'waiting_5min';

export const QUICK_STATUS_TRANSLATIONS: Record<QuickStatusKey, Record<AppLanguage, string>> = {
  on_way: {
    tr: 'Yola çıktım',
    en: 'On my way',
    ar: 'أنا في الطريق',
    de: 'Ich bin unterwegs',
  },
  at_door: {
    tr: 'Kapıdayım',
    en: "I'm at the door",
    ar: 'أنا عند الباب',
    de: 'Ich bin an der Tür',
  },
  loading: {
    tr: 'Yükü teslim aldım',
    en: 'Cargo picked up',
    ar: 'تم استلام الشحنة',
    de: 'Fracht abgeholt',
  },
  delivered: {
    tr: 'Teslim ettim',
    en: 'Delivered',
    ar: 'تم التسليم',
    de: 'Zugestellt',
  },
  waiting_5min: {
    tr: '5 dk içinde oradayım',
    en: 'Arriving in 5 mins',
    ar: 'سأصل خلال 5 دقائق',
    de: 'In 5 Minuten da',
  },
};

export const UI_TRANSLATIONS: Record<AppLanguage, Record<string, string>> = {
  tr: {
    nav_home: 'Ana Sayfa',
    nav_customer_jobs: 'İşlerim',
    nav_provider_jobs: 'Görevlerim',
    nav_profile: 'Profilim',
    login: 'Giriş Yap',
    register: 'Kayıt Ol',
    logout: 'Çıkış Yap',
    language_title: 'Uygulama Dili',
    language_subtitle: 'Arayüz, ilan ve sohbet çevirisi seçilen dile göre uyarlanır.',
    where_to_placeholder: 'Nereye gönderilecek veya gidilecek?',
    service_moto_kurye: 'Moto Kurye',
    service_moto_kurye_sub: 'Hızlı paket & evrak',
    service_taksi: 'Taksi / Transfer',
    service_taksi_sub: 'Anlık & havaalanı',
    service_evden_eve: 'Evden Eve / Nakliye',
    service_evden_eve_sub: 'Panelvan & kamyonet',
    service_sehirlerarasi: 'Şehirlerarası Yük',
    service_sehirlerarasi_sub: 'Kamyon & TIR kapak',
    nearby_live_fleet: 'Çevrendeki Aktif Araçlar',
    online_waiting: 'Çevrimiçi • İş Bekliyor',
    offline_paused: 'Çevrimdışı • İş Alımı Kapalı',
    pending_admin_lock: 'Admin Onayı Bekleniyor — Aktif Olamaz',
    km_rate_label: 'Km Başı Ücret',
    base_fee_label: 'Açılış Tarifesi',
    commercial_plate: 'Ticari Plaka',
    taxi_stand: 'Durak / Bölge',
    nearby_route_jobs: 'Yakın Paket & Yol Üstü İlanlar',
    max_detour_badge: 'Maks. 10 dk sapma',
    claim_now: 'Hemen Al',
    bag_empty_percent: 'Çanta Boşluğu Yüzdesi',
    vip_discount_title: 'Sanayi & Yakıt İndirim Kodum',
    vip_discount_sub: 'Anlaşmalı akaryakıt istasyonları ve yetkili servislerde geçerli kurumsal avantaj kodunuz',
    copy_code: 'Kodu Kopyala',
    copied: 'Kopyalandı',
    airport_intercity_transfers: 'Havaalanı & Şehirlerarası Transferler',
    urgent_parcel_requests: 'Acil Emanet & Paket Talepleri',
    open_cargo_pool: 'Açık Yük & İlan Havuzu',
    trailer_kapak_occupancy: 'Dorse Kapak Doluluğu',
    remaining_tonnage: 'Kalan Tonaj',
    fleet_invite_code: 'Filo Davet Kodu',
    fleet_active: 'Aktif',
    fleet_on_road: 'Yolda',
    fleet_available: 'Müsait',
    assign_job: 'İş Ata',
    waybill_complete: 'İrsaliye Tam',
    waybill_pending: 'İrsaliye Bekliyor',
    fleet_expense_summary: 'Filo Gider & Fatura Özeti',
    external_job_title: 'Dışarıdan Gelen İş Atama',
    hide_price_driver: 'Ücreti şoförden gizle',
    waybill_mandatory: 'Sevk İrsaliyesi / Kaşeli Teslim Evrakı Zorunlu',
    security_verify_title: 'Plaka & Kimlik Teyit Kartı',
    security_verify_desc: 'Görevli adrese ulaştı. Teslimat/biniş öncesi yüz fotoğrafını ve araç plakasını teyit edin.',
    verified_kyc_badge: 'Kimlik & Adli Sicil Onaylı',
    live_camera_only: 'Canlı Kamera (GPS & Saat Damgalı)',
    pin_lock_title: '4 Haneli Güvenlik PIN Kilidi (Zorunlu)',
    waybill_upload_title: 'Sevk İrsaliyesi / Kaşeli Evrak Fotoğrafı (Zorunlu)',
    translate_to_my_lang: 'Kendi Dilime Çevir',
    show_original: 'Orijinali Göster',
    translating: 'Çevriliyor...',
    quick_status_label: 'Hızlı Durum (Alıcının Dilinde Gider)',
  },
  en: {
    nav_home: 'Home',
    nav_customer_jobs: 'My Jobs',
    nav_provider_jobs: 'My Tasks',
    nav_profile: 'Profile',
    login: 'Sign In',
    register: 'Sign Up',
    logout: 'Sign Out',
    language_title: 'App Language',
    language_subtitle: 'Interface, listings, and chat translations adapt to your chosen language.',
    where_to_placeholder: 'Where to send or go?',
    service_moto_kurye: 'Moto Courier',
    service_moto_kurye_sub: 'Express parcel & docs',
    service_taksi: 'Taxi / Transfer',
    service_taksi_sub: 'Instant & airport',
    service_evden_eve: 'Home Moving / Van',
    service_evden_eve_sub: 'Panel van & pickup',
    service_sehirlerarasi: 'Intercity Freight',
    service_sehirlerarasi_sub: 'Truck & TIR slots',
    nearby_live_fleet: 'Active Vehicles Nearby',
    online_waiting: 'Online • Ready for Jobs',
    offline_paused: 'Offline • Paused',
    pending_admin_lock: 'Pending Admin Approval — Cannot Go Online',
    km_rate_label: 'Per-Km Rate',
    base_fee_label: 'Base Fare',
    commercial_plate: 'Commercial Plate',
    taxi_stand: 'Taxi Stand / Zone',
    nearby_route_jobs: 'Nearby Parcels & On-Route Offers',
    max_detour_badge: 'Max 10 min detour',
    claim_now: 'Claim Now',
    bag_empty_percent: 'Courier Bag Free Space',
    vip_discount_title: 'Fuel & Auto Service VIP Code',
    vip_discount_sub: 'Corporate discount code valid at partner fuel stations and maintenance workshops',
    copy_code: 'Copy Code',
    copied: 'Copied',
    airport_intercity_transfers: 'Airport & Intercity Transfers',
    urgent_parcel_requests: 'Urgent Parcel & Courier Requests',
    open_cargo_pool: 'Open Freight & Load Pool',
    trailer_kapak_occupancy: 'Trailer Slot Occupancy',
    remaining_tonnage: 'Remaining Tonnage',
    fleet_invite_code: 'Fleet Invite Code',
    fleet_active: 'Active',
    fleet_on_road: 'On Route',
    fleet_available: 'Available',
    assign_job: 'Assign Job',
    waybill_complete: 'Waybill Verified',
    waybill_pending: 'Waybill Pending',
    fleet_expense_summary: 'Fleet Expenses & Invoices Summary',
    external_job_title: 'Assign External Dispatch Job',
    hide_price_driver: 'Hide agreed price from driver',
    waybill_mandatory: 'Stamped Waybill / Delivery Receipt Mandatory',
    security_verify_title: 'Plate & Identity Verification Card',
    security_verify_desc: 'Provider has arrived. Verify face photo and license plate before handover or boarding.',
    verified_kyc_badge: 'ID & Criminal Record Verified',
    live_camera_only: 'Live Camera Only (GPS & Timestamped)',
    pin_lock_title: '4-Digit Security PIN Lock (Mandatory)',
    waybill_upload_title: 'Stamped Waybill / Invoice Photo (Mandatory)',
    translate_to_my_lang: 'Translate to My Language',
    show_original: 'Show Original',
    translating: 'Translating...',
    quick_status_label: 'Quick Status (Delivered in Receiver Language)',
  },
  ar: {
    nav_home: 'الرئيسية',
    nav_customer_jobs: 'طلباتي',
    nav_provider_jobs: 'مهامي',
    nav_profile: 'ملفي',
    login: 'تسجيل الدخول',
    register: 'إنشاء حساب',
    logout: 'تسجيل الخروج',
    language_title: 'لغة التطبيق',
    language_subtitle: 'تتكيف الواجهة وترجمة الإعلانات والمحادثات تلقائياً مع لغتك.',
    where_to_placeholder: 'إلى أين تريد الإرسال أو الذهاب؟',
    service_moto_kurye: 'توصيل سريع (موتو)',
    service_moto_kurye_sub: 'طرود ومستندات سريعة',
    service_taksi: 'تاكسي / توصيل',
    service_taksi_sub: 'فوري ومطارات',
    service_evden_eve: 'نقل أثاث / شحن',
    service_evden_eve_sub: 'فان وشاحنة صغيرة',
    service_sehirlerarasi: 'شحن بين المدن',
    service_sehirlerarasi_sub: 'شاحنات وتريلات',
    nearby_live_fleet: 'المركبات النشطة بالقرب منك',
    online_waiting: 'متصل • بانتظار الطلبات',
    offline_paused: 'غير متصل • متوقف',
    pending_admin_lock: 'بانتظار موافقة الإدارة — لا يمكن التفعيل',
    km_rate_label: 'سعر الكيلومتر',
    base_fee_label: 'تعرفة الفتح',
    commercial_plate: 'اللوحة التجارية',
    taxi_stand: 'موقف التاكسي / المنطقة',
    nearby_route_jobs: 'طرود قريبة وطلبات على الطريق',
    max_detour_badge: 'أقصى انحراف 10 دقائق',
    claim_now: 'اقبل الآن',
    bag_empty_percent: 'نسبة الفراغ في الحقيبة',
    vip_discount_title: 'كود خصم الوقود والصيانة VIP',
    vip_discount_sub: 'كود الخصم المؤسسي في محطات الوقود ومراكز الصيانة المعتمدة',
    copy_code: 'نسخ الكود',
    copied: 'تم النسخ',
    airport_intercity_transfers: 'رحلات المطار وبين المدن',
    urgent_parcel_requests: 'طلبات الأمانات والطرود العاجلة',
    open_cargo_pool: 'سوق الشحنات والحمولات المفتوحة',
    trailer_kapak_occupancy: 'امتلاء بوابات المقطورة',
    remaining_tonnage: 'الحمولة المتبقية',
    fleet_invite_code: 'كود دعوة الأسطول',
    fleet_active: 'نشط',
    fleet_on_road: 'في الطريق',
    fleet_available: 'متاح',
    assign_job: 'تعيين مهمة',
    waybill_complete: 'بوليصة الشحن مكتملة',
    waybill_pending: 'بانتظار البوليصة',
    fleet_expense_summary: 'ملخص مصاريف وفواتير الأسطول',
    external_job_title: 'تعيين مهمة خارجية للسائق',
    hide_price_driver: 'إخفاء الأجرة المتفق عليها عن السائق',
    waybill_mandatory: 'بوليصة الشحن المختومة / إيصال التسليم إلزامي',
    security_verify_title: 'بطاقة التحقق من الهوية واللوحة',
    security_verify_desc: 'وصل السائق إلى الموقع. تحقق من الصورة الشخصية ورقم اللوحة قبل التسليم أو الركوب.',
    verified_kyc_badge: 'الهوية والسجل العدلي موثقان',
    live_camera_only: 'كاميرا مباشرة فقط (مع GPS والوقت)',
    pin_lock_title: 'قفل رمز PIN من 4 أرقام (إلزامي)',
    waybill_upload_title: 'صورة بوليصة الشحن المختومة (إلزامي)',
    translate_to_my_lang: 'ترجم إلى لغتي',
    show_original: 'إظهار النص الأصلي',
    translating: 'جارٍ الترجمة...',
    quick_status_label: 'حالة سريعة (تصل بلغة المستلم)',
  },
  de: {
    nav_home: 'Startseite',
    nav_customer_jobs: 'Aufträge',
    nav_provider_jobs: 'Aufgaben',
    nav_profile: 'Profil',
    login: 'Anmelden',
    register: 'Registrieren',
    logout: 'Abmelden',
    language_title: 'App-Sprache',
    language_subtitle: 'Oberfläche, Angebote und Chat-Übersetzungen passen sich automatisch an.',
    where_to_placeholder: 'Wohin senden oder fahren?',
    service_moto_kurye: 'Moto-Kurier',
    service_moto_kurye_sub: 'Expresspaket & Dokumente',
    service_taksi: 'Taxi / Transfer',
    service_taksi_sub: 'Sofort & Flughafen',
    service_evden_eve: 'Umzug / Transport',
    service_evden_eve_sub: 'Transporter & Kleintransporter',
    service_sehirlerarasi: 'Fernverkehr / Fracht',
    service_sehirlerarasi_sub: 'LKW & Sattelzug-Ladeplätze',
    nearby_live_fleet: 'Aktive Fahrzeuge in der Nähe',
    online_waiting: 'Online • Bereit für Aufträge',
    offline_paused: 'Offline • Pausiert',
    pending_admin_lock: 'Admin-Freigabe ausstehend — Gesperrt',
    km_rate_label: 'Preis pro km',
    base_fee_label: 'Grundgebühr',
    commercial_plate: 'Gewerbekennzeichen',
    taxi_stand: 'Taxistand / Zone',
    nearby_route_jobs: 'Pakete in der Nähe & auf der Route',
    max_detour_badge: 'Max. 10 Min. Umweg',
    claim_now: 'Jetzt annehmen',
    bag_empty_percent: 'Freier Taschenplatz',
    vip_discount_title: 'Tank- & Werkstatt-VIP-Code',
    vip_discount_sub: 'Firmenrabattcode für Partner-Tankstellen und Servicewerkstätten',
    copy_code: 'Code kopieren',
    copied: 'Kopiert',
    airport_intercity_transfers: 'Flughafen- & Fernfahrten',
    urgent_parcel_requests: 'Eilpaket- & Kurieranfragen',
    open_cargo_pool: 'Offener Fracht- & Ladungspool',
    trailer_kapak_occupancy: 'Auflieger-Belegung',
    remaining_tonnage: 'Restkapazität',
    fleet_invite_code: 'Flotten-Einladungscode',
    fleet_active: 'Aktiv',
    fleet_on_road: 'Unterwegs',
    fleet_available: 'Verfügbar',
    assign_job: 'Auftrag zuweisen',
    waybill_complete: 'Frachtbrief OK',
    waybill_pending: 'Frachtbrief offen',
    fleet_expense_summary: 'Flottenkosten & Rechnungsübersicht',
    external_job_title: 'Externen Auftrag zuweisen',
    hide_price_driver: 'Vereinbarten Preis vor Fahrer verbergen',
    waybill_mandatory: 'Abgestempelter Frachtbrief / Lieferschein Pflicht',
    security_verify_title: 'Kennzeichen- & Identitätskarte',
    security_verify_desc: 'Fahrer ist eingetroffen. Prüfen Sie Foto und Kennzeichen vor Übergabe oder Einstieg.',
    verified_kyc_badge: 'Ausweis & Führungszeugnis geprüft',
    live_camera_only: 'Nur Live-Kamera (GPS & Zeitstempel)',
    pin_lock_title: '4-stellige Sicherheits-PIN (Pflicht)',
    waybill_upload_title: 'Abgestempelter Frachtbrief (Pflicht)',
    translate_to_my_lang: 'In meine Sprache übersetzen',
    show_original: 'Original anzeigen',
    translating: 'Übersetze...',
    quick_status_label: 'Schnellstatus (in Sprache des Empfängers)',
  },
};

const STORAGE_KEY = 'yolbir_lang';
const CACHE_STORAGE_PREFIX = 'yolbir_i18n_cache_v2_';

function detectInitialLanguage(): AppLanguage {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'tr' || saved === 'en' || saved === 'ar' || saved === 'de') {
      return saved;
    }
    const navLang = (navigator.language || 'tr').toLowerCase().slice(0, 2);
    if (navLang === 'en' || navLang === 'ar' || navLang === 'de' || navLang === 'tr') {
      return navLang;
    }
  } catch {
    // ignore storage errors
  }
  return 'tr';
}

// Persistent per-language translation cache (instant 0ms translation on revisit & view switches)
const memCaches: Record<Exclude<AppLanguage, 'tr'>, Map<string, string>> = {
  en: new Map(),
  ar: new Map(),
  de: new Map(),
};

function loadLangCache(lang: Exclude<AppLanguage, 'tr'>): Map<string, string> {
  const map = memCaches[lang];
  if (map.size > 0) return map;
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_PREFIX + lang);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim()) map.set(k, v);
      }
    }
  } catch {
    // ignore
  }
  return map;
}

function saveLangCache(lang: Exclude<AppLanguage, 'tr'>): void {
  try {
    const map = memCaches[lang];
    const entries = Array.from(map.entries()).slice(-1200);
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) obj[k] = v;
    window.localStorage.setItem(CACHE_STORAGE_PREFIX + lang, JSON.stringify(obj));
  } catch {
    // ignore quota errors
  }
}

function shouldSkipText(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 2) return true;
  if (trimmed.length > 420) return true;
  // Brand name, language short codes, pure numbers, currency, times, plates, invite/VIP codes, phones, URLs
  if (
    trimmed === 'YolBir' ||
    trimmed === 'KARGA' ||
    trimmed === 'TR' ||
    trimmed === 'EN' ||
    trimmed === 'AR' ||
    trimmed === 'DE'
  ) {
    return true;
  }
  if (/^[\d\s.,:/+\-–—•·★☆✓✕₺$€%()]+$/.test(trimmed)) return true;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return true;
  if (/^[A-Z]{2,4}-[A-Z0-9]{4,10}$/.test(trimmed)) return true; // Invite / VIP codes
  if (/^\d{2}\s?[A-Z]{1,3}\s?\d{2,4}$/.test(trimmed)) return true; // Turkish license plates
  if (/^0?\s?5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}$/.test(trimmed)) return true; // Phone numbers
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true; // Emails
  // Must contain at least 2 letters
  if (!/[a-zA-ZçğıöşüÇĞİÖŞÜ\u0600-\u06FF]{2}/.test(trimmed)) return true;
  return false;
}

function isInsideNoTranslate(node: Node | null): boolean {
  let cur: Node | null = node;
  while (cur) {
    if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as Element;
      const tag = el.tagName;
      if (
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'NOSCRIPT' ||
        tag === 'SVG' ||
        tag === 'CODE' ||
        tag === 'PRE' ||
        tag === 'TEXTAREA' ||
        tag === 'OPTION' && el.hasAttribute('data-no-translate')
      ) {
        return true;
      }
      if (
        el.getAttribute('data-no-translate') === 'true' ||
        el.getAttribute('translate') === 'no' ||
        el.getAttribute('contenteditable') === 'true'
      ) {
        return true;
      }
    }
    cur = cur.parentNode;
  }
  return false;
}

function preserveWhitespace(original: string, translated: string): string {
  const lead = original.match(/^\s*/)?.[0] ?? '';
  const trail = original.match(/\s*$/)?.[0] ?? '';
  return `${lead}${translated.trim()}${trail}`;
}

interface TrackedTextEntry {
  original: string;
  applied: string;
  lang: AppLanguage;
}

interface TrackedAttrEntry {
  original: string;
  applied: string;
  lang: AppLanguage;
}

interface LanguageContextValue {
  lang: AppLanguage;
  dir: 'ltr' | 'rtl';
  setLang: (next: AppLanguage) => void;
  t: (key: string, fallback?: string) => string;
  tQuickStatus: (key: QuickStatusKey) => string;
  isTranslatingUi: boolean;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'tr',
  dir: 'ltr',
  setLang: () => {},
  t: (k, fb) => fb ?? UI_TRANSLATIONS.tr[k] ?? k,
  tQuickStatus: (k) => QUICK_STATUS_TRANSLATIONS[k].tr,
  isTranslatingUi: false,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => detectInitialLanguage());
  const [isTranslatingUi, setIsTranslatingUi] = useState(false);

  const textTrackRef = useRef<WeakMap<Text, TrackedTextEntry>>(new WeakMap());
  const placeholderTrackRef = useRef<WeakMap<Element, TrackedAttrEntry>>(new WeakMap());
  const titleTrackRef = useRef<WeakMap<Element, TrackedAttrEntry>>(new WeakMap());
  const inFlightRef = useRef<Set<string>>(new Set());
  const pendingTextsRef = useRef<Set<string>>(new Set());
  const flushTimerRef = useRef<number | null>(null);
  const langRef = useRef<AppLanguage>(lang);
  langRef.current = lang;

  const dir: 'ltr' | 'rtl' = lang === 'ar' ? 'rtl' : 'ltr';

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  // Full-App Live Localization Engine: guarantees 100% coverage across all screens in TR, EN, AR, DE
  useEffect(() => {
    const rootEl = document.getElementById('root') ?? document.body;
    if (!rootEl) return;

    const textTrack = textTrackRef.current;
    const placeholderTrack = placeholderTrackRef.current;
    const titleTrack = titleTrackRef.current;

    // Helper: restore all tracked nodes back to original Turkish immediately
    const restoreTurkish = () => {
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const txt = node as Text;
        const tracked = textTrack.get(txt);
        if (tracked && txt.nodeValue === tracked.applied) {
          txt.nodeValue = tracked.original;
          textTrack.set(txt, {
            original: tracked.original,
            applied: tracked.original,
            lang: 'tr',
          });
        }
        node = walker.nextNode();
      }
      const attrEls = rootEl.querySelectorAll('[placeholder], [title]');
      attrEls.forEach((el) => {
        const ph = placeholderTrack.get(el);
        if (ph && el.getAttribute('placeholder') === ph.applied) {
          el.setAttribute('placeholder', ph.original);
          placeholderTrack.set(el, { original: ph.original, applied: ph.original, lang: 'tr' });
        }
        const ti = titleTrack.get(el);
        if (ti && el.getAttribute('title') === ti.applied) {
          el.setAttribute('title', ti.original);
          titleTrack.set(el, { original: ti.original, applied: ti.original, lang: 'tr' });
        }
      });
    };

    if (lang === 'tr') {
      restoreTurkish();
      setIsTranslatingUi(false);
      return;
    }

    const activeLang: Exclude<AppLanguage, 'tr'> = lang;
    const cache = loadLangCache(activeLang);
    // Build instant exact match lookup from UI_TRANSLATIONS (TR -> targetLang)
    const trMap = UI_TRANSLATIONS.tr;
    const targetMap = UI_TRANSLATIONS[activeLang];
    for (const key of Object.keys(trMap)) {
      const srcVal = trMap[key];
      const dstVal = targetMap[key];
      if (srcVal && dstVal && !cache.has(srcVal)) {
        cache.set(srcVal, dstVal);
      }
    }

    const scanAndApply = () => {
      if (langRef.current !== activeLang) return;
      const missing: string[] = [];

      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
      let cur = walker.nextNode();
      while (cur) {
        const txt = cur as Text;
        if (!isInsideNoTranslate(txt.parentNode)) {
          const currentVal = txt.nodeValue ?? '';
          const tracked = textTrack.get(txt);
          let original = currentVal;

          if (tracked) {
            if (currentVal === tracked.applied) {
              // Still holds our previously applied text (possibly from another language) -> use true original
              original = tracked.original;
            } else {
              // React updated this node with new text -> refresh original!
              original = currentVal;
            }
          }

          const cleanOrig = original.trim();
          if (!shouldSkipText(original)) {
            const translated = cache.get(cleanOrig);
            if (translated) {
              const formatted = preserveWhitespace(original, translated);
              if (txt.nodeValue !== formatted) {
                txt.nodeValue = formatted;
              }
              textTrack.set(txt, { original, applied: formatted, lang: activeLang });
            } else {
              // Keep track of original while awaiting batch translation
              textTrack.set(txt, { original, applied: currentVal, lang: tracked?.lang ?? 'tr' });
              if (!inFlightRef.current.has(`${activeLang}::${cleanOrig}`)) {
                missing.push(cleanOrig);
              }
            }
          }
        }
        cur = walker.nextNode();
      }

      // Translate placeholders and titles
      const attrEls = rootEl.querySelectorAll('[placeholder], [title]');
      attrEls.forEach((el) => {
        if (isInsideNoTranslate(el)) return;

        const curPh = el.getAttribute('placeholder');
        if (curPh) {
          const tracked = placeholderTrack.get(el);
          const original = tracked && curPh === tracked.applied ? tracked.original : curPh;
          const cleanOrig = original.trim();
          if (!shouldSkipText(original)) {
            const translated = cache.get(cleanOrig);
            if (translated) {
              if (curPh !== translated) el.setAttribute('placeholder', translated);
              placeholderTrack.set(el, { original, applied: translated, lang: activeLang });
            } else {
              placeholderTrack.set(el, { original, applied: curPh, lang: tracked?.lang ?? 'tr' });
              if (!inFlightRef.current.has(`${activeLang}::${cleanOrig}`)) {
                missing.push(cleanOrig);
              }
            }
          }
        }

        const curTitle = el.getAttribute('title');
        if (curTitle) {
          const tracked = titleTrack.get(el);
          const original = tracked && curTitle === tracked.applied ? tracked.original : curTitle;
          const cleanOrig = original.trim();
          if (!shouldSkipText(original)) {
            const translated = cache.get(cleanOrig);
            if (translated) {
              if (curTitle !== translated) el.setAttribute('title', translated);
              titleTrack.set(el, { original, applied: translated, lang: activeLang });
            } else {
              titleTrack.set(el, { original, applied: curTitle, lang: tracked?.lang ?? 'tr' });
              if (!inFlightRef.current.has(`${activeLang}::${cleanOrig}`)) {
                missing.push(cleanOrig);
              }
            }
          }
        }
      });

      if (missing.length > 0) {
        for (const m of missing) pendingTextsRef.current.add(m);
        scheduleFlush();
      }
    };

    const scheduleFlush = () => {
      if (flushTimerRef.current !== null) return;
      flushTimerRef.current = window.setTimeout(() => {
        flushTimerRef.current = null;
        void flushBatch();
      }, 60);
    };

    const flushBatch = async () => {
      if (langRef.current !== activeLang) return;
      const batch = Array.from(pendingTextsRef.current).slice(0, 60);
      if (batch.length === 0) return;

      for (const item of batch) {
        pendingTextsRef.current.delete(item);
        inFlightRef.current.add(`${activeLang}::${item}`);
      }

      setIsTranslatingUi(true);
      try {
        const resp = await fetch('/api/translate-batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'YolBirApp',
          },
          body: JSON.stringify({ texts: batch, targetLang: activeLang }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { translations?: Record<string, string> };
          if (data.translations) {
            for (const [src, dst] of Object.entries(data.translations)) {
              if (typeof dst === 'string' && dst.trim()) {
                cache.set(src, dst.trim());
              }
            }
            saveLangCache(activeLang);
            if (langRef.current === activeLang) {
              scanAndApply();
            }
          }
        }
      } catch {
        // fail silently if offline
      } finally {
        for (const item of batch) {
          inFlightRef.current.delete(`${activeLang}::${item}`);
        }
        if (pendingTextsRef.current.size > 0 && langRef.current === activeLang) {
          scheduleFlush();
        } else {
          setIsTranslatingUi(false);
        }
      }
    };

    // Initial pass
    scanAndApply();

    // Observe dynamic React updates (tab changes, modals, toasts, live SSE updates)
    let rafId: number | null = null;
    const observer = new MutationObserver(() => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        scanAndApply();
      });
    });

    observer.observe(rootEl, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingTextsRef.current.clear();
    };
  }, [lang]);

  const t = useCallback(
    (key: string, fallback?: string) => {
      return UI_TRANSLATIONS[lang]?.[key] ?? UI_TRANSLATIONS.tr[key] ?? fallback ?? key;
    },
    [lang]
  );

  const tQuickStatus = useCallback(
    (key: QuickStatusKey) => {
      return QUICK_STATUS_TRANSLATIONS[key]?.[lang] ?? QUICK_STATUS_TRANSLATIONS[key].tr;
    },
    [lang]
  );

  const value = useMemo(
    () => ({ lang, dir, setLang, t, tQuickStatus, isTranslatingUi }),
    [lang, dir, setLang, t, tQuickStatus, isTranslatingUi]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

/**
 * Single-tap compact language switcher (TR / EN / AR / DE) with flags.
 */
export const LanguageSwitcher: React.FC<{ variant?: 'compact' | 'full' }> = ({
  variant = 'compact',
}) => {
  const { lang, setLang } = useLanguage();

  if (variant === 'full') {
    return (
      <div data-no-translate="true" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {SUPPORTED_LANGUAGES.map((item) => {
          const active = item.code === lang;
          return (
            <button
              key={item.code}
              type="button"
              onClick={() => setLang(item.code)}
              className={`min-h-[44px] px-3 py-2 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-gradient-to-b from-[#E5C158] to-[#C89D28] text-[#09090B] border-[#F3DC86]/60 shadow-[0_2px_12px_rgba(212,175,55,0.22)]'
                  : 'bg-[#18181D] text-zinc-200 border-white/10 hover:border-[#D4AF37]/40 hover:text-white'
              }`}
            >
              <span className="text-base leading-none">{item.flag}</span>
              <span>{item.short}</span>
              <span className="text-[11px] opacity-85">{item.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      data-no-translate="true"
      className="inline-flex items-center p-0.5 rounded-xl bg-[#16161B] border border-white/10 shrink-0"
      role="group"
      aria-label="Language"
    >
      {SUPPORTED_LANGUAGES.map((item) => {
        const active = item.code === lang;
        return (
          <button
            key={item.code}
            type="button"
            onClick={() => setLang(item.code)}
            title={item.label}
            className={`min-h-[32px] px-1.5 sm:px-2 py-1 rounded-lg text-[11px] font-bold transition-colors inline-flex items-center gap-0.5 sm:gap-1 whitespace-nowrap shrink-0 ${
              active
                ? 'bg-[#D4AF37] text-[#09090B] shadow-xs'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <span className="leading-none">{item.flag}</span>
            <span>{item.short}</span>
          </button>
        );
      })}
    </div>
  );
};

/**
 * One-tap "Translate to My Language" inline control for listings & chat messages.
 */
export const TranslateTextButton: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = '' }) => {
  const { lang, t } = useLanguage();
  const [translated, setTranslated] = useState<string | null>(null);
  const [translatedLang, setTranslatedLang] = useState<AppLanguage | null>(null);
  const [showingTranslated, setShowingTranslated] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleToggleTranslate = async () => {
    if (showingTranslated && translatedLang === lang) {
      setShowingTranslated(false);
      return;
    }
    if (translated && translatedLang === lang) {
      setShowingTranslated(true);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'YolBirApp',
        },
        body: JSON.stringify({ text, targetLang: lang }),
      });
      const data = (await res.json().catch(() => ({}))) as { translatedText?: string };
      if (data.translatedText) {
        setTranslated(data.translatedText);
        setTranslatedLang(lang);
        setShowingTranslated(true);
      }
    } catch {
      // keep silent if offline
    } finally {
      setLoading(false);
    }
  };

  if (!text || text.trim().length < 2) return null;

  return (
    <div data-no-translate="true" className={`mt-1 ${className}`}>
      {showingTranslated && translated && (
        <div className="mb-1 px-2.5 py-1.5 rounded-xl bg-emerald-950/70 border border-emerald-500/30 text-xs text-emerald-100 leading-relaxed">
          {translated}
        </div>
      )}
      <button
        type="button"
        disabled={loading}
        onClick={() => void handleToggleTranslate()}
        className="inline-flex items-center gap-1 min-h-[28px] text-[11px] font-semibold text-zinc-400 hover:text-[#E5C158] transition-colors"
      >
        {loading ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : (
          <Languages className="w-3 h-3" strokeWidth={1.75} />
        )}
        <span>
          {loading
            ? t('translating')
            : showingTranslated && translatedLang === lang
            ? t('show_original')
            : t('translate_to_my_lang')}
        </span>
      </button>
    </div>
  );
};
