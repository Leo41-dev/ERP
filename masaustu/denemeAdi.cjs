// Deneme veritabanının ad kuralı. Örnek veri yükleme, sıfırlama ve deneme sunucusu yalnız "_deneme" ile biten
// veritabanında çalışır; hazirla.cjs bu denetimi paketteki örnek veri betiklerinin de başına koyar.
const SON = "_deneme";

const denemeMi = (ad) => typeof ad === "string" && ad.length > SON.length && ad.endsWith(SON);

function adSart(ad) {
  if (!denemeMi(ad)) throw new Error(`Güvenlik denetimi: "${ad}" deneme veritabanı değil, işlem durduruldu.`);
  return ad;
}

/** Bağlantı adresindeki veritabanı deneme veritabanı değilse durur */
function adresSart(adres) {
  let ad = "";
  try { ad = decodeURIComponent(new URL(adres).pathname.slice(1)); } catch { /* adres yok ya da bozuk: ad boş kalır */ }
  return adSart(ad);
}

/** Gerçek veritabanının adından deneme adı; PostgreSQL adı 63 bayttan sonrasını sessizce keseceği için kısaltılır */
function denemeAdi(gercek) {
  if (denemeMi(gercek)) throw new Error(`Kullanılan veritabanının adı "${gercek}", deneme veritabanı adıyla karışır. Deneme programı açılamaz.`);
  let bas = String(gercek).replace(/"/g, "");
  while (Buffer.byteLength(bas + SON) > 63) bas = bas.slice(0, -1);
  return adSart(bas + SON);
}

module.exports = { denemeMi, adSart, adresSart, denemeAdi };
