import { RESIM_BOYUT } from "@/lib/urunDetay";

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
