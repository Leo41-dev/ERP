import { notFound } from "next/navigation";
import { DuzeltmeEngeli } from "@/components/DuzeltmeEngeli";
import { Kart, SayfaBaslik } from "@/components/ui";
import { girisOku } from "@/lib/alisDuzelt";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { DOVIZLI_ENGEL, alisEngeli } from "@/lib/duzeltmeKural";
import { yetkiIste } from "@/lib/oturum";
import { kdvOranlari } from "@/lib/vergi";
import { AlisDuzeltFormu } from "../../AlisDuzeltFormu";

export const metadata = { title: "Alış faturasını düzelt" };
const virgul = (n: unknown) => String(Number(n)).replace(".", ",");

export default async function GirisDuzelt({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("alis.duzelt");
  const id = Number((await params).id);
  const o = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await girisOku(db, id) : null;
  if (!o) notFound();
  const { g } = o, engel = alisEngeli(g);
  return (
    <>
      <SayfaBaslik baslik="Alış faturasını düzelt" aciklama={`Stok girişi ${g.girisNo}`} />
      {engel ? <DuzeltmeEngeli e={engel} /> : (
        <Kart>
          <AlisDuzeltFormu
            bugun={bugunTr()} kdvOranlari={await kdvOranlari(db)}
            kilit={o.kabulden ? `Mal, ${g.malKabuller.map((x) => x.belgeNo).join(", ")} kabulüyle girdi; burada fatura numarası, tarih, vade ve not düzeltilir. Miktar, fiyat ya da tedarikçi yanlışsa faturayı iptal edin (mal stokta kalır) ve doğrusunu kabulden yeniden işleyin.` : o.dovizli ? DOVIZLI_ENGEL : null}
            x={{ tur: "urun", id, iz: o.iz, tedarikci: g.tedarikci && { ...g.tedarikci, telefon: null }, faturaNo: g.faturaNo, tarih: g.tarih.toISOString().slice(0, 10), vade: g.vade?.toISOString().slice(0, 10) ?? "", not: g.not, satirlar: g.kalemler.map((x) => ({ id: x.id, ad: x.urun.ad, miktar: virgul(x.miktar), fiyat: virgul(x.birimFiyat), kdv: String(Number(x.kdvOrani)) })) }}
          />
        </Kart>
      )}
    </>
  );
}
