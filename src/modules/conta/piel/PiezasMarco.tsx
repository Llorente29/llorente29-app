// src/modules/conta/piel/PiezasMarco.tsx
//
// D3 · Lo que el marco pinta SOLO con el aspecto nuevo (maqueta aprobada, 06/12): la etiqueta de estado en la barra de
// título de cada ventana y el icono de cada ventana abierta en la franja de arriba. Sin el interruptor no pintan nada:
// el marco de hoy queda tal cual (tests/unit/modules/conta/d1piel/marco.test.tsx).
//
// Leen el aspecto del almacén (useAspectoDelMarco), no de la dirección: la ventana y la franja no necesitan el router.

import { BookOpen, FileText, House, List, Pencil, Sparkles } from 'lucide-react'
import type { EstadoVentana, TipoPestana } from './marco'
import { useAspectoDelMarco } from './useAspecto'

/** La etiqueta de estado de una ventana, a la derecha de su título (en pastilla). */
export function PastillaVentana({ estado }: { estado: EstadoVentana | null }) {
  const nuevo = useAspectoDelMarco()
  if (!nuevo || !estado) return null
  const Icono = estado.tono === 'leida' ? Sparkles : estado.tono === 'mano' ? Pencil : null
  return (
    <span className="pl-ventana-estado" data-tono={estado.tono} data-prueba="estado-ventana">
      {Icono && <Icono size={12} aria-hidden="true" />}{estado.texto}
    </span>
  )
}

const ICONO: Record<TipoPestana, typeof List> = { inicio: House, ficha: FileText, mayor: BookOpen, lista: List }

/** El icono de una ventana abierta, delante de su nombre en la franja. */
export function IconoPestana({ tipo }: { tipo: TipoPestana }) {
  const nuevo = useAspectoDelMarco()
  if (!nuevo) return null
  const Icono = ICONO[tipo]
  return <Icono className="pl-pestana-icono" size={12} aria-hidden="true" />
}
