import { notFound } from "next/navigation";
import { Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { dovizAcik } from "@/lib/doviz";
import { DOVIZLER, KUR_GUN_SINIRI, kurYaz } from "@/lib/doviz/hesap";
import { yetkiIste } from "@/lib/oturum";
import { KurFormu, TcmbDugmesi } from "./Formlar";

export const metadata = { title: "Döviz kurları" };

export default async function DovizKurlari() {
  await yetkiIste("doviz.islem");
  if (!(await dovizAcik())) notFound();
  const l = await db.dovizKuru.findMany({ orderBy: { tarih: "desc" }, take: 120 });
  const gunler = [...new Map(l.map((x) => [x.tarih.getTime(), x.tarih])).values()].slice(0, 60);
  return (
    <>
      <SayfaBaslik baslik="Döviz kurları" aciklama={`Dövizli carilerin işlemleri bu kurlarla yazılır. O gün için kur yoksa en çok ${KUR_GUN_SINIRI} gün önceki son kur kullanılır.`} />
      <div className="grid items-start gap-4 lg:grid-cols-[24rem_1fr]">
        <Kart baslik="Kur gir">
          <KurFormu bugun={bugunTr()} />
          <div className="mt-4 border-t border-zinc-100 pt-4">
            <TcmbDugmesi />
            <p className="mt-2 text-xs text-zinc-500">Merkez Bankası&apos;nın son yayımladığı döviz alış kurlarını o günün tarihiyle yazar. Anlaşmanız başka bir kursa (döviz satış, efektif, banka kuru) elle girin.</p>
          </div>
          <p className="mt-3 text-xs text-zinc-500">Kuru değiştirmek kayıtlı işlemleri değiştirmez; her işlem kendi kurunu saklar.</p>
        </Kart>
        <Tablo basliklar={["Tarih", ...DOVIZLER.map((b) => `1 ${b} (₺)`), "Kaynak"]} bos={!gunler.length}>
          {gunler.map((g) => {
            const s = l.filter((x) => x.tarih.getTime() === g.getTime());
            return (
              <tr key={g.getTime()}>
                <Hucre>{tarih(g)}</Hucre>
                {DOVIZLER.map((b) => { const x = s.find((y) => y.paraBirimi === b); return <Hucre key={b} className="tabular-nums">{x ? kurYaz(Number(x.kur)) : "-"}</Hucre>; })}
                <Hucre className="text-xs text-zinc-500">{[...new Set(s.map((x) => (x.kaynak === "TCMB" ? "Merkez Bankası" : ["Elle", x.kaydeden].filter(Boolean).join(", "))))].join(" · ")}</Hucre>
              </tr>
            );
          })}
        </Tablo>
      </div>
    </>
  );
}
