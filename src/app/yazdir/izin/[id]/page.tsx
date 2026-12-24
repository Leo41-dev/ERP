/* eslint-disable @next/next/no-img-element */
import { notFound } from "next/navigation";
import { kanalYazisi } from "@/components/IzinListesi";
import { YazdirButon } from "@/components/YazdirButon";
import { izinGorur } from "@/lib/akis";
import { RET_YAZISI } from "@/lib/akisHesap";
import { tarihSaat, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { IzinSayfasi, Kutucuk } from "../IzinBelgesi";

export const metadata = { title: "İzin belgesi" };

/** İmzalanan metnin kayıttaki kopyası. Birden çok kayıt: /yazdir/izin/12-13 */
export default async function IzinBelge({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("izin.al");
  const idler = (await params).id.split("-").map(Number).filter((x) => Number.isInteger(x) && x > 0).slice(0, 20);
  const l = await db.izinKaydi.findMany({ where: { id: { in: idler } }, orderBy: { id: "asc" } });
  if (!l.length) notFound();
  for (const i of l) if (!(await izinGorur(k, i))) notFound();
  return (
    <IzinSayfasi>
      <div className="mb-3 flex justify-end print:hidden"><YazdirButon /></div>
      {l.map((i) => (
        <article key={i.id} className="belge">
          <h1 className="mb-3 border-b border-zinc-800 pb-2 text-[16px] font-bold">{i.baslik}</h1>
          <p className="whitespace-pre-line">{i.icerik}</p>
          <div className="mt-4 space-y-1 font-medium">
            <Kutucuk secili={i.onay}>{i.beyan}{i.kanallar.length > 0 && ` (${kanalYazisi(i.kanallar)})`}</Kutucuk>
            <Kutucuk secili={!i.onay}>{RET_YAZISI[i.tur]}</Kutucuk>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-6">
            <dl className="grid grid-cols-[6rem_1fr] gap-x-2">
              <dt className="text-zinc-600">Ad soyad</dt><dd>{i.adSoyad}</dd>
              <dt className="text-zinc-600">Telefon</dt><dd>{telefonGoster(i.telefon)}</dd>
              <dt className="text-zinc-600">E-posta</dt><dd>{i.eposta ?? "-"}</dd>
              <dt className="text-zinc-600">Tarih</dt><dd>{tarihSaat(i.zaman)}</dd>
              <dt className="text-zinc-600">Yöntem</dt><dd>{i.yontem === "EKRAN" ? "Ekranda" : "Kâğıt üzerinde"}</dd>
              <dt className="text-zinc-600">Kaydı alan</dt><dd>{i.alan}</dd>
              <dt className="text-zinc-600">Kayıt</dt><dd>No {i.id} · metin sürümü {i.surum}</dd>
            </dl>
            <div>
              <p className="text-zinc-600">İmza</p>
              {i.imza ? <img src={`/izinler/${i.id}/dosya?tur=imza`} alt="Müşterinin imzası" className="h-24 border-b border-zinc-400 object-contain" /> : <p>{i.yontem === "KAGIT" ? "Islak imzalı kâğıtta" : "Ekranda imza alınmadı"}</p>}
            </div>
          </div>
          {i.geriZamani && <p className="mt-3 border border-zinc-800 p-2 font-medium">{tarihSaat(i.geriZamani)} tarihinde geçerliliği bitti: {i.geriNedeni} · {i.geriAlan}</p>}
          {i.belge && <img src={`/izinler/${i.id}/dosya?tur=belge`} alt="İmzalı kâğıt" className="mt-4 max-h-[230mm] w-full object-contain" />}
        </article>
      ))}
    </IzinSayfasi>
  );
}
