// src/modules/conta/crm/clientes/ficha/cobrar/AnadirServicio.tsx
//
// Un concepto nuevo en la cuota mensual: uno de la tarifa (a su precio o a otro solo para este cliente), un paquete, o uno que aún
// no existe, con su nombre y su precio. Se ve el recibo antes y después. Guarda conta_tarifa_servicio_anadir; lo que va por
// trabajador, conta_gestoria_alta_empleado; y el que no existe se crea antes en la tarifa, sin precio general.
import { useMemo, useRef, useState } from 'react'
import { acciones } from '@/modules/conta/gestoria/g04/datos'
import { altaEmpleado } from '@/modules/conta/services/gestoriaService'
import { centimosDe } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { antesYDespues, type DeQuien } from '@/modules/conta/crm/clientes/ficha/cobrar/antesDespues'
import AntesYDespues from '@/modules/conta/crm/clientes/ficha/cobrar/AntesYDespues'
import { mesesDesdeProximo, opcionesDeAlta } from '@/modules/conta/crm/clientes/ficha/cobrar/modeloTarifaFicha'
import type { useCatalogoFicha } from '@/modules/conta/crm/clientes/ficha/cobrar/datosCobrar'

const OTRO = 'otro'
const enTexto = (cent: number) => eur2(cent).replace(/[^\d,]/g, '')

export default function AnadirServicio({ quien, mes, catalogo, nombre, alAcabar }: {
  quien: DeQuien; mes: string; catalogo: NonNullable<ReturnType<typeof useCatalogoFicha>['data']>; nombre: string; alAcabar: (frase: string | null) => void
}) {
  const { empresa, partyId } = quien
  const [desde, setDesde] = useState(mes)
  const opciones = useMemo(() => opcionesDeAlta(quien.pantalla, catalogo.precios, empresa, partyId, desde), [quien.pantalla, catalogo.precios, empresa, partyId, desde])
  const [elegido, setElegido] = useState('')
  const [concepto, setConcepto] = useState('')
  const [trabajador, setTrabajador] = useState('')
  const [importe, setImporte] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  /** El concepto que ya se ha creado en la tarifa, por si falla el paso siguiente y se vuelve a intentar. */
  const creado = useRef<{ nombre: string; id: string } | null>(null)
  const o = opciones.find((x) => x.id === elegido) ?? null
  const otro = elegido === OTRO
  const encendido = catalogo.encendidas.has(empresa)
  const conIva = catalogo.conIva.has(empresa)
  const cent = centimosDe(importe)
  // Solo un precio fijo al mes se puede poner distinto para este cliente desde aquí.
  const suPrecio = otro || (!!o && o.fijoAlMes)
  const propio = suPrecio && cent != null && (otro || cent !== o?.cent) ? cent : null
  const falta = !elegido ? 'Elige qué se le cobra.' : otro && concepto.trim().length < 3 ? 'Escribe el nombre que saldrá en la factura.' : o?.porTrabajador && !trabajador.trim() ? 'Escribe el nombre del trabajador.'
    : suPrecio && (cent == null || (otro && cent === 0)) ? 'Escribe el precio.' : !suPrecio && !o?.conPrecio ? 'Ese servicio aún no tiene precio en la tarifa: hay que ponérselo antes.' : null
  const compara = useMemo(() => (falta ? null : antesYDespues(quien, {
    tipo: 'alta', objeto: o?.objeto ?? {}, ...(otro ? { nombre: concepto.trim() } : {}), ...(o?.porTrabajador ? { trabajador: trabajador.trim() } : {}), desde, cent: propio,
  }, desde)), [falta, quien, o, otro, concepto, trabajador, desde, propio])
  const cambiar = <T,>(poner: (x: T) => void) => (x: T) => { poner(x); setFallo(null) }
  const elegir = (id: string) => {
    setElegido(id); setFallo(null); setTrabajador('')
    const x = opciones.find((y) => y.id === id)
    setImporte(x?.cent != null && x.fijoAlMes ? enTexto(x.cent) : '')
  }
  const guardar = async () => {
    if (falta) return
    setOcupado(true); setFallo(null)
    try {
      const mes1 = `${desde}-01`
      if (o?.porTrabajador) { alAcabar(await altaEmpleado(empresa, partyId, o.objeto.servicio!, trabajador.trim(), mes1)); return }
      let objeto = o?.objeto ?? {}
      if (otro) {
        const n = concepto.trim()
        if (creado.current?.nombre !== n) {
          const s = await acciones.crearServicio(empresa, n, 'fijo', 'mes', null, null, null, false)
          if (!s.id) throw new Error('La base no ha devuelto el concepto nuevo.')
          creado.current = { nombre: n, id: s.id }
        }
        objeto = { servicio: creado.current.id }
      }
      alAcabar((await acciones.anadir(empresa, partyId, objeto, mes1, propio === null ? null : { forma: 'fijo', periodo: 'mes', importe: propio / 100 }, false)).frase)
    } catch (e) {
      setFallo(`${(e as Error).message}${otro && creado.current ? ' El concepto ya está en la tarifa: al volver a guardar solo se le pone a este cliente.' : ''}`)
    } finally { setOcupado(false) }
  }
  if (!encendido) {
    return <p className="f4-aviso f4-aviso-ambar" role="status"><span>En esta empresa aún no están encendidos los cambios de tarifa: por eso no se puede añadir un concepto mensual a {nombre}. Un trabajo suelto sí se puede cobrar desde «Cobros puntuales».
      {' '}<button type="button" className="cl-enlace" onClick={() => alAcabar(null)}>Entendido</button></span></p>
  }
  return (
    <form className="f4-prox-form" aria-label="Añadir un concepto mensual" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
      <label className="f4-prox-form-motivo">Qué se le cobra cada mes<select className="fc-esc-campo" autoFocus value={elegido} onChange={(e) => elegir(e.target.value)}>
        <option value="">Elige…</option>
        <optgroup label="De la tarifa">{opciones.filter((x) => !x.objeto.paquete).map((x) => <option key={x.id} value={x.id}>{x.texto}{x.precio ? ` · ${x.precio}` : ''}</option>)}</optgroup>
        {opciones.some((x) => x.objeto.paquete) && <optgroup label="Paquetes">{opciones.filter((x) => x.objeto.paquete).map((x) => <option key={x.id} value={x.id}>{x.texto}{x.precio ? ` · ${x.precio}` : ''}</option>)}</optgroup>}
        <option value={OTRO}>Otro concepto…</option>
      </select></label>
      {otro && <label className="f4-prox-form-motivo">Nombre en la factura<input className="fc-esc-campo" maxLength={120} value={concepto} onChange={(e) => cambiar(setConcepto)(e.target.value)} placeholder="Por ejemplo, control de tesorería" /></label>}
      {o?.porTrabajador && <label className="f4-prox-form-motivo">Trabajador<input className="fc-esc-campo" maxLength={120} value={trabajador} onChange={(e) => cambiar(setTrabajador)(e.target.value)} placeholder="Nombre y apellidos" /></label>}
      {suPrecio && <label>Precio al mes, {conIva ? 'con el IVA incluido' : 'sin IVA'}<input className="fc-esc-campo" inputMode="decimal" value={importe} onChange={(e) => cambiar(setImporte)(e.target.value)} placeholder="0,00" /></label>}
      <label>Desde<select className="fc-esc-campo" value={desde} onChange={(e) => cambiar(setDesde)(e.target.value)}>{mesesDesdeProximo(mes).map((m) => <option key={m.mes} value={m.mes}>{m.texto}</option>)}</select></label>
      {propio !== null && o?.cent != null && <p className="f4-prox-form-ancho">Precio solo para este cliente. En la tarifa son {eur2(o.cent)}.</p>}
      {otro && <p className="f4-prox-form-ancho">Queda en la tarifa sin precio general: solo se le cobra a este cliente, y se puede poner a otros.</p>}
      {compara && <AntesYDespues c={compara} soloGoCardless={quien.soloGoCardless} />}
      <div className="f4-prox-form-ancho f4-form-botones">
        <button type="submit" className="eq-boton eq-boton-accion" disabled={ocupado || !!falta}>{ocupado ? 'Guardando…' : 'Añadir a la cuota'}</button>
        <button type="button" className="eq-boton" disabled={ocupado} onClick={() => alAcabar(null)}>Cancelar</button>
        <span>{falta}</span>
      </div>
      {fallo && <p className="eq-error f4-prox-form-ancho" role="alert">No se ha añadido: {fallo}</p>}
    </form>
  )
}
