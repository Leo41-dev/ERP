-- CreateEnum
CREATE TYPE "AkisAdimTur" AS ENUM ('ELLE', 'IZIN', 'TEKLIF', 'SATIS', 'ODEME', 'FATURA', 'TESCIL', 'TESLIM');

-- CreateEnum
CREATE TYPE "SurecDurum" AS ENUM ('ACIK', 'TAMAMLANDI', 'KAYBEDILDI');

-- CreateEnum
CREATE TYPE "IzinTur" AS ENUM ('AYDINLATMA', 'ACIK_RIZA', 'TICARI_ILETI', 'BEYAN');

-- CreateEnum
CREATE TYPE "IzinYontem" AS ENUM ('EKRAN', 'KAGIT');

-- AlterTable
ALTER TABLE "Satis" ADD COLUMN     "surecId" INTEGER;

-- AlterTable
ALTER TABLE "Teklif" ADD COLUMN     "surecId" INTEGER;

-- CreateTable
CREATE TABLE "AkisAsama" (
    "id" SERIAL NOT NULL,
    "ad" TEXT NOT NULL,
    "sira" INTEGER NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "AkisAsama_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AkisAdimi" (
    "id" SERIAL NOT NULL,
    "asamaId" INTEGER NOT NULL,
    "ad" TEXT NOT NULL,
    "tur" "AkisAdimTur" NOT NULL DEFAULT 'ELLE',
    "izinMetniId" INTEGER,
    "zorunlu" BOOLEAN NOT NULL DEFAULT false,
    "sira" INTEGER NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "AkisAdimi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Surec" (
    "id" SERIAL NOT NULL,
    "musteriAd" TEXT NOT NULL,
    "telefon" TEXT,
    "eposta" TEXT,
    "cariId" INTEGER,
    "saticiId" INTEGER,
    "kaynak" TEXT,
    "ilgi" TEXT,
    "not" TEXT,
    "asamaId" INTEGER NOT NULL,
    "durum" "SurecDurum" NOT NULL DEFAULT 'ACIK',
    "kapanisNedeni" TEXT,
    "kapanisZamani" TIMESTAMP(3),
    "sonrakiTarih" DATE,
    "sonrakiNot" TEXT,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Surec_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurecAdimi" (
    "surecId" INTEGER NOT NULL,
    "adimId" INTEGER NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kullanici" TEXT NOT NULL,

    CONSTRAINT "SurecAdimi_pkey" PRIMARY KEY ("surecId","adimId")
);

-- CreateTable
CREATE TABLE "SurecGecmisi" (
    "id" SERIAL NOT NULL,
    "surecId" INTEGER NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kullanici" TEXT NOT NULL,
    "aciklama" TEXT NOT NULL,

    CONSTRAINT "SurecGecmisi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IzinMetni" (
    "id" SERIAL NOT NULL,
    "ad" TEXT NOT NULL,
    "tur" "IzinTur" NOT NULL,
    "metin" TEXT NOT NULL,
    "beyan" TEXT NOT NULL,
    "imzaGerekli" BOOLEAN NOT NULL DEFAULT true,
    "hukukOnayi" BOOLEAN NOT NULL DEFAULT false,
    "surum" INTEGER NOT NULL DEFAULT 1,
    "sira" INTEGER NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IzinMetni_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IzinKaydi" (
    "id" SERIAL NOT NULL,
    "metinId" INTEGER NOT NULL,
    "tur" "IzinTur" NOT NULL,
    "baslik" TEXT NOT NULL,
    "icerik" TEXT NOT NULL,
    "beyan" TEXT NOT NULL,
    "surum" INTEGER NOT NULL,
    "surecId" INTEGER,
    "cariId" INTEGER,
    "adSoyad" TEXT NOT NULL,
    "telefon" TEXT,
    "eposta" TEXT,
    "onay" BOOLEAN NOT NULL,
    "kanallar" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "yontem" "IzinYontem" NOT NULL,
    "imza" BYTEA,
    "belge" BYTEA,
    "belgeTur" TEXT,
    "alan" TEXT NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geriZamani" TIMESTAMP(3),
    "geriNedeni" TEXT,
    "geriAlan" TEXT,
    "iysZamani" TIMESTAMP(3),
    "iysGeriZamani" TIMESTAMP(3),

    CONSTRAINT "IzinKaydi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AkisAsama_ad_key" ON "AkisAsama"("ad");

-- CreateIndex
CREATE INDEX "AkisAdimi_asamaId_sira_idx" ON "AkisAdimi"("asamaId", "sira");

-- CreateIndex
CREATE INDEX "Surec_durum_saticiId_idx" ON "Surec"("durum", "saticiId");

-- CreateIndex
CREATE INDEX "Surec_cariId_idx" ON "Surec"("cariId");

-- CreateIndex
CREATE INDEX "SurecGecmisi_surecId_zaman_idx" ON "SurecGecmisi"("surecId", "zaman");

-- CreateIndex
CREATE UNIQUE INDEX "IzinMetni_ad_key" ON "IzinMetni"("ad");

-- CreateIndex
CREATE INDEX "IzinKaydi_cariId_metinId_idx" ON "IzinKaydi"("cariId", "metinId");

-- CreateIndex
CREATE INDEX "IzinKaydi_surecId_metinId_idx" ON "IzinKaydi"("surecId", "metinId");

-- CreateIndex
CREATE INDEX "IzinKaydi_tur_zaman_idx" ON "IzinKaydi"("tur", "zaman");

-- CreateIndex
CREATE INDEX "Satis_surecId_idx" ON "Satis"("surecId");

-- CreateIndex
CREATE INDEX "Teklif_surecId_idx" ON "Teklif"("surecId");

-- AddForeignKey
ALTER TABLE "Satis" ADD CONSTRAINT "Satis_surecId_fkey" FOREIGN KEY ("surecId") REFERENCES "Surec"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Teklif" ADD CONSTRAINT "Teklif_surecId_fkey" FOREIGN KEY ("surecId") REFERENCES "Surec"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AkisAdimi" ADD CONSTRAINT "AkisAdimi_asamaId_fkey" FOREIGN KEY ("asamaId") REFERENCES "AkisAsama"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AkisAdimi" ADD CONSTRAINT "AkisAdimi_izinMetniId_fkey" FOREIGN KEY ("izinMetniId") REFERENCES "IzinMetni"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Surec" ADD CONSTRAINT "Surec_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Surec" ADD CONSTRAINT "Surec_saticiId_fkey" FOREIGN KEY ("saticiId") REFERENCES "Kullanici"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Surec" ADD CONSTRAINT "Surec_asamaId_fkey" FOREIGN KEY ("asamaId") REFERENCES "AkisAsama"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurecAdimi" ADD CONSTRAINT "SurecAdimi_surecId_fkey" FOREIGN KEY ("surecId") REFERENCES "Surec"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurecAdimi" ADD CONSTRAINT "SurecAdimi_adimId_fkey" FOREIGN KEY ("adimId") REFERENCES "AkisAdimi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurecGecmisi" ADD CONSTRAINT "SurecGecmisi_surecId_fkey" FOREIGN KEY ("surecId") REFERENCES "Surec"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IzinKaydi" ADD CONSTRAINT "IzinKaydi_metinId_fkey" FOREIGN KEY ("metinId") REFERENCES "IzinMetni"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IzinKaydi" ADD CONSTRAINT "IzinKaydi_surecId_fkey" FOREIGN KEY ("surecId") REFERENCES "Surec"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IzinKaydi" ADD CONSTRAINT "IzinKaydi_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hazır izin metinleri. TASLAKTIR: hukukçu kontrolünden geçmedi (hukukOnayi = false), köşeli parantezli yerler işletmece doldurulur.
-- Ayarlar → İş akışı'ndan değiştirilir.
INSERT INTO "IzinMetni" ("ad", "tur", "metin", "beyan", "sira", "guncelleme") VALUES
('KVKK aydınlatma metni', 'AYDINLATMA', 'Kişisel verileriniz, veri sorumlusu olarak {FIRMA} tarafından aşağıda açıklanan kapsamda işlenir.
{FIRMA_BILGI}

Hangi veriler, hangi amaçla ve hangi hukuki sebeple işlenir?
- Ad, soyad, telefon, e-posta ve ilgilendiğiniz ürün: size teklif hazırlamak ve satış görüşmesini yürütmek için. Hukuki sebep: sözleşmenin kurulması (Kanun m.5/2-c).
- T.C. kimlik numarası, doğum tarihi, adres, satın alınan ürün ve ödeme bilgileri: satış, teslim, tahsilat ve iade işlemleri için. Hukuki sebep: sözleşmenin ifası (m.5/2-c).
- Fatura ve muhasebe bilgileri, araç satışında tescil için gereken bilgiler: vergi ve tescil mevzuatındaki yükümlülükler için. Hukuki sebep: hukuki yükümlülük (m.5/2-ç).
- Garanti ve servis kayıtları: satış sonrası hizmetler için. Hukuki sebep: hukuki yükümlülük ve sözleşmenin ifası (m.5/2-c, ç).
- İmzanız ve bu belgeler: doğabilecek uyuşmazlıklarda hakkın korunması için (m.5/2-e).

Kimlere aktarılır?
Yalnızca yukarıdaki amaçlarla sınırlı olarak Gelir İdaresi Başkanlığı ve e-fatura hizmet sağlayıcımız, araç tescilinde yetkili kurum ve noterler, garanti işlemlerinde üretici ve distribütör, ödeme işlemlerinde bankalar, mali müşavirimiz ve talep eden yetkili kamu kurumları.

Nasıl toplanır?
Görüşme sırasında sizden sözlü, yazılı ya da elektronik ortamda, satış programımıza kaydedilerek.

Haklarınız
Kanun''un 11''inci maddesi kapsamındaki haklarınız için [başvuru adresi / KEP / e-posta] üzerinden bize başvurabilirsiniz.', 'Aydınlatma metnini okudum ve anladım.', 10, now()),
('Ticari elektronik ileti izni', 'TICARI_ILETI', 'Kampanya, indirim, yeni ürün, etkinlik ve kutlama iletileri göndermek için izninizi istiyoruz.

- İleti gönderen: {FIRMA}
- İzin vermek isteğe bağlıdır; vermemeniz satın almanızı, fiyatı, garanti ve servis hizmetini etkilemez.
- Hangi kanaldan ileti almak istediğinizi aşağıda ayrı ayrı seçebilirsiniz.
- Onayınız İleti Yönetim Sistemi''ne (İYS) kaydedilir. İzninizi gerekçe göstermeden, dilediğiniz zaman, ücretsiz olarak iletideki ret seçeneğinden, İYS üzerinden ya da bize bildirerek geri alabilirsiniz.', 'Seçtiğim kanallardan ticari elektronik ileti gönderilmesini onaylıyorum.', 20, now()),
('Fotoğraf ve video paylaşımı açık rızası', 'ACIK_RIZA', 'Teslim sırasında ya da etkinliklerimizde çekilen, sizin de göründüğünüz fotoğraf ve videoları {FIRMA} internet sitesinde ve sosyal medya hesaplarında tanıtım amacıyla paylaşmak istiyoruz.

- İşlenecek veri: görüntünüz ve sesiniz.
- Sosyal medya hizmetlerinin sunucuları yurt dışında bulunabilir; paylaşılan görüntü herkese açık olur. [Yurt dışına aktarım şartları hukukçu tarafından değerlendirilmeli]
- Rıza vermek isteğe bağlıdır; vermemeniz satışı ve hizmeti etkilemez.
- Rızanızı dilediğiniz zaman geri alabilirsiniz; geri aldığınızda paylaşımlar kaldırılır.', 'Fotoğraf ve videolarımın yukarıda yazılı amaçla paylaşılmasına açık rıza veriyorum.', 30, now()),
('Test sürüşü beyanı', 'BEYAN', 'Test sürüşünü kendi isteğimle yapıyorum.

- Kullanacağım araç için geçerli sürücü belgem vardır ve yanımdadır.
- Alkol, uyuşturucu ya da sürüşü etkileyen ilaç almadım.
- Kask ve verilen koruyucu ekipmanı sürüş boyunca takacağım; personelin güvenlik uyarılarına ve gösterilen güzergâha uyacağım.
- Aracı başkasına kullandırmayacağım; trafik kurallarına uymamam nedeniyle doğan cezalar bana aittir.', 'Yukarıdaki beyanı okudum, doğru olduğunu ve kurallara uyacağımı beyan ederim.', 40, now());

-- Hazır aşamalar ve adımlar
INSERT INTO "AkisAsama" ("ad", "sira") VALUES ('Görüşme', 10), ('Teklif', 20), ('Satış', 30), ('Fatura ve tescil', 40), ('Teslim', 50), ('Satış sonrası', 60);
INSERT INTO "AkisAdimi" ("asamaId", "ad", "tur", "izinMetniId", "zorunlu", "sira")
SELECT a."id", v.ad, v.tur::"AkisAdimTur", (SELECT "id" FROM "IzinMetni" WHERE "ad" = v.metin), v.zorunlu, v.sira
FROM (VALUES
  ('Görüşme', 'KVKK aydınlatması yapıldı', 'IZIN', 'KVKK aydınlatma metni', true, 10),
  ('Görüşme', 'Ticari ileti izni soruldu', 'IZIN', 'Ticari elektronik ileti izni', false, 20),
  ('Teklif', 'Test sürüşü beyanı imzalandı', 'IZIN', 'Test sürüşü beyanı', false, 10),
  ('Teklif', 'Teklif verildi', 'TEKLIF', NULL, false, 20),
  ('Satış', 'Satış kaydedildi', 'SATIS', NULL, true, 10),
  ('Satış', 'Ödeme tamamlandı', 'ODEME', NULL, false, 20),
  ('Fatura ve tescil', 'Fatura kesildi', 'FATURA', NULL, true, 10),
  ('Fatura ve tescil', 'Tescil tamamlandı', 'TESCIL', NULL, false, 20),
  ('Teslim', 'Son kontrol listesi (PDI) tamamlandı', 'TESLIM', NULL, true, 10),
  ('Teslim', 'Kullanım anlatıldı, belgeler ve anahtarlar verildi', 'ELLE', NULL, true, 20),
  ('Teslim', 'Fotoğraf paylaşım rızası soruldu', 'IZIN', 'Fotoğraf ve video paylaşımı açık rızası', false, 30),
  ('Satış sonrası', 'Memnuniyet araması yapıldı', 'ELLE', NULL, false, 10)
) AS v(asama, ad, tur, metin, zorunlu, sira)
JOIN "AkisAsama" a ON a."ad" = v.asama;
