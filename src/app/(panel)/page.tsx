import Link from "next/link";
import type { ReactNode } from "react";
import { SuzForm } from "@/components/SuzForm";
import { Hucre, Kart, SayfaBaslik, Secim, Girdi, Tablo } from "@/components/ui";
import { KONDISYON_AD, tl } from "@/lib/bicim";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { db } from "@/lib/db";
import { bugunOzeti, depoOzeti, satisOzeti, servisOzetiBul } from "@/lib/ozet";
import { panoVerisi } from "@/lib/pano";
import { kritikStoklar } from "@/lib/stok";
import { DONEM_AD, donemAraligi, trKunye, type Donem } from "@/lib/panoHesap";
import { KurulumAdimlari } from "./KurulumAdimlari";
import { ModulKartlari } from "./ModulKartlari";
import { Bugun, DepoOzeti, SatisOzeti, ServisOzeti } from "./Ozet";
import { Trend } from "./Trend";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

const AYLAR = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const sayi = (n: number) => n.toLocaleString("tr-TR");
const yuzde = (n: number | null) => (n === null ? "-" : `${n < 0 ? "−" : ""}%${Math.abs(n).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`);
const kisa = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} mn ₺` : tl(n));

function Gosterge({ ad, deger, alt, href }: { ad: string; deger: ReactNode; alt?: ReactNode; href?: string }) {
  const ic = (
    <Kart className={href ? "h-full transition-colors hover:border-marka-cizgi hover:shadow-md" : "h-full"}>
      <p className="text-xs text-zinc-500">{ad}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{deger}</p>
      {alt && <p className="mt-1 text-xs text-zinc-500">{alt}</p>}
    </Kart>
  );
  return href ? <Link href={href}>{ic}</Link> : ic;
}

export default async function Pano({ searchParams }: { searchParams: Promise<{ donem?: string; bas?: string; bit?: string; esik?: string }> }) {
  const k = await yetkiIste();
  const p = await searchParams;
  const donem = (Object.keys(DONEM_AD).includes(p.donem ?? "") ? p.donem : "ay") as Donem;
  const { bas, bit } = donemAraligi(donem, new Date(), { bas: p.bas, bit: p.bit });
  const oluEsik = [60, 90, 120, 180].includes(Number(p.esik)) ? Number(p.esik) : 90;
  const maliyet = maliyetGorur(k);
  const satisRolu = !yetkiVar(k, "satis.tumu"); // yalnız kendi rakamları
  const satisGorur = yetkiVar(k, "satis.gor");
  const aracGorur = yetkiVar(k, "arac.gor");
  const stokGorur = yetkiVar(k, "stok.gor");
  const teklifGorur = yetkiVar(k, "teklif");
  const tahsilatYol = yetkiVar(k, "tahsilat.al") ? "/tahsilat" : undefined;
  const [satisVar, satis, servis, depo, bugun, v, parca] = await Promise.all([satisGorur ? db.satis.findFirst({ select: { id: true } }) : null, satisOzeti(k), servisOzetiBul(k), depoOzeti(k), bugunOzeti(k), panoVerisi({ bas, bit, saticiId: satisRolu ? k.id : undefined, maliyet, oluEsik, dusukMarj: 5 }), kritikStoklar(db, 5)]);
  const o = v.ozet;
  // kutular dönemin ayrıntısını raporda açar; adresteki dönem panodakiyle aynıdır
  const raporda = (ad: string, ek = "") => `/raporlar/${ad}?donem=${donem}${donem === "ozel" ? `&bas=${p.bas ?? ""}&bit=${p.bit ?? ""}` : ""}${ek}`;

  // grafik: 62 günden kısa dönemde günlük, uzunda aylık sütun
  const basGun = trKunye(new Date(bas.getTime() + 1));
  const gunSayisi = Math.round((bit.getTime() - bas.getTime()) / 86_400_000);
  const kovalar = gunSayisi <= 62
    ? [...Array(gunSayisi)].map((_, i) => {
        const g = new Date(basGun.getTime() + i * 86_400_000);
        const anahtar = g.toISOString().slice(0, 10);
        const d = v.gunluk.find((x) => x.gun === anahtar);
        return { etiket: String(g.getUTCDate()), ipucu: g.toLocaleDateString("tr-TR", { timeZone: "UTC" }), ciro: d?.ciro ?? 0, adet: d?.adet ?? 0 };
      })
    : (() => {
        const aylar = new Map<string, { etiket: string; ipucu: string; ciro: number; adet: number }>();
        for (let g = new Date(basGun); g < bit; g = new Date(Date.UTC(g.getUTCFullYear(), g.getUTCMonth() + 1, 1))) {
          aylar.set(g.toISOString().slice(0, 7), { etiket: AYLAR[g.getUTCMonth()], ipucu: `${AYLAR[g.getUTCMonth()]} ${g.getUTCFullYear()}`, ciro: 0, adet: 0 });
        }
        for (const d of v.gunluk) { const a = aylar.get(d.gun.slice(0, 7)); if (a) { a.ciro += d.ciro; a.adet += d.adet; } }
        return [...aylar.values()];
      })();

  const esikSecimi = (
    <Secim name="esik" defaultValue={String(oluEsik)} className="w-32">
      {[60, 90, 120, 180].map((g) => <option key={g} value={g}>{g} gün</option>)}
    </Secim>
  );
  // teknisyen araç konumunu görür ama stokla ilgilenmez; ana ekranında kendi işleri kalır
  // hiç araç ya da parça girilmemişse sıfır dolu tablolar gösterilmez
  const aracStogu = aracGorur && (satisGorur || !servis) && o.stokAdet + o.rezerveAdet > 0 && <>
      <div className="mb-2 mt-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Araç stoğu · bugün</h2>
        {!satisGorur && (
          <form role="search" className="flex items-center gap-2 text-xs text-zinc-500">
            <label className="flex items-center gap-2 whitespace-nowrap">Ölü stok eşiği{esikSecimi}</label>
            <button className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-800 hover:bg-zinc-50">Uygula</button>
          </form>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Gosterge ad="Stoktaki araç" deger={sayi(o.stokAdet)} alt={`${sayi(o.rezerveAdet)} rezerve`} href="/araclar?durum=STOKTA" />
        {maliyet && <Gosterge ad="Stok değeri (maliyet)" deger={kisa(o.stokDeger ?? 0)} alt="Stokta ve rezerve" />}
        <Gosterge ad="Ortalama bekleme" deger={`${sayi(o.ortBekleme)} gün`} alt="Geliş tarihinden bugüne" />
        <Gosterge ad={`Ölü stok (${oluEsik}+ gün)`} deger={v.olu.length ? <span className="text-amber-700">{sayi(v.olu.length)}</span> : "0"} alt={maliyet ? kisa(v.olu.reduce((t, a) => t + a.deger, 0)) : undefined} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_2fr]">
        <Tablo basliklar={["Konum", "Araç", ...(maliyet ? ["Değer"] : []), "Ölü stok"]} bos={!v.konumlar.length}>
          {v.konumlar.map((x) => (
            <tr key={x.ad}><Hucre>{x.ad}</Hucre><Hucre>{x.adet}</Hucre>{maliyet && <Hucre>{kisa(x.deger)}</Hucre>}<Hucre>{x.olu || "-"}</Hucre></tr>
          ))}
        </Tablo>
        <Tablo basliklar={["Ölü stok", "Şase", "Konum", "Kondisyon", "Bekleme", ...(maliyet ? ["Maliyet"] : [])]} bos={!v.olu.length}>
          {v.olu.slice(0, 5).map((a) => (
            <tr key={a.id}>
              <Hucre>{a.ad}</Hucre><Hucre><Link href={`/araclar/${a.id}`} className="font-mono hover:underline">{a.sase}</Link></Hucre><Hucre>{a.konum}</Hucre>
              <Hucre>{KONDISYON_AD[a.kondisyon]}</Hucre><Hucre className={a.gun >= 180 ? "text-red-700" : "text-amber-700"}>{a.gun} gün</Hucre>
              {maliyet && <Hucre>{tl(a.deger)}</Hucre>}
            </tr>
          ))}
        </Tablo>
      </div>
      {v.olu.length > 5 && <p className="mt-1 text-right text-xs text-zinc-500">En uzun bekleyen 5 araç. <Link href="/raporlar/araclar" className="text-blue-700 hover:underline">Hepsi araç stok raporunda</Link></p>}
      </>;
  const parcaStogu = stokGorur && (parca.deger !== 0 || parca.kritik > 0 || parca.eksi > 0) && <>
      <h2 className="mb-2 mt-6 text-sm font-semibold">Parça ve aksesuar stoğu</h2>
      <div className="grid gap-4 xl:grid-cols-[1fr_2fr]">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">
          <Gosterge ad="Kritik seviyede" deger={parca.kritik ? <span className="text-amber-700">{sayi(parca.kritik)}</span> : "0"} alt="Kritik seviyeye inen ürün" href="/stok?durum=kritik" />
          <Gosterge ad="Eksi stokta" deger={parca.eksi ? <span className="text-red-700">{sayi(parca.eksi)}</span> : "0"} alt="Yönetici onayıyla stoksuz satılan" href="/stok?durum=eksi" />
          {maliyet && <Gosterge ad="Parça stok değeri" deger={kisa(parca.deger)} alt="Ortalama maliyetle" href="/stok" />}
        </div>
        <Tablo basliklar={["Sipariş verilecekler", "Kod", "Stokta", "Kritik seviye"]} bos={!parca.liste.length}>
          {parca.liste.map((x) => (
            <tr key={x.id}>
              <Hucre className="max-w-72 truncate"><Link href={`/stok/${x.id}`} className="hover:underline">{x.ad}</Link></Hucre>
              <Hucre className="font-mono text-xs">{x.kod}</Hucre>
              <Hucre className={x.miktar < 0 ? "text-red-700" : "text-amber-700"}>{sayi(x.miktar)} {x.birim}</Hucre>
              <Hucre>{x.kritik === null ? "-" : `${sayi(x.kritik)} ${x.birim}`}</Hucre>
            </tr>
          ))}
        </Tablo>
      </div>
      {parca.kritik > parca.liste.length && <p className="mt-1 text-right text-xs"><Link href="/stok?durum=kritik" className="text-blue-700 hover:underline">Kritik seviyedeki {sayi(parca.kritik)} ürünün hepsi</Link></p>}
      </>;

  return (
    <>
      <SayfaBaslik baslik={`Merhaba, ${k.adSoyad}`} aciklama="Yapılacaklar ve işletmenin özeti" />
      <KurulumAdimlari k={k} />
      <Bugun l={bugun} />
      {(satisGorur || satis || servis) && (
        <div className={`mb-6 grid grid-cols-1 gap-4 ${(satisGorur || satis) && servis ? "ozet-ikili xl:grid-cols-2" : ""}`}>
          {(satisGorur || satis) && <SatisOzeti v={satis} hedefler={satisGorur ? v.hedefler : null} hedefDuzenler={yetkiVar(k, "ayarlar") && !satisRolu} gorusmeAcar={!!satis} />}
          {servis && <ServisOzeti v={servis} tek={!satisGorur && !satis} />}
        </div>
      )}
      {depo && <div className="mb-6"><DepoOzeti v={depo} /></div>}
      {satisVar && <h2 className="mb-3 text-base font-semibold">{satisRolu ? "Kendi satışlarınız ve alacaklarınız" : "Pano"}</h2>}

      {satisVar && <SuzForm action="/" className="mb-5 flex flex-wrap items-end gap-2">
        <span className="gun-secimi flex flex-wrap items-end gap-2">
          <label className="text-xs text-zinc-500">
            Dönem
            <Secim name="donem" defaultValue={donem} className="mt-1 block !w-40">
              {Object.entries(DONEM_AD).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}
            </Secim>
          </label>
          <span className="gunler flex items-end gap-2">
            <label className="text-xs text-zinc-500">Başlangıç<Girdi type="date" name="bas" defaultValue={p.bas} className="mt-1 block !w-40" /></label>
            <label className="text-xs text-zinc-500">Bitiş<Girdi type="date" name="bit" defaultValue={p.bit} className="mt-1 block !w-40" /></label>
            <button className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm hover:bg-zinc-50">Uygula</button>
          </span>
        </span>
        {aracStogu && <label className="text-xs text-zinc-500">
          Ölü stok: kaç gündür satılmayan
          <span className="mt-1 block">{esikSecimi}</span>
        </label>}
        <span className="pb-2 text-xs text-zinc-500">{bas.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })} – {new Date(bit.getTime() - 1).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</span>
      </SuzForm>}

      {satisVar && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Gosterge ad={satisRolu ? "Cirom" : "Ciro"} deger={kisa(o.ciro)} alt={`Araç ${kisa(o.aracCiro)} · parça ve hizmet ${kisa(o.hizliCiro)}`} href={raporda("satislar")} />
            <Gosterge ad="Satılan araç" deger={sayi(o.aracAdet)} alt={`${sayi(o.hizliAdet)} parça / hizmet satışı`} href={raporda("arac-satislari")} />
            {maliyet ? (
              <Gosterge ad="Kâr (araç)" deger={kisa(o.kar ?? 0)} alt={`KDV hariç · kârlılık ${yuzde(o.marj)} · maliyeti girilmiş araçlar`} href={raporda("arac-satislari", "&g1=model&gor=ozet")} />
            ) : teklifGorur && (
              <Gosterge ad="Açık teklif" deger={sayi(o.teklifAcikAdet)} alt={kisa(o.teklifAcikTutar)} href="/teklifler?durum=ACIK" />
            )}
            <Gosterge ad="Tahsilat" deger={kisa(o.tahsilat)} alt="İade ödemeleri düşülmüş" href={tahsilatYol && raporda("tahsilatlar")} />
            <Gosterge ad="Açık alacak" deger={kisa(o.acikAlacak)} alt={`${sayi(o.acikAlacakAdet)} satış · bugün itibarıyla`} href={tahsilatYol && "/raporlar/acik-alacaklar"} />
            <Gosterge ad="Vadesi geçen senet/çek" deger={o.vadesiGecenAdet ? <span className="text-red-700">{kisa(o.vadesiGecen)}</span> : "-"} alt={`${sayi(o.vadesiGecenAdet)} adet`} href={tahsilatYol} />
            {maliyet && teklifGorur && <Gosterge ad="Açık teklif" deger={sayi(o.teklifAcikAdet)} alt={kisa(o.teklifAcikTutar)} href="/teklifler?durum=ACIK" />}
            {teklifGorur && <Gosterge ad="Teklif dönüşümü" deger={yuzde(o.teklifDonusum)} alt={`Dönemde ${sayi(o.teklifDonem)} teklif · sonuçlananlar içinde`} href={raporda("teklifler")} />}
          </div>

          <div className="mt-4 esit grid gap-4 xl:grid-cols-2">
          <Kart baslik="Ciro" sag={<span className="text-xs text-zinc-500">{gunSayisi <= 62 ? "Günlük" : "Aylık"} · üzerine gelince ayrıntı</span>}>
            {o.ciro ? <Trend kovalar={kovalar} /> : <p className="py-8 text-center text-sm text-zinc-500">Bu dönemde satış yok.</p>}
          </Kart>

            <Kart baslik="Kampanya önerileri" sag={<span className="text-xs text-zinc-500">Ölü stoktan üretilir</span>}>
              {v.oneriler.length ? (
                <ul className="space-y-3">
                  {v.oneriler.map((x) => <li key={x.baslik} className="text-sm"><p className="font-medium">{x.baslik}</p><p className="text-zinc-600">{x.aciklama}</p></li>)}
                </ul>
              ) : <p className="text-sm text-zinc-500">{oluEsik} günü geçen stok yok; öneri üretilmedi.</p>}
            </Kart>
          </div>

          <details className="mt-6">
          <summary className="cursor-pointer text-sm font-semibold">{satisRolu ? "Model bazında satışlarım" : "Model ve personel bazında satışlar"}</summary>
          <div className="esit grid gap-x-6 genis:grid-cols-2">
          <div className="min-w-0">
          <h2 className="mb-2 mt-4 text-sm font-semibold">Model bazında araç satışı</h2>
          <Tablo basliklar={["Model", "Adet", "Ciro", ...(maliyet ? ["Kâr", "Kârlılık"] : []), "Ort. satış süresi"]} bos={!v.markalar.length}>
            {v.markalar.map((m) => (
              <tr key={m.ad}>
                <Hucre>{m.ad}</Hucre><Hucre>{m.adet}</Hucre><Hucre>{tl(m.ciro)}</Hucre>
                {maliyet && <><Hucre>{tl(m.kar)}</Hucre><Hucre>{yuzde(m.karTabani ? (m.kar / m.karTabani) * 100 : null)}</Hucre></>}
                <Hucre>{m.sureAdet ? `${Math.round(m.sureToplam / m.sureAdet)} gün` : "-"}</Hucre>
              </tr>
            ))}
          </Tablo>
          </div>

          {!satisRolu && (
            <div className="min-w-0">
              <h2 className="mb-2 mt-4 text-sm font-semibold">Personel</h2>
              <Tablo basliklar={["Satıcı", "Araç", "Ciro", "Parça ve hizmet", ...(maliyet ? ["Kâr"] : []), "Ort. satış süresi"]} bos={!v.personel.length}>
                {v.personel.map((x) => (
                  <tr key={x.ad}>
                    <Hucre>{x.ad}</Hucre><Hucre>{x.adet}</Hucre><Hucre>{tl(x.ciro)}</Hucre><Hucre>{tl(x.hizliCiro)}</Hucre>
                    {maliyet && <Hucre>{tl(x.kar)}</Hucre>}
                    <Hucre>{x.sureAdet ? `${Math.round(x.sureToplam / x.sureAdet)} gün` : "-"}</Hucre>
                  </tr>
                ))}
              </Tablo>
            </div>
          )}
          </div>
          </details>

          {maliyet && v.dusukMarjlar.length > 0 && (
            <>
              <h2 className="mb-2 mt-6 text-sm font-semibold">Kârlılığı %5&apos;in altında kalan satışlar</h2>
              <Tablo basliklar={["Form no", "Model", "Ciro", "Kâr", "Kârlılık"]}>
                {v.dusukMarjlar.map((x) => (
                  <tr key={x.id}>
                    <Hucre><Link href={`/satislar/${x.id}`} className="hover:underline">{belgeNoGoster(x.belgeNo, x.formNo)}</Link></Hucre><Hucre>{x.ad}</Hucre><Hucre>{tl(x.ciro)}</Hucre>
                    <Hucre className={x.kar < 0 ? "text-red-700" : ""}>{tl(x.kar)}</Hucre><Hucre>{yuzde(x.marj)}</Hucre>
                  </tr>
                ))}
              </Tablo>
            </>
          )}
        </>
      )}

      {/* satış görmeyen depocu parçayla çalışır, araç listesi altta kalır */}
      {satisGorur ? <>{aracStogu}{parcaStogu}</> : <>{parcaStogu}{aracStogu}</>}
      <ModulKartlari k={k} />
    </>
  );
}
