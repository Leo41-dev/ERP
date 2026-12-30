"use client";
import { Buton, Girdi, Secim } from "@/components/ui";
import type { OdemeHesaplari } from "@/lib/finans";

/** yontem: ödeme tanımının numarası */
export type Odeme = { anahtar: number; yontem: string; tutar: string; taksit: string; vade: string; aciklama: string; hesap?: string; evrakNo?: string; banka?: string; kesideci?: string };
/** Yöntem boş gelir: hangi yöntemle ödendiğini kaydeden seçer, program kendiliğinden "Nakit" yazmaz */
export const yeniOdeme = (tutar = ""): Odeme => ({ anahtar: Date.now() + Math.random(), yontem: "", tutar, taksit: "", vade: "", aciklama: "" });

/**
 * Satış ve tahsilat formlarındaki ödeme satırları. Alanlar pasif yapılmaz (readOnly) çünkü pasif alan
 * gönderilmez ve satırlar birbirine kayar. Taksit yalnızca kartta, vade yalnızca senet/çekte doldurulur.
 * Yöntemler Ayarlar → Finans'ta tanımlanır. Paranın gireceği kasa / banka / POS seçilir (boşsa yöntemin varsayılanı); senet ve çek portföyde bekler.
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
        return (
          <div key={o.anahtar} className="space-y-2">
          <div className={`grid grid-cols-2 gap-2 ${hesapli ? "@md:grid-cols-4 @4xl:grid-cols-[9rem_9rem_5rem_9rem_10rem_1fr_auto]" : "@md:grid-cols-4 @3xl:grid-cols-[9rem_9rem_5rem_9rem_1fr_auto]"}`}>
            <Secim name="odeme_yontem" value={o.yontem} onChange={(e) => guncelle(o.anahtar, { yontem: e.target.value, ...(e.target.value && !o.tutar.trim() && kalan >= 0.01 ? { tutar: String(Math.round(kalan * 100) / 100).replace(".", ",") } : {}) })} aria-label="Ödeme yöntemi" className={!yontem && o.tutar.trim() ? "!border-amber-500" : ""}>
              <option value="">Yöntem seçin</option>
              {hesaplar.yontemler.map((y) => <option key={y.id} value={y.id}>{y.ad}</option>)}
            </Secim>
            <Girdi name="odeme_tutar" inputMode="decimal" placeholder="Tutar" value={o.tutar} onChange={(e) => guncelle(o.anahtar, { tutar: e.target.value })} aria-label="Tutar" />
            <Girdi name="odeme_taksit" inputMode="numeric" placeholder="Taksit" readOnly={!kart} value={kart ? o.taksit : ""} onChange={(e) => guncelle(o.anahtar, { taksit: e.target.value })} className={kart ? "" : "bg-zinc-50"} aria-label="Taksit" />
            <Girdi name="odeme_vade" type="date" readOnly={!vadeli} value={vadeli ? o.vade : ""} onChange={(e) => guncelle(o.anahtar, { vade: e.target.value })} className={vadeli ? "" : "bg-zinc-50 text-zinc-400"} aria-label="Vade" title="Senet / çek vadesi" />
            {hesapli &&
              (vadeli ? (
                <span className="self-center text-xs text-zinc-500">
                  <input type="hidden" name="odeme_hesap" value="" />
                  Portföyde bekler
                </span>
              ) : (
                <Secim name="odeme_hesap" value={o.hesap || String(yontem?.hesapId ?? "")} onChange={(e) => guncelle(o.anahtar, { hesap: e.target.value })} aria-label="Hesap">
                  <option value="">Hesap seçilmedi</option>
                  {hesaplar.hesaplar.map((h) => <option key={h.id} value={h.id}>{h.ad}</option>)}
                </Secim>
              ))}
            <Girdi name="odeme_aciklama" placeholder={vadeli ? "Açıklama" : "Banka / POS, açıklama"} value={o.aciklama} onChange={(e) => guncelle(o.anahtar, { aciklama: e.target.value })} aria-label="Açıklama" />
            <Buton type="button" tur="ikincil" onClick={() => sil(o.anahtar)} disabled={odemeler.length === 1}>Sil</Buton>
          </div>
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
