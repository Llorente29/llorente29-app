// src/modules/conta/crm/clientes/ficha/cobrar/SuTarifa.tsx
//
// Qué paga cada mes y de dónde sale cada precio, con «Cambiar» al lado: pone el precio de ESTE cliente desde el mes que se
// elija en adelante (conta_tarifa_precio_guardar, que ensaya antes de guardar). La tarifa de todos no se toca desde aquí.
import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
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
import { cambioDe, mesesDesdeProximo, type PrecioCambiable } from '@/modules/conta/crm/clientes/ficha/cobrar/modeloTarifaFicha'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

function CambiarPrecio({ que, precio, conIva, empresa, partyId, mes, alAcabar }: {
  que: string; precio: PrecioCambiable; conIva: boolean; empresa: string; partyId: string; mes: string; alAcabar: (frase: string | null) => void
}) {
  const meses = mesesDesdeProximo(mes)
  const [importe, setImporte] = useState(eur2(precio.importeCent).replace(/[^\d,]/g, ''))
  const [desde, setDesde] = useState(meses[0].mes)
  const [ensayo, setEnsayo] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const cent = centimosDe(importe)
  const guardar = async (deEnsayo: boolean) => {
    if (cent == null) return
    setOcupado(true); setFallo(null)
    try {
      const r = await acciones.guardarPrecio(empresa, precio.objeto, partyId, precio.forma, precio.periodo, cent / 100, null, `${desde}-01`, deEnsayo)
      if (deEnsayo) setEnsayo(r.frase); else alAcabar(r.frase)
    } catch (e) { setFallo((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <form className="f4-prox-form" aria-label={`Cambiar el precio de ${que}`} onSubmit={(e) => { e.preventDefault(); void guardar(ensayo === null) }}>
      <label>Precio {precio.unidad}, {conIva ? 'con el IVA incluido' : 'sin IVA'}<input className="fc-esc-campo" autoFocus inputMode="decimal" value={importe} onChange={(e) => { setImporte(e.target.value); setEnsayo(null) }} /></label>
      <label>Desde<select className="fc-esc-campo" value={desde} onChange={(e) => { setDesde(e.target.value); setEnsayo(null) }}>{meses.map((m) => <option key={m.mes} value={m.mes}>{m.texto}</option>)}</select></label>
      <button type="submit" className="eq-boton eq-boton-accion" disabled={ocupado || cent == null || cent === precio.importeCent}>{ocupado ? 'Un momento…' : ensayo === null ? 'Ver qué cambia' : 'Guardar'}</button>
      <button type="button" className="eq-boton" disabled={ocupado} onClick={() => alAcabar(null)}>Cancelar</button>
      {ensayo && <p className="f4-prox-form-ancho" role="status">{ensayo} Si ese mes ya está aprobado, hay que volver a aprobarlo.</p>}
      {fallo && <p className="eq-error f4-prox-form-ancho" role="alert">No se ha guardado: {fallo}</p>}
    </form>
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
  const aCobros = rutaClienteGestoria(ctx.partyId, empresa)
  return (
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
                  {abierto === clave && c?.puede && empresa && mes && (
                    <li className="f4-prox-lineas-form">
                      <CambiarPrecio que={s.texto} precio={c.precio} conIva={!!catalogo.data?.conIva.has(empresa)} empresa={empresa} partyId={ctx.partyId} mes={mes}
                        alAcabar={(frase) => { setAbierto(null); if (frase) { avisar(frase); void refrescar() } }} />
                    </li>
                  )}
                </Fragment>
              )
            })}
          </ul>
        )}
    </Tarjeta>
  )
}
