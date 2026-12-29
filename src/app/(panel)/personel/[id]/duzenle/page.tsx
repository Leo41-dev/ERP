import { notFound } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { personelKaydet } from "../../eylem";
import { PersonelFormu } from "../../Formlar";
import { formSecenekleri, numara } from "../../secenek";

export const metadata = { title: "Personel düzenle" };

const gun = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";

export default async function PersonelDuzenle({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("personel.duzenle");
  const x = await db.personel.findUnique({ where: { id: numara((await params).id) } });
  if (!x) notFound();
  const ozel = yetkiVar(k, "personel.ozel");
  return (
    <>
      <SayfaBaslik baslik={`${x.adSoyad}, düzenle`} />
      <PersonelFormu
        eylem={personelKaydet.bind(null, x.id)}
        ozel={ozel}
        maasSor={false}
        p={{
          adSoyad: x.adSoyad, gorev: x.gorev, bolum: x.bolum, iseGiris: gun(x.iseGiris), istenCikis: gun(x.istenCikis), kullaniciId: x.kullaniciId, izinDevir: x.izinDevir === null ? "" : String(x.izinDevir).replace(".", ","), izinDevirTarihi: gun(x.izinDevirTarihi), yillikIzin: x.yillikIzin,
          ozel: ozel ? { tckn: x.tckn, dogumTarihi: gun(x.dogumTarihi), telefon: x.telefon, eposta: x.eposta, adres: x.adres, iban: x.iban, acilKisi: x.acilKisi, acilTelefon: x.acilTelefon, cikisNedeni: x.cikisNedeni, not: x.not } : null,
        }}
        {...await formSecenekleri(x.id)}
      />
    </>
  );
}
