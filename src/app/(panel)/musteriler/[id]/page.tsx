import { ServisGecmisi } from "@/components/ServisGecmisi";
import { IzinListesi } from "@/components/IzinListesi";
import { SilButonu } from "@/components/SilButonu";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { satisDurumAd, tarih, teklifDurum, telefonGoster, tl } from "@/lib/bicim";
import { izinleriBul, surecSuzgeci } from "@/lib/akis";
import { SUREC_DURUM_AD } from "@/lib/akisHesap";
import { cariEkstre } from "@/lib/cari";
import { db } from "@/lib/db";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { kendiDisi, yetkiVar } from "@/lib/yetki";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { bugunTr, gunTr } from "@/lib/dogrulama/teklif";
import { AcilisBakiyesi } from "./AcilisBakiyesi";

export default async function MusteriDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("cari.gor");
  const id = Number((await params).id);
  const c = Number.isInteger(id)
    ? await db.cari.findUnique({
        where: { id },
        include: {
          satislar: { orderBy: { tarih: "desc" }, include: { kalemler: { include: { arac: true } }, satici: true } },
          garantiler: { include: { arac: true } },
          teklifler: { orderBy: { tarih: "desc" }, take: 20, include: { kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } } } },
        },
      })
    : null;
  if (!c) notFound();
  // yetkisi olmayana bakiye hiç hesaplanmaz; satış ve teklifler yetkisinin kapsadığı kadar listelenir
  const ekstre = cariBakiyeGorur(k) ? await cariEkstre(c.id) : null;
  const acilis = ekstre?.satirlar.find((x) => x.acilisCariId);
  const bakiye = ekstre?.kapanis ?? 0;
  const satislar = yetkiVar(k, "satis.gor") ? c.satislar.filter((s) => !kendiDisi(k, s.saticiId)) : null;
  const teklifler = yetkiVar(k, "teklif") ? c.teklifler.filter((t) => !kendiDisi(k, t.saticiId)) : [];
  const izinler = yetkiVar(k, "izin.al") ? await izinleriBul({ cariId: c.id }) : null;
  const surecler = yetkiVar(k, "akis") ? await db.surec.findMany({ where: { cariId: c.id, ...surecSuzgeci(k) }, orderBy: { id: "desc" }, take: 20, include: { satici: { select: { adSoyad: true } } } }) : null;
  // kişisel verileri tümüyle silinen kartta yeni işlem yapılmaz
  const kapali = c.kisiselKapsam === "TAM";
  const bilgi: [string, string][] = [
    ["TCKN / VKN", c.tckn ?? c.vkn ?? "-"],
    ["Vergi dairesi", c.vergiDairesi ?? "-"],
    ["Telefon", [c.telefon, c.telefon2].filter(Boolean).map(telefonGoster).join(", ") || "-"],
    ["E-posta", c.eposta ?? "-"],
    ["Adres", [c.acikAdres, [c.ilce, c.il].filter(Boolean).join("/")].filter(Boolean).join(" ") || "-"],
    ["Doğum tarihi", tarih(c.dogumTarihi)],
    ["KVKK aydınlatması", c.kvkkOnay ? "Yapıldı" : "Yapılmadı"],
  ];
  return (
    <>
      <SayfaBaslik baslik={c.unvan} aciklama={`Müşteri no ${c.id}`} sag={
          <div className="flex flex-wrap items-center gap-2">
            {kapali && <Etiket renk="gri">Kişisel verileri silindi · {tarih(c.kisiselSilme)}</Etiket>}
            {!kapali && yetkiVar(k, "tahsilat.al") && <BaglantiButon href={`/tahsilat/yeni?cari=${c.id}`}>Tahsilat al</BaglantiButon>}
            {!kapali && yetkiVar(k, "finans.islem") && (
              <BaglantiButon href={`/finans/hareket?tur=CIKIS&cari=${c.id}${bakiye < -0.004 ? `&tutar=${Math.abs(bakiye).toFixed(2)}` : ""}`} className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Ödeme yap</BaglantiButon>
            )}
            {yetkiVar(k, "kayit.sil") && <SilButonu tur="cari" id={c.id} ad={c.unvan} />}
            {yetkiVar(k, "kvkk.dokum") && <BaglantiButon href={`/musteriler/${c.id}/kisisel-veri`} className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Kişisel veriler</BaglantiButon>}
            {!kapali && yetkiVar(k, "cari.duzenle") && <BaglantiButon href={`/musteriler/${c.id}/duzenle`} className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Düzenle</BaglantiButon>}
          </div>
        }
      />
      <div className="grid items-start gap-4 xl:grid-cols-[24rem_1fr]">
      <div className="space-y-4 xl:sticky xl:top-20">
      {ekstre && <div className="grid grid-cols-2 gap-3">
        <Kart><p className="text-xs text-zinc-500">Toplam borç</p><p className="mt-1 text-lg font-semibold">{tl(ekstre.satirlar.reduce((t, x) => t + x.borc, 0))}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Toplam alacak</p><p className="mt-1 text-lg font-semibold">{tl(ekstre.satirlar.reduce((t, x) => t + x.alacak, 0))}</p></Kart>
        <Kart className="col-span-2">
          <p className="text-xs text-zinc-500">Bakiye</p>
          <p className={`mt-1 text-lg font-semibold ${bakiye > 0.004 ? "text-red-600" : bakiye < -0.004 ? "text-green-700" : ""}`}>
            {tl(Math.abs(bakiye))} {bakiye > 0.004 ? "borçlu" : bakiye < -0.004 ? "alacaklı" : ""}
          </p>
        </Kart>
      </div>}
      <Kart baslik="Bilgiler">
        <dl className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-2">
          {bilgi.map(([k, v]) => (
            <div key={k}><dt className="text-xs text-zinc-500">{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        {c.not && <p className="mt-4 whitespace-pre-line text-sm text-zinc-600">{c.not}</p>}
      </Kart>
      {izinler && (
        <Kart baslik="KVKK ve izinler" sag={!kapali && <Link href={`/izinler/al?cari=${c.id}`} className="text-sm text-zinc-600 hover:underline">İzin al</Link>}><IzinListesi izinler={izinler} geriCekilir /></Kart>
      )}
      {surecler && (
        <Kart baslik="İş akışı" sag={!kapali && <Link href={`/akis/yeni?cari=${c.id}`} className="text-sm text-zinc-600 hover:underline">Yeni görüşme</Link>}>
          {surecler.length ? (
            <ul className="space-y-1.5 text-sm">{surecler.map((s) => <li key={s.id}><Link href={`/akis/${s.id}`} className="font-medium hover:underline">{s.ilgi ?? "Görüşme"}</Link> <span className="text-xs text-zinc-500">{tarih(s.olusturma)} · {SUREC_DURUM_AD[s.durum]}{s.satici && ` · ${s.satici.adSoyad}`}</span></li>)}</ul>
          ) : <p className="text-sm text-zinc-500">Süreç yok.</p>}
        </Kart>
      )}
      </div>
      <div className="min-w-0">
      {satislar && <>
      <h2 className="mb-2 text-sm font-semibold">Satışlar</h2>
      <Tablo basliklar={["Form no", "Tarih", "Araç / ürün", "Tutar", "Durum", "Satıcı"]} bos={!satislar.length}>
        {satislar.map((s) => (
          <tr key={s.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/satislar/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.formNo)}</Link></Hucre>
            <Hucre>{tarih(s.tarih)}</Hucre>
            <Hucre>{s.kalemler.map((k) => (k.arac ? `${k.aciklama} (${k.arac.sase})` : k.aciklama)).join(", ")}</Hucre>
            <Hucre>{tl(s.genelToplam)}</Hucre>
            <Hucre><Etiket renk={s.durum === "IPTAL" ? "kirmizi" : s.durum === "FATURALANDI" ? "yesil" : "sari"}>{satisDurumAd(s)}</Etiket></Hucre>
            <Hucre>{s.satici?.adSoyad ?? "-"}</Hucre>
          </tr>
        ))}
      </Tablo>
      </>}

      {teklifler.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-sm font-semibold">Teklifler</h2>
          <Tablo basliklar={["No", "Tarih", "Kalemler", "Tutar", "Durum"]}>
            {teklifler.map((t) => {
              const d = teklifDurum(t);
              return (
                <tr key={t.id}>
                  <Hucre><Link href={`/teklifler/${t.id}`} className="font-medium hover:underline">{belgeNoGoster(t.belgeNo, t.teklifNo)}</Link></Hucre>
                  <Hucre>{tarih(t.tarih)}</Hucre>
                  <Hucre className="max-w-72 truncate">{t.kalemler.map((x) => x.aciklama).join(", ")}</Hucre>
                  <Hucre>{tl(t.genelToplam)}</Hucre>
                  <Hucre><Etiket renk={d.renk}>{d.ad}</Etiket></Hucre>
                </tr>
              );
            })}
          </Tablo>
        </>
      )}

      <ServisGecmisi cariId={c.id} />

      {ekstre && <>
      <div className="mb-2 mt-6 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Cari ekstre</h2>
        <div className="flex gap-4">
          {!kapali && yetkiVar(k, "finans.islem") && (
            <AcilisBakiyesi cariId={c.id} tedarikci={c.rol === "TEDARIKCI"} bugun={bugunTr()}
              kayit={acilis ? { yon: acilis.borc ? "BORC" : "ALACAK", tutar: String(acilis.borc || acilis.alacak).replace(".", ","), tarih: gunTr(acilis.tarih) } : null} />
          )}
          <Link href={`/yazdir/ekstre/${c.id}`} target="_blank" className="text-sm text-zinc-600 hover:underline">Ekstreyi yazdır</Link>
        </div>
      </div>
      <Tablo basliklar={["Tarih", "Açıklama", "Borç", "Alacak", "Bakiye"]} bos={!ekstre.satirlar.length}>
        {[...ekstre.satirlar].reverse().map((h) => (
          <tr key={h.id}>
            <Hucre>{tarih(h.tarih)}</Hucre>
            <Hucre>{h.satis ? <Link href={`/satislar/${h.satis.id}`} className="hover:underline">{h.aciklama}</Link> : h.aciklama}</Hucre>
            <Hucre>{h.borc ? tl(h.borc) : ""}</Hucre>
            <Hucre>{h.alacak ? tl(h.alacak) : ""}</Hucre>
            <Hucre>{tl(h.bakiye)}</Hucre>
          </tr>
        ))}
      </Tablo>
      </>}
      <KayitGecmisi tablo="Cari" id={c.id} className="mt-6" />
      </div>
      </div>
    </>
  );
}
