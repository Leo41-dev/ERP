"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { kes, ozetGetir, sonucSorgula, tazele } from "@/app/(panel)/efatura/giden/eylem";
import type { KesimOzeti, Sonuc } from "@/lib/efatura/gonder";
import type { BelgeKaynagi } from "@/lib/efatura/kaynak";
import { AcilirPencere, FormAlt, usePencere } from "./Pencere";
import { Buton, HataKutusu } from "./ui";

const para = (n: number, pb: string) => n.toLocaleString("tr-TR", { style: "currency", currency: pb });
const Liste = ({ satirlar, sinif }: { satirlar?: string[]; sinif: string }) => (satirlar?.length ? <ul className={`list-disc space-y-1 rounded-md py-2 pl-7 pr-3 text-sm ${sinif}`}>{satirlar.map((x) => <li key={x}>{x}</li>)}</ul> : null);

/** Gerçek fatura: pencere alıcıyı, belge türünü ve tutarı gösterir; fatura ancak buradaki düğmeyle kesilir */
export function FaturaKes({ kaynak, dugme }: { kaynak: BelgeKaynagi; dugme: string }) {
  return (
    <AcilirPencere dugme={dugme} baslik={dugme} genislik="dar" kilitli>
      <KesimFormu kaynak={kaynak} />
    </AcilirPencere>
  );
}

function KesimFormu({ kaynak }: { kaynak: BelgeKaynagi }) {
  const { tur, id } = kaynak;
  const p = usePencere();
  const [ozet, setOzet] = useState<KesimOzeti | { hata: string } | null>(null);
  const [sonuc, setSonuc] = useState<Sonuc | null>(null);
  const [dikkat, setDikkat] = useState(false);
  const [eposta, setEposta] = useState(true);
  const [bekliyor, basla] = useTransition();
  useEffect(() => {
    let acik = true;
    ozetGetir({ tur, id }).then((x) => { if (acik) setOzet(x); }, () => { if (acik) setOzet({ hata: "Fatura bilgileri alınamadı; pencereyi kapatıp yeniden açın." }); });
    return () => { acik = false; };
  }, [tur, id]);
  if (!ozet) return <p className="text-sm text-zinc-600">Fatura hazırlanıyor, alıcının mükellefiyeti sorgulanıyor…</p>;
  if ("hata" in ozet) return <HataKutusu mesaj={ozet.hata} />;
  const hata = sonuc && "hata" in sonuc ? sonuc : null;
  const gonder = () => basla(async () => {
    try {
      const s = await kes({ tur, id }, { eArsiv: ozet.eArsiv, tutar: ozet.tutar, dikkat, eposta });
      setSonuc(s);
      if ("mesaj" in s) p?.bitir({ mesaj: s.mesaj, baglantilar: [{ ad: "Fatura görüntüsü (PDF)", href: `/efatura/giden/${s.belgeId}/pdf`, yeniSekme: true }] });
    } catch {
      setSonuc({ hata: "Program yanıt vermedi, fatura kesilmiş olabilir. Pencereyi kapatıp Fatura bölümündeki duruma bakın; yeniden kesmeyin." });
    }
  });
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[8rem_1fr] gap-2 text-sm">
        <dt className="text-zinc-500">Belge</dt><dd className="font-medium">{ozet.iade ? "İade faturası, " : ""}{ozet.eArsiv ? "e-Arşiv (alıcı e-Fatura mükellefi değil)" : "e-Fatura (alıcı e-Fatura mükellefi)"}</dd>
        <dt className="text-zinc-500">Alıcı</dt><dd>{ozet.alici}<span className="block text-xs text-zinc-500">{ozet.aliciNo ?? "Kimlik numarası yok"}</span></dd>
        <dt className="text-zinc-500">Fatura tutarı</dt><dd className="font-semibold tabular-nums">{para(ozet.tutar, ozet.paraBirimi)}</dd>
        {ozet.odenecek !== ozet.tutar && (<><dt className="text-zinc-500">Ödenecek</dt><dd className="tabular-nums">{para(ozet.odenecek, ozet.paraBirimi)} (tevkifat düşülmüş)</dd></>)}
      </dl>
      {ozet.engeller.length > 0 ? (
        <>
          <p className="text-sm font-medium text-red-800">Fatura kesilmeden önce düzeltilecekler:</p>
          <Liste satirlar={ozet.engeller} sinif="bg-red-50 text-red-800" />
        </>
      ) : (
        <>
          {ozet.eArsiv && ozet.eposta && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={eposta} onChange={(e) => setEposta(e.target.checked)} /> Fatura {ozet.eposta} adresine e-postayla gönderilsin</label>}
          {ozet.dikkat.length > 0 && (
            <label className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900"><input type="checkbox" className="mt-0.5" checked={dikkat} onChange={(e) => setDikkat(e.target.checked)} /><span>{ozet.dikkat.join(" ")} Böyle kesilsin.</span></label>
          )}
          <p className="text-sm text-zinc-600">Gerçek fatura kesilir ve GİB&apos;e bildirilir. Kesilen fatura silinemez, yalnız iptal edilebilir.</p>
        </>
      )}
      <HataKutusu mesaj={hata?.hata} />
      <Liste satirlar={hata?.denetim} sinif="bg-red-50 text-red-800" />
      <FormAlt>{!ozet.engeller.length && <Buton type="button" onClick={gonder} disabled={bekliyor || !!sonuc || (ozet.dikkat.length > 0 && !dikkat)}>{bekliyor ? "Gönderiliyor, kapatmayın…" : "Faturayı kes"}</Buton>}</FormAlt>
    </div>
  );
}

/** Yanıtı alınamamış gönderimde sonucu sorar; kesilmiş faturada durumu tazeler */
export function DurumDugmesi({ id, sonucsuz }: { id: number; sonucsuz: boolean }) {
  const [mesaj, setMesaj] = useState<{ metin: string; hata: boolean } | null>(null);
  const [bekliyor, basla] = useTransition();
  const sor = () => basla(async () => {
    if (sonucsuz) {
      const s = await sonucSorgula(id);
      setMesaj("hata" in s ? { metin: s.hata, hata: true } : { metin: s.mesaj, hata: false });
    } else {
      const s = await tazele(id);
      setMesaj(s.hata ? { metin: s.hata, hata: true } : { metin: s.degisen ? "Durum güncellendi." : "Durum değişmedi.", hata: false });
    }
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={sor} disabled={bekliyor} className="text-sm text-zinc-700 underline disabled:opacity-50">{bekliyor ? "Soruluyor…" : sonucsuz ? "Sonucu sorgula" : "Durumu yenile"}</button>
      {mesaj && <span className={`text-xs ${mesaj.hata ? "text-red-700" : "text-green-700"}`}>{mesaj.metin}</span>}
    </span>
  );
}

/** Ekran açılınca bekleyen faturaların durumunu arka planda tazeler; hiçbir şey göstermez */
export function DurumTazele() {
  const router = useRouter();
  useEffect(() => {
    tazele().then((s) => { if (s.degisen) router.refresh(); }, () => {});
  }, [router]);
  return null;
}
