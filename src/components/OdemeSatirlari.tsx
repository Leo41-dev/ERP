"use client";
import { Buton, Girdi, Secim } from "@/components/ui";
import type { OdemeHesaplari } from "@/lib/finans";
import { HESAPSIZ, uygunHesaplar } from "@/lib/hesapBolum";

/** yontem: ödeme tanımının numarası */
export type Odeme = { anahtar: number; yontem: string; tutar: string; taksit: string; vade: string; aciklama: string; hesap?: string; evrakNo?: string; banka?: string; kesideci?: string };
/** Yöntem boş gelir: hangi yöntemle ödendiğini kaydeden seçer, program kendiliğinden "Nakit" yazmaz */
export const yeniOdeme = (tutar = ""): Odeme => ({ anahtar: Date.now() + Math.random(), yontem: "", tutar, taksit: "", vade: "", aciklama: "" });

// dar sütunda satıra iki kutu, geniş ekranda hepsi yan yana
const KUTU = "!w-auto min-w-32 flex-1 basis-36";

/**
 * Satış ve tahsilat formlarındaki ödeme satırları. Yöntem seçilene kadar yalnız yöntem ve tutar görünür; taksit yalnız kartta,
 * vade yalnız senet/çekte çıkar. Görünmeyen alan da gizli gönderilir, yoksa satırlar birbirine kayar.
 * Yöntemler Ayarlar → Finans'ta tanımlanır. Paranın gireceği hesap, yönteme uyanlar arasından seçilir (boşsa yöntemin varsayılanı; yöntem değişince seçim sıfırlanır); senet ve çek portföyde bekler.
 * kalan: yöntem seçilince, tutarı boş satıra yazılacak tutar.
 */
export function OdemeSatirlari({ odemeler, guncelle, sil, hesaplar, kalan = 0 }: { kalan?: number; odemeler: Odeme[]; guncelle: (anahtar: number, d: Partial<Odeme>) => void; sil: (anahtar: number) => void; hesaplar: OdemeHesaplari }) {
  const hesapli = hesaplar.hesaplar.length > 0;
  return (
    <div className="@container space-y-2">
      {odemeler.map((o) => {
        const yontem = hesaplar.yontemler.find((y) => String(y.id) === o.yontem);
        const kart = yontem?.tur === "KART";
        const vadeli = yontem?.tur === "SENET" || yontem?.tur === "CEK";
        const uygun = uygunHesaplar(hesaplar.hesaplar, yontem?.tur);
        const hesap = uygun.some((h) => String(h.id) === o.hesap) || (o.hesap === HESAPSIZ && !yontem?.hesapId) ? o.hesap : String(yontem?.hesapId ?? "");
        // hesabı olmayan ödeme kasa ve bankada görünmez: uygun hesap varsa sunucu seçtirir, yoksa yalnız uyarılır
        const hesapsiz = !!yontem && !vadeli && !hesap;
        return (
          <div key={o.anahtar} className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Secim name="odeme_yontem" value={o.yontem} onChange={(e) => guncelle(o.anahtar, { yontem: e.target.value, hesap: "", ...(e.target.value && !o.tutar.trim() && kalan >= 0.01 ? { tutar: String(Math.round(kalan * 100) / 100).replace(".", ",") } : {}) })} aria-label="Ödeme yöntemi" className={`${KUTU} ${!yontem && o.tutar.trim() ? "!border-amber-500" : ""}`}>
              <option value="">Yöntem seçin</option>
              {hesaplar.yontemler.map((y) => <option key={y.id} value={y.id}>{y.ad}</option>)}
            </Secim>
            <Girdi name="odeme_tutar" inputMode="decimal" placeholder="Tutar" value={o.tutar} onChange={(e) => guncelle(o.anahtar, { tutar: e.target.value })} aria-label="Tutar" className={KUTU} />
            {kart ? <Girdi name="odeme_taksit" inputMode="numeric" placeholder="Taksit (tekse boş)" value={o.taksit} onChange={(e) => guncelle(o.anahtar, { taksit: e.target.value })} aria-label="Taksit" className={KUTU} /> : <input type="hidden" name="odeme_taksit" value="" />}
            {vadeli ? <Girdi name="odeme_vade" type="date" value={o.vade} onChange={(e) => guncelle(o.anahtar, { vade: e.target.value })} aria-label="Vade" title="Senet / çek vadesi" className={KUTU} /> : <input type="hidden" name="odeme_vade" value="" />}
            {hesapli && (yontem && !vadeli ? (
              <Secim name="odeme_hesap" value={hesap} onChange={(e) => guncelle(o.anahtar, { hesap: e.target.value })} aria-label="Paranın girdiği hesap" title="Paranın girdiği hesap" className={`${KUTU} ${hesapsiz ? "!border-amber-500" : ""}`}>
                {!yontem.hesapId && <option value="">{uygun.length ? "Hesap seçin" : "Bu yönteme uygun hesap yok"}</option>}
                {uygun.map((h) => <option key={h.id} value={h.id}>{h.ad}</option>)}
                {!yontem.hesapId && uygun.length > 0 && <option value={HESAPSIZ}>Hesaba işlenmesin</option>}
              </Secim>
            ) : <input type="hidden" name="odeme_hesap" value="" />)}
            {yontem ? <Girdi name="odeme_aciklama" placeholder={vadeli ? "Açıklama (tahsil edilene kadar portföyde bekler)" : "Açıklama (isteğe bağlı)"} value={o.aciklama} onChange={(e) => guncelle(o.anahtar, { aciklama: e.target.value })} aria-label="Açıklama" className={KUTU} /> : <input type="hidden" name="odeme_aciklama" value={o.aciklama} />}
            {odemeler.length > 1 && <Buton type="button" tur="ikincil" onClick={() => sil(o.anahtar)}>Sil</Buton>}
          </div>
          {yontem && !vadeli && ((hesapsiz && !uygun.length) || hesap === HESAPSIZ) && <p className="text-xs text-amber-700">Bu ödeme müşterinin hesabına yazılır ama hiçbir kasa ya da banka hesabında görünmez.</p>}
          {vadeli ? (
            <div className="grid grid-cols-1 gap-2 border-l-2 border-zinc-200 pl-3 @md:grid-cols-3">
              <Girdi name="odeme_evrakno" placeholder={yontem.tur === "CEK" ? "Çek no" : "Senet no"} value={o.evrakNo ?? ""} onChange={(e) => guncelle(o.anahtar, { evrakNo: e.target.value })} aria-label="Çek / senet no" maxLength={100} />
              <Girdi name="odeme_banka" placeholder={yontem.tur === "CEK" ? "Bankası ve şubesi" : "Ödeme yeri (varsa)"} value={o.banka ?? ""} onChange={(e) => guncelle(o.anahtar, { banka: e.target.value })} aria-label="Banka ve şube" maxLength={100} />
              <Girdi name="odeme_kesideci" placeholder="Asıl borçlu (müşteriden farklıysa)" value={o.kesideci ?? ""} onChange={(e) => guncelle(o.anahtar, { kesideci: e.target.value })} aria-label="Asıl borçlu" maxLength={100} />
            </div>
          ) : ["evrakno", "banka", "kesideci"].map((a) => <input key={a} type="hidden" name={`odeme_${a}`} value="" />)}
          </div>
        );
      })}
    </div>
  );
}
