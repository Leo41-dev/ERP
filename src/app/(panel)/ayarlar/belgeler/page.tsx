import type { BelgeTur } from "@prisma/client";
import { Alan, Girdi, Kart } from "@/components/ui";
import { BELGE_TUR_AD, belgeNoBicimle, siradakiNo } from "@/lib/belgeSeriHesap";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { belgeSeriKaydet } from "../eylem";
import { AyarFormu } from "../Formlar";

export const metadata = { title: "Ayarlar · Belge serileri" };

const VARSAYILAN: Record<BelgeTur, string> = { SATIS: "SAT", MUSTERI_SIPARISI: "MSP", TEKLIF: "TKL", TAHSILAT: "THS", IADE: "IAD", SERVIS: "SRV", TEDIYE: "TDY", MAL_KABUL: "MKB", ALIS_IADE: "AIA", GIDER_PUSULASI: "GP", SATINALMA_SIPARISI: "SIP", KUR_FARKI: "KRF", DEPO_TRANSFER: "TRF", IRSALIYE: "IRS", PERSONEL_ODEME: "PRS", CARI_FISI: "CFS" };

export default async function BelgeSerileri() {
  const k = await yetkiIste("ayarlar");
  const kayitlar = await db.belgeSerisi.findMany();
  const yil = new Date().getFullYear();
  const turler = (Object.keys(BELGE_TUR_AD) as BelgeTur[]).filter((t) => t !== "DEPO_TRANSFER" || k.cokluDepo);
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">
        Her belge türü kendi sırasıyla numaralanır: önek + (yıl) + sıra, ör. SAT{yil}000001. Eski programdan devam etmek için son kullanılan numarayı yazın.
        Yıllık seride sıra her yıl 1&apos;den başlar. Numara belge kaydedilirken verilir; iptal edilen belgenin numarası boşa çıkmaz, belge iptal olarak durur.
        Bu numaralar iç belgeler içindir; e-fatura numarasını entegratör verir.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {turler.map((tur) => {
          const s = kayitlar.find((x) => x.tur === tur) ?? { onEk: VARSAYILAN[tur], yilli: true, basamak: 6, sonNo: 0, yil: null };
          const ornek = belgeNoBicimle(s, yil, siradakiNo(s, yil));
          return (
            <Kart key={tur} baslik={BELGE_TUR_AD[tur]} sag={<span className="text-xs text-zinc-500">Sıradaki: <b className="text-zinc-800">{ornek}</b></span>}>
              <AyarFormu eylem={belgeSeriKaydet.bind(null, tur)} buton="Kaydet" className="grid grid-cols-2 items-end gap-3 md:grid-cols-4">
                <Alan etiket="Önek"><Girdi name="onEk" defaultValue={s.onEk} maxLength={10} /></Alan>
                <Alan etiket="Basamak"><Girdi name="basamak" type="number" min={1} max={12} defaultValue={s.basamak} /></Alan>
                <Alan etiket="Son numara"><Girdi name="sonNo" type="number" min={0} defaultValue={s.yilli && s.yil !== null && s.yil !== yil ? 0 : s.sonNo} /></Alan>
                <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="yilli" defaultChecked={s.yilli} /> Yıl eklensin</label>
              </AyarFormu>
            </Kart>
          );
        })}
      </div>
    </>
  );
}
