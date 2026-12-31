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
import { PedirAprobacion } from './PedirAprobacion'
import type { Aprobadores, CambioCuota, FueraDelMes, VistaAprobacion } from './datos'
import type { ComoVa } from './trasPausa'
import { informePrevisto } from './resumenPrevisto'
import {
  ESTADOS, ESTADO_EN_PALABRAS, SIN_FILTRO, filtrarCuotas, igualables, resumirCuotas,
  type EstadoCuota, type Filtro, type FilaCuota, type MesAnteriorGc,
} from './cuotasDelMes'

const TONO: Record<EstadoCuota, string> = { cuadra: 'bien', no_cuadra: 'mal', solo_sumied: 'aviso', solo_gc: 'aviso', sin_atar: 'neutro', sin_ficha: 'aviso', suelto: 'neutro', por_sumied: 'bien', extra: 'neutro', no_se_cobra: 'neutro' }
const dia = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—')
const fechasDe = (a: string | null, b: string | null) => (!a ? 'sin fecha' : a === b ? `el ${dia(a)}` : `del ${dia(a)} al ${dia(b)}`)

const TONO_APROBACION = { aprobada: 'bien', cambiada: 'mal', sin_aprobar: 'neutro' } as const
const TEXTO_APROBACION = { aprobada: 'Aprobada', cambiada: 'Cambiada tras aprobar', sin_aprobar: 'Sin aprobar' } as const

export function CuotasDelMes({ filas, va = null, mes, empresa, puedeCambiar, rutaFicha, rutaVolver, rutaRevisar, rutaNuevoCliente, empresas, empresaId, alCambiarEmpresa, alDescargar, alIgualar, aprobacion, alAprobar, alPedir, alContestar, aprobadores, alPonerAprobador, alQuitarAprobador, alVerHistorial, alCambiarMes, mesAnterior, fuera, alDejarFuera, alVolverAIncluir }: {
  filas: readonly FilaCuota[]
  /** PREV5 · Si cobra Sumied (suscripciones pausadas y algo aprobado): el total, lo ya cargado, lo que falta y lo que sobra. */
  va?: ComoVa | null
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
  /** PREV4 · El informe del mes entero (sin filtros): Excel (resumen, por cliente, por cuota) o PDF de resumen. */
  alDescargar: (formato: 'excel' | 'pdf') => string
  alIgualar: (cuotas: readonly FilaCuota[]) => Promise<string>
  /** CUO2 · lo aprobado, quién aprueba y el historial de cada cuota. */
  aprobacion: VistaAprobacion
  alAprobar: (n: number, totalCent: number) => Promise<string>
  /** PAP1 · Pedir la aprobación a quien pueda darla, y devolverla o retirarla. */
  alPedir?: (n: number, totalCent: number, nota: string) => Promise<string>
  alContestar?: (id: string, que: 'devolver' | 'retirar', motivo: string) => Promise<string>
  aprobadores: Aprobadores
  alPonerAprobador: (usuario: string) => Promise<string>
  alQuitarAprobador: (usuario: string) => Promise<string>
  alVerHistorial: (lineaId: string) => Promise<CambioCuota[]>
  /** CUO2 · Se aprueba el mes que toque, no solo el del próximo cobro de GoCardless. */
  alCambiarMes: (mes: string) => void
  /** PREV2 · Los clientes dejados fuera de este mes (con su motivo), dejar fuera a uno o a varios con un mismo motivo y volver a incluir. */
  fuera: readonly FueraDelMes[]
  alDejarFuera: (clientes: readonly { partyId: string; nombre: string }[], motivo: string) => Promise<string>
  alVolverAIncluir: (partyId: string) => Promise<string>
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
  // PREV2 · Marcadas (por cliente) y la ventana de «dejar fuera» con su motivo.
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set())
  const [dialogoFuera, setDialogoFuera] = useState<readonly { partyId: string; nombre: string }[] | null>(null)
  const [motivo, setMotivo] = useState('')
  const fueraDe = new Map(fuera.map((x) => [x.partyId, x]))
  const marcar = (id: string) => setMarcadas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const nombreDe = (id: string) => filas.find((x) => x.clienteId === id)?.cliente ?? 'Cliente'
  const lanzarFuera = async () => {
    if (!dialogoFuera) return
    setTrabajando(true)
    try { setAviso({ tono: 'bien', texto: await alDejarFuera(dialogoFuera, motivo) }); setMarcadas(new Set()); setMotivo(''); setDialogoFuera(null) } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
    setTrabajando(false)
  }
  const volver = async (id: string) => {
    setTrabajando(true)
    try { setAviso({ tono: 'bien', texto: await alVolverAIncluir(id) }) } catch (e) { setAviso({ tono: 'mal', texto: `No se ha vuelto a incluir: ${e instanceof Error ? e.message : String(e)}` }) }
    setTrabajando(false)
  }
  const visibles = filtrarCuotas(filas, f)
  const todo = resumirCuotas(filas)
  const mesTexto = mesEnPalabras(mes)
  const mesCorto = mesTexto.split(' ')[0]
  const casillas = informePrevisto(filas, fuera, null, mesTexto, va).casillas
  const casilla = (k: string) => casillas.find((c) => c.clave === k)!
  const aCobrar = casilla('a_cobrar')
  const desglose = [casilla('cuotas'), casilla('sueltos'), ...(casilla('fuera').cent ? [casilla('fuera')] : [])]
  // PREV6 · Con todo ordenado y aprobado no queda nada que decidir: el bloque de aprobar se pliega.
  const ordenado = !!va && va.ordenadoCent > 0 && !va.faltan.length && !va.sobran.length && !!aprobacion.aprobacion && !aprobacion.frenan
  const deClientes = (n: number) => `${n} ${n === 1 ? 'cliente' : 'clientes'}`
  const deCargos = (n: number) => `${n} ${n === 1 ? 'cargo' : 'cargos'}`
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

  const detalle = (
    <>
      <section className="g4-bloque" aria-label="Filtros">
        <div className="g4-cabecera-acciones" role="search">
          <input className="g4-campo" type="search" placeholder="Buscar por nombre, NIF o código" aria-label="Buscar por nombre, NIF o código" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <input className="g4-campo" type="search" placeholder="Concepto" aria-label="Concepto" value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} />
          <select className="g4-campo" aria-label="Estado" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value as EstadoCuota | '' })}>
            <option value="">Todos los estados</option>
            {ESTADOS.filter((e) => !va || todo.porEstado[e] > 0).map((e) => <option key={e} value={e}>{ESTADO_EN_PALABRAS[e]} ({todo.porEstado[e]})</option>)}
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
          {hayFiltro ? `Se ven ${visibles.length} de ${filas.length} cuotas: ${va ? `se cobran ${euros(mostradas.gcCent)}` : `GoCardless ${euros(mostradas.gcCent)}, Sumied ${euros(mostradas.sumiedCent)}`}.` : `${filas.length} ${va ? 'conceptos' : 'cuotas'}.`}
        </p>
      </section>

      {!va && <section className="g4-bloque" aria-label="Igualar a GoCardless">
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
      </section>}

      <section className="g4-bloque" aria-label="Dejar fuera este mes" data-prueba="cuotas-dejar-fuera">
        <div className="g4-cabecera-acciones">
          <button type="button" className="g4-boton" disabled={!puedeCambiar || !marcadas.size || trabajando} onClick={() => setDialogoFuera([...marcadas].filter((id) => !fueraDe.has(id)).map((id) => ({ partyId: id, nombre: nombreDe(id) })))}
            title={puedeCambiar ? undefined : 'Solo la persona administradora o encargada deja a un cliente fuera de un mes.'}>
            Dejar fuera este mes a los {[...marcadas].filter((id) => !fueraDe.has(id)).length} marcados
          </button>
          <span className="g5-apoyo">Marca clientes en la tabla, o usa «Dejar fuera» en una fila. Siempre con su motivo; se puede volver a incluir.</span>
        </div>
        {dialogoFuera && (
          <div className="g5-frase" data-tono="aviso" role="alertdialog" aria-label="Dejar fuera este mes">
            <p>Vas a dejar fuera de {mesEnPalabras(mes)} a {dialogoFuera.length === 1 ? dialogoFuera[0].nombre : `${dialogoFuera.length} clientes`}: no entran en el cobro de Sumied ni en la emisión sola de facturas. GoCardless sigue cobrando su suscripción salvo que la pauses. Queda apuntado quién lo hace, cuándo y por qué.</p>
            <input className="g4-campo" type="text" maxLength={200} placeholder="Motivo (de 3 a 200 letras)" aria-label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            <div className="g4-cabecera-acciones">
              <button type="button" className="g4-boton" data-tipo="primario" disabled={trabajando || motivo.trim().length < 3} onClick={lanzarFuera}>{trabajando ? 'Dejando fuera…' : `Sí, dejar fuera ${dialogoFuera.length === 1 ? 'a ' + dialogoFuera[0].nombre : dialogoFuera.length}`}</button>
              <button type="button" className="g4-boton" disabled={trabajando} onClick={() => { setDialogoFuera(null); setMotivo('') }}>No, dejarlos como están</button>
            </div>
          </div>
        )}
      </section>

      <div className="g5-tabla-caja">
        <table className="g5-tabla" aria-label={`Cuotas de ${mesEnPalabras(mes)}`}>
          <thead>
            <tr>
              <th scope="col"><span className="g5-oculto">Marcar</span></th><th scope="col">Fecha</th><th scope="col">Cliente</th><th scope="col">Concepto</th><th scope="col" className="g5-num">Base</th>
              <th scope="col" className="g5-num">Sumied</th><th scope="col" className="g5-num">{va ? 'Se cobra' : 'GoCardless'}</th><th scope="col">Estado</th><th scope="col">Aprobación</th><th scope="col"><span className="g5-oculto">Igualar</span></th><th scope="col"><span className="g5-oculto">Dejar fuera</span></th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((x) => (
              <tr key={x.clave} data-estado={x.estado} data-fuera={x.clienteId && fueraDe.has(x.clienteId) ? 'si' : undefined}>
                <td>{x.clienteId && !fueraDe.has(x.clienteId) && <input type="checkbox" aria-label={`Marcar a ${x.cliente}`} disabled={!puedeCambiar} checked={marcadas.has(x.clienteId)} onChange={() => marcar(x.clienteId!)} />}</td>
                <td>{dia(x.fecha)}</td>
                <td>{x.clienteId ? <Link to={rutaFicha(x.clienteId)}>{x.cliente}</Link> : x.cliente}<div className="g5-apoyo">{[x.nif, x.codigo].filter(Boolean).join(' · ')}</div></td>
                <td>{x.concepto}</td>
                <td className="g5-num">{x.baseCent === null ? '—' : euros(x.baseCent)}</td>
                <td className="g5-num">{x.sumiedCent === null ? '—' : euros(x.sumiedCent)}</td>
                <td className="g5-num">{x.gcCent === null ? va ? '—' : `No cobra en ${mesEnPalabras(mes).split(' ')[0]}` : euros(x.gcCent)}</td>
                <td>
                  <span className="g5-etiqueta" data-tono={TONO[x.estado]}>{ESTADO_EN_PALABRAS[x.estado]}</span>
                  {x.estado === 'no_cuadra' && <div className="g5-apoyo">{x.difCent > 0 ? '+' : ''}{euros(x.difCent)}</div>}
                  {x.estado === 'no_se_cobra' && x.motivo && <div className="g5-apoyo">{x.motivo}</div>}
                  {x.igualar.porque && <div className="g5-apoyo">{x.igualar.porque}</div>}
                  {x.clienteId && fueraDe.has(x.clienteId) && (() => {
                    const o = fueraDe.get(x.clienteId)!
                    return <div data-prueba="cuota-fuera"><span className="g5-etiqueta" data-tono="aviso">Fuera este mes</span><div className="g5-apoyo">{o.motivo} · {o.por ?? 'Sumied'} · {new Date(o.cuando).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })}</div></div>
                  })()}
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
                <td>
                  {x.clienteId && (fueraDe.has(x.clienteId)
                    ? <button type="button" className="g4-boton" disabled={!puedeCambiar || trabajando} onClick={() => volver(x.clienteId!)}>Volver a incluir</button>
                    : <button type="button" className="g4-boton" disabled={!puedeCambiar || trabajando} onClick={() => setDialogoFuera([{ partyId: x.clienteId!, nombre: x.cliente }])}>Dejar fuera</button>)}
                </td>
              </tr>
            ))}
            {!visibles.length && <tr><td colSpan={11}>{filas.length ? 'Ninguna cuota con esos filtros.' : `No hay cuotas vivas en ${mesEnPalabras(mes)}.`}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )

  return (
    <div className="g4 g5" data-pantalla="cuotas-del-mes">
      <Link className="g4-enlace" to={rutaVolver}>← Clientes y cuotas</Link>
      <header className="g4-cabecera">
        <div className="g4-cabecera-textos">
          <div className="g4-antetitulo">{empresa} · {va ? 'el cobro lo ordena Sumied' : 'la cifra a cobrar es la de GoCardless, al céntimo'}</div>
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
          <button type="button" className="g4-boton" disabled={!filas.length} onClick={() => setAviso({ tono: 'bien', texto: alDescargar('excel') })}>Descargar el informe (Excel)</button>
          <button type="button" className="g4-boton" disabled={!filas.length} onClick={() => setAviso({ tono: 'bien', texto: alDescargar('pdf') })}>Resumen en PDF</button>
        </div>
      </header>

      {/* PREV4 · UNA cifra (lo que se cobra) y un solo desglose que la suma a la vista; el resto, en frases que no compiten con ella
          (Julio, 21/12: «no hay una cifra que hable el mismo lenguaje»). Las mismas casillas que el Excel y el PDF (informePrevisto). */}
      <section className="g4-bloque" aria-label="Lo que se cobrará" data-prueba="cuotas-cifras">
        {va ? <OrdenDeCobro rutaFicha={rutaFicha} va={va} mesTexto={mesTexto} deClientes={deClientes} /> : <>
        <p className="g4-cifra-t" style={{ margin: 0 }}>A cobrar en {mesTexto}</p>
        <p style={{ margin: '4px 0', fontSize: 28, fontWeight: 700 }} data-prueba="cuotas-total">{euros(aCobrar.cent)}</p>
        <p className="g5-apoyo" style={{ margin: 0 }} data-prueba="cuotas-total-texto">{deClientes(aCobrar.clientes ?? 0)} · {deCargos(aCobrar.n ?? 0)} · {fechasDe(todo.primera, todo.ultima)}</p>
        <table className="g5-tabla" aria-label="De dónde sale" style={{ marginTop: 12, maxWidth: 720 }}>
          <thead><tr><th>De dónde sale</th><th className="g5-num">Clientes</th><th className="g5-num">Cargos</th><th className="g5-num">Importe</th></tr></thead>
          <tbody>
            {desglose.map((c) => (
              <tr key={c.clave} data-prueba={`cuotas-desglose-${c.clave}`}>
                <td>{c.clave === 'fuera' ? '− ' : ''}{c.titulo}</td><td className="g5-num">{c.clientes ?? ''}</td><td className="g5-num">{c.n ?? ''}</td><td className="g5-num">{euros(c.cent)}</td>
              </tr>
            ))}
            <tr style={{ fontWeight: 700 }}><td>Total a cobrar</td><td className="g5-num">{aCobrar.clientes}</td><td className="g5-num">{aCobrar.n}</td><td className="g5-num">{euros(aCobrar.cent)}</td></tr>
          </tbody>
        </table>
        </>}
        <ul className="g5-apoyo" style={{ margin: '12px 0 0', paddingLeft: 18 }} data-prueba="cuotas-control">
          {(!va || todo.distintas > 0) && <li data-tono={todo.distintas ? 'mal' : 'bien'} data-prueba="cuotas-cuadran-texto">{todo.distintas ? `${todo.distintas} de ${todo.cuotas - todo.sueltos} cuotas no cuadran con GoCardless (${euros(todo.distintasCent)}): se arreglan antes de aprobar.` : `Sumied y GoCardless coinciden al céntimo en las ${todo.cuotas - todo.sueltos} cuotas.`}</li>}
          {todo.sinFicha > 0 && <li data-tono="aviso" data-prueba="cuotas-sin-ficha">{todo.sinFicha} {todo.sinFicha === 1 ? 'cargo es' : 'cargos son'} de clientes sin ficha en Sumied ({euros(todo.sinFichaCent)}, dentro del total): no se pueden facturar hasta crearla.</li>}
          {!va && aprobacion.paraError && <li data-tono="mal">No se ha podido calcular lo que se aprueba: si Sumied ya ha pausado las suscripciones de esta empresa, este total no vale. {aprobacion.paraError}</li>}
          {todo.porEstado.solo_sumied > 0 && <li>{todo.porEstado.solo_sumied} {todo.porEstado.solo_sumied === 1 ? 'cuota de Sumied no tiene' : 'cuotas de Sumied no tienen'} cargo en {mesCorto} (anuales de otro mes, pausadas o canceladas): no suman.</li>}
          {mesAnterior && <li data-prueba="cuotas-mes-anterior">Para comparar: en {mesEnPalabras(mesAnterior.mes)} {va ? 'se intentó' : 'GoCardless intentó'} cobrar {euros(mesAnterior.cent)} en {deCargos(mesAnterior.cargos)}.</li>}
          {!(va && ordenado) && <li>{aprobacion.aprobacion ? (aprobacion.frenan ? `Aprobado, pero ${aprobacion.frenan} ${aprobacion.frenan === 1 ? 'cliente ya no coincide' : 'clientes ya no coinciden'} con lo aprobado.` : 'Aprobado.') : 'Sin aprobar: se aprueba abajo.'}</li>}
        </ul>
      </section>

      {aviso && <p className="g5-frase" data-tono={aviso.tono} role="status">{aviso.texto}</p>}

      <BloqueAprobar ordenado={ordenado} vista={aprobacion} mesTexto={mesEnPalabras(mes)} alAprobar={alAprobar}>
        {alPedir && alContestar && <PedirAprobacion key={`${empresaId}:${mes}`} vista={aprobacion} mesTexto={mesEnPalabras(mes)} alPedir={alPedir} alContestar={alContestar} />}
      </BloqueAprobar>

      {ordenado ? <details data-prueba="cuotas-detalle"><summary style={{ cursor: 'pointer', margin: '12px 0' }}>Ver cuota a cuota: historial de cambios y dejar fuera a un cliente</summary>{detalle}</details> : detalle}

      <PersonasQueAprueban datos={aprobadores} exige={aprobacion.exige} alPoner={alPonerAprobador} alQuitar={alQuitarAprobador} />
    </div>
  )
}

/** PREV6 · Cobra Sumied: primero, LO QUE HA ORDENADO COBRAR (cuánto, a cuántos y qué día), si queda alguna orden por dar, y a quién y cuánto. El
 *  desglose suma esa misma cifra. GoCardless solo ejecuta: no es la vara de nada. */
function OrdenDeCobro({ va, mesTexto, deClientes, rutaFicha }: { va: ComoVa; rutaFicha: (clienteId: string) => string; mesTexto: string; deClientes: (n: number) => string }) {
  const suma = (xs: ComoVa['faltan']) => xs.reduce((t, x) => t + x.cent, 0)
  const falta = suma(va.faltan), sobra = suma(va.sobran), hay = va.ordenadoCent > 0
  const partes = [['Cuotas', va.cuotas], ['Cargos sueltos', va.sueltos], ['Trabajos extra', va.extras]] as const
  const lista = (que: string, xs: ComoVa['faltan']) => <ul className="g5-apoyo" aria-label={que}>{xs.map((x, i) => <li key={`${x.partyId}:${i}`}>{x.cliente}: {euros(x.cent)}. {x.porque ? `${x.porque[0]!.toUpperCase()}${x.porque.slice(1)}.` : ''}</li>)}</ul>
  return (
    <>
      <p className="g4-cifra-t" style={{ margin: 0 }}>{hay ? `Sumied ha ordenado cobrar${va.primera ? ` ${fechasDe(va.primera, va.ultima)}` : ` en ${mesTexto}`}` : `Por ordenar en ${mesTexto}`}</p>
      <p style={{ margin: '4px 0', fontSize: 28, fontWeight: 700 }} data-prueba="cuotas-total">{euros(hay ? va.ordenadoCent : va.totalCent)}</p>
      <p className="g5-apoyo" style={{ margin: 0 }} data-prueba="cuotas-total-texto">a {deClientes(hay ? va.ordenados.length : va.clientes)}</p>
      <div className="g5-frase" data-tono={va.sobran.length ? 'mal' : va.faltan.length ? 'aviso' : 'bien'} data-prueba="cuotas-como-va" style={{ marginTop: 12, maxWidth: 720 }}>
        {va.faltan.length === 0 ? <p style={{ margin: 0 }}><b>No queda ninguna orden por dar.</b></p>
          : !hay ? <p style={{ margin: 0 }}><b>Todavía no se ha dado ninguna orden de cobro.</b> Se dan en «Revisar el cobro».</p>
            : <><p style={{ margin: 0 }}><b>Quedan órdenes por dar: {euros(falta)} de {deClientes(va.faltan.length)}.</b> Si no se dan, no se les cobra.</p>{va.faltan.length <= 12 ? lista('Órdenes por dar', va.faltan) : <details><summary>Ver quién falta</summary>{lista('Órdenes por dar', va.faltan)}</details>}</>}
        {va.sobran.length > 0 && <><p style={{ margin: '8px 0 0' }}><b>Órdenes ya dadas que no están en el cobro de ahora: se cobrarán si nadie las cancela.</b></p>{lista('Órdenes que no están en el cobro', va.sobran)}</>}
      </div>
      <table className="g5-tabla" aria-label="De dónde sale" style={{ marginTop: 12, maxWidth: 720 }}>
        <thead><tr><th>De dónde sale</th><th className="g5-num">Cuántos</th><th className="g5-num">Importe</th></tr></thead>
        <tbody>
          {partes.filter(([, x]) => x.n > 0).map(([t, x]) => <tr key={t}><td>{t}</td><td className="g5-num">{x.n}</td><td className="g5-num">{euros(x.cent)}</td></tr>)}
          {hay && falta > 0 && <tr><td>− Órdenes por dar</td><td className="g5-num">{va.faltan.length}</td><td className="g5-num">{euros(-falta)}</td></tr>}
          {hay && sobra > 0 && <tr><td>+ Órdenes que no están en el cobro de ahora</td><td className="g5-num">{va.sobran.length}</td><td className="g5-num">{euros(sobra)}</td></tr>}
          <tr style={{ fontWeight: 700 }}><td>{hay ? 'Ordenado cobrar' : 'Por ordenar'}</td><td className="g5-num"></td><td className="g5-num">{euros(hay ? va.ordenadoCent : va.totalCent)}</td></tr>
        </tbody>
      </table>
      {va.noCobrados.length > 0 && (
        <section data-prueba="cuotas-no-cobrados" aria-label="No se les cobra" style={{ marginTop: 20 }}>
          <h2 className="g4-subtitulo">No se les cobra este mes</h2>
          <p className="g5-apoyo">No suman en ninguna cifra de arriba.</p>
          <ul>{va.noCobrados.map((x) => <li key={x.partyId}>{x.cliente}{x.cent ? ` (${euros(x.cent)})` : ''}: {x.porque}.</li>)}</ul>
        </section>
      )}
      {hay && (
        <section data-prueba="cuotas-a-quien" aria-label="A quién y cuánto" style={{ marginTop: 20 }}>
          <h2 className="g4-subtitulo">A quién se le cobra: {deClientes(va.ordenados.length)}, {euros(va.ordenadoCent)}</h2>
          <div className="g5-tabla-caja">
            <table className="g5-tabla" aria-label="A quién se le cobra">
              <thead><tr><th>Cliente</th><th>Concepto</th><th className="g5-num">Se le cobra</th></tr></thead>
              <tbody>{va.ordenados.map((x) => <tr key={x.partyId}><td>{x.partyId === 'sin-ficha' ? x.cliente : <Link to={rutaFicha(x.partyId)}>{x.cliente}</Link>}</td><td>{x.conceptos.join(' + ')}</td><td className="g5-num">{euros(x.cent)}</td></tr>)}</tbody>
              <tfoot><tr style={{ fontWeight: 700 }}><td>{deClientes(va.ordenados.length)}</td><td></td><td className="g5-num" data-prueba="cuotas-suma">{euros(va.ordenados.reduce((t, x) => t + x.cent, 0))}</td></tr></tfoot>
            </table>
          </div>
        </section>
      )}
    </>
  )
}
