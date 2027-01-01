// src/modules/conta/crm/clientes/ficha/cobrar/VentanaCobros.tsx
//
// La ventana de cobros: se abre en el centro, encima de la ficha del cliente, y reúne todo lo de cobrarle (maqueta aprobada por Julio
// el 31/12): su cuota con el precio de cada servicio, los cobros puntuales, los próximos recibos, la deuda, cómo paga y lo ya
// cobrado. Lo que se cambia aquí ya está cambiado en la ficha al cerrarla (useRefrescarCobro). Nada de esto cobra ni aprueba.
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Esqueleto, Tarjeta } from '@/modules/conta/crm/clientes/ficha/piezas'
import TrabajoExtra from '@/modules/conta/crm/clientes/ficha/TrabajoExtra'
import CuotaEnEspera from '@/modules/conta/crm/clientes/ficha/alta/CuotaEnEspera'
import ProximoCobro from '@/modules/conta/crm/clientes/ficha/cobrar/ProximoCobro'
import SuTarifa from '@/modules/conta/crm/clientes/ficha/cobrar/SuTarifa'
import { ZonaComoPaga, ZonaDeuda, ZonaRecibos } from '@/modules/conta/crm/clientes/ficha/cobrar/ZonasCobros'
import TresRecibos from '@/modules/conta/crm/clientes/ficha/cobrar/TresRecibos'
import { useResumenVentana } from '@/modules/conta/crm/clientes/ficha/cobrar/useResumenVentana'
import { ZONAS, type ZonaCobros } from '@/modules/conta/crm/clientes/ficha/cobrar/ventana'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import './ventanaCobros.css'

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function VentanaCobros({ ctx, zona, nuevo, alCambiar, alCerrar }: {
  ctx: ContextoFicha; zona: ZonaCobros; nuevo: boolean; alCambiar: (z: ZonaCobros) => void; alCerrar: () => void
}) {
  const caja = useRef<HTMLDivElement>(null)
  const cuerpo = useRef<HTMLDivElement>(null)
  const [anadiendo, setAnadiendo] = useState(nuevo)
  const r = useResumenVentana(ctx)
  useEffect(() => { cuerpo.current?.scrollTo?.({ top: 0 }) }, [zona])
  // El foco entra al abrir, no se sale con el tabulador y vuelve a donde estaba al cerrar. La ficha de detrás no se desplaza.
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    caja.current?.focus()
    return () => antes?.focus?.()
  }, [])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // Con un formulario a medias, Escape no lo tira: se cierra con «Cancelar» o con la cruz.
      if (e.key === 'Escape' && !e.defaultPrevented) { if (!caja.current?.querySelector('form')) alCerrar(); return }
      if (e.key !== 'Tab' || !caja.current) return
      const f = [...caja.current.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((x) => x.offsetParent !== null)
      if (!f.length) return
      const d = document.activeElement
      if (e.shiftKey && (d === f[0] || d === caja.current)) { e.preventDefault(); f[f.length - 1].focus() }
      else if (!e.shiftKey && d === f[f.length - 1]) { e.preventDefault(); f[0].focus() }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [alCerrar])
  const empresa = ctx.paga.data?.fila.empresaId ?? null
  return (
    <div className="vc-velo">
      <div ref={caja} className="vc-caja f4" role="dialog" aria-modal="true" aria-label={`Cobros de ${ctx.nombre}`} tabIndex={-1}>
        <header className="vc-cab">
          <div className="vc-quien"><span>Cobros</span><h2>{ctx.nombre}</h2></div>
          <dl className="vc-cifras">
            {r.cifras.map((c) => <div key={c.etiqueta} data-mal={c.mal ? 'si' : undefined}><dt>{c.etiqueta}</dt><dd>{c.valor}</dd></div>)}
          </dl>
          <button type="button" className="vc-cerrar" aria-label="Volver a la ficha" title="Volver a la ficha" onClick={alCerrar}><X size={18} aria-hidden /></button>
        </header>
        <div className="vc-dentro">
          <nav className="vc-nav" aria-label="Partes de los cobros">
            {ZONAS.map((z) => (
              <button key={z.id} type="button" aria-current={z.id === zona ? 'page' : undefined} onClick={() => alCambiar(z.id)}>
                <b>{z.titulo}</b>{r.lineas[z.id] && <span data-mal={r.lineas[z.id]!.mal ? 'si' : undefined}>{r.lineas[z.id]!.texto}</span>}
              </button>
            ))}
          </nav>
          <div ref={cuerpo} className="vc-cuerpo fc-cobros" role="region" aria-label={ZONAS.find((z) => z.id === zona)!.titulo}>
            {zona === 'cuota' && <><CuotaEnEspera ctx={ctx} /><SuTarifa ctx={ctx} /></>}
            {zona === 'puntuales' && (
              <Tarjeta titulo="Cobros puntuales" derecha={!anadiendo && <button type="button" className="eq-boton eq-boton-accion" disabled={!empresa} onClick={() => setAnadiendo(true)}>Añadir cobro puntual</button>}>
                {ctx.paga.isLoading ? <Esqueleto filas={3} etiqueta="Cargando sus cobros puntuales…" />
                  : <TrabajoExtra cuenta={ctx.cuenta} partyId={ctx.partyId} empresa={empresa} abierto={anadiendo} alAbrir={setAnadiendo} />}
              </Tarjeta>
            )}
            {zona === 'proximos' && <><ProximoCobro ctx={ctx} alAnadir={() => { setAnadiendo(true); alCambiar('puntuales') }} alCambiarPrecio={() => alCambiar('cuota')} /><TresRecibos ctx={ctx} /></>}
            {zona === 'deuda' && <ZonaDeuda ctx={ctx} />}
            {zona === 'pago' && <ZonaComoPaga ctx={ctx} />}
            {zona === 'recibos' && <ZonaRecibos ctx={ctx} />}
          </div>
        </div>
      </div>
    </div>
  )
}
