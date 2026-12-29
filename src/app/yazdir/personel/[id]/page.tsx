import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { izinDurumlari } from "@/lib/personel";
import { HAREKET_AD, IZIN_AD, ayAdi, ayYaz } from "@/lib/personelHesap";
import { para } from "@/lib/normalize";
import { yetkiVar } from "@/lib/yetki";
import { BelgeKagidi, BelgeUstu, Imzalar, kenar } from "../../BelgeUstu";

export const metadata = { title: "Personel bilgi ve hesap dökümü" };

/** Kartın tamamı: bilgiler, izinler, maaş hesabı. Bölümler basanın yetkisine göredir; personel kendi kayıtlarını isterse de bu verilir. */
export default async function PersonelDokumu({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("personel.gor");
  const id = Number((await params).id);
  const maas = yetkiVar(k, "personel.maas"), ozel = yetkiVar(k, "personel.ozel"), turGor = ozel || yetkiVar(k, "personel.izin");
  const x = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.personel.findUnique({ where: { id }, include: { izinler: { where: { iptalZamani: null }, orderBy: { baslangic: "asc" } }, ucretler: maas ? { orderBy: { gecerli: "asc" } } : false, hareketler: maas ? { where: { iptalZamani: null }, orderBy: [{ tarih: "asc" }, { id: "asc" }] } : false } }) : null;
  if (!x) notFound();
  const izin = (await izinDurumlari([x])).get(x.id)!;
  let bakiye = 0;
  const satirlar = (maas ? x.hareketler : []).map((h) => ({ ...h, bakiye: (bakiye = para(bakiye + Number(h.alacak) - Number(h.borc))) }));
  const bilgi: [string, ReactNode][] = [["Ad soyad", <b key="ad">{x.adSoyad}</b>], ["Görev / bölüm", [x.gorev, x.bolum].filter(Boolean).join(" / ") || "-"], ["İşe giriş", tarih(x.iseGiris)], ...(x.istenCikis ? [["Ayrılış", [tarih(x.istenCikis), ozel && x.cikisNedeni].filter(Boolean).join(" · ")] as [string, ReactNode]] : []),
    ...(ozel ? ([["TC kimlik no", x.tckn], ["Doğum tarihi", tarih(x.dogumTarihi)], ["Telefon", telefonGoster(x.telefon)], ["E-posta", x.eposta], ["Adres", x.adres], ["IBAN", x.iban], ["Acil durumda aranacak", [x.acilKisi, x.acilTelefon && telefonGoster(x.acilTelefon)].filter(Boolean).join(" · ")], ["Not", x.not]] as [string, ReactNode][]) : [])];
  const bas = (l: string[], sag: string[] = []) => <thead><tr className="bg-zinc-200 text-left">{l.map((b) => <th key={b} className={`${kenar} ${sag.includes(b) ? "text-right" : ""}`}>{b}</th>)}</tr></thead>;
  const h2 = "mb-1 mt-4 text-[12px] font-bold";
  return (
    <BelgeKagidi boy="A4">
      <BelgeUstu baslik="PERSONEL BİLGİ VE HESAP DÖKÜMÜ" sag={<p><b>Tarih:</b> {tarih(new Date())}</p>} />
      <table className="w-full border-collapse"><tbody>{bilgi.map(([a, d]) => <tr key={a}><td className={`${kenar} w-[28%] bg-zinc-50 font-semibold`}>{a}</td><td className={kenar}>{d || "-"}</td></tr>)}</tbody></table>
      <h2 className={h2}>Yıllık izin ve diğer izinler</h2>
      <p className="mb-1">Hak edilen{izin.devirli && " (devir dahil)"} {izin.hak.toLocaleString("tr-TR")} gün, kullanılan {izin.kullanilan.toLocaleString("tr-TR")} gün, kalan <b>{izin.kalan.toLocaleString("tr-TR")} gün</b>.</p>
      {x.izinler.length > 0 && (
        <table className="w-full border-collapse">
          {bas(["Tür", "İlk gün", "Son gün", "Gün", ...(turGor ? ["Açıklama"] : [])], ["Gün"])}
          <tbody>{x.izinler.map((i) => <tr key={i.id}><td className={kenar}>{turGor ? IZIN_AD[i.tur] : "İzinli"}</td><td className={kenar}>{tarih(i.baslangic)}</td><td className={kenar}>{tarih(i.bitis)}</td><td className={`${kenar} text-right`}>{Number(i.gun).toLocaleString("tr-TR")}</td>{turGor && <td className={kenar}>{i.aciklama ?? ""}</td>}</tr>)}</tbody>
        </table>
      )}
      {maas && (
        <>
          <h2 className={h2}>Maaş, avans ve ödemeler</h2>
          {x.ucretler.length > 0 && <p className="mb-1">Aylık net maaş: {x.ucretler.map((u) => `${ayAdi(ayYaz(u.gecerli))} ayından itibaren ${tl(u.tutar)}`).join(", ")}.</p>}
          <table className="w-full border-collapse">
            {bas(["Tarih", "İşlem", "Açıklama", "Hak ediş", "Ödeme / kesinti", "Bakiye"], ["Hak ediş", "Ödeme / kesinti", "Bakiye"])}
            <tbody>
              {satirlar.map((h) => <tr key={h.id}><td className={`${kenar} whitespace-nowrap`}>{tarih(h.tarih)}</td><td className={kenar}>{HAREKET_AD[h.tur]}{h.donem && ` (${ayAdi(ayYaz(h.donem))})`}</td><td className={kenar}>{[h.belgeNo, h.aciklama].filter(Boolean).join(" · ")}</td><td className={`${kenar} whitespace-nowrap text-right`}>{Number(h.alacak) ? tl(h.alacak) : ""}</td><td className={`${kenar} whitespace-nowrap text-right`}>{Number(h.borc) ? tl(h.borc) : ""}</td><td className={`${kenar} whitespace-nowrap text-right`}>{tl(h.bakiye)}</td></tr>)}
              <tr className="font-bold"><td className={kenar} colSpan={5}>{bakiye < 0 ? "PERSONELDE AVANS" : "PERSONELE ÖDENECEK"}</td><td className={`${kenar} whitespace-nowrap text-right`}>{tl(Math.abs(bakiye))}</td></tr>
            </tbody>
          </table>
          <p className="mt-1 text-[10px] text-zinc-600">Net ödemelerin dökümüdür, ücret bordrosu yerine geçmez.</p>
        </>
      )}
      <Imzalar alanlar={[{ baslik: "DÜZENLEYEN", ad: k.adSoyad }, { baslik: "PERSONEL", ad: x.adSoyad }]} />
    </BelgeKagidi>
  );
}
