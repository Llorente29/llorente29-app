// src/modules/conta/gestoria/cuotas/AprobarCuotas.tsx
//
// CUO2 y CUO4 · El bloque «Aprobar el cobro de {mes}» de «Lo que se cobrará en el mes»: botón con confirmación (todo lo que se cobra: cuotas, cargos sueltos y trabajos extra, con un total único), el
// estado de lo aprobado, los cambios tras aprobar y «Personas que aprueban cuotas» (solo un administrador las cambia). Solo pinta: lo calcula
// conta-cobro (la misma vara que la nota) y lo comprueba la base.
import { useState, type ReactNode } from 'react'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { avisoDeLoPropio, quienPreparo } from './quienPrepara'
import { cobraSumied, notasAnuladas } from './trasPausa'
import type { Aprobadores, DesgloseDelCobro, ParaAprobar, VistaAprobacion } from './datos'

const cuando = (iso: string) => new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

const NOMBRE = { cuotas: ['cuota', 'cuotas'], sueltos: ['cargo suelto', 'cargos sueltos'], extras: ['trabajo extra', 'trabajos extra'] } as const
const cuantos = (k: keyof typeof NOMBRE, n: number) => `${n} ${NOMBRE[k][n === 1 ? 0 : 1]}`
const clientesTexto = (n: number) => `${n} cliente${n === 1 ? '' : 's'}`
/** «99 cargos: 97 cuotas y 2 cargos sueltos»; solo con cuotas, «97 cuotas». */
const cargosTexto = (d: DesgloseDelCobro | null | undefined, nCuotas: number) => {
  const otros = (d?.sueltos.n ?? 0) + (d?.extras.n ?? 0)
  return otros ? `${nCuotas + otros} cargos: ${enPalabras(d, nCuotas)}` : enPalabras(d, nCuotas)
}
/** «97 cuotas, 2 cargos sueltos y 1 trabajo extra» (sin las partes que no hay). */
const enPalabras = (d: DesgloseDelCobro | null | undefined, nCuotas: number) => {
  const p = [cuantos('cuotas', nCuotas), ...(d?.sueltos.n ? [cuantos('sueltos', d.sueltos.n)] : []), ...(d?.extras.n ? [cuantos('extras', d.extras.n)] : [])]
  return p.length === 1 ? p[0]! : `${p.slice(0, -1).join(', ')} y ${p[p.length - 1]}`
}
const dia = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : 'sin fecha')

/** CUO4 · Todo lo que se cobra: el total único, su desglose y, uno a uno, lo que no son cuotas. */
function TodoLoQueSeCobra({ p, mesTexto }: { p: ParaAprobar; mesTexto: string }) {
  const d = p.desglose
  if (!d) return null
  const otros = p.clientes.flatMap((c) => [
    ...(c.sueltos ?? []).map((x) => ({ clave: x.gc_id, cliente: c.cliente, que: x.tipo === 'atrasado' ? 'Cuota atrasada' : 'Cargo suelto', concepto: x.concepto, cuando: dia(x.fecha), cent: x.cent })),
    ...(c.extras ?? []).map((x) => ({ clave: x.id, cliente: c.cliente, que: 'Trabajo extra', concepto: x.concepto, cuando: x.forma === 'aparte' ? 'aparte' : 'con la cuota', cent: x.cent }))])
  return (
    <div data-prueba="cobro-todo">
      <p><strong>Se cobra en {mesTexto}: {euros(p.total_cent)}</strong> · {clientesTexto(p.n)} · {d.cuotas.n + d.sueltos.n + d.extras.n} cargos</p>
      <ul className="g5-apoyo" aria-label="Desglose de lo que se cobra">
        {(['cuotas', 'sueltos', 'extras'] as const).map((k) => <li key={k}>{cuantos(k, d[k].n)}: {euros(d[k].cent)}</li>)}
      </ul>
      {otros.length > 0 && (
        <details className="g5-apoyo" open={otros.length <= 10}>
          <summary>Lo que no son cuotas, uno a uno</summary>
          <ul>{otros.map((x) => <li key={x.clave}>{x.cliente} · {x.que}{x.concepto ? ` · ${x.concepto}` : ''} · {x.cuando} · {euros(x.cent)}</li>)}</ul>
        </details>
      )}
      {!!p.extras_esperan && <p className="g5-apoyo">{cuantos('extras', p.extras_esperan)} de este mes espera{p.extras_esperan === 1 ? '' : 'n'} el visto bueno: no entra{p.extras_esperan === 1 ? '' : 'n'} en el total hasta tenerlo.</p>}
    </div>
  )
}

export function BloqueAprobar({ vista, mesTexto, alAprobar, ordenado = false, children }: { vista: VistaAprobacion; /** PREV6 · Todo está aprobado y ordenado: no queda nada que decidir, y el bloque se pliega. */ ordenado?: boolean; mesTexto: string; /** PAP1 · Quién lo ha cambiado y la petición. */ children?: ReactNode; alAprobar: (n: number, totalCent: number) => Promise<string> }) {
  const [confirmar, setConfirmar] = useState(false)
  const [trabajando, setTrabajando] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const a = vista.aprobacion
  const p = vista.para ?? { n: 0, n_cuotas: 0, total_cent: 0, problemas: [], fuera: [], pausada: false, clientes: [] }
  // PREV5 · Una nota anulada es una decisión de alguien, no algo que arreglar: se dice aparte y sin rojo.
  const anuladas = notasAnuladas(vista.para)
  const fuera = p.fuera.filter((x) => !notasAnuladas({ fuera: [x] }).length)
  const lanzar = async () => {
    setTrabajando(true)
    try { setAviso({ tono: 'bien', texto: await alAprobar(p.n, p.total_cent) }) } catch (e) { setAviso({ tono: 'mal', texto: `No se ha aprobado nada: ${e instanceof Error ? e.message : String(e)}` }) }
    setTrabajando(false); setConfirmar(false)
  }
  const aprobable = !!vista.para && p.problemas.length === 0 && p.n > 0
  const puede = vista.soy_aprobador && aprobable
  const porque = !vista.hay_aprobadores ? 'Nadie tiene todavía el permiso «Aprobar cuotas»: un administrador lo da abajo.'
    : !vista.soy_aprobador ? `Solo aprueban cuotas: ${vista.aprobadores.join(', ')}.`
    : !vista.para ? `No se ha podido calcular lo que se aprueba: ${vista.paraError ?? 'sin respuesta'}.`
    : p.n === 0 ? `No hay nada que cobrar en ${mesTexto}.`
    : !aprobable ? `${p.problemas.length} cliente${p.problemas.length === 1 ? '' : 's'} no cuadra${p.problemas.length === 1 ? '' : 'n'}: se arregla${p.problemas.length === 1 ? '' : 'n'} antes de aprobar.` : null
  const manda = cobraSumied(vista.para)
  const noSeCobra = !manda && anuladas.length > 0 && <p className="g5-apoyo" data-prueba="cuotas-anuladas">No se cobra a {anuladas.length === 1 ? '' : `${anuladas.length} clientes: `}{anuladas.map((x) => `${x.cliente} (${x.motivo})`).join(', ')}.</p>
  const contenido = (
    <>
      <p className="g5-apoyo">{manda ? 'Se aprueba todo lo que Sumied va a cobrar: las cuotas, los cargos sueltos y los trabajos extra. Lo que no está aprobado no se avisa ni se ordena' : 'Se aprueba todo lo que se cobra: las cuotas, los cargos sueltos de GoCardless y los trabajos extra. Si un cliente no cuadra al céntimo con GoCardless, no se puede aprobar; y lo que no está aprobado no se avisa, no se carga'}{vista.exige ? ' ni se factura' : ''}.</p>
      {vista.para && <TodoLoQueSeCobra p={vista.para} mesTexto={mesTexto} />}
      {a ? (
        <p className="g5-frase" data-tono={vista.frenan ? 'mal' : 'bien'} role="status">
          {`Aprobado: ${euros(a.total_cent)} · ${clientesTexto(a.n)} · ${cargosTexto(a.desglose, a.n_cuotas)}, por ${a.por ?? '—'} el ${cuando(a.aprobada_at)}.`}
          {vista.frenan ? ` ${vista.frenan} cliente${vista.frenan === 1 ? '' : 's'} ya no coincide${vista.frenan === 1 ? '' : 'n'} con lo aprobado: no se le${vista.frenan === 1 ? '' : 's'} avisa, ni carga${vista.exige ? ', ni factura' : ''} hasta volver a aprobar.` : ''}
          {!vista.frenan && anuladas.length > 0 && vista.para && p.total_cent < a.total_cent ? ` Ahora son ${euros(p.total_cent)} por las bajas de después; no hace falta volver a aprobar.` : ''}
          {quienPreparo(vista.quien) ? ` ${quienPreparo(vista.quien)}` : ''}
          {' '}Solo lo cambian: {vista.aprobadores.join(', ') || '—'}.
        </p>
      ) : <p className="g5-apoyo">Sin aprobar. {vista.exige ? 'Hasta que se apruebe, en este mes no sale ningún aviso, ningún cargo de Sumied ni ninguna factura de un cobro de GoCardless.' : vista.hay_aprobadores ? 'Hasta que se apruebe, las notas de cargo de este mes no se numeran, no se avisan ni se cargan.' : 'El candado no rige hasta que alguien tenga el permiso.'}</p>}
      {aviso && <p className="g5-frase" data-tono={aviso.tono} role="status">{aviso.texto}</p>}
      {p.problemas.length > 0 && (
        <ul className="g5-apoyo" aria-label="Lo que impide aprobar">
          {p.problemas.slice(0, 8).map((x, i) => <li key={i}>{x.cliente ?? '—'}{x.concepto ? ` (${x.concepto})` : ''}: {x.motivo}</li>)}
          {p.problemas.length > 8 && <li>…y {p.problemas.length - 8} más.</li>}
        </ul>
      )}
      {!!p.avisos?.length && (
        <div className="g5-frase" data-tono="mal" role="alert" data-prueba="cuotas-repetidas">
          <b>Mira esto antes de aprobar: {p.avisos.length === 1 ? 'un cliente pagaría' : `${p.avisos.length} clientes pagarían`} dos veces lo mismo</b>
          <ul>{p.avisos.map((x, i) => <li key={i}>{x.cliente ?? '—'}. {x.motivo}</li>)}</ul>
        </div>
      )}
      {!ordenado && noSeCobra}
      {fuera.length > 0 && (
        <ul className="g5-apoyo" aria-label="Lo que queda fuera">
          {fuera.slice(0, 8).map((x, i) => <li key={i}>Queda fuera: {x.cliente ?? '—'}: {x.motivo}. No se le cobra ni se le factura desde Sumied hasta arreglarlo y volver a aprobar.</li>)}
          {fuera.length > 8 && <li>…y {fuera.length - 8} más.</li>}
        </ul>
      )}
      {vista.para?.pausada && <p className="g5-apoyo">Sumied ya pausó las suscripciones de esta empresa en GoCardless: {vista.para.comparada ? 'se compara con lo que cobraban al pausarlas.' : 'los cobros los ordena Sumied y manda lo aprobado.'}</p>}
      {vista.cambios.length > 0 && (
        <details className="g5-apoyo" data-prueba="cuotas-cambios">
          <summary>{vista.cambios.length} cambio{vista.cambios.length === 1 ? '' : 's'} después de aprobar</summary>
          <ul>{vista.cambios.slice(0, 30).map((c, i) => <li key={i}>{cuando(c.cuando)} · {c.quien ?? 'Sumied'} · {c.cliente ?? 'todos los clientes'} · {TABLA[c.tabla] ?? c.tabla}{c.motivo ? ` · ${c.motivo}` : ''}</li>)}</ul>
        </details>
      )}
      {children}
      <div className="g4-cabecera-acciones">
        <button type="button" className="g4-boton" data-tipo={a && !vista.frenan ? undefined : 'primario'} disabled={!puede || trabajando} onClick={() => setConfirmar(true)} title={porque ?? undefined}>
          {a ? `Volver a aprobar el cobro de ${mesTexto}` : `Aprobar el cobro de ${mesTexto}`}
        </button>
        {porque && <span className="g5-apoyo">{porque}</span>}
      </div>
      {confirmar && (
        <div className="g5-frase" data-tono="aviso" role="alertdialog" aria-label="Confirmar la aprobación del cobro">
          <p>Vas a aprobar el cobro de {mesTexto}: {euros(p.total_cent)} · {clientesTexto(p.n)} · {cargosTexto(p.desglose, p.n_cuotas)}. Desde ese momento solo {vista.aprobadores.join(', ')} podrán cambiar sus importes y conceptos, y cada cambio quedará apuntado.</p>
          {avisoDeLoPropio(vista.quien) && <p data-prueba="cobro-lo-propio"><b>{avisoDeLoPropio(vista.quien)}</b></p>}
          <div className="g4-cabecera-acciones">
            <button type="button" className="g4-boton" data-tipo="primario" disabled={trabajando} onClick={lanzar}>{trabajando ? 'Aprobando…' : `Sí, aprobar ${euros(p.total_cent)} · ${clientesTexto(p.n)}`}</button>
            <button type="button" className="g4-boton" disabled={trabajando} onClick={() => setConfirmar(false)}>No, todavía no</button>
          </div>
        </div>
      )}
    </>
  )
  return (
    <section className="g4-bloque" aria-label="Aprobar el cobro" data-prueba="cuotas-aprobar">
      <h2 className="g4-subtitulo">{ordenado ? `El cobro de ${mesTexto} está aprobado` : `Aprobar el cobro de ${mesTexto}`}</h2>
      {ordenado && a ? (
        <>
          <p className="g5-apoyo">Lo aprobó {a.por ?? '—'} el {cuando(a.aprobada_at)} y las órdenes ya están dadas. No tienes que hacer nada.</p>
          {noSeCobra}
          <details className="g5-apoyo"><summary>Historial: lo que se aprobó y los cambios de después</summary>{contenido}</details>
        </>
      ) : contenido}
    </section>
  )
}


const TABLA: Record<string, string> = {
  conta_linea: 'cuota', conta_tarifa: 'tarifa', conta_precio: 'precio', conta_precio_tramo: 'tramo de precio', conta_servicio: 'servicio', conta_servicio_nivel: 'nivel',
  conta_paquete: 'paquete', conta_paquete_linea: 'paquete', conta_cliente_paquete: 'paquete del cliente', conta_gestoria_ajustes: 'IVA de la empresa', customer_fiscal: 'retención del cliente',
}

export function PersonasQueAprueban({ datos, exige = false, alPoner, alQuitar }: { datos: Aprobadores; exige?: boolean; alPoner: (usuario: string) => Promise<string>; alQuitar: (usuario: string) => Promise<string> }) {
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [elegida, setElegida] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const hacer = async (f: () => Promise<string>) => {
    setTrabajando(true)
    try { setAviso({ tono: 'bien', texto: await f() }); setElegida('') } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
    setTrabajando(false)
  }
  return (
    <section className="g4-bloque" aria-label="Personas que aprueban cuotas" data-prueba="cuotas-aprobadores">
      <h2 className="g4-subtitulo">Personas que aprueban cuotas</h2>
      <p className="g5-apoyo">Solo ellas aprueban el cobro del mes y cambian una cuota ya aprobada.{' '}{exige ? 'Sin ninguna, no se puede aprobar y no sale nada.' : 'Sin ninguna, el candado no rige.'}</p>
      {aviso && <p className="g5-frase" data-tono={aviso.tono} role="status">{aviso.texto}</p>}
      <ul>
        {datos.aprobadores.map((p) => (
          <li key={p.user_id}>{p.nombre} <span className="g5-apoyo">desde {cuando(p.desde)}{p.por ? ` · la puso ${p.por}` : ''}</span>
            {datos.soy_admin && <> <button type="button" className="g4-boton" disabled={trabajando} onClick={() => hacer(() => alQuitar(p.user_id))}>Quitar</button></>}
          </li>
        ))}
        {!datos.aprobadores.length && <li className="g5-apoyo">Nadie todavía.</li>}
      </ul>
      {datos.soy_admin ? (
        <div className="g4-cabecera-acciones">
          <select className="g4-campo" aria-label="Persona que podrá aprobar" value={elegida} onChange={(e) => setElegida(e.target.value)}>
            <option value="">Elige una persona…</option>
            {datos.candidatos.map((c) => <option key={c.user_id} value={c.user_id}>{c.nombre}</option>)}
          </select>
          <button type="button" className="g4-boton" disabled={!elegida || trabajando} onClick={() => hacer(() => alPoner(elegida))}>Dar el permiso «Aprobar cuotas»</button>
        </div>
      ) : <p className="g5-apoyo">Solo un administrador de la cuenta cambia quién aprueba.</p>}
    </section>
  )
}
