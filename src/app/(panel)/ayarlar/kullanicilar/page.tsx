import { existsSync } from "node:fs";
import Link from "next/link";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { ROL_AD, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { denemeMi } from "@/lib/deneme";
import { ozelAnahtarDosyasi } from "@/lib/lisans/imza";
import { yetkiIste } from "@/lib/oturum";
import { KOD_AYARI } from "@/lib/kurtarma";
import { YETKILER, gecerliYetkiler } from "@/lib/yetki";
import { KurtarmaKodu } from "./KurtarmaKodu";

/** Lisans imza anahtarı bu bilgisayarda mı: kodunu unutan müşterilere yanıt buradan verilir */
const saticiMi = () => existsSync(ozelAnahtarDosyasi());

export default async function Kullanicilar() {
  const k = await yetkiIste("kullanici.yonet");
  const kod = k.rol === "YONETICI" && !denemeMi() ? await db.ayar.findUnique({ where: { anahtar: KOD_AYARI } }) : null;
  const liste = await db.kullanici.findMany({ orderBy: [{ aktif: "desc" }, { adSoyad: "asc" }] });
  return (
    <>
      <SayfaBaslik baslik="Kullanıcılar" aciklama="Kimin neyi göreceği ve yapabileceği burada belirlenir. Ada tıklayıp yetkileri değiştirin; değişiklik hemen geçerli olur." sag={<BaglantiButon href="/ayarlar/kullanicilar/yeni">Yeni kullanıcı</BaglantiButon>} />
      <Tablo basliklar={["Ad soyad", "Kullanıcı adı", "Rol", "Yetkiler", "Durum", "Son giriş"]} bos={!liste.length}>
        {liste.map((x) => (
          <tr key={x.id}>
            <Hucre><Link href={`/ayarlar/kullanicilar/${x.id}`} className="font-medium hover:underline">{x.adSoyad}</Link></Hucre>
            <Hucre className="font-mono text-xs">{x.kullaniciAdi}</Hucre>
            <Hucre>{ROL_AD[x.rol]}</Hucre>
            <Hucre>
              <span className="flex flex-wrap gap-1.5">
                {x.rol === "YONETICI" ? <Etiket renk="mavi">Tümü</Etiket> : <Etiket>{x.ozelYetki ? "Kişiye özel" : "Rol varsayılanı"}</Etiket>}
                {x.rol !== "YONETICI" && (() => {
                  const y = gecerliYetkiler(x);
                  const n = y.filter((a) => YETKILER[a].finansal).length;
                  return <>{n ? <Etiket renk="sari">{`${n} finansal`}</Etiket> : <Etiket renk="yesil">Finansal yok</Etiket>}{y.includes("kullanici.yonet") && <Etiket renk="mavi">Yetki düzenler</Etiket>}</>;
                })()}
              </span>
            </Hucre>
            <Hucre>{!x.aktif ? <Etiket>Pasif</Etiket> : x.kilitBitis && x.kilitBitis > new Date() ? <Etiket renk="kirmizi">Hatalı şifre, kısa süre kilitli</Etiket> : <Etiket renk="yesil">Aktif</Etiket>}</Hucre>
            <Hucre>{x.sonGiris ? tarihSaat(x.sonGiris) : "-"}</Hucre>
          </tr>
        ))}
      </Tablo>
      {k.rol === "YONETICI" && !denemeMi() && process.env.ERP_MASAUSTU === "1" && (
        <Kart baslik="Kurtarma kodu" className="mt-4 max-w-2xl" sag={<Etiket renk={kod ? "yesil" : "gri"}>{kod ? `${tarihSaat(kod.guncelleme)} tarihinden beri var` : "Yok"}</Etiket>}>
          <KurtarmaKodu var={!!kod} satici={saticiMi()} />
        </Kart>
      )}
    </>
  );
}
