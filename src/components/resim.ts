import { doluAlan, RESIM_BOYUT } from "@/lib/urunDetay";

/** Fotoğrafı en uzun kenarı 1400 piksel olacak biçimde küçültüp JPEG'e çevirir */
export async function kucult(f: File): Promise<File> {
  const b = await createImageBitmap(f);
  const oran = Math.min(1, 1400 / Math.max(b.width, b.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(b.width * oran));
  c.height = Math.max(1, Math.round(b.height * oran));
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; // saydam PNG siyah çıkmasın
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
  if (!blob || blob.size > RESIM_BOYUT) throw new Error("küçültülemedi");
  return new File([blob], "foto.jpg", { type: "image/jpeg" });
}

const LOGO_KENAR = 900; // 45 mm genişlikte 500 dpi'ye yeter

/** Logoyu (SVG dahil) boş kenarları kırpılmış, saydamlığı korunmuş PNG'ye çevirir */
export async function logoHazirla(f: File): Promise<File> {
  const adres = URL.createObjectURL(f);
  try {
    const r = new Image();
    r.src = adres;
    await r.decode();
    // ölçüsü yazılmamış SVG'de tarayıcı 0 verebilir
    const [w, h] = r.naturalWidth && r.naturalHeight ? [r.naturalWidth, r.naturalHeight] : [LOGO_KENAR, LOGO_KENAR];
    const oran = f.type === "image/svg+xml" ? LOGO_KENAR / Math.max(w, h) : Math.min(1, (LOGO_KENAR * 2) / Math.max(w, h));
    const ciz = (en: number, boy: number, ...p: [CanvasImageSource, ...number[]]) => {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(en));
      c.height = Math.max(1, Math.round(boy));
      const x = c.getContext("2d", { willReadFrequently: true })!;
      x.imageSmoothingQuality = "high";
      (x.drawImage as (...a: unknown[]) => void)(...p, 0, 0, c.width, c.height);
      return { c, x };
    };
    const tam = ciz(w * oran, h * oran, r);
    const d = doluAlan(tam.x.getImageData(0, 0, tam.c.width, tam.c.height).data, tam.c.width, tam.c.height) ?? { x: 0, y: 0, en: tam.c.width, boy: tam.c.height };
    const k = Math.min(1, LOGO_KENAR / Math.max(d.en, d.boy));
    const son = ciz(d.en * k, d.boy * k, tam.c, d.x, d.y, d.en, d.boy);
    const blob = await new Promise<Blob | null>((ok) => son.c.toBlob(ok, "image/png"));
    if (!blob) throw new Error("çevrilemedi");
    return new File([blob], "logo.png", { type: "image/png" });
  } finally {
    URL.revokeObjectURL(adres);
  }
}
