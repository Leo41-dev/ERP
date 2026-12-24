"use client";
import { useState, useTransition } from "react";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { AyarFormu } from "../../ayarlar/Formlar";
import { adimIsaretle, asamayaAl, gorusmeNotuEkle, hatirlatmaKaydet, surecDevret, surecKapat, surecYenidenAc } from "../eylem";

export function AdimKutusu({ surecId, adimId, ad, tamam, kapali }: { surecId: number; adimId: number; ad: string; tamam: boolean; kapali: boolean }) {
  const [bekliyor, basla] = useTransition();
  return <input type="checkbox" checked={tamam} disabled={bekliyor || kapali} onChange={() => basla(() => adimIsaretle(surecId, adimId))} aria-label={ad} className="mt-0.5 h-4 w-4 accent-green-700" />;
}

/** Sıradaki iş elle işaretlenen bir adımsa: kutu aramadan tek düğmeyle tamamlanır */
export function AdimDugmesi({ surecId, adimId }: { surecId: number; adimId: number }) {
  const [bekliyor, basla] = useTransition();
  return <Buton type="button" disabled={bekliyor} onClick={() => basla(() => adimIsaretle(surecId, adimId))}>Yapıldı</Buton>;
}

export function AsamaFormu({ id, asamalar, bulunulan, nedenli }: { id: number; asamalar: { id: number; ad: string }[]; bulunulan: number; nedenli: boolean }) {
  return (
    <AyarFormu eylem={asamayaAl.bind(null, id)} buton="Taşı">
      <Secim key={bulunulan} name="asamaId" defaultValue={asamalar[bulunulan + 1]?.id ?? asamalar[bulunulan]?.id} className="!w-auto flex-1" aria-label="Aşama">
        {asamalar.map((a, i) => <option key={a.id} value={a.id}>{a.ad}{i === bulunulan ? " (şu an)" : ""}</option>)}
      </Secim>
      {nedenli && <Girdi name="neden" placeholder="Eksik adım varsa neden" aria-label="Neden" />}
    </AyarFormu>
  );
}

export function HatirlatmaFormu({ id, tarih, not }: { id: number; tarih: string; not: string }) {
  return (
    <AyarFormu eylem={hatirlatmaKaydet.bind(null, id)} buton="Kaydet">
      <Girdi name="sonrakiTarih" type="date" defaultValue={tarih} className="!w-40" aria-label="Tarih" />
      <Girdi name="sonrakiNot" defaultValue={not} placeholder="Ne yapılacak" className="!w-auto min-w-40 flex-1" aria-label="Ne yapılacak" />
    </AyarFormu>
  );
}

/** Hatırlatılan iş yapıldı: tarih ve not kalkar, geçmişte kalır */
export function HatirlatmaBitti({ id }: { id: number }) {
  const [bekliyor, basla] = useTransition();
  return <button type="button" disabled={bekliyor} onClick={() => basla(async () => { await hatirlatmaKaydet(id, undefined, new FormData()); })} className="text-sm text-zinc-600 hover:underline disabled:opacity-50">Yapıldı, kaldır</button>;
}

export function NotFormu({ id }: { id: number }) {
  return (
    <AyarFormu eylem={gorusmeNotuEkle.bind(null, id)} buton="Not ekle">
      <Girdi name="gorusmeNotu" placeholder="Görüşme notu" className="!w-auto flex-1" required aria-label="Görüşme notu" />
    </AyarFormu>
  );
}

export function DevirFormu({ id, kisiler }: { id: number; kisiler: { id: number; adSoyad: string }[] }) {
  return (
    <AyarFormu eylem={surecDevret.bind(null, id)} buton="Devret">
      <Secim name="saticiId" className="!w-auto flex-1" required aria-label="Personel"><option value="">Personel seçin</option>{kisiler.map((x) => <option key={x.id} value={x.id}>{x.adSoyad}</option>)}</Secim>
    </AyarFormu>
  );
}

export function KapatFormu({ id, durum, nedenler, eksikler }: { id: number; durum: "TAMAMLANDI" | "KAYBEDILDI"; nedenler: string[]; eksikler: string[] }) {
  const [d, gonder, bekliyor] = useFormEylemi(surecKapat.bind(null, id, durum));
  const [secim, setSecim] = useState("");
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.hata} />
      {durum === "KAYBEDILDI" ? (
        <>
          <Alan etiket="Neden olmadı">
            <Secim name="neden" value={secim} onChange={(e) => setSecim(e.target.value)} required><option value="">Seçin</option>{nedenler.map((x) => <option key={x}>{x}</option>)}<option>Diğer</option></Secim>
          </Alan>
          <Alan etiket={secim === "Diğer" ? "Açıklama" : "Açıklama (isteğe bağlı)"}><Girdi name="ayrinti" required={secim === "Diğer"} /></Alan>
        </>
      ) : eksikler.length ? (
        <>
          <p className="text-sm text-amber-800">Eksik zorunlu adımlar: {eksikler.join(", ")}</p>
          <Alan etiket="Yine de kapatma nedeni"><Girdi name="neden" required /></Alan>
        </>
      ) : <p className="text-sm text-zinc-600">Bütün zorunlu adımlar tamam. Müşteri listeden kalkar, kayıtları kalır.</p>}
      <FormAlt><Buton tur={durum === "KAYBEDILDI" ? "tehlike" : "ana"} disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : durum === "KAYBEDILDI" ? "Kaybedildi olarak kapat" : "Süreci tamamla"}</Buton></FormAlt>
    </form>
  );
}

export function YenidenAc({ id }: { id: number }) {
  const [bekliyor, basla] = useTransition();
  return <Buton tur="ikincil" disabled={bekliyor} onClick={() => basla(() => surecYenidenAc(id))}>Yeniden aç</Buton>;
}
