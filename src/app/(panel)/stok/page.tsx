import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { miktar, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { depoDagilimi } from "@/lib/depo";
import { yetkiVar } from "@/lib/yetki";
import { kritikDurum } from "@/lib/stokHesap";
import { aracModelleri, urunFiltresi } from "@/lib/stokTanim";
import { EtiketSecim } from "./EtiketSecim";

export const metadata = { title: "Stok" };

const DURUM = { eksi: ["kirmizi", "Eksi"], yok: ["gri", "Yok"], kritik: ["sari", "Kritik"], normal: null } as const;

export default async function Stok({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.gor");
  const p = await searchParams;
  // depo süzgeci: ürünün o depodaki miktarı gösterilir, kritik seviye toplam stoğa göre kalır
  const depolar = k.cokluDepo ? await db.depo.findMany({ orderBy: [{ varsayilan: "desc" }, { ad: "asc" }], select: { id: true, ad: true } }) : [];
  const depo = depolar.find((d) => String(d.id) === p.depo);
  const where: Prisma.UrunWhereInput = {
    ...urunFiltresi(p),
    ...(p.pasif ? {} : { aktif: true }),
    ...(p.durum === "eksi" ? { miktar: { lt: 0 } } : p.durum === "stokta" ? { miktar: { gt: 0 } } : p.durum === "hizmet" ? { tur: "HIZMET" as const } : p.durum === "kritik" ? { tur: { notIn: ["ARAC" as const, "HIZMET" as const] }, kritikStok: { not: null }, miktar: { gte: 0, lte: db.urun.fields.kritikStok } } : {}),
    ...(depo ? { depoStoklari: { some: { depoId: depo.id, miktar: { not: 0 } } } } : {}),
  };
  const maliyet = maliyetGorur(k);
  const suzuldu = !!(p.q || p.grup || p.marka || p.model || p.durum || p.pasif || depo);
  const [adet, degerler] = await Promise.all([
    db.urun.count({ where }),
    maliyet && suzuldu ? db.urun.findMany({ where: { AND: [where, { miktar: { gt: 0 }, ortMaliyet: { not: null } }] }, select: { miktar: true, ortMaliyet: true, depoStoklari: { where: { depoId: depo?.id ?? 0 } } } }) : [],
  ]);
  const d = dilimle(adet, p.sayfa);
  const suzulenDeger = degerler.reduce((t, u) => t + (depo ? Math.max(0, Number(u.depoStoklari[0]?.miktar ?? 0)) : Number(u.miktar)) * Number(u.ortMaliyet), 0);
  const [urunler, gruplar, markalar, modeller, ozet] = await Promise.all([
    db.urun.findMany({ where, include: { grup: true, marka: true }, orderBy: [{ grup: { ad: "asc" } }, { ad: "asc" }, { id: "asc" }], skip: d.skip, take: d.take }),
    db.urunGrubu.findMany({ orderBy: { ad: "asc" } }),
    db.urunMarkasi.findMany({ orderBy: { ad: "asc" } }),
    aracModelleri(db),
    db.$queryRaw<{ kart: bigint; deger: number | null; kritik: bigint; eksi: bigint; stokta: bigint }[]>`
      SELECT count(*) AS kart,
             sum(CASE WHEN "miktar" > 0 THEN "miktar" * coalesce("ortMaliyet", 0) END)::float AS deger,
             count(*) FILTER (WHERE "kritikStok" IS NOT NULL AND "miktar" <= "kritikStok" AND "miktar" >= 0) AS kritik,
             count(*) FILTER (WHERE "miktar" < 0) AS eksi,
             count(*) FILTER (WHERE "miktar" > 0) AS stokta
      FROM "Urun" WHERE "aktif" AND "tur" NOT IN ('ARAC', 'HIZMET')`,
  ]);
  const o = ozet[0];
  const dagilim = k.cokluDepo ? await depoDagilimi(urunler.map((u) => u.id)) : null;
  const sorgu = (ek: Record<string, string>) => `?${new URLSearchParams({ ...(p.q ? { q: p.q } : {}), ...ek })}`;

  return (
    <>
      <SayfaBaslik
        baslik="Stok"
        aciklama="Parça, aksesuar, ekipman ve hizmet kartları. Araçlar şase bazında Araçlar sayfasında."
        sag={(
          <div className="flex flex-wrap gap-2">
            {yetkiVar(k, "stok.sayim") && <BaglantiButon href="/stok/sayim" className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Sayım</BaglantiButon>}
            {k.cokluDepo && yetkiVar(k, "stok.transfer") && <BaglantiButon href="/stok/transfer" className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Depo transferi</BaglantiButon>}
            {yetkiVar(k, "stok.siparis") && <BaglantiButon href="/stok/siparis" className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Sipariş</BaglantiButon>}
            {yetkiVar(k, "stok.kabul") && <BaglantiButon href="/stok/kabul" className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Mal kabul</BaglantiButon>}
            {yetkiVar(k, "stok.giris") && <BaglantiButon href="/stok/giris" className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Stok girişi</BaglantiButon>}
            {yetkiVar(k, "stok.fiyat") && <BaglantiButon href={`/stok/fiyat${sorgu({ ...(p.grup ? { grup: p.grup } : {}), ...(p.marka ? { marka: p.marka } : {}) })}`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Fiyat değiştir</BaglantiButon>}
            {yetkiVar(k, "stok.kart") && <BaglantiButon href="/stok/yukle" className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Excel&apos;den yükle</BaglantiButon>}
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
      <SuzgecFormu yol="/stok" p={p} suz={["q", "grup", "marka", "model", "durum", "pasif", "depo"]}>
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
          <option value="hizmet">Stok tutulmayan (hizmet)</option>
        </Secim>
        {depolar.length > 1 && (
          <Secim name="depo" defaultValue={depo ? String(depo.id) : ""} className="!w-44" aria-label="Depo">
            <option value="">Tüm depolar</option>
            {depolar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
          </Secim>
        )}
      </SuzgecFormu>
      <ListeOzeti d={d} birim="ürün" toplamlar={[suzulenDeger > 0 && `Stok değeri ${tl(suzulenDeger)}`]}>
        <div className="flex gap-4"><EtiketSecim />{depo && <Link href="/raporlar/depo-stogu?g1=depo" className="hover:underline">Depo raporu ve Excel</Link>}{!depo && maliyet && yetkiVar(k, "rapor.aktar") && <a href={`/stok/csv${sorgu({ ...(p.grup ? { grup: p.grup } : {}), ...(p.marka ? { marka: p.marka } : {}), ...(p.model ? { model: p.model } : {}) })}`} className="hover:underline">{"Excel'e aktar (CSV)"}</a>}</div>
      </ListeOzeti>
      <Tablo sagaYasli={["Miktar", ...(depo ? [depo.ad, "Toplam"] : []), "Satış fiyatı", "Ort. maliyet", "Stok değeri"]} basliklar={[" ", "Kod", "Ürün", "Grup", "Marka", "Raf", depo ? `${depo.ad}` : "Miktar", ...(dagilim ? [depo ? "Toplam" : "Depolar"] : []), "", "Satış fiyatı", ...(maliyet ? ["Ort. maliyet", "Stok değeri"] : [])]} bos={!urunler.length}>
        {urunler.map((u) => {
          const m = Number(u.miktar);
          const yerler = dagilim?.get(u.id) ?? [], gosterilen = depo ? (yerler.find((x) => x.id === depo.id)?.miktar ?? 0) : m;
          const durum = u.tur === "HIZMET" ? null : DURUM[kritikDurum(m, u.kritikStok === null ? null : Number(u.kritikStok))];
          return (
            <tr key={u.id} className={`hover:bg-zinc-50 ${u.aktif ? "" : "text-zinc-400"}`}>
              <Hucre className="w-6"><input type="checkbox" name="u" value={u.id} form="etiket" aria-label={`${u.ad} seç`} /></Hucre>
              <Hucre><Link href={`/stok/${u.id}`} className="font-mono font-medium hover:underline">{u.kod}</Link></Hucre>
              <Hucre className="max-w-80 truncate"><Link href={`/stok/${u.id}`} className="hover:underline">{u.ad}</Link>{u.ureticiKodu && !u.ad.includes(u.ureticiKodu) && <span className="ml-2 font-mono text-xs text-zinc-400">{u.ureticiKodu}</span>}</Hucre>
              <Hucre>{u.grup?.ad ?? "-"}</Hucre>
              <Hucre>{u.marka?.ad ?? "-"}</Hucre>
              <Hucre>{u.raf ?? "-"}</Hucre>
              <Hucre className={`text-right tabular-nums ${gosterilen < 0 ? "text-red-700" : ""}`}>{u.tur === "HIZMET" ? "-" : `${miktar(gosterilen)} ${u.birim}`}</Hucre>
              {dagilim && (depo ? <Hucre className="text-right tabular-nums text-zinc-500">{miktar(m)}</Hucre> : <Hucre className="max-w-56 truncate text-xs text-zinc-500">{yerler.map((x) => `${x.ad} ${miktar(x.miktar)}`).join(" · ")}</Hucre>)}
              <Hucre>{durum && <Etiket renk={durum[0]}>{durum[1]}</Etiket>}</Hucre>
              <Hucre className="text-right tabular-nums">{tl(u.satisFiyati)}</Hucre>
              {maliyet && <Hucre className="text-right tabular-nums">{tl(u.ortMaliyet)}</Hucre>}
              {maliyet && <Hucre className="text-right tabular-nums">{gosterilen > 0 && u.ortMaliyet ? tl(gosterilen * Number(u.ortMaliyet)) : "-"}</Hucre>}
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
