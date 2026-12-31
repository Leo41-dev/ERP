import type { CSSProperties } from "react";
import { tl } from "@/lib/bicim";
import { cizgiYolu } from "@/lib/barkod";
import { QR_ARASI, SATIR, etiketKodu, sayfaOlcusu, yerlestir, type EtiketUrun, type Sablon } from "@/lib/etiketHesap";

const mm = (n: number) => `${Math.round(n * 1000) / 1000}mm`;
// Tarayıcı küçük yazıda satır yüksekliğini tam piksele yuvarlar ve harflerin üstü kesilir; içerik büyük çizilip küçültülür
const BUYUT = 8;
const bmm = (n: number) => mm(n * BUYUT);
const tek: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

/** Tek ürün etiketi, gerçek ölçüsünde (mm). Önizlemede ve baskıda aynı bileşen kullanılır. */
export function UrunEtiketi({ s, u, firma, tarih }: { s: Sablon; u: EtiketUrun; firma: string; tarih: string }) {
  const y = yerlestir(s, u);
  const yazi = (boy: number, ek: CSSProperties = {}): CSSProperties => ({ fontSize: bmm(boy), lineHeight: SATIR, flexShrink: 0, ...ek });
  const firmaSatiri = y.firma > 0 && <div style={yazi(y.firma, tek)}>{firma}</div>;
  const adSatiri = y.ad > 0 && (
    <div style={yazi(y.ad, { fontWeight: 700, overflow: "hidden", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: y.adSatir, overflowWrap: "anywhere" })}>{u.ad}</div>
  );
  const no = y.no > 0 && <div style={yazi(y.no, { ...tek, letterSpacing: "0.06em" })}>{etiketKodu(u)}</div>;
  const altYazi = [y.altYazi, s.alanlar.includes("TARIH") && tarih].filter(Boolean).join(" · ");
  const fiyat = y.fiyat > 0 && (
    <div style={yazi(y.fiyat, { fontWeight: 800, whiteSpace: "nowrap" })}>
      {tl(u.fiyat)}
      {s.alanlar.includes("KDV") && <span style={{ fontSize: "0.36em", fontWeight: 400, marginLeft: "0.4em" }}>KDV dahil</span>}
    </div>
  );
  const serbest = y.serbest > 0 && <div style={yazi(y.serbest, tek)}>{s.serbestYazi}</div>;
  const dis: CSSProperties = { width: bmm(s.en), height: bmm(s.boy), padding: bmm(y.pay), boxSizing: "border-box", overflow: "hidden", background: "#fff", color: "#000", fontFamily: "Arial, Helvetica, sans-serif", display: "flex", transform: `scale(${1 / BUYUT})`, transformOrigin: "0 0" };
  const kutu: CSSProperties = { width: mm(s.en), height: mm(s.boy), overflow: "hidden" };

  if (y.qr) {
    const sase = u.arac?.sase ?? "";
    const yari = Math.ceil(sase.length / 2);
    return (
      <div style={kutu}><div style={{ ...dis, flexDirection: y.dikey ? "column" : "row", alignItems: "center", gap: bmm(QR_ARASI) }}>
        <svg viewBox={`0 0 ${y.qr.boyut} ${y.qr.boyut}`} shapeRendering="crispEdges" style={{ width: bmm(y.qr.kenar), height: bmm(y.qr.kenar), flexShrink: 0 }}><path d={y.qr.yol} /></svg>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, ...(y.dikey ? { width: "100%", textAlign: "center" } : { height: "100%" }), display: "flex", flexDirection: "column", justifyContent: "space-evenly" }}>
          {firmaSatiri}{adSatiri}
          {altYazi && <div style={yazi(y.alt, tek)}>{altYazi}</div>}
          {no}{fiyat}
          {sase && <div style={yazi(y.sase, { fontFamily: '"Courier New", Courier, monospace', fontWeight: 700, whiteSpace: "nowrap" })}>{sase.slice(0, yari)}<br />{sase.slice(yari)}</div>}
          {serbest}
        </div>
      </div></div>
    );
  }
  const c = y.cizgi!;
  return (
    <div style={kutu}><div style={{ ...dis, flexDirection: "column", alignItems: "stretch", justifyContent: "space-between", textAlign: "center" }}>
      {firmaSatiri}{adSatiri}
      <svg viewBox={`0 0 ${c.b.moduller.length} 1`} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ width: bmm(c.b.moduller.length * c.modul), height: bmm(c.boy), flexShrink: 0, alignSelf: "center" }}><path d={cizgiYolu(c.b.moduller)} /></svg>
      {no}
      {(altYazi || fiyat) && (
        <div style={{ display: "flex", justifyContent: altYazi && fiyat ? "space-between" : "center", alignItems: "baseline", gap: bmm(1) }}>
          {altYazi && <div style={yazi(y.alt, { ...tek, flexShrink: 1, minWidth: 0, textAlign: "left" })}>{altYazi}</div>}
          {fiyat}
        </div>
      )}
      {serbest}
    </div></div>
  );
}

/** Bir sayfa (rulo için bir sıra) etiket; boş hücre null. `dondur` sayfayı 90 derece çevirir. */
export function EtiketSayfasi({ s, hucreler, firma, tarih, cerceve = false }: { s: Sablon; hucreler: (EtiketUrun | null)[]; firma: string; tarih: string; cerceve?: boolean }) {
  const o = sayfaOlcusu(s);
  return (
    <div className="etiket-sayfa" style={{ width: mm(s.dondur ? o.boy : o.en), height: mm(s.dondur ? o.en : o.boy), position: "relative", overflow: "hidden", background: "#fff" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: mm(o.en), height: mm(o.boy), transformOrigin: "0 0", ...(s.dondur ? { transform: `translateX(${mm(o.boy)}) rotate(90deg)` } : {}) }}>
        {hucreler.map((u, i) => (
          <div
            key={i}
            className={cerceve ? "etiket-hucre" : undefined}
            style={{ position: "absolute", left: mm(s.kenarSol + s.kaymaX + (i % s.sutun) * (s.en + s.boslukX)), top: mm(s.kenarUst + s.kaymaY + Math.floor(i / s.sutun) * (s.boy + s.boslukY)), width: mm(s.en), height: mm(s.boy) }}
          >
            {u && <UrunEtiketi s={s} u={u} firma={firma} tarih={tarih} />}
          </div>
        ))}
      </div>
    </div>
  );
}
