"use client";
import { useActionState, useState } from "react";
import { sifirlamadan } from "@/components/form";
import { Buton, HataKutusu, Hucre, Tablo } from "@/components/ui";
import { iysIslendi } from "./eylem";

export type IysSatiri = { id: number; islem: "ONAY" | "RET"; ad: string; iletisim: string; kanallar: string; tarih: string; son: string; gecti: boolean };

export function IysListesi({ satirlar }: { satirlar: IysSatiri[] }) {
  const [d, gonder, bekliyor] = useActionState(iysIslendi, undefined);
  const [secili, setSecili] = useState<string[]>([]);
  const kodlar = satirlar.map((s) => `${s.id}:${s.islem}`);
  const isaretli = secili.filter((x) => kodlar.includes(x));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.hata} />
      {d?.tamam && <p className="text-sm text-green-700">{d.tamam}</p>}
      <Tablo basliklar={["", "İşlem", "Kişi", "İletişim", "Kanallar", "İzin / ret tarihi", "Son gün"]} bos={!satirlar.length}>
        {satirlar.map((s, i) => (
          <tr key={kodlar[i]}>
            <Hucre><input type="checkbox" name="kayit" value={kodlar[i]} aria-label={`${s.ad} seç`} checked={isaretli.includes(kodlar[i])} onChange={(e) => setSecili((l) => (e.target.checked ? [...l, kodlar[i]] : l.filter((x) => x !== kodlar[i])))} /></Hucre>
            <Hucre className={s.islem === "RET" ? "font-medium text-red-700" : "font-medium"}>{s.islem === "ONAY" ? "Onay ekle" : "Ret bildir"}</Hucre>
            <Hucre>{s.ad}</Hucre><Hucre>{s.iletisim}</Hucre><Hucre>{s.kanallar}</Hucre><Hucre>{s.tarih}</Hucre>
            <Hucre className={s.gecti ? "font-medium text-red-700" : ""}>{s.son}{s.gecti ? " (geçti)" : ""}</Hucre>
          </tr>
        ))}
      </Tablo>
      {satirlar.length > 0 && (
        <div className="flex items-center gap-3">
          <Buton disabled={bekliyor || !isaretli.length}>{isaretli.length ? `${isaretli.length} kaydı işlendi yap` : "İşlendi yap"}</Buton>
          <button type="button" className="text-sm text-zinc-600 hover:underline" onClick={() => setSecili(isaretli.length === kodlar.length ? [] : kodlar)}>{isaretli.length === kodlar.length ? "Seçimi kaldır" : "Hepsini seç"}</button>
        </div>
      )}
    </form>
  );
}
