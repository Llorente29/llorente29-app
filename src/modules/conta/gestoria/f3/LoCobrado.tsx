// src/modules/conta/gestoria/f3/LoCobrado.tsx
//
// F3 · PR 1 · El marco de 3 pasos de «Facturar el mes» (1 Lo cobrado · 2 Lo que falta decidir · 3 Revisar y emitir) y el paso 1,
// fiel a la maqueta aprobada (maquetas/facturar_mes_3pasos). Solo pinta: las cifras salen de loCobrado.ts y los pasos 2 y 3
// llegan hechos (lo de hoy de «Resolver lo pendiente» y de revisar, emitir y comprobar, hasta sus PR).
import { useState, type ReactNode } from 'react'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { CobroDeNota } from '../../../../../supabase/functions/_shared/factura/cobrosDeNota'
import { nombreVia, porQueNoEmitir, textoLeido, type Apartado, type Celda, type Columna, type FilaPaso1, type LoCobrado } from './loCobrado'
import './f3.css'

export type PasoF3 = 1 | 2 | 3
export interface FraseF3 { estado: 'trabajando' | 'bien' | 'mal'; frase: string }

export interface PropsMarco {
  mes: string
  /** «diciembre» */
  nombreMes: string
  meses: readonly { valor: string; texto: string }[]
  alCambiarMes: (m: string) => void
  paso: PasoF3
  alPaso: (p: PasoF3) => void
  lo: LoCobrado
  /** NC5a · Los cargos de una nota de cargo cobrados en el mes: no están en las columnas, los factura su nota. */
  deNota?: readonly CobroDeNota[]
  /** Cuántas facturas emite el paso 3 (null: aún no se sabe). */
  facturas: number | null
  /** La última lectura de esta noche (o de «Volver a leer»), ISO. */
  leidoAt: string | null
  volverALeer: { frase: FraseF3 | null; alPulsar: () => void }
  /** F3e · «Clientes de ERP10 leídos hace X días» (más de 36 h), o null. Solo avisa: no esconde nada. */
  avisoErp10?: string | null
  alLeerErp10?: () => void
  alDeshacer: (a: Apartado) => Promise<string>
  /** El cuerpo de los pasos 2 y 3 (lo de hoy). */
  otroPaso: ReactNode
  /** F3c-1 · El paso 2 nuevo, «Lo que falta decidir» (FaltaDecidir.tsx). */
  paso2?: ReactNode
  /** F3b-2 · El paso 3 nuevo, «Revisar y emitir» (RevisarYEmitir.tsx), desde diciembre de 2026. Sin él, lo de antes (otroPaso). */
  paso3?: ReactNode
}

const n = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`
const dia = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const TITULOS: Record<Columna, string> = { facturado: 'Facturado', listo: 'Listo para emitir', falta: 'Falta decidir' }
const SUB: Record<string, string> = { GoCardless: 'Recibos domiciliados', Transferencia: 'Banco', Tarjeta: 'Datáfono de la oficina' }
const ICO: Record<string, string> = { GoCardless: 'GC', Transferencia: 'TR', Tarjeta: 'TJ' }

export function MarcoTresPasos(p: PropsMarco) {
  const [panel, setPanel] = useState<{ fila: FilaPaso1; col: Columna } | null>(null)
  const [verApartado, setVerApartado] = useState<Apartado['porque'] | null>(null)
  const [verNotas, setVerNotas] = useState(false)
  const deNota = p.deNota ?? []
  const t = p.lo.total
  const porDecidir = t.falta.cobros.length
  const noEmitir = porQueNoEmitir(p.lo, euros)
  const pasos: { n: PasoF3; titulo: string; sub: string; tono?: 'duda'; mal?: boolean }[] = [
    { n: 1, titulo: 'Lo cobrado', sub: p.lo.cuadra ? euros(t.cobradoCent) : 'No cuadra', mal: !p.lo.cuadra },
    { n: 2, titulo: 'Lo que falta decidir', sub: porDecidir ? `${porDecidir} por decidir` : 'Nada por decidir', tono: porDecidir ? 'duda' : undefined },
    { n: 3, titulo: 'Revisar y emitir', sub: p.facturas == null ? '—' : n(p.facturas, 'factura', 'facturas') },
  ]
  const cifra = (f: FilaPaso1, col: Columna, c: Celda) => {
    const cobros = c.cobros.length
    return (
      <button type="button" className="f3-cifra" data-col={col} data-prueba={`cifra-${col}`} onClick={() => setPanel({ fila: f, col })}
        aria-label={`${TITULOS[col]} de ${nombreVia(f.via)}: ${euros(c.cent)}, ${n(cobros, 'cobro', 'cobros')}. Ver sus cobros`}>
        <b>{euros(c.cent)}</b>
        <small>{n(cobros, 'cobro', 'cobros')}{col === 'facturado' && f.deAntes > 0 && <> · <span className="f3-antes" data-prueba="de-antes">↩ {f.deAntes} de antes</span></>}</small>
      </button>
    )
  }
  const filaTabla = (f: FilaPaso1) => (
    <tr key={f.via} className={f.via === 'Total' ? 'f3-total' : undefined} data-prueba="fila-via" data-via={f.via} data-cuadra={f.diferenciaCent === 0 ? 'si' : 'no'}>
      <td>{f.via === 'Total' ? 'Total del mes' : (
        <div className="f3-via"><div className="f3-via-ico" data-via={f.via} aria-hidden="true">{ICO[f.via]}</div><div><strong>{nombreVia(f.via)}</strong><span>{SUB[f.via]}</span></div></div>)}</td>
      <td><div className="f3-cifra" style={{ cursor: 'default' }} data-prueba="cifra-cobrado"><b>{euros(f.cobradoCent)}</b><small>{n(f.cobros, 'cobro', 'cobros')}</small></div></td>
      <td>{cifra(f, 'facturado', f.facturado)}</td>
      <td>{cifra(f, 'listo', f.listo)}</td>
      <td>{cifra(f, 'falta', f.falta)}</td>
      <td>{f.diferenciaCent === 0
        ? <span className="f3-marca" data-tono="ok" data-prueba="cuadra">✓ Cuadra</span>
        : <span className="f3-marca" data-tono="mal" data-prueba="no-cuadra">No cuadra · {euros(Math.abs(f.diferenciaCent))}</span>}</td>
    </tr>
  )
  const noCliente = p.lo.apartado.filter((a) => a.porque === 'no_es_cliente')
  const suplidos = p.lo.apartado.filter((a) => a.porque === 'suplido')
  const suma = (l: readonly Apartado[]) => l.reduce((s, a) => s + a.cent, 0)
  return (
    <div className="f3" data-prueba="f3">
      <div className="f3-cabeza">
        <h1>Facturar {p.nombreMes}</h1>
        <label className="f3-mes">Mes
          <select value={p.mes} onChange={(e) => p.alCambiarMes(e.target.value)}>{p.meses.map((m) => <option key={m.valor} value={m.valor}>{m.texto}</option>)}</select>
        </label>
        <nav className="f3-pasos" aria-label="Pasos" data-prueba="f3-pasos">
          {pasos.map((x, i) => (
            <span key={x.n} style={{ display: 'contents' }}>
              {i > 0 && <span className="f3-raya" aria-hidden="true" />}
              <button type="button" className="f3-paso" data-prueba={`f3-paso-${x.n}`} aria-current={p.paso === x.n ? 'step' : undefined} data-tono={p.paso !== x.n ? x.tono : undefined}
                data-mal={x.mal ? 'si' : undefined} onClick={() => p.alPaso(x.n)}>
                <span className="f3-paso-n">{x.n}</span>
                <span className="f3-paso-t"><strong>{x.titulo}</strong><span>{x.sub}</span></span>
              </button>
            </span>
          ))}
        </nav>
      </div>

      {p.paso === 2 && p.paso2}
      {p.paso === 3 && p.paso3}
      {p.paso === 3 && !p.paso3 && (
        <div className="f3-otro" data-prueba={`f3-cuerpo-${p.paso}`}>
          {p.paso === 3 && noEmitir && <div className="f3-aviso" data-tono="mal" role="status" data-prueba="no-emitir">✕ {noEmitir}</div>}
          {p.otroPaso}
        </div>
      )}

      {p.paso === 1 && (
        <div className="f3-cuerpo">
          <section className="f3-caja" aria-labelledby="f3-t1" data-prueba="lo-cobrado">
            <div className="f3-caja-cabeza">
              <h2 id="f3-t1">Lo cobrado en {p.nombreMes}</h2>
              <div className="f3-leido" data-prueba="leido">{textoLeido(p.leidoAt)} ·
                <button type="button" className="f3-enlace" data-prueba="volver-a-leer" disabled={p.volverALeer.frase?.estado === 'trabajando'} onClick={p.volverALeer.alPulsar}>Volver a leer</button>
              </div>
            </div>
            {p.avisoErp10 && <div className="f3-pie" style={{ paddingBottom: 0 }}><span className="f3-frase" data-tono="mal" role="status" data-prueba="aviso-erp10">{p.avisoErp10} ·{' '}
              <button type="button" className="f3-enlace" data-prueba="volver-a-leer-erp10" disabled={p.volverALeer.frase?.estado === 'trabajando'} onClick={p.alLeerErp10}>Volver a leer ERP10</button></span></div>}
            {p.volverALeer.frase && <div className="f3-pie" style={{ paddingBottom: 0 }}><span className="f3-frase" data-tono={p.volverALeer.frase.estado} role="status" data-prueba="frase-leer">{p.volverALeer.frase.frase}</span></div>}
            <table className="f3-tabla">
              <thead><tr><th>Cómo ha pagado</th><th>Cobrado</th><th>Facturado</th><th>Listo para emitir</th><th>Falta decidir</th><th><span className="f3-apoyo" style={{ position: 'absolute', left: -9999 }}>Cuadre</span></th></tr></thead>
              <tbody>{[...p.lo.filas, t].map(filaTabla)}</tbody>
            </table>
            <div className="f3-pie">
              <div>En cada fila:<span className="f3-regla">Cobrado = Facturado + Listo para emitir + Falta decidir</span>Pulsa cualquier cifra para ver sus cobros.</div>
              <div data-prueba="apartado">{noCliente.length
                ? <>Apartado: {n(noCliente.length, 'movimiento', 'movimientos')}, {euros(suma(noCliente))}, {noCliente.length === 1 ? 'no es de un cliente' : 'no son de clientes'} · <button type="button" className="f3-enlace" data-prueba="ver-apartado" onClick={() => setVerApartado('no_es_cliente')}>ver</button></>
                : 'Apartado: ninguno. Todo lo cobrado es de clientes.'}</div>
              {deNota.length > 0 && <div data-prueba="de-nota">Los factura la nota: {n(deNota.length, 'cargo', 'cargos')} · {euros(deNota.reduce((x, c) => x + c.cent, 0))} · Sumied hace su factura sola, pasados los días de espera por si el banco lo devuelve · <button type="button" className="f3-enlace" data-prueba="ver-de-nota" onClick={() => setVerNotas(true)}>ver</button></div>}
              {suplidos.length > 0 && <div data-prueba="suplidos">Suplidos recibidos: {suplidos.length} · {euros(suma(suplidos))} · se facturan al terminar el trámite · <button type="button" className="f3-enlace" data-prueba="ver-suplidos" onClick={() => setVerApartado('suplido')}>ver</button></div>}
            </div>
          </section>
          <aside className="f3-lado">
            <div className="f3-caja f3-resumen" data-prueba="resumen">
              <div className="f3-resumen-t">Cobrado en {p.nombreMes}</div>
              <div className="f3-resumen-cifra" data-prueba="resumen-cobrado">{euros(t.cobradoCent)}</div>
              <div className="f3-apoyo">{n(t.cobros, 'cobro', 'cobros')}, leídos de GoCardless, del banco y del datáfono.</div>
              <dl>
                <div><dt>Facturado</dt><dd data-prueba="resumen-facturado">{t.facturado.cobros.length} · {euros(t.facturado.cent)}</dd></div>
                <div><dt>Listo para emitir</dt><dd data-col="listo" data-prueba="resumen-listo">{t.listo.cobros.length} · {euros(t.listo.cent)}</dd></div>
                <div><dt>Falta decidir</dt><dd data-col="falta" data-prueba="resumen-falta">{porDecidir} · {euros(t.falta.cent)}</dd></div>
              </dl>
            </div>
            {noEmitir
              ? <div className="f3-aviso" data-tono="mal" role="status" data-prueba="aviso-no-cuadra">✕ {noEmitir}</div>
              : <div className="f3-aviso" data-tono="ok" role="status" data-prueba="aviso-cuadra">✓ <strong>Las vías cuadran.</strong> Cada euro cobrado está en una de las tres columnas. Lo que paga una factura ya emitida lo reconoce Sumied solo (↩).</div>}
            <div>
              <button type="button" className="f3-principal" data-prueba="decidir" onClick={() => p.alPaso(porDecidir ? 2 : 3)}>{porDecidir ? `Decidir lo que falta (${porDecidir})` : 'Ir a revisar y emitir'}</button>
              <div className="f3-nota">{porDecidir ? 'Lo que ya está listo no espera: también puedes ir a emitir.' : 'No queda nada por decidir.'}</div>
            </div>
          </aside>
        </div>
      )}

      {panel && <PanelCifra fila={panel.fila} col={panel.col} nombreMes={p.nombreMes} alCerrar={() => setPanel(null)} />}
      {verNotas && <PanelNotas lista={deNota} alCerrar={() => setVerNotas(false)} />}
      {verApartado && <PanelApartado que={verApartado} lista={p.lo.apartado.filter((a) => a.porque === verApartado)} alDeshacer={p.alDeshacer} alCerrar={() => setVerApartado(null)} />}
    </div>
  )
}

function Panel(p: { titulo: string; sub: ReactNode; pie: ReactNode; alCerrar: () => void; prueba: string; children: ReactNode }) {
  return (
    <>
      <div className="f3-velo" onClick={p.alCerrar} aria-hidden="true" />
      <div className="f3-panel" role="dialog" aria-modal="true" aria-label={p.titulo} data-prueba={p.prueba} onKeyDown={(e) => { if (e.key === 'Escape') p.alCerrar() }}>
        <div className="f3-panel-cabeza">
          <div><h2>{p.titulo}</h2><p>{p.sub}</p></div>
          <button type="button" className="f3-cerrar" aria-label="Cerrar" data-prueba="cerrar-panel" autoFocus onClick={p.alCerrar}>✕</button>
        </div>
        <div className="f3-panel-lista">{p.children}</div>
        <div className="f3-panel-pie">{p.pie}</div>
      </div>
    </>
  )
}

function PanelCifra({ fila, col, nombreMes, alCerrar }: { fila: FilaPaso1; col: Columna; nombreMes: string; alCerrar: () => void }) {
  const c = fila[col]
  const suma = c.cobros.reduce((s, x) => s + x.cent, 0)
  return (
    <Panel titulo={TITULOS[col]} prueba="panel-cifra" alCerrar={alCerrar}
      sub={<>{nombreVia(fila.via)} · {nombreMes} · {n(c.cobros.length, 'cobro', 'cobros')} · <strong data-prueba="panel-total">{euros(c.cent)}</strong></>}
      pie={suma === c.cent ? <>Se ven todos. Suman <span data-prueba="panel-suma">{euros(suma)}</span>.</> : <span className="f3-frase" data-tono="mal">Los cobros suman {euros(suma)} y la cifra es {euros(c.cent)}.</span>}>
      {c.cobros.length === 0 ? <p style={{ padding: '16px 24px' }} className="f3-apoyo">Ningún cobro.</p> : (
        <table>
          <thead><tr><th>Fecha</th><th>Quién paga</th><th>{col === 'facturado' ? 'Qué pasa con él' : 'Concepto'}</th><th style={{ textAlign: 'right' }}>Importe</th></tr></thead>
          <tbody>{c.cobros.map((x) => (
            <tr key={x.clave} data-prueba="panel-cobro">
              <td>{dia(x.fecha)}</td><td>{x.quien}</td>
              <td>{x.deAntes ? <span className="f3-chip">↩ Paga la {x.deAntes}</span> : col === 'facturado' ? <>{x.concepto}<small>Ya en su factura de Sumied</small></> : x.concepto}</td>
              <td className="f3-num">{euros(x.cent)}</td>
            </tr>))}</tbody>
        </table>
      )}
      {col === 'facturado' && fila.deAntes > 0 && <p className="f3-apoyo" style={{ padding: '12px 24px' }}>↩ Pagan una factura ya emitida: Sumied lo comprueba solo y no se hace otra.</p>}
    </Panel>
  )
}

function PanelNotas({ lista, alCerrar }: { lista: readonly CobroDeNota[]; alCerrar: () => void }) {
  const total = lista.reduce((s, c) => s + c.cent, 0)
  return (
    <Panel titulo="Los factura la nota" prueba="panel-de-nota" alCerrar={alCerrar}
      sub={<>Cargos de una nota de cargo · {n(lista.length, 'cargo', 'cargos')} · <strong>{euros(total)}</strong></>}
      pie="No entran en las facturas del mes: cada nota hace su factura al cobrarse, así no salen dos facturas del mismo cobro.">
      <table>
        <thead><tr><th>Fecha</th><th>Cargo</th><th style={{ textAlign: 'right' }}>Importe</th></tr></thead>
        <tbody>{lista.map((c) => (
          <tr key={c.gcId} data-prueba="de-nota-fila">
            <td>{dia(c.fecha)}</td>
            <td>{c.quien} · Nota {c.nota}<small>{c.facturada ? 'Ya tiene su factura' : 'Se factura sola, pasados los días de espera por si el banco lo devuelve'}</small></td>
            <td className="f3-num">{euros(c.cent)}</td>
          </tr>
        ))}</tbody>
      </table>
    </Panel>
  )
}

function PanelApartado({ que, lista: viva, alDeshacer, alCerrar }: { que: Apartado['porque']; lista: readonly Apartado[]; alDeshacer: (a: Apartado) => Promise<string>; alCerrar: () => void }) {
  // La lista de cuando se abrió: al deshacer, la fila se queda con su frase (y la tabla de detrás ya lo cuenta de nuevo).
  const [lista] = useState(viva)
  const [frases, setFrases] = useState<Record<string, FraseF3>>({})
  const total = lista.reduce((s, a) => s + a.cent, 0)
  const deshacer = async (a: Apartado) => {
    setFrases((f) => ({ ...f, [a.clave]: { estado: 'trabajando', frase: 'Deshaciendo…' } }))
    try { const r = await alDeshacer(a); setFrases((f) => ({ ...f, [a.clave]: { estado: 'bien', frase: r } })) }
    catch (e) { setFrases((f) => ({ ...f, [a.clave]: { estado: 'mal', frase: e instanceof Error ? e.message : String(e) } })) }
  }
  return (
    <Panel titulo={que === 'suplido' ? 'Suplidos recibidos' : 'Apartado: no son de clientes'} prueba={que === 'suplido' ? 'panel-suplidos' : 'panel-apartado'} alCerrar={alCerrar}
      sub={<>{que === 'suplido' ? 'Van a la 555 y se facturan al terminar el trámite, con los honorarios' : 'No cuentan como cobrado ni se facturan'} · {n(lista.length, 'movimiento', 'movimientos')} · <strong>{euros(total)}</strong></>}
      pie="Al deshacer, vuelve a «Falta decidir».">
      <table>
        <thead><tr><th>Fecha</th><th>Movimiento</th><th style={{ textAlign: 'right' }}>Importe</th><th /></tr></thead>
        <tbody>{lista.map((a) => {
          const f = frases[a.clave]
          return (
            <tr key={`${a.clave}|${a.porque}`} data-prueba="apartado-fila">
              <td>{dia(a.fecha)}</td>
              <td>{a.texto}<small>{a.porque === 'suplido' ? 'Suplido recibido: se factura al terminar el trámite' : 'No es de un cliente'}</small>
                {f && <small className="f3-frase" data-tono={f.estado} role="status" data-prueba="frase-deshacer">{f.frase}</small>}</td>
              <td className="f3-num">{euros(a.cent)}</td>
              <td><button type="button" className="f3-enlace" data-prueba="deshacer" disabled={f?.estado === 'trabajando' || f?.estado === 'bien'} onClick={() => void deshacer(a)}>Deshacer</button></td>
            </tr>
          )
        })}</tbody>
      </table>
    </Panel>
  )
}
