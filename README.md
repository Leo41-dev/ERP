# Kartepe ATV ERP

Kartepe ATV için sıfırdan tasarlanan web tabanlı ERP. Mevcut sistemler (Bilsoft, Google Sheets) bu projeden etkilenmez.
İlk modül satış; plan ve kararlar proje dosyalarındaki `plan/satis-modulu-plani.md` içinde.

## Teknoloji

- Next.js 15 (App Router, TypeScript, Tailwind)
- PostgreSQL + Prisma 6
- Vitest

## Kurulum

```bash
npm install
cp .env.example .env          # DATABASE_URL'yi düzenleyin
npm run db:migrate            # şemayı veritabanına uygular
npm run db:seed               # konumlar, ÖTV oranları, PDI listesi ve ilk yönetici
npm run dev
```

### Örnek verili deneme kurulumu

Boş bir veritabanında `npm run demo` şemayı uygular ve örnek veriyi yükler (46 araç, 96 satış, teklifler, tahsilatlar). Giriş: `leo` / `deneme1234` (yönetici), `ali` / `satis12345` (satış). Dolu veritabanına dokunmaz.

```bash
npm install
npm run demo
npm run build && npm start      # http://localhost:3000
```

## Masaüstü uygulaması (Windows)

Aynı uygulama Electron kabuğuyla masaüstü programı olarak da çalışır (`masaustu/`). İlk açılışta bağlantı ekranı gelir:

- **Ana bilgisayar (sunucu):** PostgreSQL bağlantısı girilir. Veritabanı yoksa açılır, şema kendiliğinden kurulur ve her yeni sürümde güncellenir; boşsa ilk yönetici sorulur. "Ağdaki diğer bilgisayarlar bağlanabilsin" seçilirse iş yerindeki diğer bilgisayarlar bu bilgisayara bağlanır (Yardım → Hakkında adresi gösterir).
- **Ağdaki bilgisayar (istemci):** ana bilgisayarın adresi girilir; kendisinde veritabanı gerekmez.

**Açılış:** ana bilgisayarda PostgreSQL kapalıysa program onu kendisi başlatır (`masaustu/yerelpg.cjs`); veri klasörü ilk başarılı bağlantıda öğrenilir. Windows hizmeti olarak kurulu PostgreSQL'e dokunulmaz, açılması beklenir. Program kapanınca veritabanı durdurulmaz. Kurulu sürüm ilk açılışta kendini Windows oturumuyla başlayacak biçimde ayarlar (pencere küçültülmüş gelir); Dosya → "Bilgisayar açılınca başlat" ile kapatılır.

**Yedekler** (`masaustu/yedek.cjs`, Dosya → Yedekler):

- Program açıkken 4 saatte bir ve şemayı değiştiren her sürüm geçişinden önce kendiliğinden yedek alınır; dosya baştan sona okunarak doğrulanır.
- Yer: kullanıcı klasöründe `Kartepe ERP Yedekleri`. Menüden başka disk ya da USB bellek seçilebilir; oraya yazılamazsa yedek varsayılan klasöre alınır ve haber verilir.
- Son 2 günün hepsi, sonra 30 günün ve 12 ayın birer yedeği, güncelleme öncesi son 5 yedek kalır. Elle alınanlar silinmez.
- "Yedekten geri yükle" yedeği yeni bir veritabanına (`<ad>_geri_<tarih>`) açar ve ona geçer; önceki veritabanı silinmez, adı bağlantı ayarlarına yazılarak geri dönülür.
- E-fatura şifresinin anahtarı (`~/.erp/gizli.anahtar`) yedekte yoktur; başka bilgisayara geçince e-fatura şifresi yeniden girilir.

Menüde ayrıca yazdırma (Ctrl+P), bağlantı ayarları ve günlük dosyası var. Yazdırılan belgeler ayrı pencerede açılır, WhatsApp ve e-posta bağlantıları varsayılan tarayıcıda.

```bash
npm run masaustu:derle     # bağımsız sunucuyu derler, masaustu/sunucu'ya hazırlar
npm run masaustu           # geliştirme ortamında masaüstü kabuğunu açar
npm run masaustu:paket     # Windows kurulum dosyası (dist-masaustu/); Windows'ta ya da wine kurulu Linux'ta
npx electron-builder --projectDir masaustu --config electron-builder.json --win portable   # kurulumsuz tek exe
```

PostgreSQL ana bilgisayarda ayrıca kurulur (ör. `winget install PostgreSQL.PostgreSQL.16`). Prisma şemasında Windows motoru da üretilir (`binaryTargets`), paket Linux'ta derlenebilir.

## Komutlar

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme sunucusu |
| `npm test` | Birim testleri |
| `npm run typecheck` | Tip kontrolü |
| `npm run lint` | ESLint |
| `npm run db:seed` | Başlangıç tanımları; tekrar çalıştırmak güvenli |

## Modüller

- **Ekran düzeni ve pencereler:** geniş ekrana göre yatay düzen: üstte modül menüsü (üzerine gelince sık işlemler), ayrıntı sayfalarında solda özet, sağda hareketler. Kayıt, düzenleme, tahsilat, ödeme, iade ve servis kabul/teslim formları bulunulan ekranın üstünde pencerede açılır; tahsilat, ödeme, iade ve teslimde carinin bakiyesi, kalan satışları ve son hareketleri formun yanında durur. Kaydedince pencere kapanır, alttaki ekran yenilenir, makbuz/fiş bağlantısı köşede görünür. Yeni bir form sayfası pencereye `src/app/(panel)/@pencere/(.)yol/page.tsx` dosyasında `pencereli(Sayfa)` ile bağlanır; formda `useFormEylemi` ve `FormAlt` (components/Pencere.tsx), sunucu işleminde `redirect` yerine `tamamla` (lib/pencere.ts) kullanılır. Aynı adres doğrudan açılırsa tam sayfa gelir.
- **Giriş, roller ve yetkiler:** rol (Yönetici, Satış, Depo, Servis, Muhasebe) görevin varsayılan yetkilerini belirler; Ayarlar → Kullanıcılar'da her kişinin yetkisi modül modül açılıp kapatılır, finansal olanlar işaretlidir. Yönetici her şeyi görür. "Kullanıcıları ve yetkilerini düzenleme" yetkisini yalnız yönetici verir; bu kişi yöneticiyi, kendini ve kendinden yetkili birini değiştiremez, kendinde olmayan yetkiyi veremez. Varsayılanda depo ve servis hiçbir finansal bilgi görmez (servis kaydında ücretler gizlidir), satış personeli yalnız kendi satış ve tahsilatlarını görür; bakiye, maliyet, kasa ve analiz yönetici ile muhasebededir. Değişiklikler denetim kaydına yazılır.
- **Yeni ekran eklerken yetki:** anahtar `src/lib/yetki.ts`'ye eklenir; sayfa, sunucu işlemi ve rota ayrı ayrı `yetkiIste("anahtar")` çağırır (düzenin kontrolüne güvenilmez, pencereler onu atlar). Tutar gösteren bölüm `yetkiVar(k, "anahtar")` ile sunucuda hiç üretilmez; istemci bileşenine de gönderilmez. Satış ve teklif sorgularına `yalnizKendi(k)` eklenir.
- **Müşteriler:** aynı TCKN/VKN ile ikinci kayıt açılmaz. Listede her carinin borcu, alacağı ve bakiyesi, üstte toplamlar görünür; borçlular ve alacaklılar ayrı süzülür (cari bakiye yetkisi olanlara; varsayılan yönetici ve muhasebe).
- **Araçlar:** şase bazlı stok, konum (Başiskele, Acısu, Atölye) ve transfer geçmişi, maliyet kalemleri, tescil bilgisi.
- **Fatura ile araç girişi:** tedarikçi e-Fatura (UBL-TR) XML'lerinden şase, motor, yıl, renk ve alış fiyatı okunur; model önerilir, onaylanan eşleme tedarikçi bazında hatırlanır. Stokta olan şase tekrar girilmez.
- **QR etiket:** araçlar için; QR aracın ERP sayfasını açar, şase yazıyla durur. Barkod etiketiyle aynı şablonları kullanır, baskı ekranında şablon seçilir.
- **Barkod etiketi:** stok listesinden seçilen ürünlere, ürün kartından ya da stok girişinden (gelen adet kadar) etiket; adres `/stok/etiket?u=<ürün>:<adet>&u=...`. Şablon sayısı sınırsızdır, basarken seçilir (son seçim bilgisayarda hatırlanır); Ayarlar → Stok'ta eklenir ya da kopyalanır: rulo (tek ya da yan yana) veya A4 yapraklı kağıt, ölçü, boşluk, görünecek alanlar, çizgi barkod ya da QR, yazıcı çözünürlüğü, kaydırma ve 90° çevirme; önizlemeli. Geçerli EAN-13/EAN-8 kendi türünde, diğerleri Code 128 basılır; çubuk kalınlığı yazıcı noktasına oturtulur, sığmayan barkodda uyarı verilir. Barkodu olmayan ürüne iş yeri içi EAN-13 (önek 20-29) verilir; verilmezse ürün kodu basılır. A4'te daha önce kullanılmış hücreler atlanabilir.
- **Satış iş akışı** (`/akis`): görüşmeden teslime her müşteri bir satırdır; satırda yapılacak tek iş ve onu açan düğme durur. Gruplar: günü gelen hatırlatmalar, fatura kesilecekler (yalnız `satis.fatura` yetkisi olana), sıradakiler, başkasını bekleyenler. Hangi adımı kimin yapabileceği `src/lib/akisIslem.ts` içindedir; yetkisi olmayana düğme çıkmaz, iş "bekleniyor" görünür ve kullanıcı sonraki işine geçer (satışçı fatura kesemez, faturayı beklerken teslimi hazırlar). Teklif, satış, ödeme, fatura, tescil, PDI ve izin adımları kendi kayıtlarından okunur (`src/lib/akisHesap.ts`), elle işaretlenmez; kart kayıt yapıldıkça kendiliğinden ilerler, satış iptal edilirse geri döner. Zorunlu adım eksikken ilerletme ve kapatma yalnız `akis.tumu` yetkisiyle ve neden yazılarak yapılır. Satıcı yalnız kendi süreçlerini görür. Akış dışından yapılan araç satışına süreç kendiliğinden açılır (ayardan kapatılır). Aşamalar, adımlar, kaynak ve kayıp nedenleri: Ayarlar → İş akışı ve izinler. Demo için `npm run demo:akis`.
- **KVKK ve müşteri izinleri** (`/izinler`): aydınlatma, açık rıza, ticari ileti izni ve beyan ayrı metinlerdir, her biri ayrı cevaplanır ve imzalanır (ekranda ya da kâğıtta; imzalı kâğıdın fotoğrafı eklenebilir). Kayıt, imzalanan metnin kopyasını, sürümünü, kanalları ve alan personeli taşır; silinmez ve değiştirilmez, geri çekme ayrıca işlenir. Açık rıza ve ileti izni hiçbir adımda satış şartı olmaz: "soruldu" sayılır. İYS'ye işlenecek onay ve retler 3 iş günlük son günüyle listelenir; İYS'ye gönderim elle yapılır, burada işaretlenir. **Programla gelen metinler taslaktır:** köşeli parantezli yerler doldurulup hukukçuya kontrol ettirilmeli, sonra Ayarlar'da işaretlenmelidir; işaretlenmemiş metinde satıcıya uyarı çıkar. Yetkiler: `izin.al` (satış, servis), `izin.yonet` (toplu liste, İYS).
- **Satış / fatura** (`/satislar/yeni`): tek ekran. Araç, stok kartı ve serbest yazılan hizmet aynı satışta, aynı faturada satılır; barkod, ürün adı ya da şase aynı kutuya yazılır veya okutulur, "Araç ekle" stoktaki araçları listeler. Satırda araç varsa ÖTV oranı elle seçilir, müşterinin kimlik, telefon ve adresi zorunlu olur, araç rezerve edilir, satış formu ve PDI basılır (satış türü `ARAC`). Araçsız satışta müşteri isteğe bağlıdır (boşsa perakende), 80 mm ya da A5 fiş basılır (`HIZLI`). Kimliği belli müşteride eksik ödeme onayla borca yazılır. Eski `/satislar/hizli` adresi buraya yönlenir.
- **Belge türü** (`src/lib/satis/belge.ts`): satış ya resmî faturaya gider ya da KDV'li fişi (yazarkasa / POS) verilmiş sayılır. Satışta ve servis tesliminde seçilir, sonradan satış kartından ya da "Fatura kesilecekler" listesinden topluca işlenebilir. Fişli satış `FATURALANDI` durumundadır, `fisTarihi` doludur; fatura listesine düşmez, e-faturası hazırlanamaz, KDV raporunda fiş tarihiyle görünür. Araçlı, VKN'li müşteriye yapılan ve Ayarlar → Satış'taki sınırı (`belge.fisSiniri`, 2026 için 12.000 ₺) aşan satış fişle kapatılamaz. Fiş kaydını yalnız fatura yetkisi olan kaldırır.
- **Fatura kesme yetkisi** (`satis.fatura`, varsayılan yönetici ve muhasebe): satış personeli satışı kaydeder ama fatura işleyemez; satış "Fatura kesilecekler" listesine düşer. Yetkili kişi faturayı kaydettiği satışın altında, listeden ya da satış kartından işler. Fatura programdan e-fatura olarak kesilir (aşağıda) ya da başka yerde kesildiyse numarası elle girilir. Faturası kesilmemiş satış iptal edilir (kayıt silinmez), kesilmiş araç satışında iade yapılır.
- **Stok kartı:** ürün açıklaması, serbest özellik satırları (Beden: L), üretici/OEM kodu, eşdeğer ve tedarikçi kodları, varsayılan tedarikçi, garanti süresi, menşei, uyumlu araç modelleri ve en çok 6 fotoğraf (tarayıcıda küçültülür, veritabanında durur, yedeğe girer). Yeni kartta eldeki miktar açılış stoğu olarak yazılır; aynı ad ya da üretici koduyla kart varsa sorulur; "Kopyala" benzer ürünü kod, barkod, fotoğraf ve miktar dışında aynı bilgilerle açar. Ayar yetkisi olan yeni grup ve markayı formdan ekler. Parça kodları aramada noktalamasız eşleşir (`src/lib/urunDetay.ts`), stok listesi araca göre süzülür.
- **E-fatura kesme** (`src/lib/efatura/gonder.ts`): satış kartındaki, yeni satıştaki ve alış iadesindeki "Fatura kes" alıcının mükellefiyetini sorgular, e-Fatura ya da e-Arşiv olacağını, alıcıyı ve tutarı gösterir; onaylanınca gerçek fatura gider ve satış faturalanır.
  - Gerçek gönderim **varsayılan kapalıdır**: Ayarlar → E-fatura'da canlı bağlantı kurulduktan sonra yalnız yönetici, kutuyu işaretleyerek açar. Entegratör, ortam ya da kullanıcı değişince kendiliğinden kapanır. Bağlı hesabın VKN'si faturayı kesen firmanınkinden farklıysa fatura kesilmez.
  - Çift fatura koruması: belge gönderilmeden önce ETTN'siyle `EBelge` tablosuna, kaydın benzersiz kilidiyle yazılır. Yanıt alınamazsa durum "Sonucu bilinmiyor" olur ve kilit açılmaz; "Sonucu sorgula" belgeyi entegratörde arar, ancak 10 dakika sonra da yoksa yeniden kesmeye izin verir. Bu sürede satış iptal edilemez, iade alınamaz, numara elle yazılamaz.
  - Durumlar `/efatura/giden` ve satış listesi açılınca tazelenir; reddedilen, hatalı ve sonucu bilinmeyen faturalar satış listesinde uyarı olarak çıkar.
  - İptal: e-Arşiv programdan iptal edilir. e-Fatura'nın programdan iptali yoktur (alıcı reddi ya da GİB İptal Portalı); kesinleşince "İptalini işle" ile satış yeniden faturalanabilir olur.
  - İade: tedarikçiye iadede IADE tipli fatura kesilir. Müşterinin bize iadesinde faturayı biz kesmeyiz: alıcı mükellefse iade faturasını o keser, nihai tüketiciye gider pusulası düzenlenir.
  - Test ortamında satıştaki önizleme ekranından maskelenmiş deneme faturası gönderilir; satış kaydı değişmez.
- **Stok (parça, aksesuar, hizmet):** ürün kartı (otomatik kod YP/AK/HZ/DG, barkod, raf, kritik seviye), ağırlıklı ortalama maliyet, her hareketin kalan bakiyesiyle dökümü. Tedarikçi e-Fatura XML'iyle ya da elle stok girişi; satırlar barkod, kod veya adla ürüne eşlenir, eşleşmeyenler için kart açılır ve seçim tedarikçi bazında hatırlanır, aynı fatura ikinci kez girilirken uyarır. Satışta barkod okutma ve stok kontrolü: satış personeli stoktan fazlasını satamaz, yönetici onayıyla eksiye düşebilir. Satış iptali ve iade (isteğe bağlı) stoğa geri alır. Satış fiyatı elle girilir ya da son alış fiyatı üzerine kâr oranıyla hesaplanır (stok girişinde alış değişince güncellenir); ürün kartında KDV ve ÖTV seçilir, ÖTV satışa ve fişe yansır. Barkod okuyuculu sayım, kapanışta fark kaydı. Panoda sipariş verilecekler listesi, stok listesi CSV.
- **Mal kabul** (`/stok/kabul`): tedarikçiden gelen mal önce sayılır, sonra stoğa girer. E-fatura ya da e-irsaliye XML'iyle açılırsa belgedeki ürünler beklenen liste olur; liste olmadan da sayılabilir. Barkod okutarak sayım (koli adediyle), hasarlı miktar, tanınmayan barkodu ürüne tanıtma. Tamamlanınca yalnız sağlam gelen stoğa girer, eksik/fazla/hasarlı tutanağa yazılır. Fatura elde varsa aynı anda, yoksa sonradan "Faturasını işle" ile (birkaç kabul tek faturada olabilir) girilir: stok değişmez, tedarikçi carisi ve maliyet güncellenir (`src/lib/malKabul.ts`). Eksikler sonradan gelirse ek kabul açılır. Faturası işlenmemiş kabul iptal edilebilir; işlenmişse önce faturası iptal edilir. Kör sayım: Ayarlar → Stok. Doğrudan stok girişi ayrıca durur; faturası beklenen kabul varken aynı mal ikinci kez girilmesin diye uyarır.
- **Alış iadesi ve alış faturası iptali** (`src/lib/alisIade.ts`): iade, stok girişinin satırlarından yapılır. Stoktan geri gönderilen miktar stoktan düşer; hiç teslim alınmamış (eksik, hasarlı) miktar yalnız tedarikçi carisini azaltır. İade faturası programdan kesilir ya da numarası elle yazılır; e-faturası kesilmiş iade, fatura iptal edilmeden iptal edilemez. Fatura iptali cariye ters kayıt yazar: doğrudan girişte mal stoktan çıkar, mal kabulden gelen malda stok kalır ve kabul yeniden fatura bekler. Son alış fiyatı önceki faturaya döner. Malı satılmış giriş iptal edilemez.
- **Tahsilat ve cari:** satıştan veya müşteriden tahsilat (kapora dahil), senet/çek vade portföyü, yazıyla tutarlı makbuz, ters kayıtla tahsilat iptali, yürüyen bakiyeli cari ekstre ve yazdırma.
- **Teklif:** araç modeli ve aksesuar/hizmet kalemleriyle teklif, satır bazında ÖTV/KDV, A4 çıktı ve WhatsApp mesajı; düzenleme, kopyalama, ret nedeni. Kabul edilen teklif bütün satırlarıyla satışa döner; araç satırında stoktaki araç seçilir. Teklif müşteri kaydı açmaz; kayıtlı müşteriyse kartında görünür.
- **İade:** faturalı araçlı satıştan ya da araçsız satıştan tam veya kısmi iade; kesinti için tutar düşürülebilir. Araç stoğa (istenirse 2. el olarak) döner, iade cariye alacak, müşteriye yapılan geri ödeme borç yazılır; tamamı iade edilen satış "İade edildi" olur. A5 iade belgesi.
- **Pano:** dönem seçmeli ciro (araç / parça ve hizmet), satılan araç, kâr ve kârlılık, tahsilat, açık alacak, vadesi geçen senet/çek, teklif dönüşümü; günlük/aylık ciro grafiği; bu ayın hedefleri (kayıtlı hedef yoksa son 3 tam ay × 1,10); model ve personel kırılımı, %5 altı kârlılık listesi; stok değeri, bekleme süresi, konum dağılımı, ölü stok (60–180 gün eşik) ve buna göre kampanya önerileri. Satıcı yalnızca kendi rakamlarını görür, maliyet ve kâr yalnızca yönetici/muhasebede.
- **Satış hedefleri:** Ayarlar → Satış hedefleri; her satıcı için ay ay araç ve ciro hedefi. Önceki 3 ayın gerçekleşeni ve öneri (ortalama × 1,10) yanında görünür; boş bırakılan satırda panoda öneri kullanılır.
- **Analiz merkezi** (yönetici, muhasebe): stok yaşlandırma, model bazında bekleme, konum × marka, fiyat bandı, satış süresi, ABC analizi, mevsimsellik (son 24 ay), ÖTV yükü, kârlılık dağılımı, tedarikçi performansı, teklif hunisi ve ret nedenleri. Her analiz etkileşimli grafikle gösterilir (üzerine gelince ayrıntı, lejanttan seri gizleme); tablo grafiğin altında açılır ve Excel için CSV olarak indirilir.
- **Raporlar** (`/raporlar`, her modülün menüsünden de açılır): satış, teklif, servis, tahsilat ve alacak, cari, banka/kasa ve KDV, araç, stok ve alış, işlem geçmişi ve iş akışı için 30 rapor. Her birinde dönem, çoklu süzgeç, arama, iki düzeyli gruplama (tarihte gün/hafta/ay/yıl), sütun seçimi, sıralama, toplamlar ve hazır görünümler vardır; ayarlar adreste durduğu için sık kullanılan rapor yer imine eklenebilir. Excel'e aktarımda süzgece göre değişen toplamlar bulunur; yazdırma ekranından PDF alınır. Raporu gören herkes ekranda bakar, dışa aktarma ve yazdırma `rapor.aktar` yetkisi ister (varsayılan yönetici ve muhasebe) ve Excel aktarımı denetim kaydına yazılır. KDV raporu ön kontrol içindir: araç alış ve masraf KDV'si kayıtlı olmadığından beyanname yerine geçmez.
- **Yeni rapor eklemek:** `src/lib/rapor/kaynak/` altındaki ilgili dosyaya bir `Rapor` yazılıp `src/lib/rapor/index.ts` listesine eklenir; ekran, Excel ve yazdırma kendiliğinden gelir. Finansal sütuna `yetki` verilir: yetkisi olmayana sütun gönderilmez, o sütunla süzme, sıralama ve arama da yapılamaz. Kişinin yalnız kendi kaydını görmesi gereken kaynakta `yalnizKendi(k)` sorguya eklenir.
- **Diğer vergiler:** Ayarlar → Satış'ta tanımlanır, ürün kartında seçilir (ürüne özel oran yazılabilir). Hesap şekli: matrahın yüzdesi (ÖİV, konaklama, damga), miktar başına tutar (maktu), satır başına sabit tutar, KDV tevkifatı. KDV matrahına girip girmeyeceği ve kesinti olup olmadığı (stopaj, tevkifat) seçilir; kesintiler toplamı değiştirmez, tahsil edilecekten düşer, cari bakiye ve iade buna göre hesaplanır. satışta, satış kaydında ve fişte ayrı satırda görünür.
- **Banka ve kasa:** kasa, banka hesabı, POS ve kredi kartı hesapları; açılış bakiyesi, yürüyen bakiyeli döküm. Tahsilat (senet/çek tahsil edilince) ve iade ödemeleri seçilen ya da yöntemin varsayılan hesabına (Ayarlar → Finans) kendiliğinden işlenir, iptalde hesap hareketi de iptal olur. Masraf, diğer gelir (kategorili, isteğe bağlı cariye bağlı) ve hesaplar arası virman elle girilir; hareketler silinmez, iptal edilir. Banka entegrasyonu için hareketlerde kaynak ve dış referans alanı hazır. Demo için `npm run demo:finans`.
- **Teknik servis:** servis kabulü (şase/plaka ile bizden satılan araç bulunur; sahibi, garanti bitişi ve önceki servisleri gelir; dışarıdan gelen araç ya da cihaz elle girilir), müşterinin bildirdiği arıza, teslim alınanlar, kabuldeki görünür hasar, tahmini ücret ve söz verilen gün. İş akışı: kabul → inceleme → müşteri onayı / parça bekleniyor → onarım → teslime hazır → teslim; her geçiş geçmişte kullanıcı ve notla durur. Parça ve işçilik stok kartından (barkodla) ya da serbest eklenir; parça eklendiği anda stoktan düşer (SERVIS hareketi), satır silinince ya da kayıt iptal edilince geri girer; stok yetmezse yalnızca yönetici onayıyla eksiye düşer. Garantili satır müşteriye yansımaz, garanti kapsamındaki tutar ayrıca görünür. Teslimde ücretli kalemlerden "Servis" türünde satış oluşur: cariye borç, bölünebilir ödeme (kart, nakit, senet, çek), kasa/banka hesabına işleme, fatura ve iade mevcut satış akışından yürür; ödenmeyen kısım açık hesaba yazılır. Yasal azami tamir süresi (varsayılan 20 iş günü) takip edilir, süresi yaklaşan ve aşan kayıtlar listede işaretlenir. Satış Sonrası Hizmetler Yönetmeliği m.11'deki alanlarla A4 kabul ve teslim fişi, WhatsApp durum mesajı, sonraki bakım tarihi/km ve önümüzdeki 30 günün bakım listesi. Araç ve müşteri kartında servis geçmişi. Ayarlar → Teknik servis: süre, cihaz türleri, fiş başlıkları ve yükümlülük metni. Demo için `npm run demo:servis` (teknisyen: `mehmet` / `servis12345`).
- **Alış faturası ve tedarikçi carisi:** stok girişi (alış faturası) tedarikçinin carisine alacak yazılır; tedarikçiye ödeme Banka ve kasa'dan cariye bağlı çıkışla girilir, cari ekstrede borç/alacak birlikte izlenir.
- **Ana ekran ve silme:** ana ekranda kullanıcının yetkili olduğu bütün modüller ve sık işlemleri (menü ve kartlar src/lib/moduller.ts'den üretilir). Ürün, hizmet, müşteri, araç, teklif, kullanıcı ve tüm tanımlar silinebilir; hiçbir hareket ya da belgede kullanılmıyorsa silinir, kullanılıyorsa nerede kullanıldığı söylenir ve pasif yapılması önerilir (ilişkiler şemadan otomatik bulunur, src/lib/silme.ts). Silinen kaydın son hali denetim kaydında saklanır. Satış, tahsilat, iade gibi mali belgeler silinmez, iptal edilir.
- **Ayarlar:** modül bazında sekmeler. Genel: firma bilgileri, ortak belge başlığı. Satış: KDV ve ÖTV oranları, diğer vergiler, satış hedefleri, PDI maddeleri, satış/fiş/teklif belge metinleri. Stok: ürün grupları ve markaları, barkod etiketi şablonları. Araçlar: konumlar, araç tipleri, marka ve modeller. Kullanıcılar. İş akışı ve izinler: aşamalar, adımlar, izin metinleri. Kullanılmayan tanım silinir, kullanılan pasif yapılır; yeni modül kendi sekmesiyle eklenir.
