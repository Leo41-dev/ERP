import { NedenPenceresi } from "@/components/NedenPenceresi";
import { Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { paraYaz, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { hesapDokumu } from "@/lib/finans";
import { kasaBakiyesi } from "@/lib/kasaSayim";
import { yetkiIste } from "@/lib/oturum";
import { sayimIptal } from "./eylem";
import { KasaSecimi, SayimFormu } from "./SayimFormu";

export const metadata = { title: "Kasa sayımı" };

export default async function KasaSayimi({ searchParams }: { searchParams: Promise<{ hesap?: string }> }) {
  await yetkiIste("finans.islem");
  const istenen = Number((await searchParams).hesap);
  const kasalar = await db.finansHesabi.findMany({ where: { tur: "KASA", aktif: true }, orderBy: { id: "asc" } });
  const h = kasalar.find((x) => x.id === istenen) ?? kasalar[0];
  if (!h) return <><SayfaBaslik baslik="Kasa sayımı" /><Kart><p className="text-sm">Önce Kasa sayfasından bir kasa açın.</p></Kart></>;
  const bas = new Date(`${bugunTr()}T00:00:00+03:00`);
  const [gun, beklenen, sayimlar] = await Promise.all([
    hesapDokumu(h.id, bas, new Date(bas.getTime() + 86_400_000)),
    kasaBakiyesi(db, h),
    db.kasaSayimi.findMany({ where: { hesapId: h.id }, orderBy: { id: "desc" }, take: 15, include: { hareket: { select: { iptalZamani: true } } } }),
  ]);
  const y = (n: number) => paraYaz(n, h.paraBirimi);
  return (
    <>
      <SayfaBaslik baslik="Kasa sayımı" aciklama="Gün sonunda kasadaki parayı sayıp programdakiyle karşılaştırın." sag={kasalar.length > 1 && <KasaSecimi kasalar={kasalar.map((x) => ({ id: x.id, ad: x.ad }))} secili={h.id} />} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["Gün başında", gun!.devreden], ["Bugün giren", gun!.giris], ["Bugün çıkan", gun!.cikis], ["Olması gereken", beklenen]] as const).map(([ad, n]) => (
          <Kart key={ad}><p className="text-xs text-zinc-500">{ad}</p><p className="mt-1 text-lg font-semibold tabular-nums">{y(n)}</p></Kart>
        ))}
      </div>
      <SayimFormu key={`${h.id}-${sayimlar[0]?.id}`} hesapId={h.id} birim={h.paraBirimi} beklenen={beklenen} />
      {sayimlar.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 font-semibold">Son sayımlar</h2>
          <Tablo basliklar={["Zaman", "Olması gereken", "Sayılan", "Fark", "Not", "Sayan", ""]} sagaYasli={["Olması gereken", "Sayılan", "Fark"]}>
            {sayimlar.map((s) => {
              const fark = Number(s.sayilan) - Number(s.beklenen);
              return (
                <tr key={s.id} className={s.iptalZamani ? "text-zinc-400 line-through" : ""}>
                  <Hucre>{tarihSaat(s.zaman)}</Hucre>
                  <Hucre className="text-right tabular-nums">{y(Number(s.beklenen))}</Hucre>
                  <Hucre className="text-right tabular-nums">{y(Number(s.sayilan))}</Hucre>
                  <Hucre className={`text-right tabular-nums ${fark < 0 && !s.iptalZamani ? "text-red-700" : ""}`}>{Math.abs(fark) < 0.005 ? "Yok" : y(fark)}</Hucre>
                  <Hucre className="max-w-72 truncate" baslik={s.aciklama ?? undefined}>{[s.hareket && !s.hareket.iptalZamani ? "Fark kasaya işlendi" : "", s.aciklama].filter(Boolean).join(" · ")}</Hucre>
                  <Hucre>{s.kaydeden}</Hucre>
                  <Hucre>{!s.iptalZamani && <NedenPenceresi baslik="Sayımı iptal et" aciklama="Sayım silinmez, iptal işaretlenir. Kasaya işlenen fark varsa o da geri alınır." eylem={sayimIptal.bind(null, s.id)} bitti="Sayım iptal edildi." />}</Hucre>
                </tr>
              );
            })}
          </Tablo>
        </section>
      )}
    </>
  );
}
