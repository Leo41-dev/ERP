import type { ReactNode } from "react";
import { TusNotu } from "@/components/Tus";
import { Kart, SayfaBaslik } from "@/components/ui";
import { denemeMi } from "@/lib/deneme";
import { DIGER_TUSLAR, GENEL_ARAMA, kisayollari } from "@/lib/kisayol";
import { kisayolHaritasi } from "@/lib/kisayolAyar";
import { dovizAcik } from "@/lib/doviz";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar, type Yetki } from "@/lib/yetki";

export const metadata = { title: "Yardım" };

type Konu = { ad: string; yetki: Yetki[]; cokluDepo?: true; doviz?: true; adimlar: ReactNode[] };

/** Ekrandaki düğme adları kalın yazılır; bir ekran değişince buradaki adımı da güncelleyin. */
const KONULAR: Konu[] = [
  {
    ad: "Servis: aracı kabul etme", yetki: ["servis.islem"],
    adimlar: [
      <><b>Servis kabul</b>&apos;e basın<TusNotu href="/servis/yeni" />.</>,
      <>Araç bizden alındıysa şasesini ya da plakasını yazıp listeden seçin; müşteri ve garanti kendiliğinden gelir. Değilse aracı ve müşteriyi elle yazın.</>,
      <>Müşterinin söylediği arızayı, teslim alınanları ve çizik, hasar gibi görünen durumu yazın.</>,
      <><b>Garanti kapsamında</b> kutusunu yalnız iş ücretsiz yapılacaksa işaretleyin.</>,
      <>İsterseniz aracın fotoğraflarını ekleyin.</>,
      <><b>Servis kaydını aç</b>, sonra <b>Kabul fişini yazdır</b>. İki nüsha çıkar: müşteri birini imzalar, serviste kalır; öbürü müşteriye verilir.</>,
      <>Müşteri ekranda da imza atsın isterseniz yönetici <b>Ayarlar → Teknik servis → Müşteri imzası</b>&apos;ndan açar.</>,
      <>Yanlış yazılan plaka, şase, müşteri ya da arıza için kaydı açıp <b>Bilgileri düzelt</b>&apos;e basın. Eski ve yeni bilgi kaydın geçmişinde kalır.</>,
    ],
  },
  {
    ad: "Her şeyi tek yerden arama", yetki: ["cari.gor", "arac.gor", "stok.gor", "satis.gor", "servis.islem", "teklif"],
    adimlar: [
      <>Hangi ekranda olursanız olun üstteki <b>Ara</b> kutusuna tıklayın<TusNotu href={`#${GENEL_ARAMA}`} />.</>,
      <>Müşterinin adını, telefonunu, plakayı, şaseyi, ürün adını ya da belge numarasını yazın; barkod da okutabilirsiniz. Ekran adı da olur: <b>kasa</b>, <b>sayım</b>.</>,
      <>Ok tuşlarıyla seçip <b>Enter</b>&apos;a basın ya da sonuca tıklayın. Yalnız görmeye yetkiniz olan kayıtlar çıkar.</>,
    ],
  },
  {
    ad: "Aynı anda iki iş yapma", yetki: ["cari.gor", "arac.gor", "stok.gor", "satis.gor", "servis.islem", "teklif"],
    adimlar: [
      <>Bir form açıkken üst menüyü, aramayı ve kısayolları kullanabilirsiniz. Yazdıklarınız silinmez, form üstteki <b>Açık işler</b> satırına geçer.</>,
      <>Forma dönmek için <b>Açık işler</b> satırındaki adına basın; kaldığı yerden açılır. Formun sağ üstündeki <b>_</b> düğmesi onu küçültür, <b>×</b> kapatır.</>,
      <>Aynı formu menüden yeniden açarsanız yarım kalan gelir. Boşunu isterseniz <b>Bu dursun, yeni boş form aç</b>&apos;a basın.</>,
      <>İki ekranı yan yana görmek için sağ üstteki <b>Yeni pencere</b>&apos;ye basın. Masaüstü programında <b>Dosya → İki pencereyi yan yana diz</b> ikisini ekrana böler.</>,
      <>Yarım formlar yalnız bu pencerede durur. Çıkış yapınca ya da programı kapatınca silinir; program önce sorar.</>,
    ],
  },
  {
    ad: "Bakımı gelen müşteriyi çağırma", yetki: ["servis.islem"],
    adimlar: [
      <><b>Servis</b> ekranının altındaki <b>Bakımı gelen müşteriler</b> bölümünde günü yaklaşanlar ve günü geçtiği halde gelmeyenler durur.</>,
      <><b>WhatsApp</b> hazır mesajı açar, siz gönderirsiniz. <b>Randevu ver</b> müşteri ve araç bilgisi dolu açılır.</>,
      <>Aradıktan sonra <b>Arandı</b>&apos;ya basıp ne zaman yeniden aranacağını ya da gelmeyeceğini yazın. Aranacak gün gelince iş takibinde yeniden çıkar.</>,
      <>Araç yeniden servise alınınca listeden kendiliğinden düşer.</>,
    ],
  },
  {
    ad: "Servis: randevu", yetki: ["servis.randevu"],
    adimlar: [
      <>Üst menüde <b>Servis → Randevular</b>&apos;ı açın. Takvimde boş bir saate basın ya da <b>Randevu ver</b>&apos;i kullanın.</>,
      <><b>Gün</b> görünümünde her teknisyenin randevuları ve doluluğu yan yana durur. <b>Hafta</b>&apos;da bütün günler, <b>Liste</b>&apos;de randevular düğmeleriyle görünür.</>,
      <>Araç gelince <b>Servise al</b>&apos;a basın; kabul formu randevudaki bilgilerle dolu açılır.</>,
      <>Müşteri gelmediyse <b>Gelmedi</b>&apos;ye, vazgeçtiyse <b>İptal</b>&apos;e basın. Gününü ya da saatini değiştirmek için randevuyu sürükleyin ya da üstüne basın.</>,
      <>Çalışma saatlerini ve molayı yönetici <b>Ayarlar → Teknik servis</b>&apos;ten değiştirir.</>,
    ],
  },
  {
    ad: "Servis: pano", yetki: ["servis.islem"],
    adimlar: [
      <><b>Servis → Servis panosu</b>&apos;nu açın. Atölyedeki işler durumlarına göre sütunlarda durur, süresi geçen iş kırmızı yazılır.</>,
      <>İşin durumu değişince kartı öbür sütuna sürükleyin ya da karttaki <b>Durum</b>&apos;a basın.</>,
      <><b>Günün işlerini yazdır</b> o günün randevularını ve atölyedeki işleri teknisyene göre tek kâğıda döker. Kâğıtta ücret yazmaz.</>,
    ],
  },
  {
    ad: "Servis: müşterinin istemediği iş", yetki: ["servis.islem"],
    adimlar: [
      <>Önerdiğiniz işi müşteri istemediyse satırı eklerken <b>Önerildi, müşteri istemedi</b>&apos;yi işaretleyin. Eklenmiş satırda <b>İstemedi</b>&apos;ye basın; parça stoğa geri döner.</>,
      <>Bu işler teslim fişine yazılır, ücrete girmez.</>,
      <>Araç yeniden gelince kaydın üstünde hatırlatılır. Müşteri kabul ederse <b>Kayda ekle</b>&apos;ye, gerek kalmadıysa <b>Artık gerekmiyor</b>&apos;a basın.</>,
    ],
  },
  {
    ad: "Servis: tespit ve müşteri onayı", yetki: ["servis.islem"],
    adimlar: [
      <>Kaydı açın, <b>Teknik bilgiler</b> bölümüne tespiti yazıp <b>Kaydet</b>&apos;e basın. Ücreti görebiliyorsanız tahmini ücreti de yazın.</>,
      <>Durumu <b>Müşteri onayı bekleniyor</b> yapın. <b>WhatsApp ile bildir</b> hazır mesajı açar, siz gönderirsiniz. Mesajları Ayarlar → Teknik servis&apos;ten değiştirebilirsiniz.</>,
      <>Parça ve işçiliği tek tek göstermek için <b>Onarım teklifi</b>&apos;ni yazdırın ya da <b>Diğer işlemler → Teklifi WhatsApp&apos;tan gönder</b>&apos;e basın.</>,
      <>Müşteri kabul edince onayı nasıl aldığınızı yazıp <b>Onayı kaydet</b>&apos;e basın; kayıt kendiliğinden Onarımda olur.</>,
    ],
  },
  {
    ad: "Servis: müşteriye SMS", yetki: ["servis.islem"],
    adimlar: [
      <>SMS açıksa servis kabulünde, müşteri onayı beklenirken, teslime hazır olunca ve teslimde müşteriye mesaj kendiliğinden gider. Açmak ve metinleri değiştirmek için <b>Ayarlar → SMS</b>.</>,
      <>Mesaj bir dakika bekler. Durumu yanlış seçtiyseniz <b>Müşteriye SMS</b> bölümünden <b>Gönderme</b>&apos;ye basın.</>,
      <>Gitmeyen mesaj İş takibi&apos;nde görünür; numarayı düzeltip <b>SMS gönder</b>&apos;e basın ya da müşteriyi arayın.</>,
      <>Başka bir şey yazmak için <b>Başka bir mesaj yaz ya da taslak seç</b>&apos;e basın. Taslak müşterinin adı, aracı ve tarihlerle dolu gelir, göndermeden değiştirebilirsiniz.</>,
    ],
  },
  {
    ad: "Servis: parça ve işçilik ekleme", yetki: ["servis.islem"],
    adimlar: [
      <><b>Parça ve işçilik</b> bölümünde adını yazın ya da barkodu okutun, listeden seçin, <b>Ekle</b>&apos;ye basın.</>,
      <>Stok kartı olan parça eklenince stoktan düşer. Miktarı, fiyatı ya da adı yanlışsa satırdaki <b>Düzelt</b>; parça yanlışsa <b>Sil</b>, stoğa geri girer.</>,
      <>Parça garantiden karşılanıyorsa eklemeden önce o satırın garanti kutusunu işaretleyin; müşteriye ücreti yansımaz.</>,
      <>Parça yoksa durumu <b>Parça bekleniyor</b> yapın.</>,
    ],
  },
  {
    ad: "Servis: iş emri, kontrol listesi ve görüşme notu", yetki: ["servis.islem"],
    adimlar: [
      <>Atölyeye verilecek fiyatsız kâğıt için kayıtta <b>Diğer işlemler → İş emri yazdır</b>.</>,
      <>Bakımda <b>Kontrol listesi</b> bölümünden <b>Listeyi doldur</b>&apos;a basıp maddeleri İyi, Dikkat ya da Değişti diye işaretleyin; teslim fişine basılır. Maddeler Ayarlar → Teknik servis&apos;ten değişir.</>,
      <>Müşteriyle konuştuğunuzu ya da bir iç notu <b>Geçmiş ve görüşmeler</b> bölümüne yazıp <b>Not ekle</b>&apos;ye basın; durum değişmez.</>,
      <>Listeden çıkmadan durumu değiştirmek için satırdaki <b>Durum</b>&apos;a basın.</>,
    ],
  },
  {
    ad: "Servis: hazır iş (bakım paketi) tanımlama", yetki: ["servis.paket"],
    adimlar: [
      <><b>Servis → Hazır işler</b>&apos;de <b>Yeni hazır iş</b>&apos;e basın; işin adını, parçalarını ve işçiliğini yazın. Daha önce yapılmış bir kaydın sayfasındaki <b>Bunu hazır iş olarak kaydet</b> aynı listeyi dolu açar.</>,
      <>Fiyatı boş bıraktığınız satır, stok kartının o günkü satış fiyatıyla eklenir.</>,
      <>Bakım işiyse <b>Sonraki bakım</b> kutularına kaç ay ve kaç km / saat sonra olduğunu yazın. İş servise eklenince sonraki bakım tarihi ve sayacı kendiliğinden dolar. İş belli modeller içinse <b>Hangi modeller için</b>&apos;den seçin; o modeller gelince listenin başında çıkar.</>,
      <>Servis kaydında <b>Parça ve işçilik</b> bölümünden işi seçip <b>Hazır iş ekle</b>&apos;ye basın. Hepsi birlikte eklenir, parçalar stoktan düşer. Sonra istediğiniz satırı düzeltebilir ya da silebilirsiniz.</>,
    ],
  },
  {
    ad: "Servis: kapora alma", yetki: ["tahsilat.al"],
    adimlar: [
      <>Servis kaydını açın, <b>Ödeme</b> bölümünde <b>Kapora al</b>&apos;a basın; yöntemi ve tutarı girin. Para o anda kasaya ya da bankaya işlenir, makbuzu yazdırılır.</>,
      <>Kapora o servise ayrılır, müşterinin eski borcuna sayılmaz. Teslimde ücretten kendiliğinden düşer; muhasebe yalnız kalanı işler.</>,
      <>Servis iptal edilirse para müşterinin alacağı olarak kalır. Geri verdiyseniz kasadan ya da bankadan müşteriye ödeme girin.</>,
    ],
  },
  {
    ad: "Servis: teslim ve ödeme", yetki: ["servis.teslim"],
    adimlar: [
      <>Yapılan işlemi yazın (teslim fişine basılır), durumu <b>Teslime hazır</b> yapın.</>,
      <><b>Teslim et</b>&apos;e basın; alınacak tutar yazar, müşterinin kaporası varsa düşülmüş olur. Parayı aldıysanız <b>Ödeme notu</b>&apos;na tutarını ve nasıl alındığını, almadıysanız onu yazın.</>,
      <>Kayıt muhasebenin <b>Fatura kesilecekler</b> listesine düşer; faturayı ve ödemeyi muhasebe işler. Teslimden sonra da servis kaydındaki <b>Ödeme notu yaz</b> ile not eklenir.</>,
      <>Tahsilatı teslimde personel kaydetsin isterseniz Ayarlar → Teknik servis → Biten işin ödemesi. O zaman teslimde ödeme yöntemi seçilir, seçince tutar dolar; ödenmeyen kısım onayınızla müşterinin borcuna yazılır.</>,
      <>Ücretsiz teslim yanlışlıkla yapıldıysa kayıttaki <b>Teslimi geri al</b>&apos;a basın; garanti bedeli istendiyse önce garanti talebi iptal edilir. Ücretli teslim, satışı iptal edilerek geri alınır.</>,
      <>Teslim edilen kayıt değiştirilemez. <b>Teslim fişini yazdır</b> ile fişi alın; fişte işlenmiş ödeme, kapora ve kalan borç da yazar. Ödeme muhasebede işlenmeyi beklerken fişe kalan borç yazılmaz.</>,
    ],
  },
  {
    ad: "Servis: garanti bedelini üreticiden isteme", yetki: ["servis.garanti"],
    adimlar: [
      <><b>Servis → Garanti talepleri</b>&apos;nde garantiden yaptığınız işler <b>Talep açılacak</b> sekmesindedir. <b>Bedelini iste</b>&apos;ye basın, firmayı ve tutarı yazın. Program firmaya bir şey göndermez; talebi firmaya siz iletirsiniz.</>,
      <>Yanıt gelince <b>Yanıtı işle</b>&apos;ye basın. Kabul edilen tutar firmanın hesabına alacağınız olarak yazılır, para gelince <b>Tahsilat al</b> ile kapatırsınız. Bedel yerine parça geldiyse tutara 0 yazın.</>,
      <>Bu bedeli Satış ekranından ayrıca fatura edecekseniz <b>Firmanın hesabına alacağımız olarak yaz</b> işaretini kaldırın, yoksa iki kez yazılır.</>,
      <>Yanlış işlediyseniz talebin sayfasında <b>Yanıtı geri al</b>. Bedel size kalacaksa listede <b>İstenmeyecek</b>&apos;e basın.</>,
    ],
  },
  {
    ad: "Satış yapma", yetki: ["satis.arac", "satis.hizli"],
    adimlar: [
      <>Sağ üstteki satış düğmesine basın<TusNotu href="/satislar/yeni" />.</>,
      <>Barkodu okutun ya da ürünün adını, aracın şasesini yazıp seçin. Araç satışında müşteri bilgileri zorunludur.</>,
      <>Ödemenin nasıl alındığına bir kez dokunun (ör. <b>Nakit</b>), tutar kendiliğinden dolar. Sonra alttaki <b>Satışı kaydet</b>&apos;e basın.</>,
      <>Satış sürerken başka müşteri gelirse <b>Satışı beklet</b>&apos;e basın. Yazdıklarınız üstte <b>Bekleyen satışlar</b>&apos;da durur, dokununca kaldığı yerden açılır. Bekleyen satış stoktan düşmez ve müşterinin borcuna yazılmaz.</>,
      <>Ekran kaydetmeden kapandıysa satış ekranını yeniden açın; üstte <b>Kaldığı yerden devam et</b> çıkar. Aynı bilgisayarda bir gün durur.</>,
      <>Enter sonraki kutuya geçirir. Bütün formlarda <b>Ctrl + Enter</b> kaydeder.</>,
      <>Ödeme eksikse kalanı müşterinin borcuna yazılır; altta çıkan <b>vade</b> kutusuna ne zaman ödeyeceğini yazabilirsiniz.</>,
      <>Dünkü satışı giriyorsanız <b>Satış tarihi</b>&apos;ni seçin. Kutu yoksa bu yetki sizde değildir.</>,
      <>Pazarlık yaptıysanız <b>İndirim</b>&apos;e basıp anlaşılan toplamı ya da yüzdeyi yazın; satır fiyatları aynı oranda değişir.</>,
      <>Yalnız bir satıra indirim için satırın altındaki <b>İndirim %</b> kutusunu kullanın. Aynı yerde ürünün rafı ve bu müşteriye verdiğiniz son fiyat yazar; fiyata basınca satıra gelir.</>,
      <>Araç kartına <b>Satış fiyatı</b> yazdıysanız satışa ve teklife kendiliğinden gelir. Aynı modelin hepsine birden yazmak için araç formundaki kutuyu işaretleyin.</>,
      <>Aynı parçaları yeniden alan müşteri için eski satışın sayfasında <b>Tekrarla</b>&apos;ya basın (görünmüyorsa <b>Diğer işlemler</b>&apos;de); ürünler bugünkü fiyatla gelir.</>,
    ],
  },
  {
    ad: "Müşteriye uyarı yazma", yetki: ["cari.duzenle"],
    adimlar: [
      <>Müşteri kartında <b>Düzenle</b>&apos;ye basıp <b>Uyarı</b> kutusuna kısa bir not yazın, örneğin &quot;Eski borcu kapanmadan mal verilmeyecek&quot;.</>,
      <>Bu müşteri satışta, serviste, teklifte ya da tahsilatta seçilince uyarı kırmızı görünür. Kaydı durdurmaz, yalnız hatırlatır.</>,
    ],
  },
  {
    ad: "Müşteriye risk limiti koyma", yetki: ["cari.limit"],
    adimlar: [
      <>Müşteri kartında bakiyenin altındaki <b>Limit koy</b>&apos;a basıp en çok ne kadar açık hesap verileceğini yazın. Boş bırakılırsa sınır olmaz.</>,
      <>Borcu, bekleyen senet ve çekiyle birlikte limiti aşan satış durur. Siz tutarları görüp ikinci kez <b>Kaydet</b>&apos;e basarak onaylarsınız; yetkisi olmayan kaydedemez.</>,
      <>Limiti aşan müşteriler için <b>Raporlar → Müşteri ve cari listesi</b>&apos;de <b>Risk limitini aşanlar</b>&apos;ı seçin.</>,
    ],
  },
  {
    ad: "Tahsilat alma", yetki: ["tahsilat.al"],
    adimlar: [
      <><b>Tahsilat al</b>&apos;a basın, müşteriyi arayın ya da listeden borcu olan satışın yanındaki <b>Seç</b>&apos;e basın.</>,
      <>Tutarı yazın, ödeme yöntemini seçin ve <b>Tahsilatı kaydet</b>&apos;e basın.</>,
      <>Müşterinin birden çok borcu varsa satış seçmeden kaydedin: <b>Açık satışlardan düş</b> işaretliyken para en eski satıştan başlayarak dağıtılır, artan müşterinin hesabında kalır.</>,
      <>Satıştan önce kapora alırsanız aynı ekrandan girin. Sonra satış yaparken <b>Müşterinin alacağı var</b> kutusu çıkar; işaretli kalırsa kapora satıştan düşer, kasaya ikinci kez para yazılmaz. Yanlış olursa satışın sayfasında <b>Geri al</b>&apos;a basın.</>,
    ],
  },
  {
    ad: "Müşteriden alınan çek ve senet", yetki: ["tahsilat.al"],
    adimlar: [
      <>Tahsilatta ya da satışta yöntem olarak çek veya senet seçince vade, numara, banka ve asıl borçlu kutuları açılır. Vade dışındakiler boş kalabilir, sonra tahsilatı düzelterek yazılır.</>,
      <>Hepsi <b>Tahsilat → Çek ve senet</b> ekranındadır. Bankaya götürdüklerinizi <b>Bankaya ver</b> ile topluca işaretleyip bordrosunu yazdırın; hesaba para bu anda girmez.</>,
      <>Vadesi gelince satırdaki <b>İşle</b>&apos;ye basıp sonucu seçin: tahsil edildi, karşılıksız çıktı ya da müşteriye iade. Son ikisinde müşterinin borcu geri gelir, hesaba girmiş para geri alınır.</>,
    ],
  },
  {
    ad: "Tedarikçiye ödeme, çek ve senet", yetki: ["finans.islem"],
    adimlar: [
      <>Tedarikçinin kartında sağdaki <b>Ödeme yap</b>&apos;a basın. Üstten nakit ya da havale, kendi çekiniz ya da senediniz, müşteri çekinin cirosu seçilir.</>,
      <>Çek verilince borcunuz düşer, banka değişmez. Vadesi gelince <b>Çek ve senet → Verilen</b> ekranında <b>Ödendi</b>&apos;ye basın; para o zaman hesaptan çıkar.</>,
      <>Ciro ettiğiniz çek karşılıksız çıkarsa aynı ekranda <b>İptal</b>&apos;e basın: borcunuz geri gelir, çek yeniden portföyünüze girer.</>,
    ],
  },
  {
    ad: "Sonra ödenecek masraf, dekont ve cari virman", yetki: ["finans.islem"],
    adimlar: [
      <>Faturası gelen ama parası sonra ödenecek masraf için <b>Kasa → Sonra ödenecek masraf faturası</b>&apos;nı açın; cariyi, tutarı, kategoriyi ve vadeyi yazın. Gider o gün yazılır, borcunuz carinin kartında görünür.</>,
      <>Parayı verince carinin kartındaki <b>Ödenecek faturalar</b>&apos;dan <b>Öde</b>&apos;ye basın. Birden çok faturayı işaretleyebilir, bir kısmını ödeyebilirsiniz; hiçbirini işaretlemezseniz vadesi en eski olandan kapanır.</>,
      <>Mal ve araç alış faturasına da <b>Ödeme vadesi</b> yazabilirsiniz; vadesi yaklaşan fatura iş takibinde ve ana ekrandaki <b>7 günde ödenecek</b> kutusunda çıkar. Tedarikçinin kartına <b>Faturasını kaç günde ödüyoruz</b>&apos;u yazarsanız vade kendiliğinden dolar. Vade yazılmayan fatura, tarihiyle sıraya girer.</>,
      <>Ödenmemiş masraf faturası olan cariye ödemede kategori seçilemez, çünkü o gider fatura girilirken yazıldı. Ödediğiniz ayrı bir giderse önce onun masraf faturasını girin ya da cariyi boş bırakıp kategori seçin.</>,
      <>Kasa ve banka oynamadan bir hesabı artırmak ya da azaltmak için <b>Müşteriler → Cari fişleri</b>&apos;nde borç ya da alacak dekontu, bir carinin borcunu başka cariye geçirmek için virman girin.</>,
      <>Yanlış fişte satırdaki <b>Düzelt</b> ya da <b>İptal</b>&apos;e basın; ikisi de cari hesabı kendiliğinden düzeltir.</>,
    ],
  },
  {
    ad: "Masrafları izleme, kart parasının bankaya geçişi", yetki: ["finans.gor"],
    adimlar: [
      <><b>Kasa → Masraflar</b> bu ayın bütün masraflarını kategori toplamlarıyla gösterir. Kategoriye basınca yalnız onun satırları kalır; sağ üstten <b>Masraf gir</b>&apos;e basın.</>,
      <>Kart satışlarının parası bankaya geçince <b>Banka → POS&apos;tan bankaya geçen</b>&apos;e basın. POS&apos;tan çıkan toplamı ve bankanın kestiği komisyonu yazın: kalan tutar bankaya girer, komisyon masraf yazılır.</>,
      <>Kasa ve Banka listelerinde her satırda o hareketten sonra hesapta kalan para yazar. Arama, yön, kategori ve tarihle süzüp <b>Excel&apos;e aktar</b>&apos;a basabilirsiniz.</>,
    ],
  },
  {
    ad: "Yanlış açılan kasa ya da banka hesabını düzeltme", yetki: ["finans.duzelt"],
    adimlar: [
      <><b>Kasa</b> ya da <b>Banka</b>&apos;yı açın; hesabın satırında sağdaki <b>Düzelt</b>&apos;e basın.</>,
      <>Ad, tür, IBAN, açılış bakiyesi gibi yanlış olanı değiştirip <b>Kaydet</b>&apos;e basın. Eski ve yeni bilgi hesabın sayfasında, <b>Kim, ne zaman değiştirdi</b> bölümünde kalır.</>,
      <>Hareketi olan hesabın para birimi değişmez: yeni hesap açın, eskisini pasif yapın.</>,
    ],
  },
  {
    ad: "Yanlış girilen alış faturasını düzeltme", yetki: ["alis.duzelt"],
    adimlar: [
      <><b>Stok → Stok girişi</b>&apos;nden faturayı açın (araç için aracın sayfasındaki alış faturası) ve <b>Düzelt</b>&apos;e basın.</>,
      <>Tedarikçiyi, fatura numarasını, tarihi, ödeme vadesini, miktarı ya da fiyatı düzeltip kaydedin. Stok, ortalama maliyet ve tedarikçiye borcunuz birlikte değişir.</>,
      <>Mal kabulden gelen faturada miktar ve fiyat değişmez: faturayı iptal edin, mal stokta kalır, doğru faturayı kabulden yeniden işleyin.</>,
    ],
  },
  {
    ad: "Yanlış yazılan tanımı düzeltme", yetki: ["ayarlar"],
    adimlar: [
      <><b>Ayarlar</b>&apos;da ilgili sekmeyi açın: gelir ve gider kategorileri <b>Finans</b>&apos;ta, KDV ve ÖTV oranları <b>Satış</b>&apos;ta, konum, araç tipi, marka ve model <b>Araçlar</b>&apos;da.</>,
      <>Satırdaki <b>Düzelt</b>&apos;e basıp doğrusunu yazın. Bağlı kayıtlar yeni adı gösterir; oran değişikliği kayıtlı satışları değiştirmez.</>,
    ],
  },
  {
    ad: "Yanlış girilen masraf, ödeme ya da virmanı düzeltme", yetki: ["finans.duzelt"],
    adimlar: [
      <><b>Kasa</b> ya da <b>Banka</b>&apos;da hareketin satırındaki <b>Düzelt</b>&apos;e basın. Verdiğiniz çek ve senet için <b>Çek ve senet</b> ekranında aynısını yapın.</>,
      <>Tutar, tarih, hesap, kategori, cari ya da açıklamayı düzeltip kaydedin. Hesabın bakiyesi ve cari hesap kendiliğinden düzelir; virmanda iki hesap birlikte değişir.</>,
      <>Düzeltilemeyen kayıtta program nedenini ve ne yapmanız gerektiğini yazar.</>,
    ],
  },
  {
    ad: "Biten servis işini faturalama ve ödemesini işleme (muhasebe)", yetki: ["satis.fatura"],
    adimlar: [
      <><b>Satış → Fatura kesilecekler</b>&apos;i açın. Teslim edilen ücretli servis işleri, personelin ödeme notuyla burada bekler.</>,
      <><b>Ödemeyi işle</b>&apos;ye basın; notu okuyup yöntemi ve tutarı girin. Para o anda kasaya ya da bankaya işlenir, ayrıca onay beklemez.</>,
      <>Para yazar kasa POS&apos;tan alındıysa fişi satışın belgesidir: <b>E-arşiv / e-fatura kesilecek</b> tikini kapatıp kaydedin, iş listeden düşer. <b>Ayarlar → Finans</b>&apos;ta yöntemin <b>Yazar kasadan geçer</b> kutusu işaretliyse tik kapalı gelir. Ödemesi önceden işlenmiş satışı kartındaki <b>KDV&apos;li fişi verildi</b> düğmesiyle kapatın.</>,
      <><b>Fatura kes</b> ile faturasını kesin. Faturası kesilen iş listeden çıkar; ödemesi işlenmediyse notu <b>Tahsilat → Ödeme onayı</b>&apos;nda kalır.</>,
    ],
  },
  {
    ad: "Alınan ödemeleri onaylama (muhasebe)", yetki: ["tahsilat.onay"],
    adimlar: [
      <><b>Tahsilat → Ödeme onayı</b>&apos;nı açın. Serviste, satışta ve tahsilatta alınan ödemeler; alan kişi, yöntem ve notuyla listelenir.</>,
      <>Doğruysa <b>Onayla</b>&apos;ya basın; birkaçını işaretleyip birlikte de onaylayabilirsiniz. Adınız ve onay zamanı kayıtta kalır.</>,
      <>Anlaşılmayan bir şey varsa <b>Soru sor</b>&apos;a basın. Soru, ödemeyi alanın İş takibi listesine düşer; yanıt yazınca ödeme yeniden onayınıza gelir.</>,
      <>Para, ödeme alındığı anda kasaya işlenir; onay kasayı değiştirmez. Tutar ya da yöntem yanlışsa <b>Düzelt</b>, ödeme hiç alınmadıysa tahsilatı iptal edin.</>,
    ],
  },
  {
    ad: "Yanlış girilen tahsilatı düzeltme", yetki: ["tahsilat.duzelt"],
    adimlar: [
      <><b>Tahsilat</b> listesinde ya da satışın sayfasında, tahsilatın satırındaki <b>Düzelt</b>&apos;e basın.</>,
      <>Tutarı, tarihi, ödeme yöntemini ya da hesabı düzeltip kaydedin. Müşterinin borcu, satışın kalanı ve kasa ya da banka birlikte değişir.</>,
      <>Makbuz numarası aynı kalır. Müşteriye makbuz verdiyseniz <b>Makbuzu yazdır</b> ile yenisini verin.</>,
      <>Satışa bağlı tahsilatın müşterisi değişmez: tahsilatı iptal edip doğru satıştan girin.</>,
    ],
  },
  {
    ad: "Masraf girme", yetki: ["finans.islem"],
    adimlar: [
      <><b>Kasa</b> ya da <b>Banka</b>&apos;da paranın çıktığı hesabı açıp para çıkışı girin, <b>kategori</b> seçin (kira, elektrik gibi).</>,
      <>Faturası varsa <b>KDV oranı</b>nı seçin; KDV kendiliğinden ayrılır. Boş bırakırsanız tutarın tamamı gider sayılır.</>,
      <>Ne kazandığınızı <b>Raporlar → Gelir gider özeti</b>, önünüzdeki ödemeleri <b>Nakit akışı</b> gösterir.</>,
    ],
  },
  {
    ad: "Kira gibi tekrarlayan gideri hatırlatma", yetki: ["finans.islem"],
    adimlar: [
      <><b>Kasa → Tekrarlayan giderler</b>&apos;de <b>Yeni tekrarlayan gider</b>&apos;e basın; adını, türünü, tutarını, ilk ödeme gününü ve sıklığını yazın. Tutar her seferinde değişiyorsa boş bırakın.</>,
      <>Günü yaklaşınca İş takibinde görünür. <b>Ödemeyi gir</b>&apos;e basın; form dolu gelir, hesabı seçip kaydedin.</>,
      <>O dönem ödenmeyecekse <b>Bu dönemi atla</b>&apos;ya basın; giderin sayfasından geri alabilirsiniz. Girilen ödeme iptal edilirse dönem yeniden ödenmemiş görünür.</>,
      <>Önümüzdeki 3 ayın ödemeleri <b>Raporlar → Nakit akışı</b>nda da sayılır.</>,
    ],
  },
  {
    ad: "Gün sonunda kasayı sayma", yetki: ["finans.islem"],
    adimlar: [
      <><b>Kasa → Kasayı say</b>&apos;a basın. Üstte gün başındaki para, bugün giren, çıkan ve kasada olması gereken tutar yazar.</>,
      <>Banknotların adedini ya da saydığınız toplamı yazın; fazla ya da eksik hemen görünür.</>,
      <><b>Farkı kasaya işle</b> işaretliyse fark gelir ya da gider olarak yazılır ve programdaki kasa saydığınıza eşitlenir. Nedenini arayacaksanız işareti kaldırın, sayım yine kaydolur.</>,
      <>Yanlış saydıysanız <b>Son sayımlar</b>&apos;da <b>İptal</b>&apos;e basın; işlenen fark da geri alınır.</>,
    ],
  },
  {
    ad: "İade alma", yetki: ["satis.iade"],
    adimlar: [
      <><b>Satışlar</b>&apos;dan satışı açın, <b>İade al</b>&apos;a basın.</>,
      <>Geri gelen adedi, nedeni ve müşteriye ödenen parayı yazıp <b>İadeyi kaydet</b>&apos;e basın. Ürün stoğa geri girer.</>,
      <>Müşteri şirket değilse satış kartındaki <b>İadeler</b> bölümünden <b>Gider pusulası</b>&apos;na basın: numara verin, iki nüsha yazdırın, müşteriye imzalatın.</>,
      <>Yanlış girdiyseniz satışın altındaki iade satırında <b>İptal</b>&apos;e basıp nedenini yazın; stok, müşteri hesabı ve kasa eski haline döner. İade faturası kesildiyse iptal edilemez.</>,
    ],
  },
  {
    ad: "Sevk irsaliyesi hazırlama", yetki: ["irsaliye"],
    adimlar: [
      <>Satışı girilmiş mal için satışı açıp <b>İrsaliye hazırla</b>&apos;ya basın; düğme görünmüyorsa <b>Diğer işlemler</b>&apos;dedir. Mal parça parça gidecekse miktarı değiştirin, kalan için sonra yeni irsaliye hazırlayın.</>,
      <>Faturası sonra kesilecek mal için <b>Satış → Sevk irsaliyeleri → Yeni irsaliye</b>. Mal stoktan hemen düşer.</>,
      <>Teslim adresini, aracın plakasını ve şoförü ya da kargo firmasını yazıp <b>İrsaliyeyi kaydet</b>, sonra <b>Yazdır / PDF</b>&apos;e basın. Matbu irsaliye kullanıyorsanız üzerindeki numarayı da yazın.</>,
      <>Faturası için irsaliyeyi açıp <b>Satışa çevir</b>&apos;e basın; stok ikinci kez düşmez. Fatura, mal teslim edildikten sonra en geç 7 gün içinde kesilir.</>,
      <>Mal hiç gitmediyse <b>İptal et</b>, gidip döndüyse <b>Mal geri geldi</b>. Gönderilmiş e-irsaliye iptal edilemez.</>,
    ],
  },
  {
    ad: "Elde olmayan parçayı müşteri için isteme", yetki: ["musteriSiparisi"],
    adimlar: [
      <><b>Satış → Müşteri siparişleri → Yeni sipariş</b>; müşteriyi ve istediği ürünü yazıp <b>Siparişi kaydet</b>&apos;e basın. Araç servisteyse servis kaydındaki <b>Stokta olmayan parça iste</b>&apos;den başlayın. Stok kartı olmayan ürünün yalnız adını yazabilirsiniz.</>,
      <>Müşteri kapora verdiyse siparişin ekranında <b>Kapora al</b>; para müşterinin eski borcuna sayılmaz, sipariş satışa dönünce düşer. Müşteriye fişi <b>Yazdır / PDF</b> ile verin.</>,
      <>Sipariş verilecek ürünler <b>Stok → Sipariş önerisi</b>&apos;nde ve İş takibi&apos;nde görünür. Mal kabul tamamlanınca ürün müşteriye kendiliğinden ayrılır.</>,
      <>İş takibi&apos;ndeki <b>Müşteri aranacak: siparişi geldi</b>&apos;den siparişi açıp müşteriyi arayın, <b>Müşteri arandı</b>&apos;ya basın.</>,
      <>Müşteri gelince <b>Satışa çevir</b>. Servisteki araç için gelen parçada <b>Kayda ekle</b>; servisten önce ısmarlanan parça da servis kaydında görünür. Müşteri vazgeçtiyse <b>İptal et</b>; ayrılan mal sıradaki müşteriye geçer.</>,
    ],
  },
  {
    ad: "Fiyatları topluca değiştirme (zam, indirim)", yetki: ["stok.fiyat"],
    adimlar: [
      <><b>Stok → Fiyat değiştir</b>&apos;e basın. Grup, marka ya da adla ürünleri süzün.</>,
      <>Yüzdeyi ya da tutarı ve istiyorsanız yuvarlamayı seçin. Yeni fiyatlar listede görünür; istemediğiniz ürünün işaretini kaldırın ya da fiyatını elle yazın.</>,
      <>Düğmeye basıp onaylayın. Değişen ürünler için yeni etiket basabilirsiniz.</>,
      <>Yanlış olduysa alttaki listede <b>Geri al</b>&apos;a basın. Sonradan yeniden değiştirdiğiniz ürünler olduğu gibi kalır.</>,
    ],
  },
  {
    ad: "Parçanın tedarikçileri ve kodu değişen parça", yetki: ["stok.kart"],
    adimlar: [
      <>Ürün kartında <b>Düzenle</b>&apos;ye basın. <b>Tedarik ve garanti</b> bölümünde <b>Tedarikçi ekle</b> ile firmaları ve firmadaki parça kodunu yazın. Soldaki yuvarlak ana tedarikçiyi seçer.</>,
      <>Alış faturası kaydedilince firma ve son alış fiyatı kendiliğinden gelir. Firma yeni fiyat verdiyse <b>Teklif fiyatı</b>&apos;na yazın.</>,
      <>Üretici parçanın kodunu değiştirdiyse eski kartta <b>Diğer işlemler → Yerine yeni parça aç</b>&apos;a basıp yeni kodu yazın. Yeni kartı önceden açtıysanız eski kartın <b>Yerine geçen yeni parça</b> kutusunda onu seçin.</>,
      <>Eski kodla arayınca yeni parça çıkar. Eldeki eski parça kendi kartında kalır, bitene kadar satılır; sipariş yeni kartla verilir.</>,
    ],
  },
  {
    ad: "Aynı parçaya açılmış iki kartı birleştirme", yetki: ["stok.birlestir"],
    adimlar: [
      <>Ürün kartında <b>Diğer işlemler → Aynı parçanın kartıyla birleştir</b>&apos;e basıp ikinci kartı seçin.</>,
      <>İki kartın stoğu, maliyeti ve birleşince ne olacağı yan yana gelir. Kalacak kart yanlışsa <b>Bunun yerine … kalsın</b>&apos;a basın.</>,
      <>Kutuyu işaretleyip onaylayın. Stok, açık siparişler ve teklifler kalan karta geçer; öteki kart kapanır, kodu ya da barkodu aranınca kalan kart çıkar. Hiçbir kayıt silinmez, işlem geri alınamaz.</>,
      <>Eksi stok, açık sayım, faturası beklenen mal kabul ya da satışa çevrilmemiş irsaliye varsa program nedenini yazar ve birleştirmez.</>,
    ],
  },
  {
    ad: "Tedarikçiye sipariş verme", yetki: ["stok.siparis"],
    adimlar: [
      <><b>Stok → Satın alma siparişi → Yeni sipariş</b>; tedarikçiyi ve ürünleri yazıp <b>Siparişi kaydet</b>&apos;e basın. Azalan ürünler için <b>Sipariş önerisi</b>&apos;nden başlayabilirsiniz.</>,
      <>Aynı ürünü birden çok firmadan alıyorsanız altta <b>Tedarikçi fiyatları</b> çıkar. En ucuzu işaretlidir; <b>Seç</b>&apos;e basınca sipariş o firmaya döner, fiyatlar yazılır.</>,
      <>Siparişi <b>Yazdır / PDF</b>, <b>Excel</b> ya da <b>WhatsApp ile gönder</b> ile tedarikçiye iletin.</>,
      <>Mal gelince siparişi açıp <b>Mal geldi, kabule başla</b>&apos;ya basın. Eksik gelen, siparişte bekler; hiç gelmeyecekse <b>Kalanı kapat</b>.</>,
    ],
  },
  {
    ad: "Gelen malı stoğa alma", yetki: ["stok.kabul"],
    adimlar: [
      <><b>Stok → Mal kabul → Yeni mal kabul</b>; tedarikçiyi seçip <b>Kabulü aç ve saymaya başla</b>&apos;ya basın.</>,
      <>Gelenleri okutup sayın, <b>Kabulü tamamla</b>, sonra <b>Tamamla ve stoğa al</b>. Stok ancak o zaman artar.</>,
    ],
  },
  {
    ad: "Rafları sayma", yetki: ["stok.sayim"],
    adimlar: [
      <><b>Stok → Sayım</b>&apos;da sayıma ad verip <b>Sayım başlat</b>&apos;a basın. Barkod okutarak ya da ürünü seçip miktarını yazarak sayın.</>,
      <>Kâğıtla sayacaksanız <b>Sayılmayanlar</b> sekmesinde rafı seçip <b>Boş sayım kâğıdı yazdır</b>&apos;a basın, sonra yazdıklarınızı girin.</>,
      <>Kapatmadan önce <b>Sayılmayanlar</b>&apos;a bakın: orada kalan ürünün stoğu değişmez. Rafta hiç yoksa <b>Yok, 0 yaz</b>&apos;a basın.</>,
      <>Bitince sayımı kapatın; farklar stoğa o zaman işlenir.</>,
    ],
  },
  {
    ad: "Alış fiyatı değişince satış fiyatını güncelleme", yetki: ["stok.fiyat"],
    adimlar: [
      <>Alış faturasını <b>Stok → Stok girişi</b>&apos;nden açın. Her ürünün önceki alış fiyatı ve ne kadar değiştiği yazar (maliyeti görme yetkisi ister).</>,
      <><b>Satış fiyatlarını değiştir</b>&apos;e basın; yalnız o faturadaki ürünler gelir. Yüzde, tutar ya da tek tek fiyat yazıp kaydedin.</>,
      <>Yanlış olduysa aynı ekranın altındaki listeden <b>Geri al</b>&apos;a basın.</>,
    ],
  },
  {
    ad: "Malı başka depoya taşıma", yetki: ["stok.transfer"], cokluDepo: true,
    adimlar: [
      <><b>Stok → Depo transferi → Yeni transfer</b>; malın çıkacağı ve gireceği depoyu seçin.</>,
      <>Ürünleri barkod okutarak ya da arayarak ekleyin, miktarları yazıp <b>Transferi kaydet</b>&apos;e basın. Stok hemen yer değiştirir.</>,
      <><b>Fişi yazdır</b> ile iki deponun imzalayacağı fişi alın. Mal yola çıkıyorsa sevk irsaliyesi ayrıca düzenlenir.</>,
      <>Yanlış olduysa transferi açıp <b>İptal et</b>&apos;e basın, mal geri döner.</>,
    ],
  },
  {
    ad: "Aracı tedarikçiye iade etme", yetki: ["arac.iade"],
    adimlar: [
      <><b>Araçlar</b>&apos;dan aracı açıp <b>Diğer işlemler → Tedarikçiye iade</b>&apos;ye basın. Aynı faturadaki birkaç aracı birlikte iade edecekseniz araç alış faturasını açıp oradan başlayın.</>,
      <>Nedeni ve tarihi yazıp <b>İadeyi kaydet</b>&apos;e basın. Araç stoktan çıkar, kartı ve geçmişi kalır; tedarikçiye borcunuz aracın vergiler dahil payı kadar düşer.</>,
      <>Program iade faturasını göndermez. Faturayı ayrıca kesip numarasını iade kaydına yazın.</>,
      <>Satılmış, serviste kaydı olan ya da tescil edilmiş sıfır araç iade edilemez. Yanlış olduysa iadeyi açıp nedenini yazarak iptal edin.</>,
    ],
  },
  {
    ad: "Dolar ya da euro ile izlenen müşteri ve tedarikçi", yetki: ["doviz.islem"], doviz: true,
    adimlar: [
      <>Carinin kartındaki <b>Döviz hesabı</b> bölümünden dolar ya da euroyu seçin. Eski kayıtlar değişmez, bundan sonraki işlemler dövizle de yazılır.</>,
      <><b>Döviz kurları</b> sayfasında günün kurunu yazın ya da Merkez Bankası&apos;ndan alın. O gün kur yoksa en çok yedi gün önceki kur kullanılır.</>,
      <>Fiyatları her zamanki gibi TL girin; program günün kuruyla dövize çevirir. Müşteri döviz verirse karttan <b>Döviz al</b>&apos;a basın.</>,
      <>Kur değiştiği için doğan fark kartta görünür. <b>Kur farkını yaz</b> ile cariye işlenir; faturası ayrıca kesilir, KDV oranını mali müşavirinize sorun.</>,
    ],
  },
  {
    ad: "Aynı müşteriye açılmış iki kartı birleştirme", yetki: ["cari.birlestir"],
    adimlar: [
      <><b>Müşteriler</b> ekranında <b>Benzer kartlar</b>&apos;a basın. Kimlik numarası, telefonu ya da adı tutan kartlar yan yana gelir. Ayrı kişilerse <b>Farklı kişiler</b>&apos;e basın, bir daha önerilmez.</>,
      <><b>Karşılaştır</b>&apos;a basıp iki kartı, taşınacak kayıtları ve birleşince oluşacak bakiyeyi okuyun. Öbür kart kalsın isterseniz <b>Yerlerini değiştir</b>&apos;e basın.</>,
      <>Kutuyu işaretleyip <b>Kartları birleştir</b>&apos;e basın. Kayıtlar kalan karta geçer, eski kart kapanır; hiçbir şey silinmez.</>,
      <>Yanlış birleştirdiyseniz kalan kartın <b>Birleştirilen eski kartlar</b> bölümünde <b>Geri al</b>&apos;a basın. Karta sonradan para hareketi yazıldıysa geri alınamaz.</>,
    ],
  },
  {
    ad: "Firmada kiminle konuşulacağını yazma", yetki: ["cari.duzenle"],
    adimlar: [
      <>Firma müşterisinin kartında <b>Yetkili kişiler</b> bölümünden <b>Kişi ekle</b>&apos;ye basın; adını, görevini ve telefonunu yazın.</>,
      <>O kişi arayınca adını ya da telefonunu müşteri aramasına yazın, firmanın kartı gelir.</>,
    ],
  },
  {
    ad: "Müşteri kişisel verisini isterse ya da sildirmek isterse", yetki: ["kvkk.dokum"],
    adimlar: [
      <>Müşterinin kartında sağdaki <b>Kişisel veriler</b>&apos;e basın. <b>Yazdır / PDF</b> ya da <b>Excel indir</b>, onunla ilgili kayıtlı her şeyi tek belgede verir.</>,
      <>Silmek için aynı ekranda nelerin silinip nelerin kalacağını okuyun, müşterinin adını yazıp <b>Kalıcı olarak sil</b>&apos;e basın. Geri alınamaz.</>,
      <>Sonra <b>Müşteriye yanıt yazısı</b>&apos;nı yazdırıp verin. Yanıt en geç 30 gün içinde yazılı ya da elektronik verilmelidir.</>,
    ],
  },
  {
    ad: "Şifrenizi değiştirme", yetki: [],
    adimlar: [
      <>Sağ üstte <b>adınıza</b> basın.</>,
      <>Şu anki şifrenizi, sonra yeni şifrenizi iki kez yazıp <b>Şifreyi değiştir</b>&apos;e basın. En az 8 karakter olmalı, harf ve rakam içermeli.</>,
      <>Bu bilgisayarda açık kalırsınız; başka bilgisayarda açık bıraktıysanız orası kapanır.</>,
      <>Şifrenizi unuttuysanız yöneticiniz <b>Ayarlar → Kullanıcılar</b>&apos;dan yeni şifre verir; ilk girişte kendi şifrenizi belirlersiniz.</>,
      <>Yönetici kendi şifresini unuttuysa <b>ana bilgisayarda</b> giriş ekranındaki <b>Şifremi unuttum</b>&apos;a basar (ya da pencerenin üstünden <b>Yardım → Şifremi unuttum</b>), hesabını seçip yeni şifresini yazar. Windows izin isterse <b>Evet</b>&apos;e basın; kurtarma kodu belirlendiyse kod sorulur. Bu işlem işlem geçmişine yazılır, diğer yöneticilere haber gider.</>,
    ],
  },
  {
    ad: "Yönetici şifresi için kurtarma kodu", yetki: ["kullanici.yonet"],
    adimlar: [
      <>Ana bilgisayarı başkaları da kullanıyorsa yönetici <b>Ayarlar → Kullanıcılar</b>&apos;ın altındaki <b>Kurtarma kodu</b>&apos;nda şifresini yazıp <b>Kod oluştur</b>&apos;a basar.</>,
      <>Kodu kâğıda yazıp önemli evraklarla saklayın; bir daha gösterilmez. Bundan sonra <b>Şifremi unuttum</b> bu kodu sorar.</>,
      <>Kod da kaybolduysa <b>Şifremi unuttum</b> penceresinde <b>Kurtarma kodunu bulamıyorum</b>&apos;a basın, çıkan talebi programı aldığınız firmaya gönderin. Sizi doğrulayıp gönderdikleri yanıtla yeni şifre belirlersiniz.</>,
    ],
  },
  {
    ad: "Programın rengini değiştirme", yetki: ["ayarlar"],
    adimlar: [
      <><b>Ayarlar → Genel</b>&apos;de <b>Görünüm</b> kutusundan bir renk seçin ya da <b>Başka renk</b>&apos;e basın; altındaki örnekte nasıl duracağı görünür.</>,
      <><b>Rengi kaydet</b>&apos;e basın. Renk bütün kullanıcılarda değişir; kâğıda basılan belgeler aynı kalır.</>,
    ],
  },
  {
    ad: "Kısayol tuşlarını değiştirme", yetki: ["ayarlar"],
    adimlar: [
      <><b>Ayarlar → Kısayol tuşları</b>&apos;nı açın. Her tuşun karşısında tek başına ve <b>Shift</b> ile basılınca açacağı ekran yazar.</>,
      <>İstediğiniz ekranı ya da işlemi seçin; o tuşu kullanmayacaksanız <b>Boş</b> bırakın. Bir ekranı başka tuşa verince eski tuşu boşalır.</>,
      <><b>Tuşları kaydet</b>&apos;e basın. Bütün kullanıcılarda değişir; menüde, düğmelerde ve Yardım&apos;da yeni tuşlar yazar. <b>Varsayılana dön</b> ilk düzeni getirir.</>,
      <>Kişi, yetkisi olmayan ekranın tuşuna basarsa bir şey açılmaz.</>,
    ],
  },
  {
    ad: "Belgelere firma logosu ekleme", yetki: ["ayarlar"],
    adimlar: [
      <><b>Ayarlar → Genel</b>&apos;de firmanın altındaki <b>Logo seç</b>&apos;e basıp dosyayı seçin. Boş kenarlar kendiliğinden kırpılır.</>,
      <>Logo satış formu, teklif, servis fişi, makbuz, ekstre ve raporlarda çıkar. E-fatura görselinde ve barkod etiketinde çıkmaz.</>,
    ],
  },
  {
    ad: "Günü kapatma: gün sonu özeti", yetki: ["finans.gor"],
    adimlar: [
      <><b>Raporlar</b>&apos;ı açın, <b>Rapor ara</b> kutusuna <b>gün sonu</b> yazın ve <b>Gün sonu özeti</b>&apos;ne tıklayın.</>,
      <>Satış, alınan ödeme, masraf, her kasa ve bankanın gün başı ile gün sonu tek sayfadadır. Satıra tıklayınca ayrıntısı açılır.</>,
      <>Başka bir gün için Gün kutusunda <b>Özel aralık</b>&apos;ı seçin. <b>Yazdır / PDF</b> ile dosyalayabilirsiniz.</>,
    ],
  },
  {
    ad: "Raporu kendinize göre düzenleme", yetki: [],
    adimlar: [
      <><b>Raporlar</b>&apos;dan raporu açıp <b>Raporu düzenle</b>&apos;ye basın. Sütunu ✕ ile çıkarın, + ile ekleyin; sürükleyerek yerini, üstüne yazarak adını değiştirin.</>,
      <><b>Hesaplanan sütun ekle</b> ile iki sütundan fark, toplam ya da yüzde gibi yeni bir sütun yaparsınız.</>,
      <>Ad verip <b>Kaydet</b>&apos;e basın; rapor Raporlar ekranının üstünde durur. <b>Bu rapor açılınca hep böyle gelsin</b> işaretlenirse ilk açılış hep o düzenle olur. Excel ve yazdırma da aynı düzenle çıkar.</>,
    ],
  },
  {
    ad: "Yazdırılan belgeyi düzenleme", yetki: ["ayarlar"],
    adimlar: [
      <><b>Ayarlar → Yazdırılan belgeler</b>&apos;de belgeyi seçin; belgenin yazdırma ekranındaki <b>Bu belgeyi düzenle</b> de buraya getirir.</>,
      <>Bölümün adına basınca alanları açılır. İşareti kaldırılan alan basılmaz; sürükleyerek ya da oklarla yeri, üstüne yazarak adı değişir.</>,
      <><b>Kendi alanımı ekle</b> ve <b>Kendi bölümümü ekle</b> ile banka hesabı, garanti koşulu gibi bilgiler eklenir. Bölüm <b>Yazı</b> ya da <b>Tablo</b> olur. Yazı Word&apos;deki gibi biçimlenir: yazıyı seçip boyutunu, kalın, italik ya da altı çizili olmasını, sola, ortaya, sağa ya da iki yana yaslanmasını seçin.</>,
      <>Tabloda sütun adlarını ve satırları siz yazarsınız; <b>+ Satır ekle</b> ve <b>+ Sütun ekle</b> ile büyütün. <b>Banka hesaplarımı getir</b>, Banka bölümünde IBAN&apos;ı girilmiş hesapları satır satır ekler; hesap sonradan değişirse tabloyu da düzeltin. Sağdaki önizlemeye bakıp <b>Kaydet</b>&apos;e basın.</>,
      <>Kilitli alan yasal olarak ya da belge anlaşılsın diye gereklidir, çıkarılamaz. <b>Program düzenine dön</b> ilk hali getirir.</>,
    ],
  },
  {
    ad: "Lisans anahtarı girme", yetki: ["ayarlar"],
    adimlar: [
      <><b>Ayarlar → Lisans</b>&apos;ta satıcınızın gönderdiği anahtarın tamamını yapıştırıp <b>Kaydet</b>&apos;e basın. İnternet gerekmez.</>,
      <>Anahtar vergi numaranıza bağlıdır; <b>Ayarlar → Genel</b>&apos;deki numara doğru olmalı.</>,
      <>Süre dolarsa kayıtlarınız durur: görebilir, yazdırabilir, dışa aktarabilir, yedek alabilirsiniz. Yeni kayıt için anahtar gerekir.</>,
    ],
  },
  {
    ad: "Üst menüyü kendinize göre düzenleme", yetki: [],
    adimlar: [
      <>Sağ üstte adınızın altındaki <b>Menüyü düzenle</b>&apos;ye basın.</>,
      <>Sırayı değiştirmek için satırı sürükleyin ya da oklara basın. Az kullandığınızın işaretini kaldırın, <b>Kaydet</b>&apos;e basın.</>,
      <>Kaldırdıklarınız kaybolmaz, menünün sonundaki <b>Diğer</b>&apos;de durur. Eski haline getirmek için <b>Varsayılana dön</b>, sonra <b>Kaydet</b>.</>,
    ],
  },
  {
    ad: "Birine görev verme ve kendi görevini bitirme", yetki: [],
    adimlar: [
      <>Üstteki <b>İş takibi</b>&apos;ni açıp <b>Görev ekle</b>&apos;ye basın. İşi ve son gününü yazın. Müşteriyle ilgiliyse müşteri kartındaki ya da servis kaydındaki <b>Görev ekle</b>&apos;yi kullanın.</>,
      <>Herkes kendine görev yazar. Başkasına vermek için <b>Başkasına görev verme</b> yetkisi gerekir (Ayarlar → Kullanıcılar).</>,
      <>Görev, verdiğiniz kişinin İş takibi listesine düşer. Bitince <b>Yapıldı</b>&apos;ya basar, isterse sonucu yazar; size haber gelir.</>,
      <>Yanlış yazılan görevi açıp <b>Düzelt</b>, gerek kalmayanı <b>İptal</b> edin. Hepsi <b>İş takibi → Görevler</b>&apos;de durur.</>,
    ],
  },
  {
    ad: "Personel: kart açma ve izin", yetki: ["personel.duzenle"],
    adimlar: [
      <>Bölüm kapalı gelir; yönetici <b>Ayarlar → Personel</b>&apos;den <b>Bölümü aç</b>&apos;a basar.</>,
      <><b>Personel → Yeni personel</b>&apos;e basın, ad ve işe giriş gününü yazın. Eskiden beri çalışıyorsa <b>Kalan izin</b>&apos;i ve hangi güne ait olduğunu da yazın.</>,
      <>Personelin <b>Müşteriler</b>&apos;de cari kartı kendiliğinden açılır. Zaten müşterinizse program sorar, kartını seçin; ikinci kart açılmaz. Maaş ve avans cari bakiyeye karışmaz.</>,
      <>İzin için kartta <b>İzin gir</b>&apos;e basın. Hafta tatili ve resmî tatiller düşülerek gün önerilir. Kayıttan sonra <b>İzin formunu yazdır</b>.</>,
      <>Sözleşme, ehliyet gibi belgeleri karttaki <b>Belge ekle</b> ile yükleyin. Son geçerlilik gününü yazarsanız dolmadan 30 gün önce İş takibi&apos;nde görünür.</>,
      <>İşten ayrılanda <b>Düzenle</b>&apos;ye basıp son çalıştığı günü yazın; kart ayrılanlar listesine geçer, kayıtları durur.</>,
    ],
  },
  {
    ad: "Personel: maaş, avans ve ödeme", yetki: ["personel.maasIslem"],
    adimlar: [
      <>Avans verince kartta <b>Avans / ödeme gir</b>&apos;e basın. Para seçtiğiniz kasa ya da bankadan çıkar, sonraki maaştan kendiliğinden düşer.</>,
      <>Ay bitince <b>Aylık maaş yaz</b>&apos;ı açın. Mali müşavirinizin verdiği net tutarı, varsa ek ödeme ve kesintiyi yazıp kaydedin. Gider bu anda yazılır.</>,
      <><b>Maaş öde</b>&apos;de hesabı seçin, <b>Ödemeyi kaydet</b>&apos;e basın. Her kişiye makbuz çıkar.</>,
      <>Maaşı Kasa ya da Banka&apos;dan elle masraf olarak girmeyin, yoksa gider iki kez sayılır.</>,
      <>Yanlış yazılan tutarı, tarihi, hesabı ya da izni karttaki satırın yanındaki <b>Düzelt</b> ile değiştirin; hiç olmaması gerekeni <b>İptal</b> edin. Program bordro, vergi ve SGK hesabı yapmaz.</>,
    ],
  },
];

const Tuslar = ({ liste }: { liste: readonly { tus: string; ad: string }[] }) => (
  <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
    {liste.map((x) => (
      <div key={x.tus} className="contents">
        <dt><kbd className="inline-block min-w-9 whitespace-nowrap rounded border border-zinc-300 bg-zinc-50 px-1.5 py-0.5 text-center font-sans text-xs font-medium">{x.tus}</kbd></dt>
        <dd>{x.ad}</dd>
      </div>
    ))}
  </dl>
);

export default async function Yardim() {
  const k = await yetkiIste();
  const [doviz, tuslar] = await Promise.all([dovizAcik(), kisayolHaritasi()]);
  return (
    <>
      <SayfaBaslik baslik="Yardım" aciklama="Klavye kısayolları ve sık yapılan işler. Yalnız sizin yapabildiğiniz işler görünür." />
      <div className="grid items-start gap-4 lg:grid-cols-[20rem_1fr]">
        <Kart baslik="Klavye kısayolları" className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
          <Tuslar liste={kisayollari(k, tuslar)} />
          <div className="mt-4 border-t border-zinc-100 pt-4"><Tuslar liste={DIGER_TUSLAR} /></div>
        </Kart>
        <div className="grid gap-4 xl:grid-cols-2">
          {process.env.ERP_MASAUSTU === "1" && !denemeMi() && (
            <Kart baslik="Önce denemek isterseniz">
              <p className="text-sm">Ana bilgisayarda sol üstteki <b>Dosya → Deneme programını aç</b> örnek verilerle ayrı bir pencere açar. Orada yaptıklarınız gerçek kayıtlarınıza geçmez.</p>
            </Kart>
          )}
          {process.env.ERP_MASAUSTU === "1" && (
            <Kart baslik="Program bilgisi ve destek">
              <p className="text-sm">Sürüm: <b>{process.env.ERP_SURUM ?? "bilinmiyor"}</b>. Bu, ana bilgisayardaki programın sürümüdür.</p>
              <p className="mt-2 text-sm">Bir sorun olursa pencerenin üstündeki <b>Yardım → Destek dosyası oluştur</b>&apos;a basın, içeriğine bakıp kaydedin ve destek aldığınız kişiye gönderin. Dosyada müşteri kaydı, şifre ve bağlantı bilgisi olmaz.</p>
            </Kart>
          )}
          {KONULAR.filter((x) => (!x.cokluDepo || k.cokluDepo) && (!x.doviz || doviz) && (!x.yetki.length || yetkiVar(k, ...x.yetki))).map((x) => (
            <Kart key={x.ad} baslik={x.ad}>
              <ol className="list-decimal space-y-1.5 pl-5 text-sm">{x.adimlar.map((a, i) => <li key={i}>{a}</li>)}</ol>
            </Kart>
          ))}
        </div>
      </div>
    </>
  );
}
