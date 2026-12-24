-- İş akışı sadeleşir: altı aşama dörde iner (Görüşme, Teklif, Satış, Teslim), adım adları kısalır.
-- Yalnız programla gelen aşama ve adımlar hiç değiştirilmemişse uygulanır; işletmenin kendi düzenine dokunulmaz.
-- Açık süreçler yeni aşamasına taşınır, elle işaretlenen adımlar adımın kendisiyle birlikte korunur.
DO $$
DECLARE
  satis INT;
  teslim INT;
BEGIN
  IF (SELECT string_agg("ad" || ':' || "sira" || ':' || "aktif"::int, '|' ORDER BY "sira", "id") FROM "AkisAsama")
       IS DISTINCT FROM 'Görüşme:10:1|Teklif:20:1|Satış:30:1|Fatura ve tescil:40:1|Teslim:50:1|Satış sonrası:60:1'
     OR (SELECT string_agg(a."ad" || ':' || d."ad" || ':' || d."tur" || ':' || d."zorunlu"::int || ':' || d."sira" || ':' || d."aktif"::int, '|' ORDER BY a."sira", d."sira", d."id")
         FROM "AkisAdimi" d JOIN "AkisAsama" a ON a."id" = d."asamaId")
       IS DISTINCT FROM 'Görüşme:KVKK aydınlatması yapıldı:IZIN:1:10:1|Görüşme:Ticari ileti izni soruldu:IZIN:0:20:1|Teklif:Test sürüşü beyanı imzalandı:IZIN:0:10:1|Teklif:Teklif verildi:TEKLIF:0:20:1|Satış:Satış kaydedildi:SATIS:1:10:1|Satış:Ödeme tamamlandı:ODEME:0:20:1|Fatura ve tescil:Fatura kesildi:FATURA:1:10:1|Fatura ve tescil:Tescil tamamlandı:TESCIL:0:20:1|Teslim:Son kontrol listesi (PDI) tamamlandı:TESLIM:1:10:1|Teslim:Kullanım anlatıldı, belgeler ve anahtarlar verildi:ELLE:1:20:1|Teslim:Fotoğraf paylaşım rızası soruldu:IZIN:0:30:1|Satış sonrası:Memnuniyet araması yapıldı:ELLE:0:10:1'
  THEN
    RETURN;
  END IF;

  SELECT "id" INTO satis FROM "AkisAsama" WHERE "ad" = 'Satış';
  SELECT "id" INTO teslim FROM "AkisAsama" WHERE "ad" = 'Teslim';

  UPDATE "Surec" SET "asamaId" = satis WHERE "asamaId" = (SELECT "id" FROM "AkisAsama" WHERE "ad" = 'Fatura ve tescil');
  UPDATE "Surec" SET "asamaId" = teslim WHERE "asamaId" = (SELECT "id" FROM "AkisAsama" WHERE "ad" = 'Satış sonrası');
  UPDATE "AkisAdimi" SET "asamaId" = satis, "sira" = "sira" + 20 WHERE "asamaId" = (SELECT "id" FROM "AkisAsama" WHERE "ad" = 'Fatura ve tescil');
  UPDATE "AkisAdimi" SET "asamaId" = teslim, "sira" = 40 WHERE "asamaId" = (SELECT "id" FROM "AkisAsama" WHERE "ad" = 'Satış sonrası');
  DELETE FROM "AkisAsama" WHERE "ad" IN ('Fatura ve tescil', 'Satış sonrası');

  UPDATE "AkisAdimi" d SET "ad" = v.yeni
  FROM (VALUES
    ('KVKK aydınlatması yapıldı', 'KVKK aydınlatması'),
    ('Ticari ileti izni soruldu', 'Ticari ileti izni'),
    ('Test sürüşü beyanı imzalandı', 'Test sürüşü beyanı'),
    ('Teklif verildi', 'Teklif'),
    ('Satış kaydedildi', 'Satış kaydı'),
    ('Ödeme tamamlandı', 'Ödeme'),
    ('Fatura kesildi', 'Fatura'),
    ('Tescil tamamlandı', 'Tescil'),
    ('Son kontrol listesi (PDI) tamamlandı', 'Teslim öncesi kontrol listesi'),
    ('Kullanım anlatıldı, belgeler ve anahtarlar verildi', 'Kullanım anlatımı, belge ve anahtar teslimi'),
    ('Fotoğraf paylaşım rızası soruldu', 'Fotoğraf paylaşım rızası'),
    ('Memnuniyet araması yapıldı', 'Memnuniyet araması')
  ) AS v(eski, yeni)
  WHERE d."ad" = v.eski;
END $$;
