// src/modules/conta/crm/clientes/ficha/cobrar/SuTarifa.tsx
//
// Qué paga cada mes y de dónde sale cada precio, con «Cambiar» al lado: un solo mes o unos meses (conta_linea_precio_guardar)
// o desde un mes en adelante (el precio de ESTE cliente, conta_tarifa_precio_guardar, o el de su cuota si lo lleva puesto).
// Todo ensaya antes de guardar. La tarifa de todos no se toca desde aquí.
import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { rutaClienteGestoria, rutaTarifasGestoria } from '@/config/navegacion'
import { acciones } from '@/modules/conta/gestoria/g04/datos'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, Tarjeta, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { origenDelPrecio } from '@/modules/conta/crm/clientes/ficha/cobros'
import { centimosDe } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { contratadoDeCtx } from '@/modules/conta/crm/clientes/ficha/v4/contratadoFicha'
import { eurV4 } from '@/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4'
import { useCatalogoFicha, useRefrescarCobro } from '@/modules/conta/crm/clientes/ficha/cobrar/datosCobrar'
import { cambioDe, conDescuento, mesesDelPrecio, mesesDesdeProximo, type Cambio } from '@/modules/conta/crm/clientes/ficha/cobrar/modeloTarifaFicha'
import type { PrecioDeMeses } from '../../../../../../../supabase/functions/_shared/cobro/datos'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

type Durante = 'mes' | 'meses' | 'adelante'
const DURANTE: Record<Durante, string> = { mes: 'Un solo mes', meses: 'Unos meses', adelante: 'Siempre, desde un mes' }
const enTexto = (cent: number) => eur2(cent).replace(/[^\d,]/g, '')

function CambiarPrecio({ que, cambio, conIva, conPuestos, empresa, partyId, mes, alAcabar }: {
  que: string; cambio: Extract<Cambio, { puede: true }>; conIva: boolean; /** Ya tiene algún precio por meses: el mismo importe puede hacer falta en otro mes. */ conPuestos: boolean; empresa: string; partyId: string; mes: string; alAcabar: (frase: string | null) => void
}) {
  const { precio, linea, enAdelante } = cambio
  const opciones: Durante[] = [...(linea ? ['mes', 'meses'] as const : []), ...(enAdelante ? ['adelante'] as const : [])]
  const meses = mesesDesdeProximo(mes)
  const [durante, setDurante] = useState<Durante>(opciones[0])
  const [importe, setImporte] = useState(enTexto(precio.importeCent))
  const [descuento, setDescuento] = useState('')
  const [desde, setDesde] = useState(meses[0].mes)
  const [cuantos, setCuantos] = useState(3)
  const [motivo, setMotivo] = useState('')
  const [ensayo, setEnsayo] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const cent = centimosDe(importe)
  // Lo que se guarda en la propia cuota lleva su motivo; el precio de este cliente en la tarifa guarda ya su historia.
  const enLaCuota = durante !== 'adelante' || enAdelante === 'cuota'
  const cambiar = <T,>(poner: (x: T) => void) => (x: T) => { poner(x); setEnsayo(null); setFallo(null) }
  const guardar = async (deEnsayo: boolean) => {
    if (cent == null) return
    setOcupado(true); setFallo(null)
    try {
      const hasta = durante === 'mes' ? desde : durante === 'meses' ? mesesDesdeProximo(desde, cuantos)[cuantos - 1].mes : null
      const r = enLaCuota
        ? await acciones.guardarPrecioDeMeses(empresa, linea!, `${desde}-01`, hasta && `${hasta}-01`, cent / 100, motivo.trim(), deEnsayo)
        : await acciones.guardarPrecio(empresa, precio.objeto, partyId, precio.forma, precio.periodo, cent / 100, null, `${desde}-01`, deEnsayo)
      if (deEnsayo) setEnsayo(r.frase); else alAcabar(r.frase)
    } catch (e) { setFallo((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <form className="f4-prox-form" aria-label={`Cambiar el precio de ${que}`} onSubmit={(e) => { e.preventDefault(); void guardar(ensayo === null) }}>
      {opciones.length > 1 && <label>Durante<select className="fc-esc-campo" autoFocus value={durante} onChange={(e) => cambiar(setDurante)(e.target.value as Durante)}>{opciones.map((o) => <option key={o} value={o}>{DURANTE[o]}</option>)}</select></label>}
      <label>{durante === 'mes' ? 'Mes' : 'Desde'}<select className="fc-esc-campo" value={desde} onChange={(e) => cambiar(setDesde)(e.target.value)}>{meses.map((m) => <option key={m.mes} value={m.mes}>{m.texto}</option>)}</select></label>
      {durante === 'meses' && <label>Cuántos meses<select className="fc-esc-campo" value={cuantos} onChange={(e) => cambiar(setCuantos)(Number(e.target.value))}>{[2, 3, 4, 5, 6, 9, 12].map((n) => <option key={n} value={n}>{n} meses</option>)}</select></label>}
      <label>Descuento en %<input className="fc-esc-campo" inputMode="decimal" value={descuento} placeholder="Opcional"
        onChange={(e) => { cambiar(setDescuento)(e.target.value); const c = conDescuento(precio.importeCent, e.target.value); if (c !== null) setImporte(enTexto(c)); else if (!e.target.value.trim()) setImporte(enTexto(precio.importeCent)) }} /></label>
      <label>Precio {precio.unidad}, {conIva ? 'con el IVA incluido' : 'sin IVA'}<input className="fc-esc-campo" inputMode="decimal" value={importe} onChange={(e) => { cambiar(setImporte)(e.target.value); setDescuento('') }} /></label>
      {enLaCuota && <label className="f4-prox-form-motivo">Motivo<input className="fc-esc-campo" maxLength={200} value={motivo} onChange={(e) => cambiar(setMotivo)(e.target.value)} placeholder="Queda apuntado" /></label>}
      <button type="submit" className="eq-boton eq-boton-accion" disabled={ocupado || cent == null || (cent === precio.importeCent && !conPuestos) || (enLaCuota && motivo.trim().length < 3)}>{ocupado ? 'Un momento…' : ensayo === null ? 'Ver qué cambia' : 'Guardar'}</button>
      <button type="button" className="eq-boton" disabled={ocupado} onClick={() => alAcabar(null)}>Cancelar</button>
      {ensayo && <p className="f4-prox-form-ancho" role="status">{ensayo} Si ese mes ya está aprobado, hay que volver a aprobarlo.</p>}
      {fallo && <p className="eq-error f4-prox-form-ancho" role="alert">No se ha guardado: {fallo}</p>}
    </form>
  )
}

/** Los precios puestos por meses de una cuota, con su motivo y «Quitar» (que enseña antes qué pasa). */
function PuestosPorMeses({ que, puestos, empresa, alAcabar }: { que: string; puestos: readonly PrecioDeMeses[]; empresa: string; alAcabar: (frase: string) => void }) {
  const [quitar, setQuitar] = useState<{ id: string; frase: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const hacer = async (id: string, ensayo: boolean) => {
    setOcupado(true); setFallo(null)
    try { const r = await acciones.quitarPrecioDeMeses(empresa, id, ensayo); if (ensayo) setQuitar({ id, frase: r.frase }); else alAcabar(r.frase) }
    catch (e) { setFallo((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <ul className="f4-puestos" aria-label={`Precios por meses de ${que}`}>
      {puestos.map((x) => (
        <li key={x.id}>
          <span><b>{eur2(x.importeCent)}</b> {mesesDelPrecio(x)}. {x.motivo}{x.por ? ` (${x.por})` : ''}</span>
          {quitar?.id === x.id
            ? <span className="f4-puestos-quitar" role="status">{quitar.frase} <button type="button" className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => void hacer(x.id, false)}>{ocupado ? 'Quitando…' : 'Sí, quitar'}</button> <button type="button" className="cl-enlace" disabled={ocupado} onClick={() => setQuitar(null)}>No</button></span>
            : <button type="button" className="cl-enlace" disabled={ocupado} aria-label={`Quitar el precio de ${que}, ${mesesDelPrecio(x)}`} onClick={() => void hacer(x.id, true)}>Quitar</button>}
        </li>
      ))}
      {fallo && <li className="eq-error" role="alert">No se ha quitado: {fallo}</li>}
    </ul>
  )
}

export default function SuTarifa({ ctx }: { ctx: ContextoFicha }) {
  const avisar = useAviso()
  const refrescar = useRefrescarCobro(ctx.cuenta)
  const catalogo = useCatalogoFicha(ctx.cuenta)
  const [abierto, setAbierto] = useState<string | null>(null)
  const m = ctx.paga.data ?? null
  const empresa = m?.fila.empresaId ?? null
  const contratado = contratadoDeCtx(ctx)
  const p = ctx.nota?.data?.porEmpresa.find((x) => x.empresaId === empresa)?.proximo
  const mes = p ? (p.hay ? p.nota.mes : p.mes) : null
  const vivas = new Map((ctx.nota?.data?.vivas ?? []).filter((x) => x.estado === 'active').map((x) => [x.gc_id, x]))
  const guardado = (frase: string | null) => { setAbierto(null); if (frase) { avisar(frase); void refrescar() } }
  const aCobros = rutaClienteGestoria(ctx.partyId, empresa)
  return (
    <div id="su-tarifa">
    <Tarjeta titulo="Su tarifa" derecha={contratado?.alMesCent != null ? <b className="f4-num">{eurV4(contratado.alMesCent)} al mes</b> : undefined}
      pie={<><Link className="cl-enlace" to={rutaTarifasGestoria()}>Tarifa y paquetes, para todos</Link><Link className="cl-enlace" to={aCobros}>Añadir o quitar un servicio</Link></>}>
      {ctx.paga.isLoading ? <Esqueleto filas={3} etiqueta="Cargando su tarifa…" />
        : ctx.paga.isError ? <p className="eq-error" role="alert">{(ctx.paga.error as Error).message}</p>
        : !m || m.servicios.length === 0 ? <p>No tiene ningún servicio puesto en Sumied.{contratado?.alMesCent ? ' Lo que paga viene de sus suscripciones de GoCardless.' : ''}</p>
        : (
          <ul className="f4-prox-lineas" aria-label="Servicios de su tarifa">
            {m.servicios.map((s, i) => {
              const clave = `${s.lineaId ?? s.texto}-${i}`
              const origen = origenDelPrecio(s.detalle)
              const c = catalogo.data && empresa && mes ? cambioDe(s, { precios: catalogo.data.precios, empresaId: empresa, clienteId: ctx.partyId, mes, encendido: catalogo.data.encendidas.has(empresa) }) : null
              const puestos = (s.lineaId && catalogo.data?.deMeses.get(s.lineaId)) || []
              const enGc = s.lineaId ? vivas.get(catalogo.data?.suscripcionDe.get(s.lineaId) ?? '') : undefined
              return (
                <Fragment key={clave}>
                  <li>
                    <span>
                      <span className="f4-prox-concepto">{s.texto}{origen && <Chip tono={origen.tono}>{origen.texto}</Chip>}</span>
                      <small>{c?.puede ? `${eur2(c.precio.importeCent)} ${c.precio.unidad}${catalogo.data?.conIva.has(empresa!) ? '' : ' + IVA'} · ` : ''}{s.detalle.split(' · ').slice(origen ? 1 : 0).join(' · ')}{c && !c.puede ? `. ${c.porque}` : ''}</small>
                    </span>
                    <b>{s.importe}</b>
                    {c && (c.puede
                      ? <button type="button" className="cl-enlace" aria-expanded={abierto === clave} onClick={() => setAbierto(abierto === clave ? null : clave)}>Cambiar</button>
                      : <Link className="cl-enlace" to={aCobros} title={c.porque}>Ver dónde</Link>)}
                  </li>
                  {puestos.length > 0 && empresa && <li className="f4-prox-lineas-form"><PuestosPorMeses que={s.texto} puestos={puestos} empresa={empresa} alAcabar={guardado} /></li>}
                  {abierto === clave && c?.puede && empresa && mes && (
                    <li className="f4-prox-lineas-form">
                      <CambiarPrecio que={s.texto} cambio={c} conIva={!!catalogo.data?.conIva.has(empresa)} conPuestos={puestos.length > 0} empresa={empresa} partyId={ctx.partyId} mes={mes} alAcabar={guardado} />
                      {enGc && <p className="f4-aviso f4-aviso-ambar" role="note"><AlertTriangle size={15} aria-hidden /><span>GoCardless le cobra {eur2(centimosDe(String(enGc.importe ?? 0).replace('.', ',')) ?? 0)} con su propia suscripción. Mientras esté activa, cambiar el precio aquí no cambia ese cobro.</span></p>}
                    </li>
                  )}
                </Fragment>
              )
            })}
          </ul>
        )}
    </Tarjeta>
    </div>
  )
}
