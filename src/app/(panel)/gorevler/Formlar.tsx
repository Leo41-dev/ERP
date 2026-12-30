"use client";
import { useState, useTransition, type FormEvent } from "react";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { AcilirPencere, FormAlt, useBildir, useFormEylemi, usePencere } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, MetinAlani, Secim } from "@/components/ui";
import { gorevAc, gorevBitir, gorevIptal, gorevKaydet, type GorevDurum } from "./eylem";

export type GorevVerisi = { id: number; iz: string; konu: string; aciklama: string | null; sonGun: string; kisiId: number };
type Kisi = { id: number; adSoyad: string };
const BAG = "text-xs text-blue-700 hover:underline";

/** kisiler boşsa kişi yalnız kendine görev yazar. servis: görev bir servis kaydı için veriliyorsa müşterisi oradan gelir */
export function GorevFormu({ g, benim, kisiler, cari, cariSecer, servis }: { g?: GorevVerisi; benim: number; kisiler: Kisi[]; cari?: CariBulunan | null; cariSecer: boolean; servis?: { id: number; ad: string } | null }) {
  const [d, gonder, bekliyor] = useFormEylemi<NonNullable<GorevDurum>>(gorevKaydet.bind(null, g?.id ?? null));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      {g && <input type="hidden" name="iz" value={g.iz} />}
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Yapılacak iş" hata={h.konu}><Girdi name="konu" defaultValue={g?.konu} maxLength={200} required autoFocus placeholder="Ör. Yedek parça siparişini takip et" /></Alan>
      <div className="grid gap-3 sm:grid-cols-2">
        {kisiler.length > 0 && <Alan etiket="Kime"><Secim name="kisiId" defaultValue={String(g?.kisiId ?? benim)}>{kisiler.map((x) => <option key={x.id} value={x.id}>{x.adSoyad}{x.id === benim ? " (ben)" : ""}</option>)}</Secim></Alan>}
        <Alan etiket="Son gün (isteğe bağlı)" hata={h.sonGun}><Girdi type="date" name="sonGun" defaultValue={g?.sonGun} /></Alan>
      </div>
      <Alan etiket="Açıklama (isteğe bağlı)"><MetinAlani name="aciklama" rows={3} maxLength={2000} defaultValue={g?.aciklama ?? ""} /></Alan>
      {servis ? <><input type="hidden" name="servisId" value={servis.id} /><p className="text-sm text-zinc-600">{servis.ad}{cari && ` · ${cari.unvan}`}</p></>
        : cariSecer ? <CariSecici etiket="Müşteri (isteğe bağlı)" ilk={cari} />
        : cari && <><input type="hidden" name="cariId" value={cari.id} /><p className="text-sm text-zinc-600">{cari.unvan}</p></>}
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

/**
 * Biten ya da açılan görevin düğmesi ekrandan kalktığı için sonuç formun durumundan değil çağrının kendisinden izlenir;
 * yoksa pencere kapanmadan form kaybolur.
 */
function useIslem(eylem: (d: GorevDurum, f: FormData) => Promise<GorevDurum>) {
  const p = usePencere(), bildir = useBildir();
  const [hata, setHata] = useState("");
  const [bekliyor, basla] = useTransition();
  const gonder = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    f.set("pencere", "1");
    basla(async () => {
      const r = await eylem(undefined, f);
      if (r?.bitti) (p?.bitir ?? bildir)(r.bitti);
      else setHata(r?.genel ?? "");
    });
  };
  return { gonder, hata, bekliyor };
}

export function BitirFormu({ id }: { id: number }) {
  const { gonder, hata, bekliyor } = useIslem(gorevBitir.bind(null, id));
  return (
    <form onSubmit={gonder} className="space-y-3">
      <HataKutusu mesaj={hata} />
      <Alan etiket="Ne yapıldı? (isteğe bağlı)"><Girdi name="sonuc" maxLength={1000} placeholder="Ör. Arandı, yarın gelecek" /></Alan>
      <FormAlt><Buton disabled={bekliyor}>Yapıldı</Buton></FormAlt>
    </form>
  );
}
export const GorevBitir = ({ id, konu }: { id: number; konu: string }) => <AcilirPencere tur="yazi" dugme="Yapıldı" dugmeSinif="text-xs font-medium text-green-700 hover:underline" genislik="dar" baslik={konu}><BitirFormu id={id} /></AcilirPencere>;
export const GorevIptal = ({ id }: { id: number }) => <NedenPenceresi baslik="Görev iptali" aciklama="Görev kişinin iş takibinden kalkar, kaydı listede kalır." eylem={(n) => gorevIptal(id, n)} bitti="Görev iptal edildi." />;

export function GorevAc({ id }: { id: number }) {
  const { gonder, hata, bekliyor } = useIslem(gorevAc.bind(null, id));
  return <form onSubmit={gonder} className="inline"><button disabled={bekliyor} className={BAG}>Yeniden aç</button>{hata && <span className="ml-2 text-xs text-red-700">{hata}</span>}</form>;
}
