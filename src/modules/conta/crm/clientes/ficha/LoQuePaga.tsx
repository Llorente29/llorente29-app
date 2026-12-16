// src/modules/conta/crm/clientes/ficha/LoQuePaga.tsx
//
// CRM23 · «Lo que paga» y «Recibos» en la ficha 360. NO calcula nada: es la ficha de cobros de «Migrar Cegid» (G04:
// conta_pantalla_clientes + conta_pantalla_ficha → modeloFicha), la misma que ve la gestoría, pintada con la piel del CRM.
//
// Las dos condiciones de Julio al aprobar la maqueta (14/12):
//   1. Tarifas enlazadas a los servicios: cada servicio dice de dónde sale su precio —«Precio de tarifa» (enlazado a la
//      tarifa de la empresa: si la tarifa cambia, cambia), «Precio de este cliente», «Precio especial» o «Sin precio»— y
//      lleva a «Tarifa y paquetes» y a la ficha de cobros, donde se cambia (G04, conta_tarifa_*). No se duplica aquí.
//   2. Servicios por trabajador: cada trabajador sale con su NOMBRE (conta_linea.empleado_nombre). Que la factura lo
//      imprima es de «Migrar Cegid»: ver la nota de la descripción del PR.
import { Link } from 'react-router-dom'
import { ExternalLink, Users } from 'lucide-react'
import type { Tono } from '@/modules/conta/gestoria/g04/modelo'
import { rutaClienteGestoria, rutaTarifasGestoria } from '@/config/navegacion'
import { origenDelPrecio, type useLoQuePaga } from '@/modules/conta/crm/clientes/ficha/cobros'
import { Chip, type TonoChip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, Tarjeta, TablaFicha, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'

const TONO: Record<Tono, TonoChip> = { bien: 'verde', aviso: 'ambar', mal: 'rojo', neutro: 'gris' }

export function LoQuePaga({ partyId, q }: { partyId: string; q: ReturnType<typeof useLoQuePaga> }) {
  const m = q.data
  return (
    <Tarjeta titulo="Lo que paga" sub={m ? `${m.totalRecibo} en ${m.mesRecibo}` : undefined}
      derecha={<Link className="cl-enlace" to={rutaClienteGestoria(partyId, m?.fila.empresaId ?? null)}>Cambiar</Link>}
      pie={m ? <Link className="cl-enlace" to={rutaTarifasGestoria()}><ExternalLink size={12} aria-hidden />Tarifa y paquetes</Link> : undefined}>
      {q.isLoading && <Esqueleto filas={3} etiqueta="Cargando lo que paga…" />}
      {q.isError && <p className="eq-error" role="alert">No se ha podido leer lo que paga: {(q.error as Error).message}</p>}
      {!q.isLoading && !q.isError && !m && <VacioConAccion texto="Este cliente no tiene servicios ni cobros con ninguna empresa del despacho." />}
      {m && (
        <>
          {m.servicios.length === 0 && <VacioConAccion texto="Sin servicios contratados." />}
          <ul className="fc-lista">
            {m.servicios.map((s, i) => {
              const o = origenDelPrecio(s.detalle)
              const linea = m.recibo.find((l) => l.texto.startsWith(s.texto))
              return (
                <li key={`${s.lineaId ?? s.servicioId ?? 'p'}-${i}`} className="fc-servicio">
                  <div className="fc-servicio-fila">
                    <span className="fc-servicio-nombre">{s.texto}</span>
                    {o && <Chip tono={o.tono} titulo={o.tono === 'azul' ? 'El precio sale de la tarifa de la empresa: si la tarifa cambia, cambia' : undefined}>{o.texto}</Chip>}
                    <span className="fc-der fc-importe">{s.importe}</span>
                  </div>
                  <div className="fc-tenue">{s.detalle.split(' · ').slice(o ? 1 : 0).join(' · ')}</div>
                  {linea && linea.trabajadores.length > 0 && (
                    <div className="fc-trabajadores" aria-label="Trabajadores">
                      <Users size={12} aria-hidden />
                      {linea.trabajadores.map((t) => <span key={`${t.nombre}-${t.lineaId}`} title={t.desde}>{t.nombre}{t.importe ? ` · ${t.importe}` : ''}</span>)}
                    </div>
                  )}
                </li>
              )
            })}
            {m.sueltos.map((s, i) => (
              <li key={`s-${i}`} className="fc-servicio">
                <div className="fc-servicio-fila"><span className="fc-servicio-nombre">{s.texto}</span><Chip tono="cielo">Suelto</Chip><span className="fc-der fc-importe">{s.importe}</span></div>
              </li>
            ))}
          </ul>
          <div className="crm-attrs fc-cobro">
            <div className="crm-attr"><span className="fc-et">Lo emite</span><span>{m.fila.empresa ?? 'Sin empresa que le facture'}</span></div>
            <div className="crm-attr"><span className="fc-et">Mandato</span><span>{m.mandato ? <Chip tono={TONO[m.mandato.tono]}>{m.mandato.texto}</Chip> : 'Sin mandato de GoCardless'}</span></div>
            {m.clienteDesde && <div className="crm-attr"><span className="fc-et">Desde</span><span>{m.clienteDesde.replace(/^Cobra desde /, '')}</span></div>}
          </div>
          <div className="fc-pie">
            <Link className="cl-enlace" to={rutaTarifasGestoria()}><ExternalLink size={12} aria-hidden />Tarifa y paquetes</Link>
          </div>
        </>
      )}
    </Tarjeta>
  )
}

export function Recibos({ q }: { q: ReturnType<typeof useLoQuePaga> }) {
  const m = q.data
  if (q.isLoading) return <Tarjeta titulo="Recibos"><Esqueleto filas={3} etiqueta="Cargando los recibos…" /></Tarjeta>
  if (!m) return null
  return (
    <Tarjeta titulo="Recibos" sub={`últimos 12 meses · ${m.cobros.length}`} sinCuerpo={m.cobros.length > 0}
      pie={m.devoluciones12 > 0 ? `${m.devoluciones12} ${m.devoluciones12 === 1 ? 'devolución' : 'devoluciones'} en 12 meses.` : undefined}>
      {m.cobros.length === 0
        ? <VacioConAccion texto="Ningún cobro de GoCardless en los últimos 12 meses." />
        : <TablaFicha etiqueta="Recibos" filas={m.cobros} clave={(c) => `${c.fecha}-${c.factura.texto}-${c.importe}-${c.estado}`}
            columnas={[
              { id: 'estado', titulo: 'Estado', tipo: 'chip', valor: (c) => c.estado, tono: (c) => TONO[c.tono] },
              { id: 'fecha', titulo: 'Fecha', tipo: 'fecha', valor: (c) => c.fecha },
              { id: 'factura', titulo: 'Factura', tipo: 'texto', valor: (c) => c.factura.texto },
              { id: 'importe', titulo: 'Importe', tipo: 'importe', valor: (c) => c.importe },
            ]} />}
    </Tarjeta>
  )
}
