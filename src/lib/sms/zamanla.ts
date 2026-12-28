import "server-only";
import { smsKuyrugunuIsle } from "./kuyruk";

/** Sıradaki SMS'leri programın ana bilgisayarındaki sunucu gönderir; ağdaki bilgisayarlarda sunucu çalışmadığı için onlar göndermez. */
const ARALIK = 20_000;
const g = globalThis as unknown as { smsSayaci?: NodeJS.Timeout; smsCalisiyor?: boolean; smsSonHata?: string };

/** Beklemeden bir tur çalıştırır; hata servis işlemini etkilemez */
export async function smsUyandir() {
  if (g.smsCalisiyor) return;
  g.smsCalisiyor = true;
  try {
    await smsKuyrugunuIsle();
    g.smsSonHata = undefined;
  } catch (e) {
    // veritabanı kapalıyken her turda aynı satır günlüğe yazılmasın
    const h = (e as Error).message;
    if (g.smsSonHata !== h) console.error("SMS kuyruğu:", h);
    g.smsSonHata = h;
  } finally {
    g.smsCalisiyor = false;
  }
}

export function smsZamanla() {
  clearInterval(g.smsSayaci);
  g.smsSayaci = setInterval(smsUyandir, ARALIK);
  g.smsSayaci.unref();
}
