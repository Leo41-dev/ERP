import type { PersonelIzinTur, Prisma } from "@prisma/client";
import Link from "next/link";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { kayitIzi } from "@/lib/duzeltme";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { trKunye } from "@/lib/panoHesap";
import { izinDurumlari } from "@/lib/personel";
import { IZIN_AD } from "@/lib/personelHesap";
import { yetkiVar } from "@/lib/yetki";
import { IzinDuzelt, IzinIptali } from "../Formlar";

export const metadata = { title: "Personel izinleri" };

export default async function PersonelIzinleri({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("personel.gor");
  const p = await searchParams;
  const izinGir = yetkiVar(k, "personel.izin"), turGor = izinGir || yetkiVar(k, "personel.ozel");
  const bugun = trKunye(new Date()), q = p.q?.trim();
  const where: Prisma.PersonelIzinWhereInput = {
    iptalZamani: null,
    ...(tarihKosulu(p, true) ? { baslangic: tarihKosulu(p, true) } : {}),
    ...(turGor && p.tur && p.tur in IZIN_AD ? { tur: p.tur as PersonelIzinTur } : {}),
    ...(p.durum === "suan" ? { AND: [{ baslangic: { lte: bugun } }, { bitis: { gte: bugun } }] } : p.durum === "ileri" ? { AND: [{ baslangic: { gt: bugun } }] } : {}),
    ...(q ? { personel: { adSoyad: { contains: q, mode: "insensitive" } } } : {}),
  };
  const ozet = await db.personelIzin.aggregate({ where, _count: true, _sum: { gun: true } });
  const d = dilimle(ozet._count, p.sayfa);
  const l = await db.personelIzin.findMany({ where, orderBy: [{ baslangic: "desc" }, { id: "desc" }], skip: d.skip, take: d.take, include: { personel: true } });
  // düzeltme penceresi kalan izni gösterir
  const kalan = izinGir ? await izinDurumlari([...new Map(l.map((i) => [i.personelId, i.personel])).values()]) : null, gunYazi = (x: Date) => x.toISOString().slice(0, 10);
  return (
    <>
      <SayfaBaslik baslik="Personel izinleri" sag={izinGir && <BaglantiButon href="/personel/izin/yeni">İzin gir</BaglantiButon>} />
      <SuzgecFormu yol="/personel/izinler" p={p} suz={["q", "durum", "tur"]} tarih="Başlangıç">
        <Girdi name="q" defaultValue={p.q} placeholder="Personel adı" className="!w-48" aria-label="Ara" />
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-40" aria-label="Durum"><option value="">Hepsi</option><option value="suan">Bugün izinli</option><option value="ileri">Başlamamış</option></Secim>
        {turGor && <Secim name="tur" defaultValue={p.tur ?? ""} className="!w-40" aria-label="İzin türü"><option value="">Bütün türler</option>{Object.entries(IZIN_AD).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>}
      </SuzgecFormu>
      <ListeOzeti d={d} birim="izin" toplamlar={[`Toplam ${Number(ozet._sum.gun ?? 0).toLocaleString("tr-TR")} gün`]} />
      <Tablo basliklar={["Personel", "Tür", "İlk gün", "Son gün", "Gün", ...(turGor ? ["Açıklama"] : []), ""]} sagaYasli={["Gün"]} bos={!l.length}>
        {l.map((i) => (
          <tr key={i.id} className="hover:bg-zinc-50">
            <Hucre className="max-w-64 truncate font-medium"><Link href={`/personel/${i.personelId}`} className="hover:underline">{i.personel.adSoyad}</Link> {i.baslangic <= bugun && i.bitis >= bugun && <Etiket renk="sari">Bugün izinli</Etiket>}</Hucre>
            <Hucre>{turGor ? IZIN_AD[i.tur] : "İzinli"}</Hucre>
            <Hucre>{tarih(i.baslangic)}</Hucre>
            <Hucre>{tarih(i.bitis)}</Hucre>
            <Hucre className="text-right tabular-nums">{Number(i.gun).toLocaleString("tr-TR")}</Hucre>
            {turGor && <Hucre className="max-w-64 truncate" baslik={i.aciklama ?? undefined}>{i.aciklama}</Hucre>}
            <Hucre><div className="flex justify-end gap-3">{turGor && <Link href={`/yazdir/personel/izin/${i.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Form</Link>}{izinGir && <IzinDuzelt kisi={{ id: i.personelId, ad: i.personel.adSoyad, kalan: kalan!.get(i.personelId)!.kalan + (i.tur === "YILLIK" ? Number(i.gun) : 0) }} x={{ id: i.id, iz: kayitIzi((({ personel: _p, ...y }) => y)(i)), tur: i.tur, baslangic: gunYazi(i.baslangic), bitis: gunYazi(i.bitis), gun: String(Number(i.gun)).replace(".", ","), aciklama: i.aciklama }} />}{izinGir && <IzinIptali id={i.id} />}</div></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/personel/izinler" p={p} d={d} />
    </>
  );
}
