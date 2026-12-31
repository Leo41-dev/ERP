import Link from "next/link";
import { bosListe, BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { miktar, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { depoDagilimi } from "@/lib/depo";
import { SATILMAYAN_GUN, stokListesi } from "@/lib/listeler/stok";
import { urunTalepleri } from "@/lib/musteriSiparis";
import { yoldakiler } from "@/lib/siparis";
import { yetkiVar } from "@/lib/yetki";
import { KRITIK, eskiStoklar } from "@/lib/parcaDegisimi";
import { parcaDurumu } from "@/lib/stokHesap";
import { aracModelleri } from "@/lib/stokTanim";
import { EtiketSecim } from "./EtiketSecim";

export const metadata = { title: "Stok" };

const DURUM = { eksi: ["kirmizi", "Eksi"], yok: ["gri", "Yok"], kritik: ["sari", "Kritik"], normal: null, degisti: ["gri", "Yenisi geçti"] } as const;

export default async function Stok({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.gor");
  const p = await searchParams;
  // depo süzgeci: ürünün o depodaki miktarı gösterilir, kritik seviye toplam stoğa göre kalır
  const depolar = k.cokluDepo ? await db.depo.findMany({ orderBy: [{ varsayilan: "desc" }, { ad: "asc" }], select: { id: true, ad: true } }) : [];
  const { where, sira, orderBy, depo } = await stokListesi(k, p);
  const maliyet = maliyetGorur(k);
  const suzuldu = !!(p.q || p.grup || p.marka || p.model || p.durum || p.pasif || p.tedarikci || depo);
  const [adet, miktarlar, degerler] = await Promise.all([
    db.urun.count({ where }),
    depo ? [] : db.urun.groupBy({ by: ["birim"], where: { AND: [where, { tur: { not: "HIZMET" }, miktar: { not: 0 } }] }, _sum: { miktar: true }, orderBy: { _sum: { miktar: "desc" } } }),
    maliyet && suzuldu ? db.urun.findMany({ where: { AND: [where, { miktar: { gt: 0 }, ortMaliyet: { not: null } }] }, select: { miktar: true, ortMaliyet: true, depoStoklari: { where: { depoId: depo?.id ?? 0 } } } }) : [],
  ]);
  const d = dilimle(adet, p.sayfa);
  const suzulenDeger = degerler.reduce((t, u) => t + (depo ? Math.max(0, Number(u.depoStoklari[0]?.miktar ?? 0)) : Number(u.miktar)) * Number(u.ortMaliyet), 0);
  const [urunler, gruplar, markalar, modeller, tedarikciler, ozet] = await Promise.all([
    db.urun.findMany({ where, include: { grup: true, marka: true, yeniUrun: { select: { id: true, kod: true } } }, orderBy, skip: d.skip, take: d.take }),
    db.urunGrubu.findMany({ orderBy: { ad: "asc" } }),
    db.urunMarkasi.findMany({ orderBy: { ad: "asc" } }),
    aracModelleri(db),
    yetkiVar(k, "stok.kart") ? db.cari.findMany({ where: { urunFiyatlari: { some: {} } }, orderBy: { unvan: "asc" }, select: { id: true, unvan: true } }) : [],
    db.$queryRaw<{ kart: bigint; deger: number | null; kritik: bigint; eksi: bigint; stokta: bigint }[]>`
      SELECT count(*) AS kart,
             sum(CASE WHEN "miktar" > 0 THEN "miktar" * coalesce("ortMaliyet", 0) END)::float AS deger,
             count(*) FILTER (WHERE ${KRITIK}) AS kritik,
             count(*) FILTER (WHERE "miktar" < 0) AS eksi,
             count(*) FILTER (WHERE "miktar" > 0) AS stokta
      FROM "Urun" u WHERE "aktif" AND "tur" NOT IN ('ARAC', 'HIZMET')`,
  ]);
  const o = ozet[0];
  const [dagilim, talep, yolda, eskiler] = await Promise.all([k.cokluDepo ? depoDagilimi(urunler.map((u) => u.id)) : null, urunTalepleri(db, urunler.map((u) => u.id)), yoldakiler(db), eskiStoklar(db, urunler.map((u) => u.id))]);
  const satar = yetkiVar(k, "satis.hizli");
  const sorgu = (ek: Record<string, string>) => `?${new URLSearchParams({ ...(p.q ? { q: p.q } : {}), ...ek })}`;

  return (
    <>
      <SayfaBaslik
        baslik="Stok"
        aciklama="Parça, aksesuar, ekipman ve hizmet kartları. Araçlar şase bazında Araçlar sayfasında."
        sag={(
          <div className="flex flex-wrap gap-2">
            {yetkiVar(k, "stok.sayim") && <BaglantiButon href="/stok/sayim" tur="ikincil">Sayım</BaglantiButon>}
            {k.cokluDepo && yetkiVar(k, "stok.transfer") && <BaglantiButon href="/stok/transfer" tur="ikincil">Depo transferi</BaglantiButon>}
            {yetkiVar(k, "stok.siparis") && <BaglantiButon href="/stok/siparis" tur="ikincil">Sipariş</BaglantiButon>}
            {yetkiVar(k, "stok.kabul") && <BaglantiButon href="/stok/kabul" tur="ikincil">Mal kabul</BaglantiButon>}
            {yetkiVar(k, "stok.giris") && <BaglantiButon href="/stok/giris" tur="ikincil">Stok girişi</BaglantiButon>}
            {yetkiVar(k, "stok.fiyat") && <BaglantiButon href={`/stok/fiyat${sorgu({ ...(p.grup ? { grup: p.grup } : {}), ...(p.marka ? { marka: p.marka } : {}) })}`} tur="ikincil">Fiyat değiştir</BaglantiButon>}
            {yetkiVar(k, "stok.kart") && <BaglantiButon href="/stok/yukle" tur="ikincil">Excel&apos;den yükle</BaglantiButon>}
            {yetkiVar(k, "stok.kart") && <BaglantiButon href="/stok/yeni">Yeni ürün</BaglantiButon>}
          </div>
        )}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kutu ad="Aktif ürün kartı" deger={Number(o.kart).toLocaleString("tr-TR")} />
        {maliyet ? <Kutu ad="Stok değeri (maliyet)" deger={tl(o.deger ?? 0)} /> : <Kutu ad="Stokta olan ürün" deger={Number(o.stokta).toLocaleString("tr-TR")} />}
        <Kutu ad="Kritik seviyede" deger={Number(o.kritik).toLocaleString("tr-TR")} href={sorgu({ durum: "kritik" })} uyari={Number(o.kritik) > 0} />
        <Kutu ad="Eksi stokta" deger={Number(o.eksi).toLocaleString("tr-TR")} href={sorgu({ durum: "eksi" })} uyari={Number(o.eksi) > 0} />
      </div>
      <SuzgecFormu yol="/stok" p={p} suz={["q", "grup", "marka", "model", "durum", "pasif", "depo", "tedarikci"]} koru={["sira"]}>
        <Girdi name="q" defaultValue={p.q} placeholder="Ad, kod, parça no, barkod, marka, raf" className="!w-auto min-w-64 flex-1" autoFocus />
        <Secim name="grup" defaultValue={p.grup ?? ""} className="!w-40" aria-label="Grup">
          <option value="">Tüm gruplar</option>
          {gruplar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
        </Secim>
        <Secim name="marka" defaultValue={p.marka ?? ""} className="!w-40" aria-label="Marka">
          <option value="">Tüm markalar</option>
          {markalar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
        </Secim>
        <Secim name="model" defaultValue={p.model ?? ""} className="!w-48" aria-label="Uyumlu araç">
          <option value="">Tüm araçlar</option>
          {modeller.map((m) => <option key={m.id} value={m.id}>{m.ad}</option>)}
        </Secim>
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-48" aria-label="Stok durumu">
          <option value="">Tüm stok durumları</option>
          <option value="stokta">Stokta olanlar</option>
          <option value="kritik">Kritik seviyede</option>
          <option value="eksi">Eksi stokta</option>
          <option value="ayrilan">Müşterinin beklediği</option>
          <option value="yolda">Siparişte, yolda olan</option>
          <option value="satilmayan">{SATILMAYAN_GUN} gündür satılmayan</option>
          <option value="fiyatsiz">Satış fiyatı olmayan</option>
          <option value="hizmet">Stok tutulmayan (hizmet)</option>
        </Secim>
        {tedarikciler.length > 0 && (
          <Secim name="tedarikci" defaultValue={p.tedarikci ?? ""} className="!w-44" aria-label="Tedarikçi">
            <option value="">Tüm tedarikçiler</option>
            {tedarikciler.map((x) => <option key={x.id} value={x.id}>{x.unvan}</option>)}
          </Secim>
        )}
        {depolar.length > 1 && (
          <Secim name="depo" defaultValue={depo ? String(depo.id) : ""} className="!w-44" aria-label="Depo">
            <option value="">Tüm depolar</option>
            {depolar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
          </Secim>
        )}
      </SuzgecFormu>
      <ListeOzeti d={d} birim="ürün" toplamlar={[miktarlar.length > 0 && miktarlar.slice(0, 3).map((x) => `${miktar(x._sum.miktar)} ${x.birim}`).join(", "), suzulenDeger > 0 && `Stok değeri ${tl(suzulenDeger)}`]}>
        <div className="flex gap-4"><EtiketSecim />{depo && <Link href="/raporlar/depo-stogu?g1=depo" className="hover:underline">Depo raporu</Link>}<ExcelBagi ad="stok" k={k} p={p} /></div>
      </ListeOzeti>
      <Tablo sirala={{ yol: "/stok", p, secili: sira.secili, sutunlar: { Kod: "kod", Ürün: "ad", Grup: "grup", Raf: "raf", Miktar: "miktar", "Satış fiyatı": "fiyat" } }} sagaYasli={["Miktar", ...(depo ? [depo.ad, "Toplam"] : []), "Satış fiyatı", "Ort. maliyet", "Stok değeri"]} basliklar={[" ", "Kod", "Ürün", "Grup", "Marka", "Raf", depo ? `${depo.ad}` : "Miktar", ...(dagilim ? [depo ? "Toplam" : "Depolar"] : []), "", "Satış fiyatı", ...(maliyet ? ["Ort. maliyet", "Stok değeri"] : []), ...(satar ? [""] : [])]} bos={!urunler.length && bosListe(p, ["q", "grup", "marka", "model", "durum", "pasif", "depo", "tedarikci"], "Henüz ürün kartı yok. Tek tek ekleyin ya da elinizdeki listeyi yükleyin.", yetkiVar(k, "stok.kart") && { ad: "Yeni ürün", href: "/stok/yeni" }, yetkiVar(k, "stok.kart") && { ad: "Excel'den yükle", href: "/stok/yukle" })}>
        {urunler.map((u) => {
          const m = Number(u.miktar);
          const yerler = dagilim?.get(u.id) ?? [], gosterilen = depo ? (yerler.find((x) => x.id === depo.id)?.miktar ?? 0) : m;
          const durum = u.tur === "HIZMET" ? null : DURUM[parcaDurumu(m, u.kritikStok === null ? null : Number(u.kritikStok), { yeni: !!u.yeniUrunId, eskiStok: eskiler.get(u.id) ?? 0 })];
          const bekleyen = talep.get(u.id), gelecek = yolda.get(u.id);
          const ek = [bekleyen?.rafta && `${miktar(bekleyen.rafta)} ayrıldı`, bekleyen?.eksik && `${miktar(bekleyen.eksik)} bekleniyor`, gelecek && `${miktar(gelecek)} yolda`, eskiler.get(u.id) && `${miktar(eskiler.get(u.id))} eski kodlu`].filter(Boolean).join(" · ");
          return (
            <tr key={u.id} className={`hover:bg-zinc-50 ${u.aktif ? "" : "text-zinc-400"}`}>
              <Hucre className="w-6"><input type="checkbox" name="u" value={u.id} form="etiket" aria-label={`${u.ad} seç`} /></Hucre>
              <Hucre><Link href={`/stok/${u.id}`} className="font-mono font-medium hover:underline">{u.kod}</Link></Hucre>
              <Hucre className="max-w-64 truncate genis:max-w-96" baslik={u.ad}><Link href={`/stok/${u.id}`} className="hover:underline">{u.ad}</Link>{u.ureticiKodu && !u.ad.includes(u.ureticiKodu) && <span className="ml-2 font-mono text-xs text-zinc-400">{u.ureticiKodu}</span>}{u.yeniUrun && <Link href={`/stok/${u.yeniUrun.id}`} className="ml-2 text-xs text-amber-700 hover:underline">yerine {u.yeniUrun.kod}</Link>}</Hucre>
              <Hucre>{u.grup?.ad ?? "-"}</Hucre>
              <Hucre>{u.marka?.ad ?? "-"}</Hucre>
              <Hucre>{u.raf ?? "-"}</Hucre>
              <Hucre className={`text-right tabular-nums ${gosterilen < 0 ? "text-red-700" : ""}`}>{u.tur === "HIZMET" ? "-" : `${miktar(gosterilen)} ${u.birim}`}</Hucre>
              {dagilim && (depo ? <Hucre className="text-right tabular-nums text-zinc-500">{miktar(m)}</Hucre> : <Hucre className="text-xs text-zinc-500" baslik={yerler.map((x) => `${x.ad} ${miktar(x.miktar)}`).join(" · ")}>{yerler.map((x) => <span key={x.id} className="flex max-w-36 justify-between gap-2 genis:max-w-56"><span className="truncate">{x.ad}</span><span className="shrink-0 tabular-nums">{miktar(x.miktar)}</span></span>)}</Hucre>)}
              <Hucre>{durum && <Etiket renk={durum[0]}>{durum[1]}</Etiket>}{ek && <span className={`text-xs text-zinc-500 ${durum ? "ml-2" : ""}`}>{ek}</span>}</Hucre>
              <Hucre className="text-right tabular-nums">{tl(u.satisFiyati)}</Hucre>
              {maliyet && <Hucre className="text-right tabular-nums">{tl(u.ortMaliyet)}</Hucre>}
              {maliyet && <Hucre className="text-right tabular-nums">{gosterilen > 0 && u.ortMaliyet ? tl(gosterilen * Number(u.ortMaliyet)) : "-"}</Hucre>}
              {satar && <Hucre>{u.aktif && <Link href={`/satislar/yeni?urun=${u.id}`} className="text-xs text-blue-700 hover:underline">Sat</Link>}</Hucre>}
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/stok" p={p} d={d} />
    </>
  );
}

function Kutu({ ad, deger, href, uyari }: { ad: string; deger: string; href?: string; uyari?: boolean }) {
  const ic = (
    <>
      <p className="text-xs text-zinc-500">{ad}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${uyari ? "text-amber-700" : ""}`}>{deger}</p>
    </>
  );
  return href ? <Link href={href} className="rounded-lg border border-zinc-200 bg-white px-4 py-3 hover:border-zinc-400">{ic}</Link> : <div className="rounded-lg border border-zinc-200 bg-white px-4 py-3">{ic}</div>;
}
