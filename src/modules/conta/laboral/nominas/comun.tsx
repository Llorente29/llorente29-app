// src/modules/conta/laboral/nominas/comun.tsx
//
// NOM2d · Lo que comparten las tres pantallas de Nóminas: la franja de «cálculo de prueba», el aviso de hecho o fallo y la barra
// de las partes del bruto.

import { AlertTriangle } from 'lucide-react'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { TONO, type Parte } from './nominas'

export interface Aviso { texto: string; mal?: boolean }

export function DePrueba({ oficial }: { oficial: boolean }) {
  if (oficial) return null
  return (
    <p className="lab-nom-prueba" data-prueba="nom-prueba">
      <AlertTriangle size={20} aria-hidden="true" />
      <span><b>Cálculo de prueba.</b> Las nóminas de esta empresa las hace Cegid. Aquí no se paga ni se presenta nada, y el trabajador no lo ve.</span>
    </p>
  )
}

export function Dicho({ aviso }: { aviso: Aviso | null }) {
  if (!aviso) return null
  return <p className="lab-nom-dicho" data-mal={aviso.mal || undefined} role={aviso.mal ? 'alert' : 'status'} data-prueba="nom-dicho">{aviso.texto}</p>
}

export function Barra({ partes }: { partes: readonly { id: Parte; importe: number }[] }) {
  return (
    <div className="lab-barra" aria-hidden="true">
      {partes.filter((p) => p.importe > 0).map((p) => <span key={p.id} data-tono={TONO[p.id]} style={{ flexGrow: p.importe }} />)}
    </div>
  )
}

export const Linea = ({ texto, importe, fuerte }: { texto: string; importe: number; fuerte?: boolean }) => (
  <div className="lab-nom-linea" data-fuerte={fuerte || undefined}><span>{texto}</span><b>{eurosExactos(importe)}</b></div>
)
