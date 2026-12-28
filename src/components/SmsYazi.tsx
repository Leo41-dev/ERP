"use client";
import { useRef } from "react";
import { MetinAlani } from "@/components/ui";
import { SMS_ALAN_ADLARI, sablonDoldur, smsBoyu, smsTemizle, type SmsAlanlari } from "@/lib/sms/metin";

const boyYaz = (m: string) => { const b = smsBoyu(m); return `${b.karakter} karakter, ${b.adet} SMS`; };

/** SMS metni kutusu: düğmeyle imlecin olduğu yere bilgi ekler, altında müşterinin göreceği hali ve kaç SMS tuttuğu */
export function SmsYazi({ name, deger, yaz, alanlar, turkce, hata, etiket, placeholder, soluk }: { name: string; deger: string; yaz: (s: string) => void; alanlar: SmsAlanlari; turkce: boolean; hata: string | null; etiket: string; placeholder?: string; soluk?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const ekle = (a: string) => {
    const t = ref.current!;
    const bas = t.selectionStart, yer = `{${a}}`;
    yaz(deger.slice(0, bas) + yer + deger.slice(t.selectionEnd));
    requestAnimationFrame(() => { t.focus(); t.setSelectionRange(bas + yer.length, bas + yer.length); });
  };
  const dolu = sablonDoldur(deger.trim() || placeholder || "", alanlar);
  const giden = smsTemizle(dolu, turkce);
  return (
    <div className="space-y-1.5">
      <MetinAlani ref={ref} name={name} rows={3} value={deger} placeholder={placeholder} onChange={(e) => yaz(e.target.value)} aria-label={etiket} className={soluk ? "opacity-50" : ""} />
      <details className="text-xs">
        <summary className="cursor-pointer text-blue-700">Bilgi ekle</summary>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {SMS_ALAN_ADLARI.map((a) => <button key={a} type="button" onClick={() => ekle(a)} className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-zinc-700 hover:bg-zinc-50">{a}</button>)}
        </div>
      </details>
      {hata ? <p className="text-xs text-red-600">{hata}</p> : giden && (
        <p className="text-xs text-zinc-500">
          <span className="block text-zinc-700">{giden}</span>
          {boyYaz(giden)}{turkce && smsBoyu(giden).turkce && <> · Türkçe harfsiz {boyYaz(smsTemizle(dolu, false))}</>}
        </p>
      )}
    </div>
  );
}
