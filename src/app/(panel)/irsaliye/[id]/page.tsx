import Link from "next/link";
import { notFound } from "next/navigation";
import { BelgeZinciri } from "@/components/BelgeZinciri";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { miktar, tarih, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { efaturaAyarlari, irsaliyeGonderimiAcikMi } from "@/lib/efatura/ayar";
import { EBELGE_DURUM_AD, EBELGE_DURUM_RENK, SONUCSUZ } from "@/lib/efatura/durum";
import { eIrsaliyeKapatilabilir } from "@/lib/efatura/irsaliyeGonder";
import { irsaliyeDepolari, SATISA_BAGLANABILIR } from "@/lib/irsaliye";
import { faturayaKalan, IRSALIYE_DURUM, IRSALIYE_TUR_AD, sonFaturaGunu } from "@/lib/irsaliyeHesap";
import { yetkiIste } from "@/lib/oturum";
import { kendiDisi, yalnizKendi, yetkiVar } from "@/lib/yetki";
import { EIrsaliyeDurumDugmesi, EIrsaliyeGonder, SatisaBagla } from "../EIrsaliye";
import { eKapat, irsaliyeBitir } from "../eylem";

const ikincil = "border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50";

export default async function IrsaliyeDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("irsaliye");
  const id = Number((await params).id);
  const i = Number.isInteger(id) ? await db.irsaliye.findUnique({ where: { id }, include: { cari: { select: { id: true, unvan: true } }, satis: { select: { id: true, belgeNo: true, formNo: true, faturaNo: true, durum: true, saticiId: true } }, alisIade: { select: { id: true, belgeNo: true, faturaNo: true } }, kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { id: true, kod: true } }, arac: { select: { id: true, sase: true } } } }, eIrsaliyeler: { orderBy: { id: "desc" }, omit: { xml: true } } } }) : null;
  if (!i) notFound();
  const gecerli = i.durum === "GECERLI", bekler = gecerli && i.tur === "SATIS" && !i.satisId;
  const satar = yetkiVar(k, "satis.arac", "satis.hizli"), satisGorur = yetkiVar(k, "satis.gor");
  const [{ baglanti }, digerleri, satislar] = await Promise.all([
    efaturaAyarlari(),
    bekler && satar ? db.irsaliye.findMany({ where: { ...SATISA_BAGLANABILIR, cariId: i.cariId }, orderBy: { id: "asc" }, select: { id: true } }) : [],
    bekler && satisGorur ? db.satis.findMany({ where: { cariId: i.cariId!, durum: { in: ["KAYITLI", "FATURALANDI"] }, tarih: { gte: new Date(i.duzenleme.getTime() - 30 * 86_400_000) }, ...yalnizKendi(k) }, orderBy: { tarih: "desc" }, take: 20, select: { id: true, belgeNo: true, formNo: true, tarih: true, durum: true, kalemler: { select: { aciklama: true } } } }) : [],
  ]);
  const depoId = k.cokluDepo && i.stokDusen ? (await irsaliyeDepolari(db, [id])).get(id) : undefined;
  const depo = depoId ? await db.depo.findUnique({ where: { id: depoId }, select: { ad: true } }) : null;
  const e = i.eIrsaliyeler.find((x) => x.kilit), eskiE = i.eIrsaliyeler.filter((x) => !x.kilit), gonderir = yetkiVar(k, "irsaliye.gonder");
  const kalan = faturayaKalan(i.sevk), geriGelen = i.kalemler.some((x) => Number(x.donen) > 0);
  const kapatir = gecerli && yetkiVar(k, "irsaliye.iptal"), stokNotu = i.stokDusen ? " Mal stoğa geri girer." : " Stok değişmez; malı stoktan düşen kayıt satışın ya da iadenin kendisidir.";
  const satisGoster = i.satis && satisGorur && !kendiDisi(k, i.satis.saticiId);
  return (
    <>
      <SayfaBaslik
        baslik={`İrsaliye ${i.belgeNo}`}
        aciklama={`${IRSALIYE_TUR_AD[i.tur]} · ${i.hazirlayan}, ${tarihSaat(i.olusturma)}`}
        sag={
          <div className="flex flex-wrap items-center gap-2">
            <Etiket renk={IRSALIYE_DURUM[i.durum].renk}>{IRSALIYE_DURUM[i.durum].ad}</Etiket>
            {kapatir && !e && <NedenPenceresi baslik="İrsaliyeyi iptal et" dugme="İptal et" aciklama={`Mal hiç gitmediyse ya da irsaliye yanlış yazıldıysa kullanın.${i.satisId && !i.satistan ? " Stok satışta düşmüş kalır." : stokNotu} Kâğıt irsaliye kestiyseniz bütün nüshalarına "iptal" yazıp saklayın.`} eylem={irsaliyeBitir.bind(null, i.id, "IPTAL")} bitti="İrsaliye iptal edildi." />}
            {kapatir && !(i.satisId && !i.satistan) && <NedenPenceresi baslik="Mal geri geldi" dugme="Mal geri geldi" aciklama={`Mal teslim edilemeden ya da faturası kesilmeden geri geldiyse kullanın.${i.stokDusen ? stokNotu : i.satistan ? " Satış ve stok değişmez; müşteri vazgeçtiyse ayrıca satışı iptal edin ya da iade alın." : " Stok değişmez."}`} eylem={irsaliyeBitir.bind(null, i.id, "DONDU")} bitti="Mal geri geldi olarak kapatıldı." />}
            {gecerli && !e && <BaglantiButon href={`/irsaliye/${i.id}/duzenle`} className={ikincil}>Sevk bilgilerini düzelt</BaglantiButon>}
            <BaglantiButon href={`/yazdir/irsaliye/${i.id}`} target="_blank" className={bekler ? ikincil : ""}>Yazdır / PDF</BaglantiButon>
            {bekler && satislar.length > 0 && <SatisaBagla id={i.id} satislar={satislar.map((s) => ({ id: s.id, no: belgeNoGoster(s.belgeNo, s.formNo), tarih: tarih(s.tarih), mal: s.kalemler.map((x) => x.aciklama).join(", "), faturali: s.durum === "FATURALANDI" }))} />}
            {bekler && satar && <BaglantiButon href={`/satislar/yeni?irsaliye=${i.id}`}>Satışa çevir</BaglantiButon>}
          </div>
        }
      />
      <BelgeZinciri adimlar={[
        ...(i.alisIade ? [{ ad: "Alış iadesi", deger: i.alisIade.belgeNo, href: yetkiVar(k, "alis.iade") ? `/stok/alis-iade/${i.alisIade.id}` : undefined }] : []),
        { ad: "İrsaliye", deger: e?.belgeNo ?? i.matbuNo ?? i.belgeNo },
        ...(i.tur === "SATIS" ? [{ ad: "Satış", deger: i.satis ? belgeNoGoster(i.satis.belgeNo, i.satis.formNo) : "yok", href: satisGoster ? `/satislar/${i.satis!.id}` : undefined, bos: !i.satis }, { ad: "Fatura", deger: i.satis?.faturaNo ?? (i.satis?.durum === "FATURALANDI" ? "kesildi" : "kesilmedi"), bos: i.satis?.durum !== "FATURALANDI" }] : []),
      ]} />
      {i.kapanisNedeni && <p className={`mb-4 rounded-md px-3 py-2 text-sm ${i.durum === "IPTAL" ? "bg-red-50 text-red-800" : "bg-zinc-100 text-zinc-700"}`}>{IRSALIYE_DURUM[i.durum].ad} · {i.kapatan}, {tarihSaat(i.kapanisZamani)}: {i.kapanisNedeni}</p>}
      {bekler && (
        <p className={`mb-4 rounded-md px-3 py-2 text-sm ${kalan < 0 ? "bg-red-50 text-red-800" : "bg-blue-50 text-blue-900"}`}>
          Faturası bekleniyor. Son gün {tarih(sonFaturaGunu(i.sevk))}{kalan < 0 ? ", süre geçti" : kalan ? ` (${kalan} gün)` : " (bugün)"}.{satar ? " \"Satışa çevir\" ile satışını girip faturasını kesin; stok ikinci kez düşmez." : ""}
          {digerleri.length > 1 && satar && <> Bu müşterinin {digerleri.length} irsaliyesi bekliyor: <Link href={`/satislar/yeni?irsaliye=${digerleri.map((x) => x.id).join(",")}`} className="font-medium underline">hepsini tek satışa çevir</Link>.</>}
        </p>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_24rem]">
        <div className="min-w-0">
          <Tablo basliklar={["#", "Kod / şase", "Mal", "Miktar", ...(geriGelen ? ["Geri gelen"] : [])]} sagaYasli={["Miktar", "Geri gelen"]}>
            {i.kalemler.map((x) => (
              <tr key={x.id}>
                <Hucre>{x.sira}</Hucre>
                <Hucre className="font-mono text-xs">{x.arac ? yetkiVar(k, "arac.gor") ? <Link href={`/araclar/${x.arac.id}`} className="hover:underline">{x.arac.sase}</Link> : x.arac.sase : x.urun ? yetkiVar(k, "stok.gor") ? <Link href={`/stok/${x.urun.id}`} className="hover:underline">{x.urun.kod}</Link> : x.urun.kod : "-"}</Hucre>
                <Hucre className="max-w-96 truncate" baslik={x.aciklama}>{x.aciklama}</Hucre>
                <Hucre className="text-right tabular-nums">{miktar(x.miktar)} {x.birim}</Hucre>
                {geriGelen && <Hucre className="text-right tabular-nums">{Number(x.donen) ? miktar(x.donen) : "-"}</Hucre>}
              </tr>
            ))}
          </Tablo>
          <KayitGecmisi tablo="Irsaliye" id={i.id} className="mt-6" />
        </div>
        <div className="grid gap-4">
          <Kart baslik="Sevk bilgileri">
            <dl className="grid grid-cols-[7rem_1fr] gap-2 text-sm">
              <dt className="text-zinc-500">Kime</dt><dd>{i.cari ? yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${i.cari.id}`} className="hover:underline">{i.cari.unvan}</Link> : i.cari.unvan : "Kendi işyerimiz"}</dd>
              <dt className="text-zinc-500">Teslim adresi</dt><dd>{i.teslimAdresi} {[i.teslimPosta, [i.teslimIlce, i.teslimIl].filter(Boolean).join("/")].filter(Boolean).join(" ")}</dd>
              {i.cikisAdresi && <><dt className="text-zinc-500">Çıkış adresi</dt><dd>{i.cikisAdresi}</dd></>}
              <dt className="text-zinc-500">Düzenleme</dt><dd>{tarihSaat(i.duzenleme)}</dd>
              <dt className="text-zinc-500">Fiili sevk</dt><dd>{tarihSaat(i.sevk)}</dd>
              <dt className="text-zinc-500">Araç / şoför</dt><dd>{[i.plaka, i.soforAd].filter(Boolean).join(" · ") || "-"}</dd>
              {i.tasiyiciUnvan && <><dt className="text-zinc-500">Taşıyıcı</dt><dd>{i.tasiyiciUnvan}{i.tasiyiciVkn && ` · ${i.tasiyiciVkn}`}</dd></>}
              <dt className="text-zinc-500">Matbu no</dt><dd>{i.matbuNo ?? "-"}</dd>
              <dt className="text-zinc-500">Stok</dt><dd>{i.stokDusen ? `Bu irsaliyeyle düştü${depo ? ` · ${depo.ad}` : ""}` : !gecerli ? "Etkisi yok" : i.satisId ? "Satışta düştü" : i.alisIadeId ? "Alış iadesinde düştü" : "Değişmedi"}</dd>
              {i.not && <><dt className="text-zinc-500">Not</dt><dd className="whitespace-pre-line">{i.not}</dd></>}
            </dl>
          </Kart>
          {(e || eskiE.length > 0 || (gecerli && gonderir)) && (
            <Kart baslik="E-irsaliye">
              <div className="space-y-3 text-sm">
                {e ? (
                  <>
                    <p className="flex flex-wrap items-center gap-2"><Etiket renk={EBELGE_DURUM_RENK[e.durum]}>{EBELGE_DURUM_AD[e.durum]}</Etiket><span className="font-mono">{e.belgeNo ?? "numara bekleniyor"}</span></p>
                    <p className="text-xs text-zinc-500">{e.gonderen}, {tarihSaat(e.gonderim)}{e.sanalAlici ? " · alıcı kayıtlı değil, GİB sanal alıcısına iletildi" : ""}</p>
                    {SONUCSUZ.includes(e.durum) && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Entegratörden yanıt alınamadı, irsaliye gönderilmiş olabilir. Sonucu sorgulayın.</p>}
                    {e.aciklama && <p className="whitespace-pre-line text-xs text-zinc-600">{e.aciklama}</p>}
                    <div className="flex flex-wrap items-center gap-3">
                      {e.belgeNo && <a href={`/irsaliye/${i.id}/pdf`} target="_blank" className="underline">Görüntüsü</a>}
                      {gonderir && <EIrsaliyeDurumDugmesi belgeId={e.id} sonucsuz={SONUCSUZ.includes(e.durum)} />}
                      {gonderir && eIrsaliyeKapatilabilir(e) && <NedenPenceresi baslik="Geçersiz say, yeniden gönder" dugme="Geçersiz say" aciklama="Hata almış e-irsaliye kapanır, bilgileri düzeltip yeniden gönderebilirsiniz. Aynı belgeyi entegratörün ekranından ayrıca göndermeyin." eylem={eKapat.bind(null, e.id)} bitti="E-irsaliye kapatıldı." />}
                    </div>
                  </>
                ) : gecerli && gonderir && (irsaliyeGonderimiAcikMi(baglanti) ? <EIrsaliyeGonder id={i.id} /> : <p className="text-zinc-600">Gerçek gönderim kapalı. Yönetici Ayarlar → E-fatura ekranından açabilir. O zamana kadar matbu irsaliye kullanın ve numarasını sevk bilgilerine yazın.</p>)}
                {eskiE.length > 0 && <ul className="space-y-1 border-t border-zinc-100 pt-2 text-xs text-zinc-500">{eskiE.map((b) => <li key={b.id}>{b.belgeNo ?? "Numarasız"} · {EBELGE_DURUM_AD[b.durum]} · {tarihSaat(b.iptalZamani ?? b.gonderim)}{b.iptalNedeni ?? b.aciklama ? ` · ${b.iptalNedeni ?? b.aciklama}` : ""}</li>)}</ul>}
              </div>
            </Kart>
          )}
        </div>
      </div>
    </>
  );
}
