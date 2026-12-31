import Link from "next/link";
import { CariBagi } from "@/components/CariBagi";
import { Etiket, Hucre, Tablo } from "@/components/ui";
import { birimFiyatYaz, kaynakYaz, kurAciklamasi, type TedarikciFiyati } from "@/lib/tedarikciHesap";

/** Ürün kartında firma firma kod ve geçerli alış fiyatı. fiyatli değilse fiyat sütunları hiç çizilmez, liste de fiyatsiz verilmelidir. */
export function TedarikciTablosu({ l, fiyatli, siparis, faturaAcar }: { l: TedarikciFiyati[]; fiyatli: boolean; siparis: number | null /* sipariş verilecek ürün */; faturaAcar: boolean }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold">Tedarikçiler{fiyatli && <span className="ml-2 text-xs font-normal text-zinc-500">Fiyatlar KDV hariç; son alış faturasından kendiliğinden gelir. Dövizli fiyat bugünkü kurla karşılaştırılır.</span>}</h2>
      <Tablo basliklar={["Tedarikçi", "Tedarikçideki kodu", ...(fiyatli ? ["Birim fiyat", "Nereden", "Kur"] : []), ...(siparis ? [""] : [])]} sagaYasli={["Birim fiyat"]}>
        {l.map((x) => (
          <tr key={x.tedarikciId}>
            <Hucre className="max-w-72 truncate" baslik={x.unvan}><CariBagi id={x.tedarikciId} unvan={x.unvan} />{x.ana && <span className="ml-2"><Etiket>Ana</Etiket></span>}</Hucre>
            <Hucre className="font-mono">{x.kod ?? "-"}</Hucre>
            {fiyatli && (
              <>
                <Hucre className="text-right tabular-nums">{x.enUcuz && <span className="mr-2"><Etiket renk="yesil">En ucuz</Etiket></span>}<span className={x.enUcuz ? "font-semibold" : ""}>{x.fiyat === null ? "-" : x.tl === null ? birimFiyatYaz(x.fiyat, x.birim) : birimFiyatYaz(x.tl, "TRY")}</span></Hucre>
                <Hucre>{x.girisId && faturaAcar ? <Link href={`/stok/giris/${x.girisId}`} className="hover:underline">{kaynakYaz(x)}</Link> : kaynakYaz(x) || "-"}</Hucre>
                <Hucre className={x.kurSorunu ? "text-amber-700" : "text-zinc-500"}>{kurAciklamasi(x) || (x.fiyat === null ? "-" : "TL")}</Hucre>
              </>
            )}
            {siparis && <Hucre className="text-right"><Link href={`/stok/siparis/yeni?urun=${siparis}&tedarikci=${x.tedarikciId}`} className="text-marka hover:underline">Sipariş ver</Link></Hucre>}
          </tr>
        ))}
      </Tablo>
    </section>
  );
}
