"use client";
import { useState, useTransition } from "react";
import { DovizSecimi, simge } from "@/components/DovizSecimi";
import { sifirlamadan } from "@/components/form";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import type { HesapTur, OdemeYontem } from "@prisma/client";
import { DOVIZLER, DOVIZ_AD, type Birim } from "@/lib/doviz/hesap";
import { uygunHesaplar } from "@/lib/hesapBolum";
import { icindekiKdv } from "@/lib/masrafKdv";
import { para, sayi } from "@/lib/normalize";
import { cariDovizKaydet, dovizTahsilatKaydet, kurFarkiIptal, kurFarkiKaydet, kurKaydet, tcmbKurAl } from "./eylem";

const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });

export function KurFormu({ bugun }: { bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(kurKaydet);
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Gün" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={bugun} max={bugun} required /></Alan>
      <div className="grid grid-cols-2 gap-3">
        {DOVIZLER.map((b) => <Alan key={b} etiket={`1 ${DOVIZ_AD[b]} (₺)`} hata={h[b]}><Girdi name={b} inputMode="decimal" placeholder="değişmesin" /></Alan>)}
      </div>
      <Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton>
      {d?.tamam && <p className="text-xs text-green-700">{d.tamam}</p>}
    </form>
  );
}

export function TcmbDugmesi() {
  const [s, setS] = useState<{ hata?: string; mesaj?: string }>({});
  const [bekliyor, basla] = useTransition();
  return (
    <>
      <Buton type="button" tur="ikincil" disabled={bekliyor} onClick={() => basla(async () => setS(await tcmbKurAl()))}>{bekliyor ? "Alınıyor..." : "Merkez Bankası'ndan al"}</Buton>
      <div className="mt-2"><HataKutusu mesaj={s.hata} />{s.mesaj && <p className="text-xs text-green-700">{s.mesaj}</p>}</div>
    </>
  );
}

/** Cari kartı: carinin dövizini seçer */
export function CariDovizi({ cariId, birim }: { cariId: number; birim: Birim | null }) {
  return (
    <AcilirPencere tur="yazi" dugme={birim ? "Değiştir" : "Dövizli izle"} dugmeSinif="text-xs text-zinc-600 hover:underline" baslik="Carinin dövizi" genislik="dar">
      <CariDoviziFormu cariId={cariId} birim={birim} />
    </AcilirPencere>
  );
}

function CariDoviziFormu({ cariId, birim }: { cariId: number; birim: Birim | null }) {
  const [d, gonder, bekliyor] = useFormEylemi(cariDovizKaydet.bind(null, cariId));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Hesap" hata={d?.hatalar?.birim}>
        <Secim name="birim" defaultValue={birim ?? ""}>
          <option value="">Yalnız TL</option>
          {DOVIZLER.map((b) => <option key={b} value={b}>TL ve {DOVIZ_AD[b]}</option>)}
        </Secim>
      </Alan>
      <p className="text-xs text-zinc-500">Bundan sonraki işlemler işlem gününün kuruyla dövize de yazılır. Şimdiye kadarki TL hareketler ve bakiye değişmez. Eski dövizli borcu Cari ekstre → Açılış bakiyesi ile dövizle girebilirsiniz.</p>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

/** Ödenmiş kısmın kur farkını kaydeder; tutar sunucuda yeniden hesaplanır */
export function KurFarkiYaz(p: { cariId: number; birim: Birim; tutar: number; kdvOranlari: number[]; bugun: string }) {
  return (
    <AcilirPencere tur="ikincil" dugme="Kur farkını yaz" baslik="Kur farkı" genislik="dar">
      <KurFarkiFormu {...p} />
    </AcilirPencere>
  );
}

function KurFarkiFormu({ cariId, birim, tutar, kdvOranlari, bugun }: { cariId: number; birim: Birim; tutar: number; kdvOranlari: number[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(kurFarkiKaydet.bind(null, cariId));
  const [oran, setOran] = useState("");
  const h = d?.hatalar ?? {};
  const kdv = oran ? icindekiKdv(Math.abs(tutar), Number(oran)) : 0;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <input type="hidden" name="birim" value={birim} />
      <input type="hidden" name="gorulen" value={tutar} />
      <HataKutusu mesaj={d?.genel} />
      <p className="rounded-md bg-zinc-50 px-3 py-2 text-sm"><b>{tl(Math.abs(tutar))}</b> {tutar > 0 ? "sizin lehinize. Carinin borcuna yazılır, kur farkı faturasını siz kesersiniz." : "carinin lehine. Carinin alacağına yazılır, kur farkı faturasını o keser."}</p>
      <Alan etiket="KDV oranı (malın teslim günündeki oran)" hata={h.kdvOrani}>
        <Secim name="kdvOrani" value={oran} onChange={(e) => setOran(e.target.value)}>
          <option value="">KDV yazılmasın</option>
          {kdvOranlari.map((x) => <option key={x} value={x}>%{(x * 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</option>)}
        </Secim>
      </Alan>
      {oran && <p className="text-xs text-zinc-600">Tutarın içinde: matrah {tl(para(Math.abs(tutar) - kdv))}, KDV {tl(kdv)}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        <Alan etiket="Tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={bugun} max={bugun} required /></Alan>
        <Alan etiket="Fatura no (varsa)"><Girdi name="faturaNo" className="uppercase" /></Alan>
      </div>
      <Alan etiket="Açıklama"><Girdi name="aciklama" /></Alan>
      <p className="text-xs text-zinc-500">Program kur farkı faturası göndermez; faturayı ayrıca kesin ve numarasını yazın. KDV oranını, faturaya konu olup olmadığını ve araç satışındaki ÖTV&apos;yi mali müşavirinize sorun.</p>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

export function KurFarkiIptalButonu({ id }: { id: number }) {
  return <NedenPenceresi baslik="Kur farkını iptal et" aciklama="Kayıt silinmez; cariye ters kayıt atılır ve kur farkı yeniden yazılabilir. Faturası kesildiyse önce faturayı iptal edin." eylem={(n) => kurFarkiIptal(id, n)} bitti="Kur farkı iptal edildi." />;
}

type Secenek = { id: number; ad: string };
export function DovizTahsilatFormu({ cariId, birim, bakiye, satislar, secili, hesaplar, yontemler, bugun }: {
  cariId: number; birim: Birim; bakiye: number | null; satislar: { id: number; ad: string; kalan: number; odemeIzi?: string }[]; secili: number | null; hesaplar: (Secenek & { tur: HesapTur })[]; yontemler: (Secenek & { tur: OdemeYontem })[]; bugun: string;
}) {
  const [d, gonder, bekliyor] = useFormEylemi(dovizTahsilatKaydet);
  const h = d?.hatalar ?? {};
  const kalani = (id: string) => satislar.find((s) => String(s.id) === id)?.kalan;
  const yaz = (n: number | null | undefined) => (n && n > 0 ? String(n).replace(".", ",") : "");
  const [satis, setSatis] = useState(secili && satislar.some((s) => s.id === secili) ? String(secili) : "");
  const [tutar, setTutar] = useState(yaz(satis ? kalani(satis) : bakiye));
  const [kur, setKur] = useState<number | null>(null);
  const [yontem, setYontem] = useState(""), [hesap, setHesap] = useState(hesaplar.length === 1 ? String(hesaplar[0].id) : "");
  const yonteminHesaplari = (id: string) => uygunHesaplar(hesaplar, yontemler.find((y) => String(y.id) === id)?.tur);
  const uygun = yonteminHesaplari(yontem);
  // uymayan seçim temizlenir; uyan tek hesap baştan seçilidir
  const yontemSec = (id: string) => { const l = yonteminHesaplari(id); setYontem(id); if (!l.some((x) => String(x.id) === hesap)) setHesap(l.length === 1 ? String(l[0].id) : ""); };
  const t = sayi(tutar);
  const say = (n: number) => `${n.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ${simge(birim)}`;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <input type="hidden" name="cariId" value={cariId} />
      <input type="hidden" name="odemeIzi" value={satislar.find((x) => String(x.id) === satis)?.odemeIzi ?? ""} />
      <HataKutusu mesaj={d?.genel} />
      <Kart>
        <div className="grid gap-3 md:grid-cols-2">
          <Alan etiket="Hangi satış için" className="md:col-span-2">
            <Secim name="satisId" value={satis} onChange={(e) => { setSatis(e.target.value); setTutar(yaz(e.target.value ? kalani(e.target.value) : bakiye)); }}>
              <option value="">Satışa bağlı değil (genel tahsilat, eski bakiye)</option>
              {satislar.map((s) => <option key={s.id} value={s.id}>Satış {s.ad} · kalan {say(s.kalan)}</option>)}
            </Secim>
          </Alan>
          <Alan etiket={`Alınan döviz (${simge(birim)})`} hata={h.tutar}><Girdi name="tutar" inputMode="decimal" value={tutar} onChange={(e) => setTutar(e.target.value)} required /></Alan>
          <Alan etiket="Tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={bugun} max={bugun} required /></Alan>
          <Alan etiket="Ödeme yöntemi" hata={h.tanimId}>
            <Secim name="tanimId" value={yontem} onChange={(e) => yontemSec(e.target.value)} required>
              <option value="" disabled>Yöntem seçin</option>
              {yontemler.map((y) => <option key={y.id} value={y.id}>{y.ad}</option>)}
            </Secim>
          </Alan>
          <Alan etiket="Girdiği döviz hesabı" hata={h.hesapId}>
            <Secim name="hesapId" value={hesap} onChange={(e) => setHesap(e.target.value)} required>
              <option value="" disabled>{uygun.length ? "Seçin" : "Bu yönteme uygun döviz hesabı yok"}</option>
              {uygun.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
            </Secim>
          </Alan>
          <DovizSecimi cariId={cariId} satisId={satis || null} yalnizKur className="md:col-span-2" onDegis={(x) => setKur(x?.kur ?? null)} />
          {t && kur ? <p className="text-sm md:col-span-2">TL karşılığı <b>{tl(para(t * kur))}</b></p> : null}
          <Alan etiket="Açıklama" className="md:col-span-2"><Girdi name="aciklama" /></Alan>
          <p className="text-xs text-zinc-500 md:col-span-2">Dövizle yazılmış çek ve senet desteklenmiyor. TL çek ve senedi Tahsilat al ekranından girin; o günün kuruyla dövize de yazılır.</p>
        </div>
      </Kart>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : `Tahsilatı kaydet${t ? ` · ${say(t)}` : ""}`}</Buton></FormAlt>
    </form>
  );
}
