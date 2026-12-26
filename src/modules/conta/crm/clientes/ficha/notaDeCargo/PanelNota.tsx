// src/modules/conta/crm/clientes/ficha/notaDeCargo/PanelNota.tsx
//
// NC1 · El panel lateral «Última factura» de la pestaña Cobros: el total de la última nota de cargo y la última factura
// emitida (Sumied o, si no hay, Cegid). SOLO LECTURA. El próximo cobro está en la propia pestaña (cobrar/ProximoCobro.tsx).
// Se pinta dentro de la piel del CRM (sus tokens dan el claro y el oscuro).
import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ExternalLink, FileText, X } from 'lucide-react'
import { Chip, type TonoChip } from '@/modules/conta/crm/piel/Piel'
import { rutaFacturaVenta } from '@/config/navegacion'
import { facturasDe } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { useCobrosFicha } from '@/modules/conta/crm/clientes/ficha/datosCobrosFicha'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { ultimaFactura, type AvisoNota, type Tono } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota'
import './notaDeCargo.css'

const TONO: Record<Tono, TonoChip> = { bien: 'verde', aviso: 'ambar', mal: 'rojo', neutro: 'gris' }

function Hoja({ titulo, antetitulo, alCerrar, children, pie }: { titulo: string; antetitulo: string; alCerrar: () => void; children: ReactNode; pie?: ReactNode }) {
  const cerrar = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    cerrar.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [alCerrar])
  return (
    <div className="nc-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <aside className="nc-hoja" role="dialog" aria-modal="true" aria-label={titulo}>
        <header className="nc-cabecera">
          <div className="nc-cabecera-textos">
            <div className="nc-antetitulo">{antetitulo}</div>
            <h2 className="nc-titulo">{titulo}</h2>
          </div>
          <button ref={cerrar} className="nc-cerrar" aria-label="Cerrar el panel" onClick={alCerrar}><X size={18} aria-hidden /></button>
        </header>
        <div className="nc-cuerpo">{children}</div>
        {pie && <footer className="nc-pie">{pie}</footer>}
      </aside>
    </div>
  )
}

function Avisos({ avisos }: { avisos: AvisoNota[] }) {
  if (!avisos.length) return null
  return (
    <div className="nc-avisos">
      {avisos.map((a) => (
        <div key={a.id} className={`nc-aviso nc-aviso-${a.tono}`} role={a.tono === 'rojo' ? 'alert' : 'status'}>
          <AlertTriangle size={15} aria-hidden />
          <div><b>{a.titulo}</b><p>{a.texto}</p></div>
        </div>
      ))}
    </div>
  )
}

export function PanelUltimaFactura({ ctx, alCerrar, ir }: { ctx: ContextoFicha; alCerrar: () => void; ir: (s: string) => void }) {
  const hoy = hoyEnMadrid()
  const extra = useCobrosFicha(ctx.cuenta, ctx.partyId, hoy)
  const d = ctx.nota?.data
  const f = extra.data && d ? ultimaFactura(facturasDe(extra.data.facturasCegid, extra.data.facturasSumied), d.notas,
    (ctx.paga.data?.cobros ?? []).map((c) => ({ factura: c.factura.texto, estado: c.estado, tono: c.tono }))) : null
  return (
    <Hoja antetitulo={`Paga al mes · ${ctx.nombre}`} titulo="Última factura emitida" alCerrar={alCerrar}
      pie={<button className="nc-enlace" onClick={() => { alCerrar(); ir('cobros') }}>Todas sus facturas</button>}>
      {d && (
        <section className="nc-heroe" aria-label="Lo que paga al mes">
          <div className="nc-insignias"><span className="nc-tenue">Última nota de cargo</span></div>
          <div className={`nc-total${d.cifraPaga.vacio ? ' nc-total-parado' : ''}`}>{d.cifraPaga.valor}</div>
          {d.cifraPaga.sub && <div className="nc-total-sub"><FileText size={14} aria-hidden /><span>{d.cifraPaga.sub}</span></div>}
        </section>
      )}
      {d && <Avisos avisos={d.porEmpresa.flatMap((e) => e.avisos).filter((a) => a.id !== 'doble')} />}
      {(extra.isLoading || !d) && !extra.isError && <div className="nc-cargando" aria-busy="true">Leyendo sus facturas…</div>}
      {extra.isError && <p className="eq-error" role="alert">No se han podido leer sus facturas: {(extra.error as Error).message}</p>}
      {extra.data && d && !f && <div className="nc-vacio"><b>Sin facturas emitidas</b><p>Ninguna factura de Sumied ni de Cegid en los últimos 12 meses.</p></div>}
      {f && (
        <section className="nc-factura" aria-label="Última factura">
          <div className="nc-factura-cabeza">
            <div><div className="nc-factura-numero">{f.numero}</div><div className="nc-tenue">{f.origen} · {f.fechaTexto}</div></div>
            <div className="nc-factura-importe">{f.importe}</div>
          </div>
          {f.conceptos && <p className="nc-cuenta">{f.conceptos}</p>}
          <dl className="nc-suma">
            <div><dt>Estado del cobro</dt><dd>{f.cobro ? <Chip tono={TONO[f.cobro.tono]}>{f.cobro.texto}</Chip> : <span className="nc-tenue">Sin cobro asociado</span>}</dd></div>
          </dl>
          {f.facturaId
            ? <Link className="nc-boton" to={rutaFacturaVenta(f.facturaId)}><ExternalLink size={14} aria-hidden />Abrir la factura</Link>
            : <p className="nc-tenue nc-sin-cambios">Factura de Cegid: no está en la app.</p>}
        </section>
      )}
    </Hoja>
  )
}
