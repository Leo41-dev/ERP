"use client";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { tahsilatIptal } from "./eylem";

export function TahsilatIptalButonu({ id }: { id: number }) {
  return <NedenPenceresi baslik="Tahsilatı iptal et" aciklama="Tahsilat silinmez; iptal işaretlenir ve cariye ters kayıt atılır." eylem={(n) => tahsilatIptal(id, n)} bitti="Tahsilat iptal edildi." />;
}
