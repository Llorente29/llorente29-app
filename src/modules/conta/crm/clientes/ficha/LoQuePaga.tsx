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
import { ExternalLink, Receipt, Users, Wallet } from 'lucide-react'
import type { Tono } from '@/modules/conta/gestoria/g04/modelo'
import { rutaClienteGestoria, rutaTarifasGestoria } from '@/config/navegacion'
import { origenDelPrecio, type useLoQuePaga } from '@/modules/conta/crm/clientes/ficha/cobros'
import { Chip, type TonoChip } from '@/modules/conta/crm/piel/Piel'

const TONO: Record<Tono, TonoChip> = { bien: 'verde', aviso: 'ambar', mal: 'rojo', neutro: 'gris' }

export function LoQuePaga({ partyId, q }: { partyId: string; q: ReturnType<typeof useLoQuePaga> }) {
  const m = q.data
  return (
    <section className="crm-tarjeta f3-panel" aria-label="Lo que paga">
      <header className="f3-panel-cab">
        <Wallet size={15} aria-hidden /><b>Lo que paga</b>
        {m && <span className="f3-tenue">{m.totalRecibo} en {m.mesRecibo}</span>}
        <span className="f3-der">
          <Link className="cl-enlace" to={rutaClienteGestoria(partyId, m?.fila.empresaId ?? null)}>Cambiar</Link>
        </span>
      </header>
      {q.isLoading && <p className="f3-tenue">Cargando lo que paga…</p>}
      {q.isError && <p className="eq-error" role="alert">No se ha podido leer lo que paga: {(q.error as Error).message}</p>}
      {!q.isLoading && !q.isError && !m && <p className="f3-tenue">Este cliente no tiene servicios ni cobros con ninguna empresa del despacho.</p>}
      {m && (
        <>
          {m.servicios.length === 0 && <p className="f3-tenue">Sin servicios contratados.</p>}
          <ul className="f3-lista">
            {m.servicios.map((s, i) => {
              const o = origenDelPrecio(s.detalle)
              const linea = m.recibo.find((l) => l.texto.startsWith(s.texto))
              return (
                <li key={`${s.lineaId ?? s.servicioId ?? 'p'}-${i}`} className="f3-servicio">
                  <div className="f3-servicio-fila">
                    <span className="f3-servicio-nombre">{s.texto}</span>
                    {o && <Chip tono={o.tono} titulo={o.tono === 'azul' ? 'El precio sale de la tarifa de la empresa: si la tarifa cambia, cambia' : undefined}>{o.texto}</Chip>}
                    <span className="f3-der f3-importe">{s.importe}</span>
                  </div>
                  <div className="f3-tenue">{s.detalle.split(' · ').slice(o ? 1 : 0).join(' · ')}</div>
                  {linea && linea.trabajadores.length > 0 && (
                    <div className="f3-trabajadores" aria-label="Trabajadores">
                      <Users size={12} aria-hidden />
                      {linea.trabajadores.map((t) => <span key={`${t.nombre}-${t.lineaId}`} title={t.desde}>{t.nombre}{t.importe ? ` · ${t.importe}` : ''}</span>)}
                    </div>
                  )}
                </li>
              )
            })}
            {m.sueltos.map((s, i) => (
              <li key={`s-${i}`} className="f3-servicio">
                <div className="f3-servicio-fila"><span className="f3-servicio-nombre">{s.texto}</span><Chip tono="cielo">Suelto</Chip><span className="f3-der f3-importe">{s.importe}</span></div>
              </li>
            ))}
          </ul>
          <div className="crm-attrs f3-cobro">
            <div className="crm-attr"><span className="f3-et">Lo emite</span><span>{m.fila.empresa ?? 'Sin empresa que le facture'}</span></div>
            <div className="crm-attr"><span className="f3-et">Mandato</span><span>{m.mandato ? <Chip tono={TONO[m.mandato.tono]}>{m.mandato.texto}</Chip> : 'Sin mandato de GoCardless'}</span></div>
            {m.clienteDesde && <div className="crm-attr"><span className="f3-et">Desde</span><span>{m.clienteDesde.replace(/^Cobra desde /, '')}</span></div>}
          </div>
          <div className="f3-pie">
            <Link className="cl-enlace" to={rutaTarifasGestoria()}><ExternalLink size={12} aria-hidden />Tarifa y paquetes</Link>
          </div>
        </>
      )}
    </section>
  )
}

export function Recibos({ q }: { q: ReturnType<typeof useLoQuePaga> }) {
  const m = q.data
  if (!m) return null
  return (
    <section className="crm-tarjeta f3-panel" aria-label="Recibos">
      <header className="f3-panel-cab"><Receipt size={15} aria-hidden /><b>Recibos</b><span className="f3-tenue">últimos 12 meses · {m.cobros.length}</span></header>
      {m.cobros.length === 0 && <p className="f3-tenue">Ningún cobro de GoCardless en los últimos 12 meses.</p>}
      <ul className="f3-lista">
        {m.cobros.map((c, i) => (
          <li key={i} className="f3-servicio-fila">
            <Chip tono={TONO[c.tono]}>{c.estado}</Chip>
            <span>{c.fecha}</span>
            <span className="f3-tenue">{c.factura.texto}</span>
            <span className="f3-der f3-importe">{c.importe}</span>
          </li>
        ))}
      </ul>
      {m.devoluciones12 > 0 && <p className="f3-tenue">{m.devoluciones12} {m.devoluciones12 === 1 ? 'devolución' : 'devoluciones'} en 12 meses.</p>}
    </section>
  )
}
