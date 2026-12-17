// src/modules/conta/renta/pantalla/piezas/ChipEstado.tsx
//
// Renta · R2 · La insignia de estado: punto de color y texto en tinta; los estados acabados, con círculo y ✓.
import { CircleCheck } from 'lucide-react'
import { INFO_ESTADO, type EstadoDeclaracion } from '../estados'

export function ChipEstado({ estado }: { estado: EstadoDeclaracion }) {
  const i = INFO_ESTADO[estado]
  return (
    <span className={`renta-estado renta-estado-${i.tono}`}>
      {i.acabado ? <CircleCheck size={14} aria-hidden /> : <span className="renta-estado-punto" aria-hidden />}
      {i.etiqueta}
    </span>
  )
}
