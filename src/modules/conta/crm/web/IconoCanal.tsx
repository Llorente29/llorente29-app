// src/modules/conta/crm/web/IconoCanal.tsx · CHW1 · El dibujo de cada canal, igual en todas partes.
import { Globe, Mail, MessageCircle } from 'lucide-react'
import type { CanalConversacion } from './canales'

export default function IconoCanal({ canal, size }: { canal: CanalConversacion; size: number }) {
  const I = canal === 'whatsapp' ? MessageCircle : canal === 'web' ? Globe : Mail
  return <I size={size} aria-hidden />
}
