// Kurulum ekranının ana sürece eriştiği tek kapı
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("kurulum", {
  oku: () => ipcRenderer.invoke("ayar:oku"),
  sina: (a) => ipcRenderer.invoke("ayar:sina", a),
  kaydet: (a) => ipcRenderer.invoke("ayar:kaydet", a),
  kur: (a) => ipcRenderer.invoke("kurulum:kur", a),
  ilerleme: (is) => ipcRenderer.on("ilerleme", (_e, m) => is(m)),
});
// "Şifremi unuttum" penceresi (sifre.html)
contextBridge.exposeInMainWorld("sifre", { oku: () => ipcRenderer.invoke("sifre:oku"), talep: () => ipcRenderer.invoke("sifre:talep"), yenile: (a) => ipcRenderer.invoke("sifre:yenile", a) });
// Destek dosyası penceresi (destek.html)
contextBridge.exposeInMainWorld("destek", { oku: () => ipcRenderer.invoke("destek:oku"), kaydet: () => ipcRenderer.invoke("destek:kaydet") });
