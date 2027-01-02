// src/modules/conta/crm/clientes/ficha/cobrar/ZonasCobros.tsx
//
// Las partes de la ventana de cobros que se leen: su deuda, cómo paga y lo ya cobrado y facturado. «Ya lo ha pagado» apunta un recibo
// devuelto como cobrado por otra vía (conta_gc_cobro_otra_via): en GoCardless no cambia nada.
// Las cifras salen del mismo sitio que las de la cabecera: «Debe» = fila.debeCent (G04), próximos cargos = ResumenCobros.cargos.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Chip, type TonoChip } from '@/modules/conta/crm/piel/Piel'
import { rutaClienteGestoria } from '@/config/navegacion'
import { Esqueleto, Tarjeta, TablaFicha, VacioConAccion, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { acciones } from '@/modules/conta/gestoria/g04/datos'
import { Recibos } from '@/modules/conta/crm/clientes/ficha/LoQuePaga'
import { diaCorto } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import EntregasACuenta from '@/modules/conta/crm/clientes/ficha/EntregasACuenta'
import AsiSeCobra from '@/modules/conta/crm/clientes/ficha/AsiSeCobra'
import { useCobrosFicha } from '@/modules/conta/crm/clientes/ficha/datosCobrosFicha'
import { useRefrescarCobro } from '@/modules/conta/crm/clientes/ficha/cobrar/datosCobrar'
import {
  aCent, barrasPorMes, eur2, subBarras, diasDeCargo, estadoCobros, facturasDe, facturasDelMes, fechaCorta, FORMA, ibanTapado, lecturaAntigua, leidoEl, pieBarras, textoDias, totalProximosCent,
  type BarraMes,
} from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/cobrosFicha.css'

/** Encima de la barra: «310 €» sin céntimos si son exactos; con ellos si no. */
const corto = (cent: number) => (cent % 100 === 0 ? `${(cent / 100).toLocaleString('es-ES')} €` : eur2(cent))
const TONO_MANDATO: Record<string, TonoChip> = { bien: 'verde', aviso: 'ambar', mal: 'rojo', neutro: 'gris' }

function Barras({ barras, mes, alElegir }: { barras: BarraMes[]; mes: string | null; alElegir: (m: string | null) => void }) {
  const pista = useRef<HTMLDivElement>(null)
  // En pantalla estrecha la tira se desplaza: arranca en lo más reciente.
  useEffect(() => { if (pista.current) pista.current.scrollLeft = pista.current.scrollWidth }, [])
  const maximo = Math.max(1, ...barras.map((b) => b.cobradoCent + b.devueltoCent))
  return (
    <>
      <div className="fc-cm-pista" ref={pista}>
        <div className="fc-cm-barras" role="group" aria-label="Cobrado por mes. Pulsa un mes para filtrar las facturas">
          {barras.map((b) => {
            const total = b.cobradoCent + b.devueltoCent
            const titulo = b.sinDatos ? `${b.etiqueta}: sin datos (Sumied lee GoCardless desde el primer recibo que se ve aquí)` : `${b.etiqueta}: cobrado ${eur2(b.cobradoCent)}${b.devueltoCent > 0 ? ` · devuelto ${eur2(b.devueltoCent)} (el banco lo rechazó o el cliente lo reclamó; no cuenta como cobrado)` : ''}${b.recibos === 0 ? ' · sin recibos' : ''}`
            return (
              <button key={b.clave} type="button" className="fc-cm-barra" aria-pressed={mes === b.clave} title={titulo} aria-label={titulo}
                onClick={() => alElegir(mes === b.clave ? null : b.clave)}>
                <span className={`fc-cm-barra-importe${b.sinDatos ? ' fc-vacia' : total === 0 ? ' fc-vacia' : b.cobradoCent === 0 ? ' fc-solo-devuelto' : ''}`}>{b.sinDatos ? '' : total === 0 ? '0' : corto(b.cobradoCent || b.devueltoCent)}</span>
                <span className="fc-cm-barra-caja" aria-hidden>
                  {b.sinDatos ? <span className="fc-cm-barra-sd" /> : total === 0 ? <span className="fc-cm-barra-cero" />
                    : <>
                      {b.devueltoCent > 0 && <span className="fc-cm-barra-devuelto" style={{ height: `${Math.max(8, (b.devueltoCent / maximo) * 100)}%` }} />}
                      {b.cobradoCent > 0 && <span className="fc-cm-barra-cobrado" style={{ height: `${Math.max(6, (b.cobradoCent / maximo) * 100)}%` }} />}
                    </>}
                </span>
                <span className="fc-cm-barra-mes">{b.corta}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="fc-leyenda"><span><i className="fc-ley-cobrado" />Cobrado</span><span><i className="fc-ley-devuelto" />Devuelto o reclamado</span>{barras.some((b) => b.sinDatos) && <span><i className="fc-ley-sd" />Sin datos: antes de que Sumied leyera GoCardless</span>}</div>
    </>
  )
}

function YaPagado({ ctx, empresa, cobro, cent, hoy, alAcabar }: { ctx: ContextoFicha; empresa: string; cobro: string; cent: number; hoy: string; alAcabar: () => void }) {
  const avisar = useAviso()
  const refrescar = useRefrescarCobro(ctx.cuenta)
  const [via, setVia] = useState<'transferencia' | 'efectivo'>('transferencia')
  const [fecha, setFecha] = useState(hoy)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const guardar = async () => {
    setOcupado(true); setFallo(null)
    try {
      await acciones.cobradoPorOtraVia(empresa, cobro, via, fecha)
      avisar(`Apuntado: ${eur2(cent)} cobrados ${via === 'transferencia' ? 'por transferencia' : 'en efectivo'} el ${fechaCorta(fecha) ?? fecha}. Ya no cuentan como deuda.`)
      alAcabar(); await refrescar()
    } catch (e) { setFallo((e as Error).message); setOcupado(false) }
  }
  return (
    <form className="f4-prox-form" aria-label="Apuntar el pago" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
      <label>Cómo ha pagado<select className="fc-esc-campo" autoFocus value={via} onChange={(e) => setVia(e.target.value as typeof via)}><option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option></select></label>
      <label>Qué día<input className="fc-esc-campo" type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
      <div className="f4-prox-form-ancho f4-form-botones">
        <button type="submit" className="eq-boton eq-boton-accion" disabled={ocupado || !fecha || fecha > hoy}>{ocupado ? 'Guardando…' : 'Apuntar el pago'}</button>
        <button type="button" className="eq-boton" disabled={ocupado} onClick={alAcabar}>Cancelar</button>
        <span>Solo lo apunta en Sumied. En GoCardless no cambia nada.</span>
      </div>
      {fallo && <p className="eq-error f4-prox-form-ancho" role="alert">No se ha apuntado: {fallo}</p>}
    </form>
  )
}

/** Lo que debe, recibo a recibo, y lo que ha adelantado. */
export function ZonaDeuda({ ctx }: { ctx: ContextoFicha }) {
  const hoy = hoyEnMadrid(ctx.ahora)
  const [abierto, setAbierto] = useState<string | null>(null)
  const m = ctx.paga.data ?? null
  const empresa = m?.fila.empresaId ?? null
  const devueltos = m?.fila.devueltos ?? []
  return (
    <>
      <Tarjeta titulo="Lo que debe" derecha={m ? <b className="f4-num">{eur2(m.fila.debeCent)}</b> : undefined}>
        {ctx.paga.isLoading ? <Esqueleto filas={2} etiqueta="Cargando su deuda…" />
          : ctx.paga.isError ? <p className="eq-error" role="alert">{(ctx.paga.error as Error).message}</p>
          : devueltos.length === 0 ? <p>No tiene ningún recibo devuelto sin cobrar.</p>
          : (
            <ul className="f4-prox-lineas" aria-label="Recibos sin cobrar">
              {devueltos.map((d) => (
                <li key={d.id} className="f4-lineas-envuelve">
                  <span><span className="f4-prox-concepto">{d.anterior ? 'Deuda anterior a noviembre' : <>Recibo del {fechaCorta(d.fecha) ?? d.fecha}<Chip tono="rojo">Devuelto</Chip></>}</span></span>
                  <b>{eur2(d.importeCent)}</b>
                  {(d.empresaId ?? empresa) && d.marcable !== false && <span className="f4-cuota-acc"><button type="button" className="cl-enlace" aria-expanded={abierto === d.id} onClick={() => setAbierto(abierto === d.id ? null : d.id)}>Ya lo ha pagado</button></span>}
                  {abierto === d.id && (d.empresaId ?? empresa) && <YaPagado ctx={ctx} empresa={(d.empresaId ?? empresa)!} cobro={d.id} cent={d.importeCent} hoy={hoy} alAcabar={() => setAbierto(null)} />}
                </li>
              ))}
            </ul>
          )}
      </Tarjeta>
      <EntregasACuenta cuenta={ctx.cuenta} partyId={ctx.partyId} empresa={empresa} hoy={hoy} />
    </>
  )
}

/** Forma de pago, mandato, cuenta y la comprobación del ciclo. */
export function ZonaComoPaga({ ctx }: { ctx: ContextoFicha }) {
  const extra = useCobrosFicha(ctx.cuenta, ctx.partyId, hoyEnMadrid(ctx.ahora))
  const m = ctx.paga.data ?? null
  const cargando = !ctx.cobros && ctx.paga.isLoading
  const cargos = ctx.resumen?.cargos ?? []
  const estado = estadoCobros(m)
  const aCobros = rutaClienteGestoria(ctx.partyId, m?.fila.empresaId ?? null)
  const proximos = totalProximosCent(cargos)
  const dias = textoDias(diasDeCargo(ctx.cobros))
  const mandato = extra.data?.mandatos.find((x) => x.estado === 'active') ?? extra.data?.mandatos[0] ?? null
  const forma = extra.data?.cobroCliente.find((x) => x.forma_cobro)?.forma_cobro ?? null
  const iban = mandato ? ibanTapado(mandato.cuenta_pais, mandato.cuenta_final) : null
  const sinGc = !cargando && !!m && !m.mandato && m.cobros.length === 0 && (ctx.resumen?.activas ?? 0) === 0
  return (
    <>
      {sinGc ? (
        <Tarjeta titulo="Cómo paga"><VacioConAccion texto="No paga por domiciliación." accion={{ etiqueta: 'Verlo en Cobros', a: aCobros }} /></Tarjeta>
      ) : (
        <div className="fc-dos">
          <Tarjeta titulo="Cómo paga" sub="forma y mandato">
            {cargando ? <Esqueleto filas={4} etiqueta="Cargando cómo paga…" /> : (
              <dl className="fc-cp">
                <div><dt>Forma</dt><dd>{forma ? (FORMA[forma] ?? forma) : <span className="fc-serv-detalle">Sin forma indicada</span>}{m?.mandato && <Chip tono={TONO_MANDATO[m.mandato.tono]}>Mandato {m.mandato.texto}</Chip>}</dd></div>
                <div><dt>Lo emite</dt><dd>{m?.fila.empresa ?? <span className="fc-serv-detalle">Sin empresa que le facture</span>}</dd></div>
                <div><dt>Días de cargo</dt><dd>{dias ?? <span className="fc-serv-detalle">Sin cargos programados</span>}</dd></div>
                <div><dt>Banco</dt><dd>{mandato?.banco ?? <span className="fc-serv-detalle">{extra.isLoading ? 'Leyendo…' : 'Sin banco en el mandato'}</span>}</dd></div>
                <div><dt>IBAN</dt><dd>{iban ?? <span className="fc-serv-detalle">{extra.isLoading ? 'Leyendo…' : 'Sin IBAN en el mandato'}</span>}</dd></div>
                <div><dt>Impagados</dt><dd>{estado && estado.debeCent > 0 ? <span className="fc-cp-mal">{estado.texto}</span> : <span className="fc-cp-bien">Ninguno</span>}{m && m.devoluciones12 > 0 && <span className="fc-serv-detalle">{m.devoluciones12} {m.devoluciones12 === 1 ? 'devolución' : 'devoluciones'} en 12 meses</span>}</dd></div>
              </dl>
            )}
          </Tarjeta>
          <Tarjeta titulo="Próximos cargos" sub={cargos.length > 0 ? cargos.length : undefined} sinCuerpo={cargos.length > 0}>
            {cargando ? <Esqueleto filas={3} etiqueta="Cargando los próximos cargos…" />
              : cargos.length === 0 ? <VacioConAccion texto="Ningún cargo programado en GoCardless." />
              : <TablaFicha etiqueta="Próximos cargos" filas={cargos} clave={(c) => c.gcId}
                  columnas={[
                    { id: 'dia', titulo: 'Día', tipo: 'fecha', valor: (c) => diaCorto(c.fecha) },
                    { id: 'que', titulo: 'Qué', tipo: 'texto', valor: (c) => c.nombre },
                    { id: 'importe', titulo: 'Importe', tipo: 'importe', valor: (c) => eur2(aCent(c.importe)) },
                  ]}
                  total={{ que: <span className="fc-total-etiqueta">Total de {proximos.etiqueta}</span>, importe: eur2(proximos.cent) }} />}
          </Tarjeta>
        </div>
      )}
      <AsiSeCobra ctx={ctx} />
    </>
  )
}

/** Lo ya cobrado, por mes, y sus facturas. */
export function ZonaRecibos({ ctx }: { ctx: ContextoFicha }) {
  const hoy = hoyEnMadrid(ctx.ahora)
  const extra = useCobrosFicha(ctx.cuenta, ctx.partyId, hoy)
  const [mes, setMes] = useState<string | null>(null)
  const m = ctx.paga.data ?? null
  const cargando = !ctx.cobros && ctx.paga.isLoading
  const barras = useMemo(() => barrasPorMes(m, hoy), [m, hoy])
  const todas = useMemo(() => (extra.data ? facturasDe(extra.data.facturasCegid, extra.data.facturasSumied) : []), [extra.data])
  const facturas = facturasDelMes(todas, mes)
  const leido = extra.data?.facturasCegid.map((f) => f.leido_at).sort().slice(-1)[0] ?? null
  const vieja = lecturaAntigua(leido, ctx.ahora)
  const nombreMes = barras.find((b) => b.clave === mes)?.etiqueta ?? null
  return (
    <>
      <Recibos q={ctx.paga} />
      <Tarjeta titulo="Cobrado por mes" sub={subBarras(barras)} sinCuerpo pie={m ? pieBarras(barras) : undefined}>
        {cargando ? <div className="fc-tarjeta-cuerpo"><Esqueleto filas={3} etiqueta="Cargando lo cobrado…" /></div>
          : barras.every((b) => b.recibos === 0) ? <div className="fc-tarjeta-cuerpo"><VacioConAccion texto="Sin cobros en los últimos 12 meses." /></div>
          : <Barras barras={barras} mes={mes} alElegir={setMes} />}
      </Tarjeta>
      <Tarjeta titulo="Facturas" sinCuerpo={facturas.length > 0 || !!mes}
        sub={<span>emitidas en Cegid{(extra.data?.facturasSumied.length ?? 0) > 0 ? ' y Sumied' : ''}{leidoEl(leido) ? <> · {vieja ? <span className="fc-sub-ambar">{vieja} ({leidoEl(leido)})</span> : `leído el ${leidoEl(leido)}`}</> : null}</span>}>
        {mes && (
          <div className="fc-fila-filtro">
            <span className="fc-filtro">{nombreMes}<button type="button" onClick={() => setMes(null)} aria-label="Quitar el filtro por mes">Quitar</button></span>
            <span className="fc-serv-detalle">{facturas.length} de {todas.length}</span>
          </div>
        )}
        {extra.isLoading ? <div className="fc-tarjeta-cuerpo"><Esqueleto filas={3} etiqueta="Cargando las facturas…" /></div>
          : extra.isError ? <p className="eq-error" role="alert">{(extra.error as Error).message}</p>
          : facturas.length === 0 ? <div className="fc-tarjeta-cuerpo"><VacioConAccion texto={mes ? `Sin facturas en ${nombreMes}.` : 'Sin facturas en Cegid este año.'} /></div>
          : <TablaFicha etiqueta="Facturas" filas={facturas} clave={(f) => f.clave}
              columnas={[
                { id: 'factura', titulo: 'Factura', tipo: 'texto', valor: (f) => <span className="fc-serv-nombre">{f.numero}<Chip tono={f.origen === 'Cegid' ? 'gris' : 'cielo'} titulo={f.origen === 'Cegid' ? 'Viene de Cegid; se cambia allí' : 'Emitida en Sumied'}>{f.origen}</Chip></span> },
                { id: 'fecha', titulo: 'Fecha', tipo: 'fecha', valor: (f) => fechaCorta(f.fecha) ?? 'Sin fecha' },
                { id: 'conceptos', titulo: 'Conceptos', tipo: 'texto', valor: (f) => f.conceptos ?? <span className="fc-serv-detalle">Sin detalle</span> },
                { id: 'total', titulo: 'Total', tipo: 'importe', valor: (f) => eur2(f.totalCent) },
              ]}
              total={{ factura: <span className="fc-total-etiqueta">Total · {facturas.length} {facturas.length === 1 ? 'factura' : 'facturas'}</span>, total: eur2(facturas.reduce((t, f) => t + f.totalCent, 0)) }} />}
      </Tarjeta>
    </>
  )
}
