import Link from "next/link";
import { ListeOzeti, Sayfalar } from "@/components/Liste";
import { BaglantiButon, Etiket, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { telefonGoster } from "@/lib/bicim";
import { BENZER_AD, ORTAK_SINIR, benzerCiftler, type BenzerKart } from "@/lib/cariBirles";
import { kalanKart } from "@/lib/cariBirlesHesap";
import { dilimle, kes, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { FarkliButonu } from "./FarkliButonu";

export const metadata = { title: "Benzer müşteri kartları" };
const YOL = "/musteriler/benzer";

const Satir = ({ c }: { c: BenzerKart }) => (
  <Hucre className="max-w-80 truncate" baslik={c.unvan}>
    <Link href={`/musteriler/${c.id}`} className="font-medium hover:underline">{c.unvan}</Link>
    <span className="block truncate text-xs text-zinc-500">{[`no ${c.id}`, c.telefon && telefonGoster(c.telefon), c.vkn ?? c.tckn, [c.ilce, c.il].filter(Boolean).join("/"), c.adet ? `${c.adet.toLocaleString("tr-TR")} kayıt` : "kaydı yok"].filter(Boolean).join(" · ")}</span>
  </Hucre>
);

export default async function BenzerKartlar({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  await yetkiIste("cari.birlestir");
  const p = await searchParams, hepsi = await benzerCiftler(), d = dilimle(hepsi.length, p.sayfa);
  return (
    <>
      <SayfaBaslik baslik="Benzer müşteri kartları" aciklama={`Aynı müşteriye açılmış olabilecek kartlar. Program kendiliğinden birleştirmez; karşılaştırıp siz karar verirsiniz. ${ORTAK_SINIR} karttan çoğunda geçen telefon ve ad sayılmaz.`} sag={<BaglantiButon href="/musteriler" tur="ikincil">Müşteriler</BaglantiButon>} />
      <ListeOzeti d={d} birim="çift" />
      <Tablo basliklar={["Kalması önerilen kart", "Öbür kart", "Benzerlik", ""]} bos={!hepsi.length}>
        {kes(hepsi, d).map((x) => {
          const [kalan, kapanan] = kalanKart(x.a, x.b);
          return (
            <tr key={`${x.a.id}-${x.b.id}`} className="hover:bg-zinc-50">
              <Satir c={kalan} />
              <Satir c={kapanan} />
              <Hucre><div className="flex flex-wrap gap-1.5">{x.nedenler.map((n) => <Etiket key={n} renk={n === "KIMLIK" ? "yesil" : "gri"}>{BENZER_AD[n]}</Etiket>)}</div></Hucre>
              <Hucre><div className="flex items-center justify-end gap-4"><FarkliButonu a={x.a.id} b={x.b.id} /><BaglantiButon prefetch={false} tur="ikincil" href={`/musteriler/${kalan.id}/birlestir?diger=${kapanan.id}`}>Karşılaştır</BaglantiButon></div></Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol={YOL} p={p} d={d} />
    </>
  );
}
