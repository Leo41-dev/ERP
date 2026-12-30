import Link from "next/link";
import { Etiket, Hucre, Tablo } from "@/components/ui";
import { miktar, tarih } from "@/lib/bicim";
import type { bekleyenMusteriler } from "@/lib/musteriSiparis";
import { satirDurumu, TALEP_DURUM } from "@/lib/musteriSiparisHesap";

/** Malı bekleyen müşteriler; mal kabul ve satın alma siparişinde. kor: kör sayımda miktar yazılmaz */
export function BekleyenMusteriler({ l, baslik, aciklama, baglanti, kor = false, className = "" }: { l: Awaited<ReturnType<typeof bekleyenMusteriler>>; baslik: string; aciklama: string; baglanti: boolean; kor?: boolean; className?: string }) {
  if (!l.length) return null;
  return (
    <section className={`rounded-lg border border-amber-300 bg-amber-50 p-3 ${className}`}>
      <h2 className="text-sm font-semibold text-amber-900">{baslik}</h2>
      <p className="mb-2 text-sm text-amber-900">{aciklama}</p>
      <Tablo basliklar={["Müşteri siparişi", "Müşteri", "Ürün", ...(kor ? [] : ["Bekleyen", "Ayrılan"]), "Söylenen gün", "Durum"]} sagaYasli={["Bekleyen", "Ayrılan"]}>
        {l.map((x) => {
          const [renk, ad] = TALEP_DURUM[satirDurumu(x)];
          return (
            <tr key={x.id}>
              <Hucre>{baglanti ? <Link href={`/musteri-siparis/${x.siparis.id}`} className="font-medium hover:underline">{x.siparis.belgeNo}</Link> : x.siparis.belgeNo}{x.siparis.servisId && <span className="ml-1 text-xs text-zinc-500">servis</span>}</Hucre>
              <Hucre className="max-w-56 truncate">{x.siparis.cari.unvan}</Hucre>
              <Hucre className="max-w-72 truncate">{x.ad}</Hucre>
              {!kor && <Hucre className="text-right tabular-nums">{x.eksik ? `${miktar(x.eksik)} ${x.birim}` : "-"}</Hucre>}
              {!kor && <Hucre className="text-right tabular-nums">{x.rafta ? `${miktar(x.rafta)} ${x.birim}` : "-"}</Hucre>}
              <Hucre>{tarih(x.siparis.sozTarihi)}</Hucre>
              <Hucre><Etiket renk={renk}>{ad}</Etiket></Hucre>
            </tr>
          );
        })}
      </Tablo>
    </section>
  );
}
