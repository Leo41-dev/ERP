import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { BakiyeTutari } from "@/components/BakiyeTutari";
import { Kart, SayfaBaslik } from "@/components/ui";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { BENZER_AD, benzerCiftler, birlestirmePlani, type BirlestirmePlani } from "@/lib/cariBirles";
import type { KartAlani } from "@/lib/cariBirlesHesap";
import { db } from "@/lib/db";
import { KISISEL_ALANLAR } from "@/lib/kisiselVeriHesap";
import { yetkiIste } from "@/lib/oturum";
import { BirlestirFormu, KartSec } from "./Formlar";

export const metadata = { title: "Kartları birleştir" };

const ROL = { MUSTERI: "Müşteri", TEDARIKCI: "Tedarikçi", MUSTERI_TEDARIKCI: "Müşteri + tedarikçi" } as const;
const ALANLAR: KartAlani[] = ["tckn", "vkn", "vergiDairesi", "telefon", "telefon2", "eposta", "il", "ilce", "acikAdres", "dogumTarihi", "tckkSeriNo", "uyari", "not"];
type Deger = string | Date | null;
const yaz = (a: KartAlani, d: Deger) => (d === null ? "" : d instanceof Date ? tarih(d) : a === "telefon" || a === "telefon2" ? telefonGoster(d) : d);

function Karsilastirma({ p }: { p: BirlestirmePlani }) {
  const { kaynak, hedef, kart, bakiye } = p;
  const dolan = new Map(kart.dolan.map((d) => [d.alan, kaynak[d.kaynak] as Deger]));
  const sure = (g: unknown) => (g === null ? "-" : `${g} gün`);
  const degisen = new Map<string, unknown>(kart.degisen.map((d) => [d.alan, d.sonra]));
  const eklenir = (a: KartAlani) => (a === "not" && kart.notEklenir) || (a === "uyari" && kart.uyariEklenir);
  const limit = (x: unknown) => (x === null || x === undefined ? "yok" : tl(Number(x)));
  const satir = (ad: string, a: ReactNode, b: ReactNode, c: ReactNode, yeni: boolean) => (
    <tr key={ad} className="border-t border-zinc-100 align-top">
      <th scope="row" className="py-1.5 pr-3 text-left text-xs font-normal text-zinc-500">{ad}</th>
      <td className="py-1.5 pr-3 text-zinc-600">{a || "-"}</td>
      <td className="py-1.5 pr-3">{b || "-"}</td>
      <td className={`whitespace-pre-line py-1.5 ${yeni ? "font-medium text-green-700" : ""}`}>{c || "-"}</td>
    </tr>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] table-fixed break-words text-sm">
        <thead><tr className="text-left text-xs text-zinc-600">
          <th className="w-32 pb-2 font-normal" />
          <th className="pb-2 pr-3 font-medium">Kapanacak kart <span className="font-normal">(no {kaynak.id})</span></th>
          <th className="pb-2 pr-3 font-medium">Kalacak kart <span className="font-normal">(no {hedef.id})</span></th>
          <th className="pb-2 font-medium">Birleşince</th>
        </tr></thead>
        <tbody>
          {satir("Ad / ünvan", kaynak.unvan, <b className="font-medium">{hedef.unvan}</b>, hedef.unvan, false)}
          {satir("Tür", ROL[kaynak.rol], ROL[hedef.rol], ROL[(degisen.get("rol") as keyof typeof ROL) ?? hedef.rol], degisen.has("rol"))}
          {ALANLAR.filter((a) => kaynak[a] || hedef[a] || dolan.has(a)).map((a) => satir(KISISEL_ALANLAR[a], yaz(a, kaynak[a]), yaz(a, hedef[a]), eklenir(a) ? `${hedef[a]}\n+ ${kaynak[a]}` : yaz(a, dolan.get(a) ?? hedef[a]), dolan.has(a) || eklenir(a)))}
          {(kaynak.riskLimiti !== null || hedef.riskLimiti !== null) && satir("Risk limiti", limit(kaynak.riskLimiti), limit(hedef.riskLimiti), limit(degisen.get("riskLimiti") ?? hedef.riskLimiti), degisen.has("riskLimiti"))}
          {(kaynak.vadeGun !== null || hedef.vadeGun !== null) && satir("Alış faturası vadesi", sure(kaynak.vadeGun), sure(hedef.vadeGun), sure(degisen.get("vadeGun") ?? hedef.vadeGun), degisen.has("vadeGun"))}
          <tr className="border-t border-zinc-300 text-base">
            <th scope="row" className="py-2 pr-3 text-left text-sm font-medium">Bakiye</th>
            <td className="py-2 pr-3"><BakiyeTutari tutar={bakiye.kaynak.bakiye} /></td>
            <td className="py-2 pr-3"><BakiyeTutari tutar={bakiye.hedef.bakiye} /></td>
            <td className="py-2"><BakiyeTutari tutar={bakiye.sonuc} /></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default async function KartBirlestir({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ diger?: string }> }) {
  const k = await yetkiIste("cari.birlestir");
  const id = Number((await params).id), diger = Number((await searchParams).diger) || 0;
  const c = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.cari.findUnique({ where: { id }, select: { unvan: true, birlestigiId: true } }) : null;
  if (!c) notFound();
  if (c.birlestigiId) redirect(`/musteriler/${c.birlestigiId}/birlestir`);
  const p = Number.isInteger(diger) && diger > 0 && diger < 2 ** 31 ? await birlestirmePlani(diger, id, k) : null;
  const benzerler = p ? [] : await benzerCiftler(id);
  return (
    <>
      <SayfaBaslik baslik="Müşteri kartlarını birleştir" aciklama={<><Link href={`/musteriler/${id}`} className="hover:underline">{c.unvan}</Link> · aynı müşteriye açılmış ikinci kartın bütün kayıtları bu karta geçer. Hiçbir kayıt silinmez.</>} />
      {!p ? (
        <div className="esit grid gap-4 lg:grid-cols-2">
          <Kart baslik="Öbür kartı seçin"><div className="min-h-72"><KartSec id={id} />{diger > 0 && <p className="mt-2 text-sm text-red-700">Seçilen kart bulunamadı, yeniden seçin.</p>}</div></Kart>
          <Kart baslik="Benzer kartlar">
            {benzerler.length ? (
              <ul className="divide-y divide-zinc-100 text-sm">{benzerler.map((x) => { const o = x.a.id === id ? x.b : x.a; return (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2 first:pt-0">
                  <div className="min-w-0"><p className="truncate font-medium">{o.unvan}</p><p className="text-xs text-zinc-500">{[`no ${o.id}`, o.telefon && telefonGoster(o.telefon), ...x.nedenler.map((n) => BENZER_AD[n].toLocaleLowerCase("tr-TR"))].filter(Boolean).join(" · ")}</p></div>
                  <Link replace prefetch={false} href={`/musteriler/${id}/birlestir?diger=${o.id}`} className="shrink-0 text-blue-700 hover:underline">Karşılaştır</Link>
                </li>); })}</ul>
            ) : <p className="text-sm text-zinc-500">Adı, telefonu ya da kimlik numarası tutan başka kart yok.</p>}
          </Kart>
        </div>
      ) : (
        <div className="space-y-4">
          <Kart baslik="Karşılaştırma" sag={<div className="flex gap-4 text-sm"><Link replace prefetch={false} href={`/musteriler/${diger}/birlestir?diger=${id}`} className="text-blue-700 hover:underline">Yerlerini değiştir</Link><Link replace prefetch={false} href={`/musteriler/${id}/birlestir`} className="text-zinc-600 hover:underline">Başka kart seç</Link></div>}>
            <Karsilastirma p={p} />
            {p.kart.artan.length > 0 && <p className="mt-3 text-xs text-zinc-600">Kalan kartta farklısı yazılı olduğu için eski kartta kalacak: {p.kart.artan.map((a) => (a === "acikAdres" ? "adres" : KISISEL_ALANLAR[a].toLocaleLowerCase("tr-TR"))).join(", ")}. Gerekliyse kalan karta elle yazın.</p>}
          </Kart>
          <div className="esit grid gap-4 lg:grid-cols-2">
            <Kart baslik={`Taşınacak kayıtlar (${p.toplam.toLocaleString("tr-TR")})`}>
              {p.tasinacak.length ? (
                <ul className="grid gap-x-6 text-sm sm:grid-cols-2">{p.tasinacak.map((x) => <li key={x.ad} className="flex justify-between gap-3 border-b border-zinc-100 py-1.5"><span className="first-letter:uppercase">{x.ad}</span><span className="tabular-nums">{x.adet.toLocaleString("tr-TR")}</span></li>)}</ul>
              ) : <p className="text-sm text-zinc-500">Kapanacak kartta kayıt yok; yalnız kart kapanır.</p>}
            </Kart>
            <Kart baslik="Bilmeniz gerekenler">
              <ul className="list-disc space-y-1.5 pl-4 text-sm">
                {p.uyarilar.map((u) => <li key={u.mesaj} className="font-medium text-amber-800">{u.mesaj}</li>)}
                <li>Eski kart listeden ve aramadan kalkar; adresi açılırsa kalan karta gider.</li>
                <li>Eski satış ve fişler yeniden yazdırılırsa kalan kartın adıyla çıkar. Gönderilmiş e-faturalar değişmez.</li>
                <li>Kalan karta sonradan para hareketi yazılmadıysa birleştirme kartından geri alınabilir.</li>
              </ul>
            </Kart>
          </div>
          {p.engeller.length > 0 && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              <p className="font-semibold">Bu iki kart şu an birleştirilemez</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">{p.engeller.map((e) => <li key={e.mesaj}>{e.href ? <Link href={e.href} className="underline">{e.mesaj}</Link> : e.mesaj}</li>)}</ul>
            </div>
          )}
        </div>
      )}
      {/* birleştirme bitince önizleme "birleştirilmiş" der; form yerinde kalır ki pencereyi kapatıp sonucu gösterebilsin */}
      {p && <BirlestirFormu key={`${diger}-${id}`} acik={!p.engeller.length} kaynakId={diger} hedefId={id} imza={p.imza} />}
    </>
  );
}
