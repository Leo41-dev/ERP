"use client";
import { useActionState, useState, useTransition } from "react";
import { sifirlamadan } from "@/components/form";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu } from "@/components/ui";
import { vadeKaydet, type SatisDurum } from "../eylem";

type Eylem = (d: SatisDurum, f: FormData) => Promise<SatisDurum>;

export function IptalFormu({ eylem, servisli, irsaliyeli }: { eylem: Eylem; servisli?: boolean; irsaliyeli?: boolean }) {
  const [d, gonder, bekliyor] = useActionState(eylem, undefined);
  return (
    <form action={gonder} className="space-y-2">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="İptal nedeni"><Girdi name="neden" required /></Alan>
      <Buton tur="tehlike" disabled={bekliyor} onClick={(e) => { if (!confirm(servisli ? "Satış iptal edilsin mi? Servis kaydı yeniden \"Teslime hazır\" olur; kullanılan parçalar ve varsa kapora kayıtta kalır." : irsaliyeli ? "Satış iptal edilsin mi? İrsaliyeyle önceden giden mal müşteride sayılır, stoğa dönmez; geri geldiyse sonra irsaliyede \"Mal geri geldi\"ye basın." : "Satış iptal edilsin mi? Araç ve ürünler stoğa döner.")) e.preventDefault(); }}>Satışı iptal et</Buton>
    </form>
  );
}

export function FaturaFormu({ eylem }: { eylem: Eylem }) {
  const [d, gonder, bekliyor] = useActionState(eylem, undefined);
  return (
    <form action={gonder} className="space-y-2">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Fatura no"><Girdi name="faturaNo" required className="uppercase" /></Alan>
      <Alan etiket="Fatura tarihi (boşsa bugün)"><Girdi name="faturaTarihi" type="date" /></Alan>
      <Buton disabled={bekliyor}>Faturalandı olarak işaretle</Buton>
    </form>
  );
}

/** Satışın KDV'li fişi (yazar kasa / POS) verilmişse fatura beklemesin diye tek düğmeyle kapatır; yanlışsa karttan geri alınır */
export function FisVerildi({ eylem }: { eylem: () => Promise<{ hata?: string }> }) {
  const [bekliyor, baslat] = useTransition();
  const [hata, setHata] = useState<string>();
  return (
    <div className="mt-3 space-y-2 border-t border-zinc-100 pt-3">
      <HataKutusu mesaj={hata} />
      <Buton type="button" tur="ikincil" disabled={bekliyor} onClick={() => confirm("Bu satışa KDV'li fiş verildiği işaretlensin mi? Fatura kesilmez, satış listeden çıkar.") && baslat(async () => setHata((await eylem()).hata))}>{bekliyor ? "İşleniyor..." : "KDV'li fişi verildi"}</Buton>
    </div>
  );
}

/** Satış kartındaki vade satırı */
export function VadeDegistir({ id, vade, satisGunu }: { id: number; vade: string; satisGunu: string }) {
  return (
    <AcilirPencere tur="yazi" dugme={vade ? "Değiştir" : "Vade yaz"} dugmeSinif="text-xs text-zinc-600 hover:underline" baslik="Vade" genislik="dar">
      <VadeFormu id={id} vade={vade} satisGunu={satisGunu} />
    </AcilirPencere>
  );
}

function VadeFormu({ id, vade, satisGunu }: { id: number; vade: string; satisGunu: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(vadeKaydet.bind(null, id));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Kalan tutarın vadesi (kaldırmak için boş bırakın)" hata={d?.hatalar?.vade}><Girdi name="vade" type="date" defaultValue={vade} min={satisGunu} /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

export function TeslimKontrolFormu({ eylem, maddeler, kontrolEden }: { eylem: Eylem; maddeler: { id: number; ad: string; tamam: boolean }[]; kontrolEden: string }) {
  const [d, gonder, bekliyor] = useActionState(eylem, undefined);
  return (
    <form action={gonder} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <ul className="grid gap-1.5 text-sm md:grid-cols-2">
        {maddeler.map((m) => (
          <li key={m.id}><label className="flex items-center gap-2"><input type="checkbox" name={`madde_${m.id}`} defaultChecked={m.tamam} /> {m.ad}</label></li>
        ))}
      </ul>
      <div className="flex items-end gap-2">
        <Alan etiket="Kontrol eden"><Girdi name="kontrolEden" defaultValue={kontrolEden} required /></Alan>
        <Buton tur="ikincil" disabled={bekliyor}>Kaydet</Buton>
      </div>
    </form>
  );
}
