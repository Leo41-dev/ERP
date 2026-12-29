import Link from "next/link";
import { notFound } from "next/navigation";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar, tarihSaat, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { depoMiktarlari } from "@/lib/depo";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { sayimFarki } from "@/lib/stokHesap";
import { sayimIptal, sayimKapat, sayimSatirSil, sayimSatirYaz } from "../eylem";
import { SayimEtiketi } from "../SayimEtiketi";
import { SayimGirisFormu } from "../SayimFormlari";
import { SayimKapatButonu } from "./SayimKapatButonu";

export default async function SayimDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.sayim");
  const id = Number((await params).id);
  const s = Number.isInteger(id)
    ? await db.sayim.findUnique({ where: { id }, include: { depo: { select: { ad: true } }, satirlar: { orderBy: { guncelleme: "desc" }, include: { urun: true } } } })
    : null;
  if (!s) notFound();
  const acik = s.durum === "ACIK";
  const maliyet = maliyetGorur(k);
  const depoda = await depoMiktarlari(db, s.depoId, s.satirlar.filter((x) => x.sistem === null).map((x) => x.urunId));
  const satirlar = s.satirlar.map((x) => {
    const sistem = Number(x.sistem ?? (acik ? (depoda.get(x.urunId) ?? 0) : 0));
    const fark = sayimFarki(Number(x.sayilan), sistem);
    return { ...x, sistemM: sistem, fark, deger: fark * Number(x.urun.ortMaliyet ?? 0) };
  });
  const farkli = satirlar.filter((x) => x.fark !== 0);
  const toplamDeger = farkli.reduce((t, x) => t + x.deger, 0);

  return (
    <>
      <SayfaBaslik
        baslik={`Sayım ${s.sayimNo} · ${s.aciklama}`}
        aciklama={<><SayimEtiketi durum={s.durum} />{k.cokluDepo && ` · ${s.depo.ad}`} · {s.kaydeden}, {tarihSaat(s.baslangic)}{s.kapanis && <> · Kapanış: {[s.kapatan, tarihSaat(s.kapanis)].filter(Boolean).join(", ")}</>}</>}
        sag={
          <div className="flex flex-wrap items-center gap-3">
            {acik && <NedenPenceresi baslik="Sayımı iptal et" aciklama="Sayım kapatılmadan bırakılır: stok değişmez, sayılanlar kayıtta kalır ama bir daha devam edilemez." eylem={sayimIptal.bind(null, s.id)} bitti="Sayım iptal edildi, stok değişmedi." dugme="Sayımı iptal et" />}
            {satirlar.length > 0 && <a href={`/yazdir/sayim/${s.id}`} target="_blank" className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">Tutanağı yazdır</a>}
            <Link href="/stok/sayim" className="text-sm text-zinc-600 hover:underline">Tüm sayımlar</Link>
          </div>
        }
      />
      {s.durum === "IPTAL" && <p className="mb-4 rounded-md bg-zinc-100 px-3 py-2 text-sm text-zinc-700">Bu sayım iptal edildi, stok değişmedi. {s.iptalEden}, {tarihSaat(s.iptalZamani)} · Neden: {s.iptalNedeni}</p>}
      {acik && (
        <Kart baslik="Sayım girişi" className="mb-4">
          <SayimGirisFormu depoId={k.cokluDepo ? s.depoId : undefined} eylem={sayimSatirYaz.bind(null, s.id)} />
        </Kart>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-zinc-600">
          {satirlar.length} ürün sayıldı · {farkli.length} üründe fark var
          {maliyet && farkli.length > 0 && <> · fark değeri <b className={toplamDeger < 0 ? "text-red-700" : ""}>{tl(toplamDeger)}</b></>}
        </span>
        {acik && satirlar.length > 0 && <SayimKapatButonu eylem={sayimKapat.bind(null, s.id)} farkli={farkli.length} />}
      </div>
      <Tablo sagaYasli={["Sayıldığında sistemde", "Sayılan", "Fark", "Fark değeri"]} basliklar={["Kod", "Ürün", "Raf", "Sayıldığında sistemde", "Sayılan", "Fark", ...(maliyet ? ["Fark değeri"] : []), ...(acik ? [""] : [])]} bos={!satirlar.length}>
        {satirlar.map((x) => (
          <tr key={x.id} className={x.fark !== 0 ? "bg-amber-50/40" : ""}>
            <Hucre><Link href={`/stok/${x.urunId}`} className="font-mono hover:underline">{x.urun.kod}</Link></Hucre>
            <Hucre className="max-w-72 truncate">{x.urun.ad}</Hucre>
            <Hucre>{x.urun.raf ?? "-"}</Hucre>
            <Hucre className="text-right tabular-nums">{miktar(x.sistemM)}</Hucre>
            <Hucre className="text-right font-medium tabular-nums">{miktar(x.sayilan)} {x.urun.birim}</Hucre>
            <Hucre className={`text-right tabular-nums ${x.fark < 0 ? "text-red-700" : x.fark > 0 ? "text-green-700" : "text-zinc-400"}`}>{x.fark > 0 ? "+" : ""}{miktar(x.fark)}</Hucre>
            {maliyet && <Hucre className="text-right tabular-nums">{x.fark ? tl(x.deger) : "-"}</Hucre>}
            {acik && (
              <Hucre>
                <form action={sayimSatirSil.bind(null, s.id, x.id)}><button className="text-xs text-zinc-500 hover:text-red-700">Sil</button></form>
              </Hucre>
            )}
          </tr>
        ))}
      </Tablo>
    </>
  );
}
