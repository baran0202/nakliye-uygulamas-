import { LatLngPoint } from '../types';

export interface PresetRoute {
  id: string;
  name: string;
  origin: LatLngPoint;
  destination: LatLngPoint;
}

export const PRESET_ROUTES: PresetRoute[] = [
  {
    id: 'kadikoy-besiktas',
    name: 'Kadıköy → Beşiktaş',
    origin: { lat: 40.9909, lng: 29.0293, label: 'Kadıköy İskele, İstanbul' },
    destination: { lat: 41.0422, lng: 29.0067, label: 'Beşiktaş Meydanı, İstanbul' },
  },
  {
    id: 'umraniye-maslak',
    name: 'Ümraniye → Maslak',
    origin: { lat: 41.0165, lng: 29.1247, label: 'Ümraniye Merkez, İstanbul' },
    destination: { lat: 41.1086, lng: 29.0203, label: 'Maslak İş Merkezi, Sarıyer/İstanbul' },
  },
  {
    id: 'istanbul-ankara',
    name: 'İstanbul → Ankara (Şehirler Arası)',
    origin: { lat: 40.9862, lng: 29.1083, label: 'Ataşehir Lojistik Bölgesi, İstanbul' },
    destination: { lat: 39.9334, lng: 32.8597, label: 'Çankaya Merkez, Ankara' },
  },
];

export const DRIVER_LEGAL_CONTRACT_PARAGRAPHS: { title: string; body: string }[] = [
  {
    title: '1. %0 Komisyon ve Sabit Abonelik Modeli',
    body: 'KARGA, taşımacılık ve kurye kazançlarınızdan hiçbir şekilde komisyon kesmez. Yönetici evrak onayının ardından ilk 60 gün boyunca tüm platform özellikleri ücretsizdir. 60 günlük deneme süresi sonunda platformda görünür kalmak için aylık sabit 500 TL abonelik modeli uygulanır.',
  },
  {
    title: '2. Araç Klasmanı ve Yasal Evrak Sorumluluğu',
    body: 'Kayıt sırasında seçtiğiniz araç klasmanı (Moto Kurye, Panelvan, Kamyonet, Kamyon, TIR veya Binek/Taksi) kilitlenir ve yalnızca kendi klasmanınıza uygun işlere teklif verebilir veya kabul edebilirsiniz. Yüklediğiniz kimlik, ehliyet, araç ruhsatı, e-Devlet adli sicil kaydı ve mesleki belgelerin (SRC, K1/K2 vb.) doğruluğundan tamamen siz sorumlusunuz.',
  },
  {
    title: '3. Zorunlu Alış ve Teslimat Kanıt Fotoğrafları',
    body: 'Her taşıma ve kurye görevinde yükü teslim alırken en az 2 adet, teslimatı tamamlarken en az 2 adet net fotoğraf çekip sisteme yüklemek zorunludur. Olası hasar, eksik veya uyuşmazlık durumlarında bu zaman damgalı fotoğraflar resmi belge niteliği taşır.',
  },
  {
    title: '4. Gerçek GPS Konumu ve Sahte Konum (Fake GPS) Yasağı',
    body: 'Görev süresince cihazınızın gerçek GPS konumunu paylaşmayı kabul edersiniz. Sahte konum uygulamaları (Fake GPS), konum manipülasyonu veya yanıltıcı güzergah bildirimi tespit edildiğinde hesabınız anında haritadan gizlenir ve disiplin işlemine alınır.',
  },
  {
    title: '5. Doğrudan Ödeme, Güvenlik PIN Kodu ve Gizlilik',
    body: 'Taşıma ücretleri müşteri ile şoför arasında doğrudan Nakit, IBAN/FAST veya POS yoluyla tahsil edilir. Telefon numaraları yalnızca karşılıklı onay/kabul sonrasında açılır. Müşteri kişisel verileri, adresi ve iletişim bilgileri yalnızca ilgili taşıma görevi kapsamında kullanılabilir.',
  },
  {
    title: '6. 5 Uyarı, 1 Defalık "Son Hak" ve Kalıcı Ban Politikası',
    body: 'Hizmet kalitesi gereği 3 yıldız altı puanlamalar ve kural ihlalleri uyarı puanı olarak kaydedilir. Toplam 5 uyarıya ulaşan hesaplar geçici olarak bloke edilir. Kullanıcı 1 defaya mahsus Özür ve Taahhüt Metnini onaylayarak "Son Hak" statüsüne geçebilir; Son Hak sırasında yeni bir ihlal yaşanması halinde hesap kalıcı olarak kapatılır.',
  },
];

export const SON_HAK_APOLOGY_TEXT: string[] = [
  'KARGA platformundaki önceki görevlerimde hizmet standartlarına, iletişim nezaketine veya zamanlama kurallarına uymayan aksaklıklar yaşandığını ve bu nedenle 5 uyarı sınırına ulaştığımı kabul ediyorum.',
  'Müşterilere, şoförlere ve platform kurallarına karşı oluşan aksaklıklardan dolayı samimiyetle özür diler; bundan sonraki tüm taşımalarda güvenli sürüş, şeffaf fiyatlandırma, zamanında teslimat, zorunlu kanıt fotoğrafları ve gerçek GPS paylaşımı kurallarına eksiksiz uyacağımı taahhüt ederim.',
  'Bu onayın bana yalnızca 1 defaya mahsus "Son Hak" tanıdığını; Son Hak statüsündeyken yeniden 3 yıldız altı değerlendirme veya kural ihlali almam durumunda hesabımın geri dönüşü olmaksızın kalıcı olarak kapatılacağını (banlanacağını) peşinen kabul ediyorum.',
];
