"use client";
import { useState, useTransition } from "react";
import { sifirlamadan } from "@/components/form";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { AcilirPencere, FormAlt, useFormEylemi, usePencere } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Hucre, Kart, Secim, Tablo } from "@/components/ui";
import { para } from "@/lib/normalize";
import { alinanIsle, bankayaVer, tahsilGeriAl } from "./alinanEylem";
import type { EvrakDurum } from "./eylem";
import type { PortfoyEvraki } from "./Formlar";

const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
type Hesap = { id: number; ad: string; tur: string };
type Islem = { id: number; ad: string; yer: "TAHSILDE" | "TEMINATTA" | null; ciro: boolean; hesapId: number | null; hesaplar: Hesap[]; bugun: string };

export function AlinanIslemButonu(p: Islem) {
  return <AcilirPencere tur="yazi" dugme="İşle" dugmeSinif="rounded border border-zinc-300 px-2 py-0.5 text-xs hover:bg-zinc-50" baslik="Çek / senedi işle" genislik="dar"><IslemFormu {...p} /></AcilirPencere>;
}

const ACIKLAMA: Record<string, string> = {
  TAHSIL: "Para seçtiğiniz hesaba, yazdığınız günün tarihiyle girer.",
  TAHSILDE: "Yalnız yeri değişir; para tahsil edildiğinde hesaba girer.",
  TEMINATTA: "Yalnız yeri değişir; para tahsil edildiğinde hesaba girer.",
  GERI: "Evrak yeniden elinizde görünür.",
  KARSILIKSIZ: "Tutar müşterinin borcuna geri yazılır, bağlı satışın kalanı yeniden açılır. Tedarikçiye ciro edilmişse ona borcunuz da geri gelir.",
  IADE: "Evrakı müşteriye geri verdiniz. Tutar müşterinin borcuna geri yazılır.",
};

function IslemFormu({ id, ad, yer, ciro, hesapId, hesaplar, bugun }: Islem) {
  const p = usePencere();
  const [d, setD] = useState<EvrakDurum>();
  const [bekliyor, basla] = useTransition();
  const [islem, setIslem] = useState(ciro ? "KARSILIKSIZ" : "TAHSIL");
  // satır listeden kalkabildiği için sonuç doğrudan pencereye verilir
  const gonder = (f: FormData) => { f.set("pencere", "1"); basla(async () => { const r = await alinanIsle(id, undefined, f); if (r?.bitti) p?.bitir(r.bitti); else setD(r); }); };
  const h = d?.hatalar ?? {}, sonuc = islem === "KARSILIKSIZ" || islem === "IADE", bankaya = islem === "TAHSILDE" || islem === "TEMINATTA";
  const secilebilir = bankaya ? hesaplar.filter((x) => x.tur === "BANKA") : hesaplar;
  const secenekler = ciro ? [["KARSILIKSIZ", "Karşılıksız çıktı"]] : [["TAHSIL", "Tahsil edildi"], ["TAHSILDE", "Bankaya tahsile verildi"], ["TEMINATTA", "Bankaya teminata verildi"], ["GERI", "Bankadan geri alındı"], ["KARSILIKSIZ", "Karşılıksız çıktı"], ["IADE", "Müşteriye geri verildi"]].filter(([a]) => a !== yer && (a !== "GERI" || yer));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <p className="text-sm">{ad}</p>
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Ne oldu?"><Secim name="islem" value={islem} onChange={(e) => { setIslem(e.target.value); setD(undefined); }}>{secenekler.map(([a, x]) => <option key={a} value={a}>{x}</option>)}</Secim></Alan>
      <p className="text-sm text-zinc-600">{ACIKLAMA[islem]}</p>
      {(islem === "TAHSIL" || bankaya) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {secilebilir.length || bankaya ? (
            <Alan etiket={bankaya ? "Banka" : "Paranın girdiği hesap"} hata={h.hesapId}>
              <Secim key={islem} name="hesapId" defaultValue={secilebilir.some((x) => x.id === hesapId) ? String(hesapId) : ""}>
                <option value="">Seçin</option>
                {secilebilir.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
              </Secim>
            </Alan>
          ) : <p className="self-center text-sm text-zinc-500"><input type="hidden" name="hesapsiz" value="1" />Tanımlı kasa ya da banka hesabı yok; yalnız tahsil edildi işaretlenir.</p>}
          <Alan etiket={bankaya ? "Verildiği tarih" : "Tahsil tarihi"} hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={bugun} max={bugun} required /></Alan>
        </div>
      )}
      {sonuc && <Alan etiket="Neden" hata={h.neden}><Girdi name="neden" placeholder={islem === "KARSILIKSIZ" ? "Bankanın yazdığı neden" : "Neden geri verildi"} /></Alan>}
      <FormAlt><Buton tur={sonuc ? "tehlike" : "ana"} disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

export function TahsilGeriAlButonu({ id }: { id: number }) {
  return <NedenPenceresi dugme="Tahsili geri al" baslik="Tahsili geri al" aciklama="Hesaba giriş iptal edilir, çek ya da senet yeniden beklenenler arasına girer. Banka parayı geri aldıysa ardından “Karşılıksız çıktı” işleyin." eylem={(n) => tahsilGeriAl(id, n)} bitti="Tahsil geri alındı." />;
}

/** Elimizdeki evraklardan seçilenler tek bordroyla bankaya verilir */
export function BankayaFormu({ portfoy, bankalar, bugun }: { portfoy: PortfoyEvraki[]; bankalar: { id: number; ad: string }[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(bankayaVer);
  const h = d?.hatalar ?? {};
  const [secili, setSecili] = useState<number[]>([]);
  const toplam = para(portfoy.filter((x) => secili.includes(x.id)).reduce((t, x) => t + x.tutar, 0));
  const hepsi = secili.length === portfoy.length;
  // boş liste burada yazılır: kayıttan sonra form yerinde kalmalı ki pencere kapanıp bilgi görünsün
  if (!portfoy.length) return <Kart><p className="text-sm text-zinc-600">Elinizde bankaya verilecek çek ya da senet yok.</p></Kart>;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <Kart>
        <div className="grid gap-3 md:grid-cols-3">
          <Alan etiket="Ne için"><Secim name="yer" defaultValue="TAHSILDE"><option value="TAHSILDE">Tahsil için</option><option value="TEMINATTA">Teminat için</option></Secim></Alan>
          <Alan etiket="Banka" hata={h.hesapId}><Secim name="hesapId" defaultValue={bankalar.length === 1 ? String(bankalar[0].id) : ""}><option value="">Seçin</option>{bankalar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</Secim></Alan>
          <Alan etiket="Verildiği tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={bugun} max={bugun} /></Alan>
        </div>
      </Kart>
      <Kart baslik="Elinizdeki çek ve senetler" sag={<Buton type="button" tur="ikincil" onClick={() => setSecili(hepsi ? [] : portfoy.map((x) => x.id))}>{hepsi ? "Seçimi kaldır" : "Hepsini seç"}</Buton>}>
        <Tablo basliklar={["", "Vade", "Tür", "Müşteri", "Bilgi", "Tutar"]} sagaYasli={["Tutar"]}>
          {portfoy.map((x) => (
            <tr key={x.id} className="hover:bg-zinc-50">
              <Hucre><input type="checkbox" id={`b${x.id}`} name="tahsilat" value={x.id} checked={secili.includes(x.id)} onChange={(e) => setSecili((l) => (e.target.checked ? [...l, x.id] : l.filter((y) => y !== x.id)))} aria-label={`${x.musteri} ${tl(x.tutar)}`} /></Hucre>
              <Hucre className={x.gecti ? "text-red-600" : ""}>{x.vade}</Hucre>
              <Hucre>{x.tur}</Hucre>
              <Hucre><label htmlFor={`b${x.id}`} className="cursor-pointer">{x.musteri}</label></Hucre>
              <Hucre className="max-w-72 truncate" baslik={x.aciklama ?? undefined}>{x.aciklama ?? "-"}</Hucre>
              <Hucre className="text-right tabular-nums">{tl(x.tutar)}</Hucre>
            </tr>
          ))}
        </Tablo>
        {h.evraklar && <p className="mt-2 text-xs text-red-600">{h.evraklar}</p>}
      </Kart>
      <FormAlt><Buton disabled={bekliyor || !secili.length}>{bekliyor ? "Kaydediliyor..." : `Bankaya ver · ${secili.length} evrak · ${tl(toplam)}`}</Buton></FormAlt>
    </form>
  );
}
