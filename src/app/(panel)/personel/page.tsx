import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { trKunye } from "@/lib/panoHesap";
import { izinDurumlari, personelBakiyeleri } from "@/lib/personel";
import { cariAdaylari } from "@/lib/personelCari";
import { ayYaz, gecerliUcret } from "@/lib/personelHesap";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "Personel" };

export default async function PersonelListesi({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("personel.gor");
  const p = await searchParams;
  const maas = yetkiVar(k, "personel.maas"), islem = yetkiVar(k, "personel.maasIslem"), ozel = yetkiVar(k, "personel.ozel");
  const bugun = trKunye(new Date());
  const q = p.q?.trim();
  const where: Prisma.PersonelWhereInput = {
    ...(p.durum === "hepsi" ? {} : p.durum === "ayrilan" ? { istenCikis: { lt: bugun } } : { OR: [{ istenCikis: null }, { istenCikis: { gte: bugun } }] }),
    ...(p.bolum ? { bolum: p.bolum } : {}),
    ...(q ? { AND: [{ OR: [{ adSoyad: { contains: q, mode: "insensitive" } }, { gorev: { contains: q, mode: "insensitive" } }] }] } : {}),
  };
  const [toplam, bolumler] = await Promise.all([db.personel.count({ where }), db.personel.findMany({ where: { bolum: { not: null } }, distinct: ["bolum"], orderBy: { bolum: "asc" }, select: { bolum: true } })]);
  const d = dilimle(toplam, p.sayfa);
  const l = await db.personel.findMany({ where, orderBy: [{ adSoyad: "asc" }, { id: "asc" }], skip: d.skip, take: d.take, include: { ucretler: maas, izinler: { where: { iptalZamani: null, baslangic: { lte: bugun }, bitis: { gte: bugun } }, take: 1, select: { bitis: true } } } });
  const [izin, bakiye] = await Promise.all([izinDurumlari(l), maas ? personelBakiyeleri() : null]);
  // toplam, süzülen bütün kişiler içindir
  const hepsi = bakiye ? await db.personel.findMany({ where, select: { id: true, ucretler: true } }) : [];
  const topla = (f: (x: (typeof hepsi)[number]) => number) => hepsi.reduce((t, x) => t + f(x), 0);
  const odenecek = topla((x) => Math.max(0, bakiye?.get(x.id) ?? 0)), avans = topla((x) => Math.max(0, -(bakiye?.get(x.id) ?? 0))), maaslar = topla((x) => Number(gecerliUcret(x.ucretler, ayYaz(bugun))?.tutar ?? 0));
  const izinGir = yetkiVar(k, "personel.izin");
  // cari kartı seçilmeyi bekleyenler: çalışanlar ve benzer müşterisi olan ayrılanlar
  const kartsiz = yetkiVar(k, "personel.duzenle") ? await db.personel.findMany({ where: { cariId: null }, orderBy: { adSoyad: "asc" }, select: { id: true, adSoyad: true, tckn: true, telefon: true, istenCikis: true } }) : [];
  const secilecek = (await Promise.all(kartsiz.map(async (x) => (!x.istenCikis || x.istenCikis >= bugun || (await cariAdaylari(db, x)).length ? x : null)))).filter((x) => x !== null);
  return (
    <>
      <SayfaBaslik
        baslik="Personel"
        aciklama="Kartlar, izinler, avans ve ödemeler. Bordro ve SGK işlemleri bu programda yapılmaz."
        sag={
          <div className="flex flex-wrap gap-2">
            <BaglantiButon href="/personel/izinler" tur="ikincil">İzinler</BaglantiButon>
            {islem && <BaglantiButon href="/personel/tahakkuk" tur="ikincil">Aylık maaş yaz</BaglantiButon>}
            {islem && <BaglantiButon href="/personel/odeme" tur="ikincil">Maaş öde</BaglantiButon>}
            {yetkiVar(k, "personel.duzenle") && <BaglantiButon href="/personel/yeni">Yeni personel</BaglantiButon>}
          </div>
        }
      />
      {p.silindi && <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">Personel kartı silindi.</p>}
      {secilecek.length > 0 && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Müşterileriniz arasında benzeri olan ya da cari kartı bulunmayan {secilecek.length} personel var. Karta girip <b>Cari kartını seç</b>&apos;e basın: {secilecek.slice(0, 10).map((x, i) => <span key={x.id}>{i > 0 && ", "}<Link href={`/personel/${x.id}`} className="font-medium underline">{x.adSoyad}</Link></span>)}{secilecek.length > 10 && ` ve ${secilecek.length - 10} kişi daha`}
        </p>
      )}
      <SuzgecFormu yol="/personel" p={p} suz={["q", "durum", "bolum"]}>
        <Girdi name="q" defaultValue={p.q} placeholder="Ad ya da görev" className="!w-56" aria-label="Ara" />
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-40" aria-label="Durum"><option value="">Çalışanlar</option><option value="ayrilan">Ayrılanlar</option><option value="hepsi">Hepsi</option></Secim>
        {bolumler.length > 0 && <Secim name="bolum" defaultValue={p.bolum ?? ""} className="!w-44" aria-label="Bölüm"><option value="">Bütün bölümler</option>{bolumler.map((b) => <option key={b.bolum} value={b.bolum!}>{b.bolum}</option>)}</Secim>}
      </SuzgecFormu>
      <ListeOzeti d={d} birim="kişi" toplamlar={maas ? [`Aylık maaş ${tl(maaslar)}`, `Ödenecek ${tl(odenecek)}`, avans > 0 && `Avans ${tl(avans)}`] : []} />
      <Tablo basliklar={["Ad soyad", "Görev", "Bölüm", "İşe giriş", ...(ozel ? ["Telefon"] : []), "Kalan izin", ...(maas ? ["Aylık maaş", "Bakiye"] : []), "Durum", ...(izinGir || islem ? [""] : [])]} sagaYasli={["Kalan izin", "Aylık maaş", "Bakiye"]} bos={!l.length}>
        {l.map((x) => {
          const b = bakiye?.get(x.id) ?? 0;
          return (
            <tr key={x.id} className="hover:bg-zinc-50">
              <Hucre className="max-w-64 truncate font-medium" baslik={x.adSoyad}><Link href={`/personel/${x.id}`} className="hover:underline">{x.adSoyad}</Link></Hucre>
              <Hucre className="max-w-48 truncate">{x.gorev ?? "-"}</Hucre>
              <Hucre>{x.bolum ?? "-"}</Hucre>
              <Hucre>{tarih(x.iseGiris)}</Hucre>
              {ozel && <Hucre>{telefonGoster(x.telefon)}</Hucre>}
              <Hucre className="text-right tabular-nums">{izin.get(x.id)!.kalan.toLocaleString("tr-TR")} gün</Hucre>
              {maas && <Hucre className="text-right tabular-nums">{tl(gecerliUcret(x.ucretler, ayYaz(bugun))?.tutar)}</Hucre>}
              {maas && <Hucre className={`text-right tabular-nums ${b < 0 ? "text-amber-700" : ""}`}>{b < 0 ? `${tl(-b)} avans` : tl(b)}</Hucre>}
              <Hucre>{x.izinler[0] ? <Etiket renk="sari">İzinli, son gün {tarih(x.izinler[0].bitis)}</Etiket> : x.istenCikis && <Etiket>{x.istenCikis < bugun ? "Ayrıldı" : "Ayrılacak"} {tarih(x.istenCikis)}</Etiket>}</Hucre>
              {(izinGir || islem) && <Hucre>{!(x.istenCikis && x.istenCikis < bugun && b <= 0) && <span className="flex justify-end gap-3 text-xs">{izinGir && !(x.istenCikis && x.istenCikis < bugun) && <Link href={`/personel/izin/yeni?personel=${x.id}`} className="text-blue-700 hover:underline">İzin gir</Link>}{islem && <Link href={`/personel/hareket?personel=${x.id}&tur=${b > 0 ? "ODEME" : "AVANS"}`} className="text-blue-700 hover:underline">{b > 0 ? "Öde" : "Avans"}</Link>}</span>}</Hucre>}
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/personel" p={p} d={d} />
    </>
  );
}
