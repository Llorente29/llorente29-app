// src/modules/conta/crm/clientes/ficha/v4/PestanasFicha.tsx
//
// Ficha v4 · Las pestañas del centro: Actividad, Contabilidad, Obligaciones, Cobros, Trámites, Documentos y «Más» (con lo que no tiene
// pestaña propia: Datos, Personas, Contratado, Renta, Certificados, quién lo lleva y Bitrix24). Cada una con su número
// tenue; las de otra área de «Ver como» en gris (se atenúan, no se ocultan: regla 7). La raya de acción va bajo la activa.
// Flechas izquierda y derecha cambian de pestaña (patrón de pestañas de WAI-ARIA).
import { useRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { numeroDePildora } from '@/modules/conta/crm/clientes/ficha/indice/modeloIndice'
import type { IdPestana } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

export interface PestanaPintada { id: IdPestana; titulo: string; numero: number | null; tenue: boolean }

export function PestanasFicha({ pestanas, activa, alElegir, enMas }: {
  pestanas: PestanaPintada[]
  activa: IdPestana
  alElegir: (id: IdPestana) => void
  /** Lo que hay en «Más», para su título accesible. */
  enMas: string[]
}) {
  const botones = useRef(new Map<IdPestana, HTMLButtonElement>())
  const mover = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const sig = pestanas[(i + (e.key === 'ArrowRight' ? 1 : -1) + pestanas.length) % pestanas.length]
    alElegir(sig.id); botones.current.get(sig.id)?.focus()
  }
  return (
    <div className="f4-pestanas" role="tablist" aria-label="Pestañas de la ficha">
      {pestanas.map((p, i) => {
        const n = numeroDePildora(p.numero)
        const sel = p.id === activa
        return (
          <button key={p.id} type="button" role="tab" id={`f4-pest-${p.id}`} aria-selected={sel} aria-controls={`f4-panel-${p.id}`} tabIndex={sel ? 0 : -1}
            ref={(el) => { if (el) botones.current.set(p.id, el); else botones.current.delete(p.id) }}
            className={`f4-pestana${p.tenue ? ' f4-pestana-tenue' : ''}`} onClick={() => alElegir(p.id)} onKeyDown={(e) => mover(e, i)}
            title={p.id === 'mas' ? enMas.join(' · ') : p.tenue ? `${p.titulo} es de otra área: púlsala para verla` : undefined}>
            {p.titulo}{n && <span className="f4-pestana-num">{n}</span>}{p.id === 'mas' && <ChevronDown size={13} aria-hidden />}
          </button>
        )
      })}
    </div>
  )
}
