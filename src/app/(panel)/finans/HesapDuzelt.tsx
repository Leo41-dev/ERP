import type { FinansHesabi } from "@prisma/client";
import { AcilirPencere } from "@/components/Pencere";
import { kayitIzi } from "@/lib/duzeltme";
import { bolumTurleri } from "@/lib/hesapBolum";
import { hesapKaydet } from "./eylem";
import { HesapFormu } from "./Formlar";

/** Kayıtlı kasa ya da banka hesabını düzeltme düğmesi. Yalnız finans.duzelt yetkisi olana gösterilir. */
export function HesapDuzelt({ h, firmalar, bugun, satir = false }: { h: FinansHesabi; firmalar: { id: number; unvan: string }[]; bugun: string; satir?: boolean }) {
  return (
    <AcilirPencere dugme="Düzelt" tur={satir ? "yazi" : "ikincil"} dugmeSinif={satir ? "rounded border border-zinc-300 px-2 py-0.5 text-xs hover:bg-zinc-50" : undefined} baslik={`${h.ad}: bilgileri düzelt`}>
      <HesapFormu
        eylem={hesapKaydet.bind(null, h.id)}
        turler={[...bolumTurleri("kasa"), ...bolumTurleri("banka")]}
        firmalar={firmalar}
        bugun={bugun}
        hesap={{
          iz: kayitIzi(h), ad: h.ad, tur: h.tur, firmaId: h.firmaId, banka: h.banka, sube: h.sube, hesapNo: h.hesapNo, iban: h.iban, paraBirimi: h.paraBirimi,
          acilisBakiye: Number(h.acilisBakiye), acilisTarihi: h.acilisTarihi.toISOString().slice(0, 10), aciklama: h.aciklama, aktif: h.aktif,
        }}
      />
    </AcilirPencere>
  );
}
