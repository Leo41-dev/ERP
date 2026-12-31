import Link from "next/link";
import { notFound } from "next/navigation";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { tarih, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { KALEM_VERGI } from "@/lib/rapor/kaynak/ortak";
import { GIDER_PUSULASI_GUN, giderPusulasiOlur, pusulaGecikti, pusulaSatirlari } from "@/lib/satis/giderPusulasi";
import { perakendeMi } from "@/lib/satis/perakende";
import { tutarYazi } from "@/lib/sayiYazi";
import { kendiDisi, yetkiVar } from "@/lib/yetki";
import { pusulaNoVer } from "./eylem";
import { NumaraFormu } from "./NumaraFormu";

export const metadata = { title: "Gider pusulası" };

const kenar = "border border-zinc-800 px-2 py-1";
const etiket = `${kenar} w-[24%] bg-zinc-50 font-semibold`;
const BOS = "................................................";

/** Tüketici iadesinde gider pusulası: iki nüsha, her biri ayrı A5 sayfa. Alanların dayanağı lib/satis/giderPusulasi.ts başında. */
export default async function GiderPusulasi({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("satis.gor");
  const id = Number((await params).id);
  const x = Number.isInteger(id)
    ? await db.iade.findUnique({
        where: { id },
        include: { satis: { include: { cari: true } }, kalemler: { orderBy: { id: "asc" }, include: { satisKalemi: { include: { arac: { select: { sase: true } }, vergiler: KALEM_VERGI } } } }, geriOdemeler: { include: { tanim: { select: { ad: true } } } } },
      })
    : null;
  if (!x || kendiDisi(k, x.satis.saticiId) || !giderPusulasiOlur(x.satis.cari, x) || (x.iptalZamani && !x.giderPusulasiNo)) notFound();
  const s = x.satis;
  const c = s.cari;
  const adres = [c.acikAdres, [c.ilce, c.il].filter(Boolean).join("/")].filter(Boolean).join(" ");
  const p = pusulaSatirlari(
    x.kalemler.map((y) => ({
      ad: [y.satisKalemi.aciklama, y.satisKalemi.arac && `Şase ${y.satisKalemi.arac.sase}`].filter(Boolean).join(" · "),
      miktar: Number(y.miktar), tutar: Number(y.tutar), kdvOrani: Number(y.satisKalemi.kdvOrani), otvOrani: Number(y.satisKalemi.otvOrani),
      vergiler: y.satisKalemi.vergiler.map((v) => ({ ...v, deger: Number(v.deger) })),
    })),
    Number(x.tutar),
  );
  const satisBelgesi = s.faturaNo ? `Fatura ${s.faturaNo}${s.faturaTarihi ? `, ${tarih(s.faturaTarihi)}` : ""}` : s.fisTarihi ? `KDV'li fiş, ${tarih(s.fisTarihi)}` : `Satış formu ${belgeNoGoster(s.belgeNo, s.formNo)}, ${tarih(s.tarih)}`;
  const odeme = x.geriOdemeler.length ? x.geriOdemeler.map((g) => `${g.tanim.ad} ${tl(g.tutar)}`).join(", ") : "Para ödenmedi, müşterinin cari hesabına alacak yazıldı";
  const ortakKart = perakendeMi(c); // pusulada kişinin adı bulunmalı; ortak kartın adı yazılmaz
  const eksik = [ortakKart && "adı", !adres && "adresi", !c.tckn && "TC kimlik numarası"].filter(Boolean).join(", ");

  const nusha = (ad: string) => (
    <section key={ad} className="nusha">
      <table className="w-full table-fixed border-collapse">
        <tbody>
          <tr>
            <td className={kenar} colSpan={3}><BelgeKimligi firmaId={s.firmaId} boy="kucuk" /></td>
            <td className={`${kenar} w-[32%]`}>
              <p><b>Seri / sıra no:</b> {x.giderPusulasiNo ?? "TASLAK"}</p>
              <p><b>Düzenleme tarihi:</b> {x.giderPusulasiTarihi ? tarih(x.giderPusulasiTarihi) : "-"}</p>
              <p className="text-[10px] text-zinc-600">{ad}</p>
            </td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>GİDER PUSULASI{x.iptalZamani ? " · İPTAL" : x.giderPusulasiNo ? "" : " · TASLAK, NUMARA VERİLMEDİ"}</th></tr>
          <tr><td className={etiket}>MALI İADE EDEN</td><td className={kenar} colSpan={3}>{ortakKart ? BOS : c.unvan}</td></tr>
          <tr><td className={etiket}>TCKN</td><td className={kenar} colSpan={3}>{c.tckn ?? BOS}{c.telefon ? ` · ${telefonGoster(c.telefon)}` : ""}</td></tr>
          <tr><td className={etiket}>ADRES</td><td className={kenar} colSpan={3}>{adres || BOS}</td></tr>
          <tr><td className={etiket}>İŞİN MAHİYETİ</td><td className={kenar} colSpan={3}>Satılan malın iadesi ({x.neden}), teslim alma {tarih(x.tarih)}</td></tr>
          <tr><td className={etiket}>SATIŞ BELGESİ</td><td className={kenar} colSpan={3}>{satisBelgesi}<span className="block text-[10px]">☐ Aslı geri alındı, ektedir &nbsp; ☐ İbraz edilemedi</span></td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead>
          <tr className="bg-zinc-200 text-left">
            <th className={kenar}>CİNSİ</th>
            {["ADET", "BİRİM FİYAT", "TUTAR", "KDV", "KDV TUTARI"].map((b) => <th key={b} className={`${kenar} whitespace-nowrap text-right`}>{b}</th>)}
          </tr>
        </thead>
        <tbody>
          {p.satirlar.map((y, i) => (
            <tr key={i}>
              <td className={kenar}>{y.ad}</td>
              <td className={`${kenar} text-right`}>{y.miktar.toLocaleString("tr-TR")}</td>
              <td className={`${kenar} whitespace-nowrap text-right`}>{tl(y.birimFiyat)}</td>
              <td className={`${kenar} whitespace-nowrap text-right`}>{tl(y.haric)}</td>
              <td className={`${kenar} text-right`}>{yuzde(y.kdvOrani)}</td>
              <td className={`${kenar} whitespace-nowrap text-right`}>{tl(y.kdv)}</td>
            </tr>
          ))}
          {([["KDV HARİÇ TOPLAM", tl(p.haric)], ["KDV", tl(p.kdv)], ["TEVKİFAT (STOPAJ)", "Yok"]] as const).map(([a, d]) => <tr key={a}><td className={`${kenar} text-right`} colSpan={4}>{a}</td><td className={`${kenar} text-right`} colSpan={2}>{d}</td></tr>)}
          <tr className="bg-zinc-100 font-bold"><td className={`${kenar} text-right`} colSpan={4}>NET TUTAR</td><td className={`${kenar} text-right`} colSpan={2}>{tl(p.toplam)}</td></tr>
        </tbody>
      </table>
      <p className="mt-1 text-right text-[10px] italic">{tutarYazi(p.toplam)}</p>
      <p className="mt-1"><b>Geri ödeme:</b> {odeme}</p>
      <table className="mt-2 w-full table-fixed border-collapse">
        <tbody>
          <tr><th className={`${kenar} bg-zinc-200`}>DÜZENLEYEN (KAŞE, İMZA)</th><th className={`${kenar} bg-zinc-200`}>MALI İADE EDEN (İMZA)</th></tr>
          <tr><td className={`${kenar} h-16 text-center align-bottom`}>{x.kaydeden}</td><td className={`${kenar} h-16 text-center align-bottom`}>{ortakKart ? "" : c.unvan}</td></tr>
        </tbody>
      </table>
    </section>
  );

  return (
    <main className="mx-auto max-w-[148mm] bg-white p-6 text-[11px] text-zinc-900 print:p-0">
      <style>{`@page { size: A5; margin: 8mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .nusha + .nusha { margin-top: 2rem; } @media print { .nusha + .nusha { break-before: page; margin-top: 0; } }`}</style>
      <div className="mb-5 space-y-3 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs print:hidden">
        <ul className="list-disc space-y-1 pl-4 text-zinc-700">
          <li>Kâğıt, anlaşmalı matbaada basılmış ya da notere onaylatılmış olmalı. Düz kâğıda alınan çıktı tek başına resmî belge sayılmaz; matbaa koçanı kullanıyorsanız buradaki bilgileri ona geçirin.</li>
          <li>İki nüsha basılır, müşteri imzalar; biri müşteriye verilir.</li>
          <li>Parayı 7 gün içinde banka ya da karta iade ettiyseniz banka belgesi, müşteri e-arşiv çıktısının iade bölümünü doldurup imzaladıysa o belge bunun yerine geçebilir. Mali müşavirinize danışın.</li>
        </ul>
        {!x.giderPusulasiNo && pusulaGecikti(x.tarih, new Date()) && <p className="font-medium text-red-700">İadenin üzerinden {GIDER_PUSULASI_GUN} günden fazla geçti. Süresinde düzenlenmeyen pusula geçerli sayılmaz; mali müşavirinize danışın.</p>}
        {eksik && <p className="text-amber-800">Müşterinin {eksik} kayıtlı değil; elle doldurun{!ortakKart && yetkiVar(k, "cari.duzenle") && <> ya da <Link href={`/musteriler/${c.id}/duzenle`} className="underline">müşteri kartına ekleyin</Link></>}.</p>}
        <div className="flex flex-wrap items-end justify-between gap-3">
          {yetkiVar(k, "satis.iade", "satis.fatura") ? <NumaraFormu eylem={pusulaNoVer.bind(null, x.id)} no={x.giderPusulasiNo} /> : <span>{x.giderPusulasiNo ? "" : "Numarayı iade alabilen kişi verir."}</span>}
          {x.giderPusulasiNo && <YazdirButon />}
        </div>
      </div>
      {["1. nüsha · müşteriye", "2. nüsha · işletmede kalır"].map(nusha)}
    </main>
  );
}
