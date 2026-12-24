"use client";
import { useTransition } from "react";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { senetTahsilEdildi, tahsilatIptal } from "./eylem";

export function TahsilatIptalButonu({ id }: { id: number }) {
  return <NedenPenceresi baslik="Tahsilatı iptal et" aciklama="Tahsilat silinmez; iptal işaretlenir ve cariye ters kayıt atılır." eylem={(n) => tahsilatIptal(id, n)} bitti="Tahsilat iptal edildi." />;
}

export function SenetTahsilButonu({ id }: { id: number }) {
  const [bekliyor, basla] = useTransition();
  return (
    <button
      disabled={bekliyor}
      className="rounded border border-zinc-300 px-2 py-0.5 text-xs hover:bg-zinc-50 disabled:opacity-50"
      onClick={() => confirm("Tahsil edildi olarak işaretlensin mi?") && basla(async () => void (await senetTahsilEdildi(id)))}
    >
      Tahsil edildi
    </button>
  );
}
