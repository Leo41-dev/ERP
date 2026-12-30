import Link from "next/link";
import type { AracDurum, Prisma } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { ARAC_DURUM_AD, KONDISYON_AD, tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { tescilBekleyen } from "@/lib/isler";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { yetkiVar } from "@/lib/yetki";

const DURUM_RENK = { STOKTA: "yesil", REZERVE: "sari", SATILDI: "gri", IADE: "kirmizi" } as const;

export default async function Araclar({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("arac.gor");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const durum = (p.durum ?? "STOKTA") as AracDurum | "TUMU" | "TESCIL";
  const where: Prisma.AracWhereInput = {
    gelisTarihi: tarihKosulu(p, true),
    ...(durum === "TESCIL" ? tescilBekleyen() : durum !== "TUMU" ? { durum: durum in ARAC_DURUM_AD ? durum : "STOKTA" } : {}),
    ...(p.konum ? { konumId: Number(p.konum) || -1 } : {}),
    ...(q
      ? { OR: buyukHarfler(q).flatMap((b) => [{ sase: { contains: b } }, { plaka: { contains: b.replace(/\s/g, "") } }, { model: { OR: [{ model: { contains: b } }, { altModel: { contains: b } }, { marka: { ad: { contains: b } } }] } }]) }
      : {}),
  };
  const maliyet = maliyetGorur(k);
  const [adet, toplamMaliyet] = await Promise.all([db.arac.count({ where }), maliyet ? db.aracMaliyet.aggregate({ where: { arac: where }, _sum: { tutar: true } }) : null]);
  const d = dilimle(adet, p.sayfa);
  const [araclar, konumlar] = await Promise.all([
    db.arac.findMany({
      where,
      orderBy: [{ gelisTarihi: "asc" }, { id: "asc" }],
      skip: d.skip,
      take: d.take,
      include: { model: { include: { marka: true } }, konum: true, maliyetler: maliyet },
    }),
    db.konum.findMany({ orderBy: { ad: "asc" } }),
  ]);
  const bugun = Date.now();
  return (
    <>
      <SayfaBaslik baslik="Araçlar" sag={
          yetkiVar(k, "arac.yonet") && (
            <div className="flex gap-2">
              <BaglantiButon href="/araclar/yukle" className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Excel&apos;den yükle</BaglantiButon>
              <BaglantiButon href="/araclar/fatura" className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Fatura ile giriş</BaglantiButon>
              <BaglantiButon href="/araclar/yeni">Araç girişi</BaglantiButon>
            </div>
          )
        }
      />
      <SuzgecFormu yol="/araclar" p={p} suz={["q", "durum", "konum"]} tarih="Geliş tarihi">
        <Girdi name="q" defaultValue={p.q} placeholder="Şase, plaka, marka veya model" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={durum} className="!w-40" aria-label="Durum">
          <option value="TUMU">Tüm durumlar</option>
          {Object.entries(ARAC_DURUM_AD).map(([kod, ad]) => <option key={kod} value={kod}>{ad}</option>)}
          <option value="TESCIL">Tescil işlenecek</option>
        </Secim>
        <Secim name="konum" defaultValue={p.konum ?? ""} className="!w-40" aria-label="Konum">
          <option value="">Tüm konumlar</option>
          {konumlar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
        </Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="araç" toplamlar={[toplamMaliyet?._sum.tutar && `Toplam maliyet ${tl(toplamMaliyet._sum.tutar)}`]}>
        <form id="etiket" action="/yazdir/etiket" target="_blank"><button className="hover:text-zinc-900 hover:underline">Seçilenlerin QR etiketini yazdır</button></form>
      </ListeOzeti>
      <Tablo
        basliklar={["", "Şase", "Marka / model", "Yıl", "Renk", "Kondisyon", "Konum", "Durum", "Geliş", "Bekleme", ...(maliyet ? ["Maliyet"] : [])]}
        bos={!araclar.length}
      >
        {araclar.map((a) => (
          <tr key={a.id} className="hover:bg-zinc-50">
            <Hucre><input type="checkbox" name="id" value={a.id} form="etiket" aria-label={`${a.sase} etiketi`} /></Hucre>
            <Hucre><Link href={`/araclar/${a.id}`} className="font-mono font-medium hover:underline">{a.sase}</Link></Hucre>
            <Hucre>{a.model ? `${a.model.marka.ad} ${a.model.altModel || a.model.model}` : "-"}</Hucre>
            <Hucre>{a.yil ?? "-"}</Hucre>
            <Hucre>{a.renk ?? "-"}</Hucre>
            <Hucre>{KONDISYON_AD[a.kondisyon]}</Hucre>
            <Hucre>{a.konum?.ad ?? "-"}</Hucre>
            <Hucre><Etiket renk={DURUM_RENK[a.durum]}>{ARAC_DURUM_AD[a.durum]}</Etiket></Hucre>
            <Hucre>{tarih(a.gelisTarihi)}</Hucre>
            <Hucre>{a.gelisTarihi && a.durum !== "SATILDI" && a.durum !== "IADE" ? `${Math.floor((bugun - a.gelisTarihi.getTime()) / 86_400_000)} gün` : "-"}</Hucre>
            {maliyet && <Hucre>{tl(a.maliyetler.reduce((t, m) => t + Number(m.tutar), 0))}</Hucre>}
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/araclar" p={p} d={d} />
    </>
  );
}
