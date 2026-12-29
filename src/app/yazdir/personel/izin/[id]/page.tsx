import { notFound } from "next/navigation";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { izinDurumlari } from "@/lib/personel";
import { IZIN_AD } from "@/lib/personelHesap";
import { BelgeKagidi, BelgeUstu, Imzalar, kenar } from "../../../BelgeUstu";

export const metadata = { title: "Personel izin formu" };

const gun = (n: number) => `${n.toLocaleString("tr-TR")} gün`;

/** İzin türünü taşıdığı için izin girebilen ya da kişisel bilgileri görebilen basar */
export default async function IzinFormuBelgesi({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("personel.izin", "personel.ozel");
  const id = Number((await params).id);
  const x = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.personelIzin.findUnique({ where: { id }, include: { personel: true } }) : null;
  if (!x) notFound();
  const [ayar, durum] = await Promise.all([belgeAyarlari(), x.tur === "YILLIK" ? izinDurumlari([x.personel]) : null]);
  const i = durum?.get(x.personelId);
  const donus = new Date(x.bitis.getTime() + 86_400_000);
  const satir = (ad: string, d: React.ReactNode) => <tr><td className={`${kenar} w-[34%] bg-zinc-50 font-semibold`}>{ad}</td><td className={kenar}>{d}</td></tr>;
  return (
    <BelgeKagidi boy="A5">
      <BelgeUstu baslik={`${ayar["belge.personelIzinBaslik"]}${x.iptalZamani ? " (İPTAL)" : ""}`} sag={<><p><b>Form No:</b> İ-{x.id}</p><p><b>Düzenlendi:</b> {tarih(x.olusturma)}</p></>} />
      <table className="w-full border-collapse">
        <tbody>
          {satir("PERSONEL", <><b>{x.personel.adSoyad}</b>{x.personel.gorev && ` · ${x.personel.gorev}`}</>)}
          {satir("İŞE GİRİŞ", tarih(x.personel.iseGiris))}
          {satir("İZİN TÜRÜ", IZIN_AD[x.tur])}
          {satir("İLK İZİNLİ GÜN", tarih(x.baslangic))}
          {satir("SON İZİNLİ GÜN", tarih(x.bitis))}
          {satir("İZİN SÜRESİ", <b>{gun(Number(x.gun))}</b>)}
          {Number(x.gun) >= 1 && satir("İZİN BİTİMİNDEN SONRAKİ GÜN", tarih(donus))}
          {i && satir("BUGÜN İTİBARIYLA KALAN YILLIK İZİN", `${gun(i.kalan)}${x.iptalZamani ? "" : " (bu izin düşülmüş)"}`)}
          {satir("AÇIKLAMA", x.aciklama ?? "-")}
        </tbody>
      </table>
      <Imzalar alanlar={[{ baslik: "PERSONEL", ad: x.personel.adSoyad }, { baslik: "ONAYLAYAN" }]} />
    </BelgeKagidi>
  );
}
