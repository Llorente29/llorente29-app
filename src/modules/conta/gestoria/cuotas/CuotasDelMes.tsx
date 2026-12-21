// src/modules/conta/gestoria/cuotas/CuotasDelMes.tsx
//
// CUO1 · «Lo que se cobrará en {mes}»: una fila por cuota, frente a GoCardless, con cuatro cifras arriba, filtros, el Excel y
// «Igualar a GoCardless» (por cuota y todas las que no cuadran, con confirmación en pantalla: es un cambio de datos de clientes).
// Solo pinta: lo que lee y calcula está en cuotasDelMes.ts y datos.ts.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { mesEnPalabras } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { BloqueAprobar, PersonasQueAprueban } from './AprobarCuotas'
import type { Aprobadores, CambioCuota, VistaAprobacion } from './datos'
import {
  ESTADOS, ESTADO_EN_PALABRAS, SIN_FILTRO, filtrarCuotas, igualables, resumirCuotas,
  type EstadoCuota, type Filtro, type FilaCuota, type MesAnteriorGc,
} from './cuotasDelMes'

const TONO: Record<EstadoCuota, string> = { cuadra: 'bien', no_cuadra: 'mal', solo_sumied: 'aviso', solo_gc: 'aviso', sin_atar: 'neutro', sin_ficha: 'aviso', suelto: 'neutro' }
const dia = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—')
const fechasDe = (a: string | null, b: string | null) => (!a ? 'sin fecha' : a === b ? `el ${dia(a)}` : `del ${dia(a)} al ${dia(b)}`)

const TONO_APROBACION = { aprobada: 'bien', cambiada: 'mal', sin_aprobar: 'neutro' } as const
const TEXTO_APROBACION = { aprobada: 'Aprobada', cambiada: 'Cambiada tras aprobar', sin_aprobar: 'Sin aprobar' } as const

export function CuotasDelMes({ filas, mes, empresa, puedeCambiar, rutaFicha, rutaVolver, rutaRevisar, rutaNuevoCliente, empresas, empresaId, alCambiarEmpresa, alDescargar, alIgualar, aprobacion, alAprobar, aprobadores, alPonerAprobador, alQuitarAprobador, alVerHistorial, alCambiarMes, mesAnterior }: {
  filas: readonly FilaCuota[]
  mes: string
  empresa: string
  /** Solo la persona administradora de la empresa. */
  puedeCambiar: boolean
  rutaFicha: (clienteId: string) => string
  rutaVolver: string
  rutaRevisar: string
  /** PREV1 · El alta de cliente (para «Crear ficha» de quien cobra GoCardless y no tiene ficha). */
  rutaNuevoCliente: string
  /** PREV1 · Las empresas de la cuenta que cobran por GoCardless, para cambiar de una a otra con un botón. */
  empresas: readonly { id: string; nombre: string }[]
  empresaId: string
  alCambiarEmpresa: (id: string) => void
  alDescargar: (visibles: readonly FilaCuota[]) => string
  alIgualar: (cuotas: readonly FilaCuota[]) => Promise<string>
  /** CUO2 · lo aprobado, quién aprueba y el historial de cada cuota. */
  aprobacion: VistaAprobacion
  alAprobar: (n: number, totalCent: number) => Promise<string>
  aprobadores: Aprobadores
  alPonerAprobador: (usuario: string) => Promise<string>
  alQuitarAprobador: (usuario: string) => Promise<string>
  alVerHistorial: (lineaId: string) => Promise<CambioCuota[]>
  /** CUO2 · Se aprueba el mes que toque, no solo el del próximo cobro de GoCardless. */
  alCambiarMes: (mes: string) => void
  /** PREV3 · Lo que GoCardless intentó cobrar el mes anterior, para comparar (opcional). */
  mesAnterior?: MesAnteriorGc & { mes: string }
}) {
  const [historial, setHistorial] = useState<{ lineaId: string; cambios: CambioCuota[] | null; error?: string } | null>(null)
  const verHistorial = async (lineaId: string) => {
    if (historial?.lineaId === lineaId) { setHistorial(null); return }
    setHistorial({ lineaId, cambios: null })
    try { setHistorial({ lineaId, cambios: await alVerHistorial(lineaId) }) } catch (e) { setHistorial({ lineaId, cambios: [], error: e instanceof Error ? e.message : String(e) }) }
  }
  const [f, setF] = useState<Filtro>(SIN_FILTRO)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [confirmar, setConfirmar] = useState<readonly FilaCuota[] | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const visibles = filtrarCuotas(filas, f)
  const todo = resumirCuotas(filas)
  const mostradas = resumirCuotas(visibles)
  const hayFiltro = f.q || f.concepto || f.estado || f.figura || f.desde || f.hasta
  const figuras = [...new Set(filas.map((x) => x.figura))].sort()
  const paraIgualar = igualables(visibles)
  const sinBase = visibles.filter((x) => x.estado === 'no_cuadra' && !x.igualar.puede)

  const lanzar = async () => {
    if (!confirmar) return
    setTrabajando(true)
    try { setAviso({ tono: 'bien', texto: await alIgualar(confirmar) }) } catch (e) { setAviso({ tono: 'mal', texto: `No se ha igualado nada: ${e instanceof Error ? e.message : String(e)}` }) }
    setTrabajando(false); setConfirmar(null)
  }
  const suma = (c: readonly FilaCuota[]) => c.reduce((s, x) => s + (x.gcCent ?? 0), 0)

  return (
    <div className="g4 g5" data-pantalla="cuotas-del-mes">
      <Link className="g4-enlace" to={rutaVolver}>← Clientes y cuotas</Link>
      <header className="g4-cabecera">
        <div className="g4-cabecera-textos">
          <div className="g4-antetitulo">{empresa} · la cifra a cobrar es la de GoCardless, al céntimo</div>
          <h1 className="g4-titulo">Lo previsto a cobrar y facturar en {mesEnPalabras(mes)}</h1>
        </div>
        <div className="g4-cabecera-acciones">
          {empresas.length > 1 && (
            <div role="group" aria-label="Empresa" data-prueba="cuotas-empresas" style={{ display: 'flex', gap: 4 }}>
              {empresas.map((e) => <button key={e.id} type="button" className="g4-boton" data-tipo={e.id === empresaId ? 'primario' : undefined} aria-pressed={e.id === empresaId} onClick={() => alCambiarEmpresa(e.id)}>{e.nombre}</button>)}
            </div>
          )}
          <label className="g5-apoyo">Mes <input className="g4-campo" type="month" aria-label="Mes" value={mes} onChange={(e) => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) alCambiarMes(e.target.value) }} /></label>
          <Link className="g4-boton" to={rutaRevisar}>Revisar el cobro</Link>
          <button type="button" className="g4-boton" disabled={!visibles.length} onClick={() => setAviso({ tono: 'bien', texto: alDescargar(visibles) })}>Descargar el informe (Excel)</button>
        </div>
      </header>

      <section className="g4-cifras" aria-label="Las cifras del mes" data-prueba="cuotas-cifras">
        <div className="g4-cifra"><span className="g4-cifra-t">Previsto en GoCardless</span><strong>{euros(todo.gcCent)}</strong><span data-prueba="cuotas-previsto-texto">{todo.cobros} cargos: {todo.cobros - todo.sueltos} de cuotas ({euros(todo.gcCent - todo.sueltosCent)}){todo.sueltos ? ` + ${todo.sueltos} ${todo.sueltos === 1 ? 'suelto' : 'sueltos'} (${euros(todo.sueltosCent)})` : ''} · {fechasDe(todo.primera, todo.ultima)}</span></div>
        {mesAnterior && (
          <div className="g4-cifra" data-prueba="cuotas-mes-anterior">
            <span className="g4-cifra-t">GoCardless en {mesEnPalabras(mesAnterior.mes).split(' ')[0]}</span>
            <strong>{euros(mesAnterior.cent)}</strong>
            <span>{mesAnterior.cargos} cargos · {euros(mesAnterior.deCuotasCent)} de cuotas</span>
          </div>
        )}
        <div className="g4-cifra" data-tono={todo.distintas ? 'mal' : 'bien'}>
          <span className="g4-cifra-t">Cuadran con Sumied</span>
          <strong>{todo.porEstado.cuadra}</strong>
          <span data-prueba="cuotas-cuadran-texto">{todo.distintas ? `de ${todo.cuotas - todo.sueltos} cuotas de Sumied · ${todo.distintas} distintas, ${euros(todo.distintasCent)}` : `Las ${todo.cuotas - todo.sueltos} cuotas cuadran`}</span>
        </div>
        <div className="g4-cifra" data-tono={todo.sinFicha ? 'aviso' : 'neutro'} data-prueba="cuotas-sin-ficha">
          <span className="g4-cifra-t">Sin ficha en Sumied</span>
          <strong>{todo.sinFicha}</strong>
          <span>{euros(todo.sinFichaCent)} · no se pueden facturar solos</span>
        </div>
        <div className="g4-cifra"><span className="g4-cifra-t">Fuera este mes</span><strong>{todo.porEstado.solo_sumied}</strong><span>GoCardless no las cobra en {mesEnPalabras(mes).split(' ')[0]}</span></div>
        <div className="g4-cifra" data-tono={aprobacion.frenan ? 'mal' : aprobacion.aprobacion ? 'bien' : 'neutro'}>
          <span className="g4-cifra-t">Aprobado</span>
          <strong>{aprobacion.aprobacion ? euros(aprobacion.aprobacion.total_cent) : 'Sin aprobar'}</strong>
          <span>{aprobacion.aprobacion ? (aprobacion.frenan ? `${aprobacion.frenan} clientes ya no coinciden` : `${aprobacion.aprobacion.n} clientes · ${aprobacion.aprobacion.n_cuotas} cuotas`) : 'Se aprueba abajo'}</span>
        </div>
      </section>

      {aviso && <p className="g5-frase" data-tono={aviso.tono} role="status">{aviso.texto}</p>}

      <BloqueAprobar vista={aprobacion} mesTexto={mesEnPalabras(mes)} alAprobar={alAprobar} />

      <section className="g4-bloque" aria-label="Filtros">
        <div className="g4-cabecera-acciones" role="search">
          <input className="g4-campo" type="search" placeholder="Buscar por nombre, NIF o código" aria-label="Buscar por nombre, NIF o código" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <input className="g4-campo" type="search" placeholder="Concepto" aria-label="Concepto" value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} />
          <select className="g4-campo" aria-label="Estado" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value as EstadoCuota | '' })}>
            <option value="">Todos los estados</option>
            {ESTADOS.map((e) => <option key={e} value={e}>{ESTADO_EN_PALABRAS[e]} ({todo.porEstado[e]})</option>)}
          </select>
          <select className="g4-campo" aria-label="Tipo de cliente" value={f.figura} onChange={(e) => setF({ ...f, figura: e.target.value })}>
            <option value="">Todos los tipos</option>
            {figuras.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <label className="g5-apoyo">Del <input className="g4-campo" type="date" aria-label="Cobro desde" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></label>
          <label className="g5-apoyo">al <input className="g4-campo" type="date" aria-label="Cobro hasta" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></label>
          {hayFiltro && <button type="button" className="g4-enlace" onClick={() => setF(SIN_FILTRO)}>Quitar los filtros</button>}
        </div>
        <p className="g5-apoyo">
          {hayFiltro ? `Se ven ${visibles.length} de ${filas.length} cuotas: GoCardless ${euros(mostradas.gcCent)}, Sumied ${euros(mostradas.sumiedCent)}.` : `${filas.length} cuotas.`}
        </p>
      </section>

      <section className="g4-bloque" aria-label="Igualar a GoCardless">
        <div className="g4-cabecera-acciones">
          <button type="button" className="g4-boton" data-tipo="primario" disabled={!puedeCambiar || !paraIgualar.length || trabajando} onClick={() => setConfirmar(paraIgualar)}
            title={puedeCambiar ? undefined : 'Solo la persona administradora de la empresa cambia las cuotas.'}>
            Igualar a GoCardless {hayFiltro ? 'las' : 'las'} {paraIgualar.length} que no cuadran{hayFiltro ? ' (de las que se ven)' : ''}
          </button>
          {!puedeCambiar && <span className="g5-apoyo">Solo la persona administradora de la empresa cambia las cuotas.</span>}
          {sinBase.length > 0 && <span className="g5-apoyo">{sinBase.length} no tienen una base exacta: no se tocan, se dice por qué en cada fila.</span>}
        </div>
        {confirmar && (
          <div className="g5-frase" data-tono="aviso" role="alertdialog" aria-label="Confirmar el cambio de cuotas">
            <p>Vas a cambiar el importe de {confirmar.length} {confirmar.length === 1 ? 'cuota' : 'cuotas'} de clientes para que Sumied cobre lo mismo que GoCardless ({euros(suma(confirmar))} en total). Queda apuntado quién lo hace y cómo estaba antes.</p>
            <div className="g4-cabecera-acciones">
              <button type="button" className="g4-boton" data-tipo="primario" disabled={trabajando} onClick={lanzar}>{trabajando ? 'Igualando…' : `Sí, igualar ${confirmar.length}`}</button>
              <button type="button" className="g4-boton" disabled={trabajando} onClick={() => setConfirmar(null)}>No, dejarlas como están</button>
            </div>
          </div>
        )}
      </section>

      <div className="g5-tabla-caja">
        <table className="g5-tabla" aria-label={`Cuotas de ${mesEnPalabras(mes)}`}>
          <thead>
            <tr>
              <th scope="col">Fecha</th><th scope="col">Cliente</th><th scope="col">Concepto</th><th scope="col" className="g5-num">Base</th>
              <th scope="col" className="g5-num">Sumied</th><th scope="col" className="g5-num">GoCardless</th><th scope="col">Estado</th><th scope="col">Aprobación</th><th scope="col"><span className="g5-oculto">Igualar</span></th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((x) => (
              <tr key={x.clave} data-estado={x.estado}>
                <td>{dia(x.fecha)}</td>
                <td>{x.clienteId ? <Link to={rutaFicha(x.clienteId)}>{x.cliente}</Link> : x.cliente}<div className="g5-apoyo">{[x.nif, x.codigo].filter(Boolean).join(' · ')}</div></td>
                <td>{x.concepto}</td>
                <td className="g5-num">{x.baseCent === null ? '—' : euros(x.baseCent)}</td>
                <td className="g5-num">{x.sumiedCent === null ? '—' : euros(x.sumiedCent)}</td>
                <td className="g5-num">{x.gcCent === null ? `No cobra en ${mesEnPalabras(mes).split(' ')[0]}` : euros(x.gcCent)}</td>
                <td>
                  <span className="g5-etiqueta" data-tono={TONO[x.estado]}>{ESTADO_EN_PALABRAS[x.estado]}</span>
                  {x.estado === 'no_cuadra' && <div className="g5-apoyo">{x.difCent > 0 ? '+' : ''}{euros(x.difCent)}</div>}
                  {x.igualar.porque && <div className="g5-apoyo">{x.igualar.porque}</div>}
                </td>
                <td>
                  {x.lineaId && (() => {
                    const e = (x.clienteId ? aprobacion.estados[x.clienteId] : undefined) ?? 'sin_aprobar'
                    return <>
                      <span className="g5-etiqueta" data-tono={TONO_APROBACION[e]}>{e === 'aprobada' ? '🔒 ' : ''}{TEXTO_APROBACION[e]}</span>
                      <div><button type="button" className="g4-enlace" onClick={() => verHistorial(x.lineaId!)} aria-expanded={historial?.lineaId === x.lineaId}>Historial de cambios</button></div>
                      {historial?.lineaId === x.lineaId && (
                        <div className="g5-apoyo" data-prueba="cuotas-historial">
                          {historial.cambios === null ? 'Leyendo…' : historial.error ? historial.error : historial.cambios.length === 0 ? 'Sin cambios apuntados.'
                            : <ul>{historial.cambios.map((c, i) => <li key={i}>{new Date(c.cuando).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })} · {c.quien ?? 'Sumied'} · {c.accion}{c.antes && c.despues && c.antes.importe_propio !== c.despues.importe_propio ? ` · importe ${String(c.antes.importe_propio ?? 'tarifa')} → ${String(c.despues.importe_propio ?? 'tarifa')}` : ''}</li>)}</ul>}
                        </div>
                      )}
                    </>
                  })()}
                </td>
                <td>
                  {x.estado === 'no_cuadra' && x.igualar.puede && (
                    <button type="button" className="g4-boton" disabled={!puedeCambiar || trabajando} onClick={() => setConfirmar([x])}>Igualar</button>
                  )}
                  {x.estado === 'sin_ficha' && <Link className="g4-boton" to={rutaNuevoCliente} data-prueba="crear-ficha">Crear ficha</Link>}
                </td>
              </tr>
            ))}
            {!visibles.length && <tr><td colSpan={9}>{filas.length ? 'Ninguna cuota con esos filtros.' : `No hay cuotas vivas en ${mesEnPalabras(mes)}.`}</td></tr>}
          </tbody>
        </table>
      </div>

      <PersonasQueAprueban datos={aprobadores} alPoner={alPonerAprobador} alQuitar={alQuitarAprobador} />
    </div>
  )
}
