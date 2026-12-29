"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { AcilirPencere, FormAlt, usePencere } from "@/components/Pencere";
import { Alan, Buton, Etiket, Girdi, HataKutusu, Hucre, Tablo } from "@/components/ui";
import type { IrsaliyeOzeti, IrsaliyeSonucu } from "@/lib/efatura/irsaliyeGonder";
import { eGonder, eOzet, eSonucSorgula, eTazele, satisaBagla } from "./eylem";

const Liste = ({ satirlar }: { satirlar?: string[] }) => (satirlar?.length ? <ul className="list-disc space-y-1 rounded-md bg-red-50 py-2 pl-7 pr-3 text-sm text-red-800">{satirlar.map((x) => <li key={x}>{x}</li>)}</ul> : null);

/** Gerçek e-irsaliye: pencere alıcıyı ve sevk zamanını gösterir; belge ancak buradaki düğmeyle gider */
export const EIrsaliyeGonder = ({ id }: { id: number }) => <AcilirPencere dugme="E-irsaliye gönder" baslik="E-irsaliye gönder" genislik="dar"><GonderimFormu id={id} /></AcilirPencere>;

function GonderimFormu({ id }: { id: number }) {
  const p = usePencere();
  const [ozet, setOzet] = useState<IrsaliyeOzeti | { hata: string } | null>(null);
  const [sevk, setSevk] = useState("");
  const [sonuc, setSonuc] = useState<IrsaliyeSonucu | null>(null);
  const [bekliyor, basla] = useTransition();
  useEffect(() => {
    let acik = true;
    eOzet(id).then((x) => { if (acik) { setOzet(x); if ("sevk" in x) setSevk(x.sevk); } }, () => { if (acik) setOzet({ hata: "Bilgiler alınamadı; pencereyi kapatıp yeniden açın." }); });
    return () => { acik = false; };
  }, [id]);
  if (!ozet) return <p className="text-sm text-zinc-600">İrsaliye hazırlanıyor, alıcının e-irsaliye kaydı sorgulanıyor…</p>;
  if ("hata" in ozet) return <HataKutusu mesaj={ozet.hata} />;
  const hata = sonuc && "hata" in sonuc ? sonuc : null;
  const gonder = () => basla(async () => {
    try {
      const s = await eGonder(id, { sanalAlici: ozet.sanalAlici, sevk });
      setSonuc(s);
      if ("mesaj" in s) p?.bitir({ mesaj: s.mesaj, baglantilar: [{ ad: "İrsaliye görüntüsü (PDF)", href: `/irsaliye/${id}/pdf`, yeniSekme: true }] });
    } catch {
      setSonuc({ hata: "Program yanıt vermedi, irsaliye gönderilmiş olabilir. Pencereyi kapatıp e-irsaliye durumuna bakın; yeniden göndermeyin." });
    }
  });
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[8rem_1fr] gap-2 text-sm">
        <dt className="text-zinc-500">Alıcı</dt><dd className="font-medium">{ozet.alici}<span className="block text-xs font-normal text-zinc-500">{ozet.aliciNo ?? "Kimlik numarası yok"}</span></dd>
        <dt className="text-zinc-500">Taşıyan</dt><dd>{ozet.tasima}</dd>
        <dt className="text-zinc-500">Mal</dt><dd>{ozet.satir} satır</dd>
      </dl>
      {ozet.sanalAlici && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Alıcı e-irsaliyeye kayıtlı değil. Belge GİB&apos;in sanal alıcısına iletilir; alıcıya çıktısını siz verirsiniz.</p>}
      {ozet.engeller.length ? <><p className="text-sm font-medium text-red-800">Gönderilmeden önce düzeltilecekler:</p><Liste satirlar={ozet.engeller} /></> : (
        <>
          <Alan etiket="Malın yola çıkacağı zaman"><Girdi type="datetime-local" value={sevk} onChange={(e) => setSevk(e.target.value)} /></Alan>
          <p className="text-sm text-zinc-600">Gerçek e-irsaliye gönderilir ve GİB&apos;e bildirilir. <b>Gönderilen e-irsaliye iptal edilemez.</b> Mal yola çıkmadan gönderin; çıktısı ya da görüntüsü araçta bulunmalıdır.</p>
        </>
      )}
      <HataKutusu mesaj={hata?.hata} />
      <Liste satirlar={hata?.denetim} />
      <FormAlt>{!ozet.engeller.length && <Buton type="button" onClick={gonder} disabled={bekliyor || (!!sonuc && !hata?.denetim)}>{bekliyor ? "Gönderiliyor, kapatmayın…" : "E-irsaliyeyi gönder"}</Buton>}</FormAlt>
    </div>
  );
}

export function EIrsaliyeDurumDugmesi({ belgeId, sonucsuz }: { belgeId: number; sonucsuz: boolean }) {
  const [mesaj, setMesaj] = useState<{ metin: string; hata: boolean } | null>(null);
  const [bekliyor, basla] = useTransition();
  const sor = () => basla(async () => {
    if (sonucsuz) {
      const s = await eSonucSorgula(belgeId);
      setMesaj("hata" in s ? { metin: s.hata, hata: true } : { metin: s.mesaj, hata: false });
    } else {
      const s = await eTazele(belgeId);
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

/** Liste açılınca bekleyenlerin durumunu arka planda tazeler; hiçbir şey göstermez */
export function EIrsaliyeTazele() {
  const router = useRouter();
  useEffect(() => { eTazele().then((s) => { if (s.degisen) router.refresh(); }, () => {}); }, [router]);
  return null;
}

/** Satışı önceden girilmiş irsaliye için aynı müşterinin satışları */
export function SatisaBagla({ id, satislar }: { id: number; satislar: { id: number; no: string; tarih: string; mal: string; faturali: boolean }[] }) {
  return <AcilirPencere tur="ikincil" dugme="Girilmiş satışa bağla" baslik="Girilmiş satışa bağla"><BaglaListesi id={id} satislar={satislar} /></AcilirPencere>;
}
function BaglaListesi({ id, satislar }: Parameters<typeof SatisaBagla>[0]) {
  const p = usePencere();
  const [hata, setHata] = useState("");
  const [bekliyor, basla] = useTransition();
  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-600">Bu malın satışı ayrıca girildiyse stok iki kez düşmüştür. Doğru satışı seçin: irsaliyenin stok çıkışı geri alınır, yalnız satışınki kalır.</p>
      <HataKutusu mesaj={hata} />
      <Tablo basliklar={["Satış", "Tarih", "Mal", "Fatura", ""]}>
        {satislar.map((s) => (
          <tr key={s.id}>
            <Hucre className="font-medium">{s.no}</Hucre><Hucre>{s.tarih}</Hucre><Hucre className="max-w-80 truncate text-zinc-500">{s.mal}</Hucre><Hucre><Etiket renk={s.faturali ? "yesil" : "gri"}>{s.faturali ? "Kesildi" : "Kesilmedi"}</Etiket></Hucre>
            <Hucre><Buton type="button" tur="ikincil" disabled={bekliyor} onClick={() => basla(async () => { const r = await satisaBagla(id, s.id); if (r.hata) setHata(r.hata); else p?.bitir({ mesaj: `İrsaliye ${s.no} numaralı satışa bağlandı.` }); })}>Bağla</Buton></Hucre>
          </tr>
        ))}
      </Tablo>
    </div>
  );
}
