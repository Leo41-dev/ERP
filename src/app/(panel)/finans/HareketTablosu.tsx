import Link from "next/link";
import type { ReactNode } from "react";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { Girdi, Hucre, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { paraYaz, tarih } from "@/lib/bicim";
import { hareketDuzeltYolu } from "@/lib/duzeltmeKural";
import { duzeltilenler } from "@/lib/finansDuzelt";
import { KAYNAK_AD, hesapYolu } from "@/lib/hesapBolum";
import type { Suzgecler } from "@/lib/liste";
import { YON_AD, type HareketSatiri, type hareketSayfasi } from "@/lib/listeler/hesapHareket";
import type { OturumKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { HareketIptalButonu } from "./Formlar";

type Sayfa = Awaited<ReturnType<typeof hareketSayfasi>>;

/** Arama kutusu ve seçimler; hesaplar verilirse hesap da seçilir */
export function HareketSuzgeci({ s, hesaplar = [] }: { s: Sayfa; hesaplar?: { id: number; ad: string }[] }) {
  const sec = (ad: string, etiket: string, hepsi: string, secili: unknown, l: [string | number, string][]) => l.length > 1 && <Secim name={ad} defaultValue={String(secili ?? "")} aria-label={etiket} className="!w-40"><option value="">{hepsi}</option>{l.map(([a, x]) => <option key={a} value={a}>{x}</option>)}</Secim>;
  return (
    <>
      <Girdi name="q" defaultValue={s.q} placeholder="Açıklama, cari, makbuz ya da belge no" className="!w-auto min-w-56 flex-1" />
      {sec("hesap", "Hesap", "Bütün hesaplar", s.hesapId, hesaplar.map((x) => [x.id, x.ad]))}
      {sec("yon", "Yön", "Giriş ve çıkış", s.yon, Object.entries(YON_AD))}
      {sec("kategori", "Kategori", "Bütün kategoriler", s.kategoriId, s.kategoriler.map((x) => [x.id, x.ad]))}
      {sec("kaynak", "Kaynak", "Bütün kaynaklar", s.kaynak, s.kaynaklar.map((x) => [x, KAYNAK_AD[x]]))}
    </>
  );
}

/** Kasa / banka hareketleri; hesapli: birden çok hesabın hareketi, satırda hesap da yazılır */
export async function HareketTablosu({ k, s, yol, p, capa, hesapli }: { k: OturumKullanici; s: Sayfa; yol: string; p: Suzgecler; capa?: string; hesapli?: boolean }) {
  const islem = yetkiVar(k, "finans.islem"), duzelt = yetkiVar(k, "finans.duzelt"), tahsilatDuzelt = yetkiVar(k, "tahsilat.duzelt"), makbuz = yetkiVar(k, "tahsilat.al") || yetkiVar(k, "satis.gor");
  const duzeltilmis = await duzeltilenler("HesapHareketi", s.liste.map((x) => x.id));
  const yazdir = (href: string, ad: string) => <Link href={href} target="_blank" className="text-xs text-zinc-600 hover:underline">{ad}</Link>;
  const sutun = hesapli ? 4 : 3;
  return (
    <Tablo
      basliklar={["Tarih", ...(hesapli ? ["Hesap"] : []), "Açıklama", "Kategori / cari", "Giriş", "Çıkış", "Hesapta kalan", ""]}
      sagaYasli={["Giriş", "Çıkış", "Hesapta kalan"]}
      sirala={{ yol, p, secili: s.sira.secili, capa, sutunlar: { Tarih: "tarih", Giriş: "giris", Çıkış: "cikis" } }}
      bos={!s.liste.length}
      dip={s.toplamlar.length === 1 && <><ToplamHucre span={sutun}>Toplam ({s.d.toplam.toLocaleString("tr-TR")} hareket)</ToplamHucre><ToplamHucre sag>{paraYaz(s.toplamlar[0][1].giris, s.toplamlar[0][0])}</ToplamHucre><ToplamHucre sag>{paraYaz(s.toplamlar[0][1].cikis, s.toplamlar[0][0])}</ToplamHucre><ToplamHucre span={2} /></>}
    >
      {s.liste.map((x) => {
        const iptal = !!x.iptalZamani, para = (n: number) => paraYaz(n, x.hesap.paraBirimi), yazi = x.aciklama ?? KAYNAK_AD[x.kaynak];
        const alt = [KAYNAK_AD[x.kaynak], x.yontem, x.makbuzNo, x.belgeNo && `belge ${x.belgeNo}`, x.kdvTutar && `KDV ${para(Number(x.kdvTutar))}`].filter(Boolean).join(" · ");
        const ustu = iptal ? "line-through" : "";
        return (
          <tr key={x.id} className={`hover:bg-zinc-50 ${iptal ? "text-zinc-500" : ""}`}>
            <Hucre>{tarih(x.tarih)}</Hucre>
            {hesapli && <Hucre className="max-w-36 truncate genis:max-w-56" baslik={x.hesap.ad}><Link href={hesapYolu(x.hesap)} className="hover:underline">{x.hesap.ad}</Link></Hucre>}
            <Hucre className="max-w-72 truncate panelli:max-w-60 genis:max-w-md" baslik={[yazi, alt, x.iptalNedeni && `İptal: ${x.iptalNedeni}`].filter(Boolean).join(" · ")}>
              <span className={ustu}>{x.satisId ? <Link href={`/satislar/${x.satisId}`} className="hover:underline">{yazi}</Link> : yazi}</span>
              <span className="block truncate text-xs text-zinc-500">{iptal ? `İptal: ${x.iptalNedeni ?? "neden yazılmamış"}` : alt}</span>
            </Hucre>
            <Hucre className="max-w-52 truncate genis:max-w-72"><HareketIlgisi x={x} /></Hucre>
            <Hucre className={`text-right tabular-nums text-green-700 ${ustu}`}>{x.giris ? para(x.giris) : ""}</Hucre>
            <Hucre className={`text-right tabular-nums text-red-700 ${ustu}`}>{x.cikis ? para(x.cikis) : ""}</Hucre>
            <Hucre className="text-right tabular-nums">{iptal ? "" : para(x.bakiye)}</Hucre>
            <Hucre>
              <div className="flex items-center justify-end gap-3">
                {x.tahsilat && makbuz && yazdir(`/yazdir/makbuz?id=${x.tahsilat.id}`, "Makbuz")}
                {x.cari && x.cikis > 0 && !x.geriOdeme && yazdir(`/yazdir/tediye?${x.verilenEvrakId ? `evrak=${x.verilenEvrakId}` : `id=${x.id}`}`, "Makbuz")}
                {x.virmanNo && !iptal && yazdir(`/yazdir/virman?id=${x.id}`, "Fiş")}
                <DuzeltBagi duzeltildi={duzeltilmis.has(x.id)} href={!iptal && (x.kaynak === "TAHSILAT" ? tahsilatDuzelt : duzelt) ? hareketDuzeltYolu(x) : null} />
                {islem && !iptal && (x.kaynak === "MANUEL" || x.kaynak === "VIRMAN") && <HareketIptalButonu id={x.id} />}
              </div>
            </Hucre>
          </tr>
        );
      })}
    </Tablo>
  );
}

/** Hareketin kategorisi, carisi, personeli ve virmanda öbür hesap */
function HareketIlgisi({ x }: { x: HareketSatiri }) {
  const parcalar: ReactNode[] = [
    x.kategori?.ad,
    x.cari && <Link key="c" href={`/musteriler/${x.cari.id}`} className="hover:underline">{x.cari.unvan}</Link>,
    x.personel && <Link key="p" href={`/personel/${x.personel.id}`} className="hover:underline">{x.personel.adSoyad}</Link>,
    x.karsi && <span key="k">{x.giris ? "Gelen: " : "Giden: "}<Link href={hesapYolu(x.karsi)} className="hover:underline">{x.karsi.ad}</Link></span>,
  ].filter(Boolean);
  return <>{parcalar.length ? parcalar.reduce<ReactNode[]>((a, y, i) => (i ? [...a, " · ", y] : [y]), []) : "-"}</>;
}
