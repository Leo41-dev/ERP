import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { ListeOzeti, Sayfalar } from "@/components/Liste";
import { AcilirPencere } from "@/components/Pencere";
import { SilButonu } from "@/components/SilButonu";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { cariBakiye } from "@/lib/cari";
import { db } from "@/lib/db";
import { kayitIzi } from "@/lib/duzeltme";
import { ODEME_HESABI } from "@/lib/finans";
import { hesapYolu } from "@/lib/hesapBolum";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { trKunye } from "@/lib/panoHesap";
import { izinDurumlari, personelBakiyeleri } from "@/lib/personel";
import { cariAdaylari } from "@/lib/personelCari";
import { HAREKET_AD, IZIN_AD, ayAdi, ayYaz, gecerliUcret, tamYil } from "@/lib/personelHesap";
import { yetkiVar } from "@/lib/yetki";
import { ucretSil } from "../eylem";
import { BelgeDuzelt, BelgeFormu, CariKartiFormu, HareketDuzelt, HareketIptali, IzinDuzelt, IzinIptali, UcretFormu } from "../Formlar";
import { numara } from "../secenek";

export const metadata = { title: "Personel kartı" };

const gunYazi = (d: Date) => d.toISOString().slice(0, 10);
const gunYaz = (n: number) => `${n.toLocaleString("tr-TR")} gün`;

function Bilgi({ l }: { l: [string, ReactNode][] }) {
  return <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">{l.map(([a, d]) => <div key={a} className="contents"><dt className="text-zinc-500">{a}</dt><dd className="break-words">{d || "-"}</dd></div>)}</dl>;
}

export default async function PersonelKarti({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("personel.gor");
  const id = numara((await params).id);
  const q = await searchParams;
  const maas = yetkiVar(k, "personel.maas"), islem = yetkiVar(k, "personel.maasIslem"), ozel = yetkiVar(k, "personel.ozel"), izinGir = yetkiVar(k, "personel.izin"), duzenle = yetkiVar(k, "personel.duzenle"), finans = yetkiVar(k, "finans.gor");
  const x = await db.personel.findUnique({ where: { id }, include: { kullanici: { select: { adSoyad: true } }, cari: { select: { unvan: true } }, ucretler: maas ? { orderBy: { gecerli: "desc" } } : false } });
  if (!x) notFound();
  const bugun = trKunye(new Date());
  const izinD = dilimle(await db.personelIzin.count({ where: { personelId: id } }), q.izinSayfa, 10);
  const hareketD = dilimle(maas ? await db.personelHareket.count({ where: { personelId: id } }) : 0, q.sayfa, 25);
  const [izinler, hareketler, durumlar, bakiyeler] = await Promise.all([
    db.personelIzin.findMany({ where: { personelId: id }, orderBy: [{ baslangic: "desc" }, { id: "desc" }], skip: izinD.skip, take: izinD.take }),
    maas ? db.personelHareket.findMany({ where: { personelId: id }, orderBy: [{ tarih: "desc" }, { id: "desc" }], skip: hareketD.skip, take: hareketD.take, include: { hesapHareketi: { select: { hesap: { select: { id: true, ad: true, tur: true } } } } } }) : [],
    izinDurumlari([x]),
    maas ? personelBakiyeleri([id]) : null,
  ]);
  const hesaplar = islem ? await db.finansHesabi.findMany({ where: ODEME_HESABI, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true } }) : [];
  const cariGor = yetkiVar(k, "cari.gor");
  const [cariHesap, adaylar] = await Promise.all([x.cariId && cariBakiyeGorur(k) ? cariBakiye(x.cariId) : null, duzenle ? cariAdaylari(db, x).then((l) => l.filter((c) => c.id !== x.cariId).map((c) => (cariGor ? c : { ...c, telefon: null, il: null, ilce: null }))) : []]);
  // yalnız kişisel bilgileri görebilen; dosyanın kendisi okunmaz
  const belgeler = ozel ? await db.personelBelge.findMany({ where: { personelId: id }, orderBy: { id: "asc" }, select: { id: true, ad: true, bitis: true, ekleyen: true, zaman: true } }) : null;
  const izin = durumlar.get(id)!;
  const ucretler = maas ? x.ucretler : [];
  const simdiki = gecerliUcret(ucretler, ayYaz(bugun));
  const bakiye = bakiyeler?.get(id) ?? 0;
  const ayrildi = !!x.istenCikis && x.istenCikis < bugun;
  const turGor = izinGir || ozel;
  const yol = `/personel/${id}`;
  return (
    <>
      <SayfaBaslik
        baslik={x.adSoyad}
        aciklama={<>{[x.gorev, x.bolum].filter(Boolean).join(" · ") || "Personel kartı"} {x.istenCikis && <Etiket>{ayrildi ? "Ayrıldı" : "Ayrılacak"} {tarih(x.istenCikis)}</Etiket>}</>}
        sag={
          <div className="flex flex-wrap items-center gap-2">
            {islem && <BaglantiButon href={`/personel/hareket?personel=${id}&tur=${bakiye > 0 ? "ODEME" : "AVANS"}`}>Avans / ödeme gir</BaglantiButon>}
            {izinGir && <BaglantiButon href={`/personel/izin/yeni?personel=${id}`} tur="ikincil">İzin gir</BaglantiButon>}
            {duzenle && <BaglantiButon href={`${yol}/duzenle`} tur="ikincil">Düzenle</BaglantiButon>}
            <BaglantiButon href={`/yazdir${yol}`} target="_blank" tur="ikincil">Yazdır</BaglantiButon>
            {duzenle && <SilButonu tur="personel" id={id} ad={x.adSoyad} />}
          </div>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kart><p className="text-xs text-zinc-500">Kalan yıllık izin</p><p className={`mt-1 text-lg font-semibold tabular-nums ${izin.kalan < 0 ? "text-amber-700" : ""}`}>{gunYaz(izin.kalan)}</p><p className="text-xs text-zinc-500">{izin.devirli ? "Devir dahil hak" : "Hak edilen"} {gunYaz(izin.hak)}, kullanılan {gunYaz(izin.kullanilan)}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Çalıştığı süre</p><p className="mt-1 text-lg font-semibold tabular-nums">{izin.kidem ? `${izin.kidem} yıl` : "1 yıldan az"}</p><p className="text-xs text-zinc-500">{x.istenCikis ? `${tarih(x.iseGiris)} – ${tarih(x.istenCikis)}` : `${tarih(izin.sonraki)} günü ${gunYaz(izin.sonrakiHak)} izin eklenir`}</p></Kart>
        {maas && <Kart><p className="text-xs text-zinc-500">Aylık net maaş</p><p className="mt-1 text-lg font-semibold tabular-nums">{simdiki ? tl(simdiki.tutar) : "Yazılmamış"}</p><p className="text-xs text-zinc-500">{simdiki ? `${ayAdi(ayYaz(simdiki.gecerli))} ayından beri` : "Maaş değiştir ile yazılır"}</p></Kart>}
        {maas && <Kart><p className="text-xs text-zinc-500">{bakiye < 0 ? "Personelde avans" : "Ödenecek"}</p><p className={`mt-1 text-lg font-semibold tabular-nums ${bakiye < 0 ? "text-amber-700" : ""}`}>{tl(Math.abs(bakiye))}</p><p className="text-xs text-zinc-500">Yazılan maaş, avans ve ödemelere göre</p></Kart>}
      </div>
      {!izin.devirli && tamYil(x.iseGiris, x.olusturma) >= 1 && izin.kalan > 0 && duzenle && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Kart açılmadan önce kullandığı izinler bilinmiyor, bu yüzden kalan izin fazla görünebilir. <Link href={`${yol}/duzenle`} className="font-medium underline">Bugüne kalan izni yazın</Link>.</p>
      )}
      <div className="esit grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {maas && (
            <section id="hesap">
              <h2 className="mb-2 text-sm font-semibold">Maaş, avans ve ödemeler</h2>
              <ListeOzeti d={hareketD} birim="hareket" />
              <Tablo basliklar={["Tarih", "İşlem", "Açıklama", "Hak ediş", "Ödeme / kesinti", ""]} sagaYasli={["Hak ediş", "Ödeme / kesinti"]} bos={!hareketler.length}>
                {hareketler.map((h) => (
                  <tr key={h.id} className={h.iptalZamani ? "text-zinc-400 line-through" : ""}>
                    <Hucre>{tarih(h.tarih)}</Hucre>
                    <Hucre>{HAREKET_AD[h.tur]}{h.donem && <span className="text-xs text-zinc-500"> · {ayAdi(ayYaz(h.donem))}</span>}</Hucre>
                    <Hucre className="max-w-64 truncate" baslik={h.iptalNedeni ?? h.aciklama ?? undefined}>
                      {h.hesapHareketi && (finans ? <Link href={hesapYolu(h.hesapHareketi.hesap)} className="hover:underline">{h.hesapHareketi.hesap.ad}</Link> : h.hesapHareketi.hesap.ad)}{h.hesapHareketi && h.aciklama && " · "}{h.aciklama}{h.iptalZamani && ` iptal: ${h.iptalNedeni}`}
                    </Hucre>
                    <Hucre className="text-right tabular-nums">{Number(h.alacak) ? tl(h.alacak) : ""}</Hucre>
                    <Hucre className="text-right tabular-nums">{Number(h.borc) ? tl(h.borc) : ""}</Hucre>
                    <Hucre><div className="flex justify-end gap-3">{h.belgeNo && <Link href={`/yazdir/personel/odeme?id=${h.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>}{islem && !h.iptalZamani && <HareketDuzelt hesaplar={h.hesapHareketi && !hesaplar.some((y) => y.id === h.hesapHareketi!.hesap.id) ? [...hesaplar, h.hesapHareketi.hesap] : hesaplar} bugun={gunYazi(bugun)} x={{ id: h.id, iz: kayitIzi(h), tur: h.tur, donemli: !!h.donem, alacakli: Number(h.alacak) > 0, tutar: (Number(h.alacak) || Number(h.borc)).toFixed(2).replace(".", ","), tarih: gunYazi(h.tarih), hesapId: h.hesapHareketi?.hesap.id ?? null, aciklama: h.aciklama }} />}{islem && !h.iptalZamani && <HareketIptali id={h.id} tur={h.tur} birlikte={h.tur === "MAAS"} />}</div></Hucre>
                  </tr>
                ))}
              </Tablo>
              <Sayfalar yol={yol} p={q} d={hareketD} capa="hesap" />
            </section>
          )}
          <section id="izinler" className="flex flex-col [&>.tablo]:grow">
            <h2 className="mb-2 text-sm font-semibold">İzinler</h2>
            <Tablo basliklar={["Tür", "İlk gün", "Son gün", "Gün", ...(turGor ? ["Açıklama"] : []), ""]} sagaYasli={["Gün"]} bos={!izinler.length}>
              {izinler.map((i) => (
                <tr key={i.id} className={i.iptalZamani ? "text-zinc-400 line-through" : ""}>
                  <Hucre>{turGor ? IZIN_AD[i.tur] : "İzinli"}</Hucre>
                  <Hucre>{tarih(i.baslangic)}</Hucre>
                  <Hucre>{tarih(i.bitis)}</Hucre>
                  <Hucre className="text-right tabular-nums">{Number(i.gun).toLocaleString("tr-TR")}</Hucre>
                  {turGor && <Hucre className="max-w-64 truncate" baslik={i.iptalNedeni ?? i.aciklama ?? undefined}>{i.iptalZamani ? `iptal: ${i.iptalNedeni}` : i.aciklama}</Hucre>}
                  <Hucre><div className="flex justify-end gap-3">{turGor && !i.iptalZamani && <Link href={`/yazdir/personel/izin/${i.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Form</Link>}{izinGir && !i.iptalZamani && <IzinDuzelt kisi={{ id, ad: x.adSoyad, kalan: izin.kalan + (i.tur === "YILLIK" ? Number(i.gun) : 0) }} x={{ id: i.id, iz: kayitIzi(i), tur: i.tur, baslangic: gunYazi(i.baslangic), bitis: gunYazi(i.bitis), gun: String(Number(i.gun)).replace(".", ","), aciklama: i.aciklama }} />}{izinGir && !i.iptalZamani && <IzinIptali id={i.id} />}</div></Hucre>
                </tr>
              ))}
            </Tablo>
            <Sayfalar yol={yol} p={q} d={izinD} ad="izinSayfa" capa="izinler" />
          </section>
        </div>
        <div className="space-y-4">
          <Kart baslik="İş bilgileri"><Bilgi l={[["İşe giriş", tarih(x.iseGiris)], ["Görev", x.gorev], ["Bölüm", x.bolum], ["Programdaki kullanıcısı", x.kullanici?.adSoyad], ...(x.yillikIzin ? [["Yıllık izin hakkı", gunYaz(x.yillikIzin)] as [string, ReactNode]] : [])]} /></Kart>
          <Kart baslik="Cari kartı" sag={duzenle && <AcilirPencere dugme={x.cariId ? "Değiştir" : "Cari kartını seç"} tur="ikincil" genislik="dar" baslik={`${x.adSoyad}, cari kartı`}><CariKartiFormu personelId={id} adaylar={adaylar} ara={cariGor} /></AcilirPencere>}>
            {x.cari ? <Bilgi l={[["Müşteri", cariGor ? <Link href={`/musteriler/${x.cariId}`} className="font-medium hover:underline">{x.cari.unvan}</Link> : x.cari.unvan], ...(cariHesap ? [["Bakiye", `${tl(Math.abs(cariHesap.bakiye))}${cariHesap.bakiye > 0.004 ? " borçlu" : cariHesap.bakiye < -0.004 ? " alacaklı" : ""}`] as [string, ReactNode]] : [])]} />
              : <p className="text-sm text-amber-800">{adaylar.length ? "Aynı adlı ya da telefonlu müşteri var. Bu kişi olup olmadığını seçin." : "Cari kartı yok."}</p>}
          </Kart>
          {belgeler && (
            <Kart baslik="Belgeler" sag={duzenle && <AcilirPencere dugme="Belge ekle" tur="ikincil" genislik="dar" baslik={`${x.adSoyad}, belge`}><BelgeFormu personelId={id} /></AcilirPencere>}>
              {!belgeler.length && <p className="text-sm text-zinc-500">Sözleşme, kimlik, ehliyet gibi belgeler burada saklanır.</p>}
              <ul className="divide-y divide-zinc-100 text-sm">
                {belgeler.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0"><a href={`/personel/belge/${b.id}`} target="_blank" className="block truncate font-medium text-blue-700 hover:underline">{b.ad}</a><span className={`text-xs ${b.bitis && b.bitis < bugun ? "font-medium text-red-700" : "text-zinc-500"}`}>{b.bitis ? `${tarih(b.bitis)} ${b.bitis < bugun ? "günü süresi doldu" : "gününe kadar geçerli"}` : `${tarih(b.zaman)} eklendi`}</span></span>
                    {duzenle && <span className="flex shrink-0 gap-3"><BelgeDuzelt personelId={id} b={{ id: b.id, ad: b.ad, bitis: b.bitis ? gunYazi(b.bitis) : "" }} /><SilButonu tur="personelBelge" id={b.id} ad={b.ad} kucuk /></span>}
                  </li>
                ))}
              </ul>
            </Kart>
          )}
          {ozel && <Kart baslik="Kişisel bilgiler"><Bilgi l={[["TC kimlik no", x.tckn], ["Doğum tarihi", x.dogumTarihi && tarih(x.dogumTarihi)], ["Telefon", x.telefon && telefonGoster(x.telefon)], ["E-posta", x.eposta], ["Adres", x.adres], ["IBAN", x.iban], ["Acil durumda", [x.acilKisi, x.acilTelefon && telefonGoster(x.acilTelefon)].filter(Boolean).join(" · ")], ...(x.cikisNedeni ? [["Ayrılış nedeni", x.cikisNedeni] as [string, ReactNode]] : []), ["Not", x.not]]} /></Kart>}
          {maas && (
            <Kart baslik="Maaş geçmişi" sag={islem && <AcilirPencere dugme="Maaş değiştir" tur="ikincil" genislik="dar" baslik={`${x.adSoyad}, maaş`}><UcretFormu personelId={id} ay={ucretler.length ? ayYaz(bugun) : ayYaz(x.iseGiris)} maas={simdiki ? Number(simdiki.tutar) : null} /></AcilirPencere>}>
              {!ucretler.length && <p className="text-sm text-zinc-500">Maaş yazılmamış; aylık maaş yazılırken tutar elle girilir.</p>}
              <ul className="divide-y divide-zinc-100 text-sm">
                {ucretler.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span><b className="font-medium tabular-nums">{tl(u.tutar)}</b> <span className="text-xs text-zinc-500">{ayAdi(ayYaz(u.gecerli))} ayından itibaren{u.aciklama ? ` · ${u.aciklama}` : ""}</span></span>
                    {islem && <form action={ucretSil.bind(null, u.id)}><button className="text-xs text-red-600 hover:underline" aria-label={`${ayAdi(ayYaz(u.gecerli))} maaş satırını sil`}>Sil</button></form>}
                  </li>
                ))}
              </ul>
            </Kart>
          )}
          <KayitGecmisi tablo="Personel" id={id} degerler={maas} />
        </div>
      </div>
    </>
  );
}
