import Link from "next/link";
import { notFound } from "next/navigation";
import { BaglantiButon, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { birlesimOnizle } from "@/lib/kartBirlestir";
import { yetkiIste } from "@/lib/oturum";
import { kodAnahtari } from "@/lib/urunDetay";
import { IkinciKart, OnayFormu } from "./BirlestirFormu";

export const metadata = { title: "Kartları birleştir" };

/** Aynı parçaya açılmış iki kart: ikinci kart seçilir, hangisinin kalacağına bakılır, sonucu görüp onaylanır */
export default async function KartBirlestir({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ diger?: string; kalan?: string }> }) {
  const k = await yetkiIste("stok.birlestir");
  const id = Number((await params).id), p = await searchParams, diger = Number(p.diger) || 0;
  const u = Number.isInteger(id) ? await db.urun.findUnique({ where: { id }, select: { id: true, kod: true, ad: true, tur: true, ureticiKodu: true, aktif: true, birlestigiUrun: { select: { kod: true } } } }) : null;
  if (!u || u.tur === "ARAC") notFound();
  const yol = `/stok/${id}/birlestir`;
  if (u.birlestigiUrun) return <><SayfaBaslik baslik="Kartları birleştir" /><Kart><p className="mb-3 text-sm">{u.kod} zaten {u.birlestigiUrun.kod} ile birleştirilmiş.</p><BaglantiButon tur="ikincil" href={`/stok/${id}`}>Karta dön</BaglantiButon></Kart></>;
  const ikinci = diger ? await db.urun.findUnique({ where: { id: diger }, select: { id: true } }) : null;
  if (!ikinci) {
    const kod = kodAnahtari(u.ureticiKodu);
    const adaylar = await db.urun.findMany({ where: { NOT: { id }, tur: { notIn: ["ARAC", "HIZMET"] }, birlestigiUrunId: null, OR: [{ ad: u.ad }, ...(kod.length >= 3 ? [{ kodArama: { contains: kod } }] : [])] }, orderBy: { id: "asc" }, take: 8, select: { id: true, kod: true, ad: true, birim: true, miktar: true } });
    return (
      <>
        <SayfaBaslik baslik="Kartları birleştir" aciklama={<><span className="font-mono">{u.kod}</span> · {u.ad}</>} />
        <Kart className="max-w-3xl">
          <p className="mb-3 text-sm">Bu parçaya yanlışlıkla açılmış ikinci kartı seçin. Hangi kartın kalacağını ve sonucu görmeden hiçbir şey değişmez.</p>
          <IkinciKart yol={yol} id={id} />
          {adaylar.length > 0 && (
            <div className="mt-4">
              <p className="mb-1.5 text-xs text-zinc-500">Adı ya da parça kodu aynı olan kartlar</p>
              <ul className="divide-y divide-zinc-100 text-sm">{adaylar.map((x) => <li key={x.id}><Link href={`${yol}?diger=${x.id}`} className="flex justify-between gap-3 py-2 hover:underline"><span className="min-w-0 truncate"><span className="font-mono text-xs text-zinc-500">{x.kod}</span> {x.ad}</span><span className="whitespace-nowrap tabular-nums text-zinc-500">{miktar(x.miktar)} {x.birim}</span></Link></li>)}</ul>
            </div>
          )}
        </Kart>
      </>
    );
  }

  const kalanId = Number(p.kalan) === diger ? diger : id, kapananId = kalanId === id ? diger : id;
  const o = await birlesimOnizle(db, kapananId, kalanId), { kapanan: a, kalan: b, sonuc: s, isler } = o;
  const depolar = k.cokluDepo ? [...new Map([...b.depolar, ...a.depolar].map((d) => [d.id, d.ad]))] : [];
  const olur = !o.engeller.length;
  const m = (l: { id: number; miktar: number }[], d: number) => miktar(l.find((x) => x.id === d)?.miktar ?? 0);
  const deger = (x: { miktar: number; ortMaliyet: number | null }) => (x.ortMaliyet === null ? "-" : tl(x.miktar * x.ortMaliyet));
  const satirlar: { ad: string; l: [string, string, string]; kalin?: boolean }[] = [
    { ad: "Stoktaki miktar", l: [`${miktar(a.miktar)} ${a.birim}`, `${miktar(b.miktar)} ${b.birim}`, `${miktar(s.miktar)} ${b.birim}`], kalin: true },
    ...depolar.map(([d, ad]) => ({ ad, l: [m(a.depolar, d), m(b.depolar, d), m(s.depolar, d)] as [string, string, string] })),
    { ad: "Ortalama maliyet (KDV hariç)", l: [tl(a.ortMaliyet), tl(b.ortMaliyet), tl(s.ortMaliyet)] },
    { ad: "Stok değeri", l: [deger(a), deger(b), deger(s)] },
    { ad: "Satış fiyatı", l: [tl(a.satisFiyati), tl(b.satisFiyati), tl(b.satisFiyati ?? a.satisFiyati)] },
    { ad: "KDV", l: [yuzde(a.kdvOrani), yuzde(b.kdvOrani), yuzde(b.kdvOrani)] },
    { ad: "Barkod", l: [a.barkod ?? "-", b.barkod ?? "-", [b.barkod ?? a.barkod, b.barkod && a.barkod !== b.barkod ? a.barkod : null].filter(Boolean).join(" ve ") || "-"] },
  ];
  const tasinan = isler && [
    isler.talepler.length && `${isler.talepler.length} müşteri siparişi satırı`, isler.siparis.length && `${isler.siparis.length} açık satın alma siparişi satırı`, isler.teklif.length && `${isler.teklif.length} açık teklif satırı`,
    isler.paket.length && `${isler.paket.length} hazır servis işi satırı`, isler.istenmeyen.length && `serviste ertelenen ${isler.istenmeyen.length} iş`, isler.tedarikci && `${isler.tedarikci} tedarikçi`, isler.esleme && `${isler.esleme} fatura eşleşmesi`,
  ].filter(Boolean).join(", ");
  return (
    <>
      <SayfaBaslik baslik="Kartları birleştir" aciklama="Aşağıdaki sonuç henüz kaydedilmedi." sag={<BaglantiButon tur="ikincil" href={yol}>Başka kart seç</BaglantiButon>} />
      <div className="esit mb-4 grid gap-4 md:grid-cols-2">
        <Kart baslik="Kapanacak kart"><p className="font-medium"><Link href={`/stok/${a.id}`} className="hover:underline"><span className="font-mono text-zinc-500">{a.kod}</span> {a.ad}</Link></p><p className="mt-1 text-sm text-zinc-500">Pasif olur, geçmişi üzerinde durur. Kodu ya da barkodu aranınca kalan kart çıkar.</p></Kart>
        <Kart baslik="Kalacak kart" sag={<Link href={`${yol}?diger=${diger}&kalan=${kapananId}`} className="text-xs text-marka underline">Bunun yerine {a.kod} kalsın</Link>}><p className="font-medium"><Link href={`/stok/${b.id}`} className="hover:underline"><span className="font-mono text-zinc-500">{b.kod}</span> {b.ad}</Link></p><p className="mt-1 text-sm text-zinc-500">Adı, fiyatı ve vergisi değişmez.{o.doldurulan.length > 0 && ` Boş olan ${o.doldurulan.join(", ")} kapanan karttan gelir.`}</p></Kart>
      </div>
      {!olur && (
        <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <p className="font-semibold">Bu iki kart şu an birleştirilemez.</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">{o.engeller.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
      {olur && (a.kdvOrani !== b.kdvOrani || a.otvOrani !== b.otvOrani) && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">İki kartın vergi oranı farklı. Bundan sonra kalan kartın oranı geçerli olur; aynı parça olduğundan emin olun.</p>}
      <Tablo basliklar={["", `Kapanacak ${a.kod}`, `Kalacak ${b.kod}`, ...(olur ? ["Birleşince"] : [])]} sagaYasli={[`Kapanacak ${a.kod}`, `Kalacak ${b.kod}`, "Birleşince"]}>
        {satirlar.map((x) => (
          <tr key={x.ad}>
            <Hucre className="text-zinc-500">{x.ad}</Hucre>
            {x.l.slice(0, olur ? 3 : 2).map((y, i) => <Hucre key={i} className={`text-right tabular-nums ${i === 2 || x.kalin ? "font-semibold" : ""}`}>{y}</Hucre>)}
          </tr>
        ))}
      </Tablo>
      {olur && <p className="my-4 text-sm">{tasinan ? `Kalan karta geçecekler: ${tasinan}.` : "Kapanan kartta taşınacak açık sipariş ya da teklif yok."} Eski satış, servis ve faturalar kapanan kartta kalır, hiçbir kayıt silinmez.</p>}
      {olur && <OnayFormu id={id} kapananId={kapananId} kalanId={kalanId} iz={o.iz} kapanan={a.kod} kalan={b.kod} />}
    </>
  );
}
