import Link from "next/link";
import { BaglantiButon, Etiket, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { ROL_AD, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { YETKILER, gecerliYetkiler } from "@/lib/yetki";

export default async function Kullanicilar() {
  await yetkiIste("kullanici.yonet");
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
    </>
  );
}
