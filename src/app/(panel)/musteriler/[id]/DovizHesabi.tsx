import Link from "next/link";
import { BakiyeTutari } from "@/components/BakiyeTutari";
import { Etiket, Hucre, Kart, Tablo } from "@/components/ui";
import { paraYaz, tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { dovizAcik, dovizDurumlari, kayitliKur } from "@/lib/doviz";
import { DOVIZ_AD, kurYaz, type Birim } from "@/lib/doviz/hesap";
import type { OturumKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { CariDovizi, KurFarkiIptalButonu, KurFarkiYaz } from "../../doviz/Formlar";

/** Sol sütun: carinin döviz bakiyesi ve yazılmamış kur farkı. Ayar kapalıysa hiçbir şey göstermez; çağıran bakiye yetkisine bakar. */
export async function DovizKarti({ k, cari, kapali }: { k: OturumKullanici; cari: { id: number; dovizBirimi: string | null }; kapali: boolean }) {
  if (!(await dovizAcik())) return null;
  const birim = cari.dovizBirimi as Birim | null, degisir = !kapali && yetkiVar(k, "doviz.islem");
  if (!birim && !degisir) return null;
  if (!birim) return <Kart baslik="Döviz hesabı" sag={<CariDovizi cariId={cari.id} birim={null} />}><p className="text-sm text-zinc-500">Yalnız TL izleniyor.</p></Kart>;
  const [d, kur, oranlar] = await Promise.all([
    dovizDurumlari({ cariId: cari.id }).then((l) => l.find((x) => x.birim === birim) ?? { doviz: 0, acikTl: 0, tl: 0, kurFarki: 0 }),
    kayitliKur(db, birim, bugunTr()),
    db.kdvOrani.findMany({ where: { aktif: true, oran: { gt: 0 } }, orderBy: { oran: "desc" }, select: { oran: true } }),
  ]);
  const yon = (n: number) => (n > 0.004 ? "borçlu" : n < -0.004 ? "alacaklı" : "");
  return (
    <Kart baslik={`Döviz hesabı · ${DOVIZ_AD[birim]}`} sag={degisir && <CariDovizi cariId={cari.id} birim={birim} />}>
      <p className={`text-lg font-semibold tabular-nums ${d.doviz > 0.004 ? "text-red-600" : d.doviz < -0.004 ? "text-green-700" : ""}`}>{paraYaz(Math.abs(d.doviz), birim)} <span className="text-sm font-medium">{yon(d.doviz)}</span></p>
      <p className="mt-1 text-xs text-zinc-500">
        {Math.abs(d.doviz) >= 0.01 && <>İşlem kurlarıyla {tl(Math.abs(d.acikTl))}. </>}
        {kur ? <>Son kur {kurYaz(kur.kur)} ({tarih(kur.tarih)}){Math.abs(d.doviz) >= 0.01 && <>, bugünkü karşılığı {tl(Math.abs(d.doviz) * kur.kur)}</>}.</> : <span className="text-amber-700">Son bir haftanın kuru girilmemiş.{degisir && <> <Link href="/doviz" className="underline">Kur gir</Link></>}</span>}
      </p>
      {Math.abs(d.kurFarki) >= 0.01 && (
        <div className="mt-3 space-y-2 border-t border-zinc-100 pt-3 text-sm">
          <p>Ödenen kısmın kur farkı <b>{tl(Math.abs(d.kurFarki))}</b><span className="block text-xs text-zinc-500">{d.kurFarki > 0 ? "Bizim lehimize; faturasını biz keseriz." : "Carinin lehine; faturasını o keser."} TL bakiyeye henüz yazılmadı.</span></p>
          {!kapali && yetkiVar(k, "doviz.kurFarki") && <KurFarkiYaz cariId={cari.id} birim={birim} tutar={d.kurFarki} kdvOranlari={oranlar.map((x) => Number(x.oran))} bugun={bugunTr()} />}
        </div>
      )}
      {!kapali && yetkiVar(k, "tahsilat.al") && <p className="mt-3 border-t border-zinc-100 pt-3 text-sm"><Link href={`/doviz/tahsilat?cari=${cari.id}`} className="font-medium text-blue-700 hover:underline">Döviz al</Link></p>}
    </Kart>
  );
}

const EKSTRE_BOYU = 20;

/** Sağ sütun: dövizli hareketler (son 20) ve kur farkı kayıtları */
export async function DovizEkstresi({ k, cariId }: { k: OturumKullanici; cariId: number }) {
  if (!(await dovizAcik())) return null;
  const [l, farklar] = await Promise.all([
    db.cariHareket.findMany({ where: { cariId, doviz: { not: null } }, orderBy: [{ tarih: "asc" }, { id: "asc" }], select: { id: true, tarih: true, aciklama: true, doviz: true, kur: true, dovizBorc: true, dovizAlacak: true, borc: true, alacak: true } }),
    db.kurFarki.findMany({ where: { cariId }, orderBy: { id: "desc" } }),
  ]);
  if (!l.length) return null;
  const birimler = [...new Set(l.map((x) => x.doviz as Birim))];
  return (
    <>
      {birimler.map((birim) => {
        let bakiye = 0;
        const satirlar = l.filter((x) => x.doviz === birim).map((x) => ({ ...x, bakiye: (bakiye += Number(x.dovizBorc) - Number(x.dovizAlacak)) })).reverse();
        return (
          <div key={birim}>
            <div className="mb-2 mt-6 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Döviz ekstresi · {DOVIZ_AD[birim]}{satirlar.length > EKSTRE_BOYU && <span className="ml-2 font-normal text-zinc-500">son {EKSTRE_BOYU} hareket</span>}</h2>
              <Link href={`/yazdir/doviz-ekstre/${cariId}?birim=${birim}`} target="_blank" className="text-sm text-zinc-600 hover:underline">Tamamını yazdır</Link>
            </div>
            <Tablo basliklar={["Tarih", "Açıklama", "Kur", "Alacak", "Borç", "Bakiye", "TL karşılığı"]} sagaYasli={["Kur", "Alacak", "Borç", "Bakiye", "TL karşılığı"]}>
              {satirlar.slice(0, EKSTRE_BOYU).map((h) => (
                <tr key={h.id}>
                  <Hucre>{tarih(h.tarih)}</Hucre>
                  <Hucre className="w-full min-w-40 max-w-0 truncate" baslik={h.aciklama ?? undefined}>{h.aciklama}</Hucre>
                  <Hucre className="text-right tabular-nums">{h.kur ? kurYaz(Number(h.kur)) : ""}</Hucre>
                  <Hucre className="text-right tabular-nums">{Number(h.dovizAlacak) ? paraYaz(h.dovizAlacak, birim) : ""}</Hucre>
                  <Hucre className="text-right tabular-nums">{Number(h.dovizBorc) ? paraYaz(h.dovizBorc, birim) : ""}</Hucre>
                  <Hucre className="text-right"><BakiyeTutari tutar={h.bakiye} birim={birim} /></Hucre>
                  <Hucre className="text-right tabular-nums">{tl(Number(h.borc) - Number(h.alacak))}</Hucre>
                </tr>
              ))}
            </Tablo>
          </div>
        );
      })}
      {farklar.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-sm font-semibold">Kur farkları</h2>
          <Tablo basliklar={["No", "Tarih", "Yön", "Tutar", "İçindeki KDV", "Fatura no", "Kaydeden", ""]} sagaYasli={["Tutar", "İçindeki KDV"]}>
            {farklar.map((x) => {
              const t = Number(x.tutar);
              return (
                <tr key={x.id} className={x.iptalZamani ? "text-zinc-400 line-through" : ""}>
                  <Hucre>{x.belgeNo}</Hucre>
                  <Hucre>{tarih(x.tarih)}</Hucre>
                  <Hucre><Etiket renk={t > 0 ? "yesil" : "sari"}>{t > 0 ? "Lehimize, biz keseriz" : "Onun lehine, o keser"}</Etiket></Hucre>
                  <Hucre className="text-right tabular-nums">{tl(Math.abs(t))}</Hucre>
                  <Hucre className="text-right tabular-nums">{x.kdvTutar ? tl(Math.abs(Number(x.kdvTutar))) : "-"}</Hucre>
                  <Hucre>{x.faturaNo ?? "-"}</Hucre>
                  <Hucre>{x.kaydeden ?? "-"}</Hucre>
                  <Hucre>{x.iptalZamani ? <span className="text-xs">İptal: {x.iptalNedeni}</span> : yetkiVar(k, "doviz.kurFarki") && <KurFarkiIptalButonu id={x.id} />}</Hucre>
                </tr>
              );
            })}
          </Tablo>
        </>
      )}
    </>
  );
}
