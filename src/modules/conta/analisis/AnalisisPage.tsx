// src/modules/conta/analisis/AnalisisPage.tsx
//
// E6p · Contabilidad › Listados › Analítica › «Análisis» (maqueta E6 aprobada por Julio el 07/12: estado 7, Resumen, y
// estado a, Cuenta de resultados). Lee una sola vez conta_informe_cliente (E6d, solo lee) por empresa, mes y modelo.
//
//   · Arriba, las pestañas de la maqueta. Funcionan Resumen y Cuenta de resultados; las demás se ven apagadas con
//     «Aún no está en Sumied».
//   · Resumen: las cifras de arriba, «¿Cuánto se lleva cada cosa de lo que vende?» con su punto de color frente a la
//     referencia (por defecto: el despacho aún no tiene dónde fijarla), «Lo que hay que mirar este mes» con los avisos de
//     la base, el resultado de los 12 meses y «¿Qué deja cada 100 € vendidos?» solo si hay datos por canal.
//   · Cuenta de resultados: mes, % ventas, acumulado, % ventas, año anterior y variación; modelo abreviado oficial o por
//     grupos de cuentas. «Hasta subcuenta», apagado: la base da grupos y subgrupos, no subcuentas.
//   · Un clic en una cifra de «Por grupos» abre el Mayor de esas cuentas (el del año). En el modelo oficial aún no: la
//     base coloca cada cuenta en su línea y la pantalla no sabe cuáles son.
//   · E6i · PDF y Excel, en las dos pestañas: bajan el «Informe para el cliente» del mes elegido (informe.ts, informePdf.ts,
//     informeExcel.ts), con la imagen del despacho (o de la empresa, sin despacho: imagen.ts). Se hacen en el navegador y
//     se cargan solo al pulsar. «Enviar al cliente», apagado con su aviso. Las cinco salidas de ERP10 de toda ventana de
//     Listados (arriba a la izquierda, las pone el marco) siguen sacando lo que se ve.

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Check, FileSpreadsheet, FileText, Info, Printer, XCircle } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useAnalitica, useConPropias } from '@/modules/conta/marco/nuevo/contexto'
import { useEstadoDeVentana } from '@/modules/conta/nucleo/ventanas/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { leerImagenInforme, leerInformeCliente, leerInformePlataformas } from '@/modules/conta/services/informeClienteService'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { leerTesoreria } from '@/modules/conta/services/tesoreriaService'
import { contenidoInforme, ficheroInforme } from './informe'
import type { InformeCliente } from '@/modules/conta/lib/informeCliente'
import {
  AUN_NO, PESTANAS, REFERENCIAS_POR_DEFECTO, TEXTO_PUNTO, VISTAS_PYG, barrasSerie, cifra, cifrasDeArriba, columnasDelEje, comoVaElMes, filasPyg, filasReparto,
  frasesDeAvisos, mesPorDefecto, mesSolo, mesesParaElegir, nombreMes, porCanal, punto, sobreVentas, textoReferencia, variacion, ventasDe,
  type Eje, type FraseAviso, type IdPestana, type VistaPyg,
} from '@/modules/conta/lib/analisis'
import { BalanceYRatios, PestanaTesoreria } from './PestanasBalanceTesoreria'
import CompararAniosConDatos from './CompararAnios'
import ImpuestosConDatos from './ImpuestosAnalisis'
import { PestanaAnalitica } from './PestanaAnalitica'
import './analisis.css'

const AVISO_ENVIAR = `${AUN_NO}: mientras, el informe se baja en PDF y se manda a mano.`

/** Lo que hacen los botones PDF y Excel: bajan el informe y devuelven el nombre del fichero. */
export interface Salidas { pdf: () => Promise<string>; excel: () => Promise<string> }

function bajar(bytes: Uint8Array, fichero: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipo }))
  const a = document.createElement('a')
  a.href = url; a.download = fichero
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const DONDE = 'Listados › Analítica › Análisis'

/** Lo leído, por empresa, mes y modelo (cambiar de pestaña no vuelve a leer). */
function useInforme(empresa: string | null, mes: string) {
  const clave = `${empresa}|${mes}`
  const [r, setR] = useState<{ clave: string; datos: InformeCliente | null; error: string | null }>({ clave: '', datos: null, error: null })
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    if (!empresa) return
    let vivo = true
    leerInformeCliente(empresa, mes, 'abreviado').then(
      (datos) => { if (vivo) setR({ clave, datos, error: null }) },
      (e: unknown) => { if (vivo) setR({ clave, datos: null, error: e instanceof Error ? e.message : String(e) }) },
    )
    return () => { vivo = false }
  }, [empresa, mes, clave, vuelta])
  const vale = r.clave === clave
  return { datos: vale ? r.datos : null, error: vale ? r.error : null, leyendo: !!empresa && !vale, recargar: () => setVuelta((v) => v + 1) }
}

export default function AnalisisPage() {
  const { activa } = useEmpresas()
  const ejes = useAnalitica()
  const hoy = hoyEnMadrid()
  const meses = useMemo(() => mesesParaElegir(hoy), [hoy])
  const [mes, setMes] = useState(() => mesPorDefecto(hoy))
  const [pestana, setPestana] = useState<IdPestana>('resumen')
  const [eje, setEje] = useState<Eje>('local')
  const [vista, setVista] = useState<VistaPyg>('oficial')
  const inf = useInforme(activa?.id ?? null, mes)
  const { accountId } = useCuentaConta()

  // Su barra es la suya (la de la maqueta): sin el «Ver: …» que el marco pone a las pantallas de hoy.
  useConPropias()
  useEstadoDeVentana(activa ? { texto: activa.razonSocial || activa.nombre, tono: 'normal' } : null)

  const nombreEje = (e: Eje) => (e === 'local' ? ejes.local?.nombre ?? 'Local' : e === 'marca' ? ejes.marca?.nombre ?? 'Marca' : ejes.plataforma?.nombre ?? 'Plataforma')
  // E6i · El informe para el cliente: la imagen (despacho o empresa) se lee al pulsar; el PDF y el Excel se cargan entonces.
  const datos = inf.datos
  const empresaId = activa?.id ?? null
  const local = ejes.local?.nombre ?? 'Local', marca = ejes.marca?.nombre ?? 'Marca'
  const salidas = useMemo<Salidas | undefined>(() => {
    if (!datos || !accountId || !empresaId) return undefined
    const preparar = async () => {
      // E6pdf · Lo que cuestan las plataformas y lo que vende cada marca (null si la base aún no lo da: sale sin esa tabla).
      // y la previsión de caja de hoy (conta_tesoreria_prevision, pestaña «Tesorería»): sin ella, el informe sale sin ese bloque.
      const [imagen, plataformas, tesoreria] = await Promise.all([leerImagenInforme(accountId, empresaId), leerInformePlataformas(empresaId, datos.mes),
        leerTesoreria(empresaId, hoy).catch(() => null)])
      return { imagen, contenido: contenidoInforme(datos, imagen, { local, marca }, plataformas, tesoreria) }
    }
    return {
      pdf: async () => {
        const [{ imagen, contenido }, { jsPDF }, { informePdf }] = await Promise.all([preparar(), import('jspdf'), import('./informePdf')])
        const fichero = ficheroInforme(datos.mes, contenido.empresa, 'pdf')
        bajar(informePdf(jsPDF as never, contenido, imagen), fichero, 'application/pdf')
        return fichero
      },
      excel: async () => {
        const [{ imagen, contenido }, { informeExcel }] = await Promise.all([preparar(), import('./informeExcel')])
        const fichero = ficheroInforme(datos.mes, contenido.empresa, 'xlsx')
        bajar(await informeExcel(datos, contenido, imagen), fichero, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        return fichero
      },
    }
  }, [datos, accountId, empresaId, local, marca, hoy])
  // E6an · En «Analítica», solo los ejes encendidos en Parámetros (la plataforma viene apagada).
  const encendidos = (['local', 'marca', 'canal'] as const).filter((e) => (e === 'local' ? ejes.local : e === 'marca' ? ejes.marca : ejes.plataforma))
  return (
    <PantallaAnalisis conEmpresa={!!activa} empresa={activa?.id} hoy={hoy} leido={inf} mes={mes} meses={meses} ponerMes={setMes} pestana={pestana} ponerPestana={setPestana}
      eje={eje} ponerEje={setEje} vista={vista} ponerVista={setVista} nombreEje={nombreEje} salidas={salidas} encendidos={encendidos} />
  )
}

/** Lo que se ve, sin leer nada (se prueba pintado: tests/unit/modules/conta/e6p/analisis.test.tsx). */
export function PantallaAnalisis({ conEmpresa, empresa, hoy, leido, mes, meses, ponerMes, pestana, ponerPestana, eje, ponerEje, vista, ponerVista, nombreEje, salidas, encendidos = ['local', 'marca', 'canal'] }: {
  conEmpresa: boolean; empresa?: string; hoy?: string; leido: { datos: InformeCliente | null; error: string | null; recargar: () => void }
  mes: string; meses: readonly string[]; ponerMes: (m: string) => void; pestana: IdPestana; ponerPestana: (p: IdPestana) => void
  eje: Eje; ponerEje: (e: Eje) => void; vista: VistaPyg; ponerVista: (v: VistaPyg) => void; nombreEje: (e: Eje) => string
  /** E6i · Sin ellas (aún sin datos), PDF y Excel se ven apagados. */
  salidas?: Salidas
  /** E6an · Los ejes encendidos en Parámetros: los que ofrece «Analítica» (el Resumen enseña los tres). */
  encendidos?: readonly Eje[]
}) {
  // En «Analítica», si el eje elegido está apagado, el primero encendido.
  const ejeAnalitica: Eje | null = encendidos.includes(eje) ? eje : (encendidos[0] ?? null)
  const [haciendo, setHaciendo] = useState<'pdf' | 'excel' | null>(null)
  const [frase, setFrase] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const hacer = async (que: 'pdf' | 'excel') => {
    if (!salidas || haciendo) return
    setHaciendo(que); setFrase(null)
    try { setFrase({ tono: 'bien', texto: `Bajado: ${await salidas[que]()}` }) }
    catch (e) { setFrase({ tono: 'mal', texto: `No se ha podido hacer el ${que === 'pdf' ? 'PDF' : 'Excel'}: ${e instanceof Error ? e.message : String(e)}` }) }
    finally { setHaciendo(null) }
  }
  const salida = (que: 'pdf' | 'excel', icono: ReactNode) => {
    const nombre = que === 'pdf' ? 'PDF' : 'Excel'
    const listo = !!salidas && !!leido.datos
    return (
      <button type="button" className="an-btn" disabled={!listo || !!haciendo} onClick={() => void hacer(que)}
        title={listo ? `El informe para el cliente de ${nombreMes(mes)}, en ${nombre}` : `Cuando se lea ${nombreMes(mes)}, se baja el informe en ${nombre}`}>
        {icono}{haciendo === que ? `Haciendo el ${nombre}…` : nombre}
      </button>
    )
  }
  const selectorMes = (rotulo: string) => (
    <label className="an-sel"><span>{rotulo}</span>
      <select value={mes} onChange={(e) => ponerMes(e.target.value)} aria-label={rotulo}>
        {meses.map((m) => <option key={m} value={m}>{mesSolo(m)} {m.slice(0, 4)}</option>)}
      </select>
    </label>
  )
  const apagado = (icono: ReactNode, texto: string) => (
    <button type="button" className="an-btn" disabled title={AVISO_ENVIAR} aria-label={`${texto} (${AUN_NO})`}>{icono}{texto}</button>
  )

  return (
    <div className="an" data-pantalla="analisis">
      <div className="an-tb" role="toolbar" aria-label="Análisis">
        {(pestana === 'resumen' || (pestana === 'analitica' && encendidos.length > 0)) && (
          <div className="an-seg" role="group" aria-label="Ver por">
            {(pestana === 'analitica' ? encendidos : (['local', 'marca', 'canal'] as const)).map((e) => (
              <button key={e} type="button" aria-pressed={(pestana === 'analitica' ? ejeAnalitica : eje) === e} onClick={() => ponerEje(e)}>Por {nombreEje(e).toLowerCase()}</button>
            ))}
          </div>
        )}
        {selectorMes(pestana === 'resumen' || pestana === 'analitica' ? 'Mes' : 'Periodo')}
        <div className="an-der">
          {salida('pdf', <Printer aria-hidden="true" />)}{salida('excel', <FileSpreadsheet aria-hidden="true" />)}
          {apagado(<FileText aria-hidden="true" />, 'Enviar al cliente')}
        </div>
      </div>

      <nav className="an-tabs" role="tablist" aria-label="Pestañas del análisis">
        {PESTANAS.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={pestana === p.id} disabled={!p.lista} title={p.lista ? undefined : AUN_NO}
            data-apagado={p.lista ? undefined : 'si'} onClick={() => ponerPestana(p.id)}>{p.nombre}</button>
        ))}
      </nav>

      <div className="an-cuerpo" role="tabpanel" aria-label={PESTANAS.find((p) => p.id === pestana)?.nombre}>
        {!conEmpresa ? <p className="an-vacio">Elige una empresa arriba para ver su análisis.</p>
          : pestana === 'tesoreria' ? (empresa && hoy ? <PestanaTesoreria empresa={empresa} hoy={hoy} /> : null)
          : pestana === 'analitica' ? (!empresa ? null : ejeAnalitica === null
            ? <p className="an-falta" role="note">La contabilidad analítica está apagada para esta empresa: se enciende en Definiciones › Parámetros › Parametrización › Contabilidad analítica (por local, por marca y por plataforma).</p>
            : <PestanaAnalitica empresa={empresa} mes={mes} eje={ejeAnalitica === 'canal' ? 'plataforma' : ejeAnalitica}
                nombres={{ local: nombreEje('local'), marca: nombreEje('marca'), plataforma: nombreEje('canal') }} />)
          : leido.error ? (
            <div className="an-error" role="alert">
              <XCircle aria-hidden="true" />
              <span><b>No se ha podido leer el análisis de {nombreMes(mes)}.</b> {leido.error}</span>
              <button type="button" className="an-btn" onClick={leido.recargar}>Volver a leer</button>
            </div>
          )
          : !leido.datos ? <p className="an-vacio" role="status">Leyendo la contabilidad de {nombreMes(mes)}…</p>
          : pestana === 'resumen' ? <Resumen inf={leido.datos} eje={eje} nombreEje={nombreEje} />
          : pestana === 'balance' ? <BalanceYRatios inf={leido.datos} />
          : pestana === 'comparar' ? <CompararAniosConDatos inf={leido.datos} />
          : pestana === 'impuestos' ? <ImpuestosConDatos inf={leido.datos} />
          : <CuentaDeResultados inf={leido.datos} vista={vista} setVista={ponerVista} />}
      </div>

      <div className="an-st">
        {frase ? <span role="status" data-tono={frase.tono}>{frase.texto}</span> : <>
        {pestana === 'resumen' && <span>Referencias por defecto: el despacho aún no puede fijar las suyas</span>}
        {pestana === 'pyg' && <span>{vista === 'grupos' ? 'Un clic en una cifra abre el mayor de esas cuentas' : 'En el modelo oficial las cifras aún no abren sus apuntes: en «Por grupos de cuentas», sí'}</span>}
        {pestana === 'balance' && <span>Referencias por defecto: el despacho aún no puede fijar las suyas · Un clic en «Bancos y caja» abre sus apuntes</span>}
        {pestana === 'tesoreria' && <span>La tesorería es la de hoy: no cambia con el periodo · Un clic en una salida abre sus apuntes</span>}
        {pestana === 'comparar' && <span>Un clic en Ventas o en Personal abre el mayor de ese año</span>}
        {pestana === 'impuestos' && <span>Las cifras salen de Impuestos: lo presentado y, lo que no, estimado con la contabilidad</span>}
        {pestana === 'analitica' && <span>{ejeAnalitica === 'canal' ? 'Lo que cobran las plataformas sale de la 623 y de sus promociones'
          : `En la cuenta de resultados, un clic en una cifra del total abre su mayor · las de cada ${nombreEje(ejeAnalitica ?? 'local').toLowerCase()}, aún no: el mayor no se filtra por ${nombreEje(ejeAnalitica ?? 'local').toLowerCase()}`}</span>}
        </>}
        <span className="an-st-der">{pestana === 'resumen' ? DONDE : `${DONDE} · ${PESTANAS.find((p) => p.id === pestana)?.nombre ?? ''}`}</span>
      </div>
    </div>
  )
}

// ── Resumen ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

function Caja({ titulo, nota, children, className }: { titulo: string; nota?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`an-caja${className ? ` ${className}` : ''}`} aria-label={titulo}>
      <h3>{titulo}{nota && <small>{nota}</small>}</h3>
      {children}
    </section>
  )
}

function Punto({ valor, r }: { valor: number | null; r: Parameters<typeof punto>[1] }) {
  const p = punto(valor, r)
  if (!p) return null
  return <span className="an-sem" data-punto={p} role="img" aria-label={TEXTO_PUNTO[p]} title={TEXTO_PUNTO[p]} />
}

function IconoAviso({ tono }: { tono: FraseAviso['tono'] }) {
  if (tono === 'bien') return <Check aria-hidden="true" />
  if (tono === 'info') return <Info aria-hidden="true" />
  if (tono === 'mal') return <XCircle aria-hidden="true" />
  return <AlertTriangle aria-hidden="true" />
}

function Resumen({ inf, eje, nombreEje }: { inf: InformeCliente; eje: Eje; nombreEje: (e: Eje) => string }) {
  const local = nombreEje('local').toLowerCase()
  const cols = columnasDelEje(inf, eje)
  const filas = filasReparto(inf, cols)
  const avisos = frasesDeAvisos(inf, local)
  const { barras, hayNegativas, hayPositivas } = barrasSerie(inf)
  const como = comoVaElMes(inf)
  const canal = porCanal(inf)
  const mesAa = inf.periodos.mesAnioAnterior.desde.slice(0, 7)
  const delMes = barras.find((b) => b.actual)
  const sinPorColumna = `Sumied aún no reparte las compras ni el alquiler por ${nombreEje(eje).toLowerCase()}: sale solo el total.`
  const alto = 84

  return (
    <>
      <div className="an-kpi" role="list" aria-label="Cifras del mes">
        {cifrasDeArriba(inf).map((c) => (
          <div key={c.id} role="listitem" data-tono={c.tono}>
            <span>{c.titulo}</span>
            <b>{c.valor === null ? '—' : `${cifra(c.valor)} €`}</b>
            <small>{c.nota}</small>
          </div>
        ))}
      </div>

      <div className="an-fila">
        <Caja titulo="¿Cuánto se lleva cada cosa de lo que vende?" nota="% sobre ingresos · el punto compara con la referencia">
          <div className="an-desliza">
            <table className="an-rat" aria-label="Cuánto se lleva cada cosa">
              <thead><tr><th scope="col"><span className="an-oculto">Concepto</span></th>{cols.map((c) => <th key={c.clave} scope="col" data-tipo={c.tipo}>{c.nombre}</th>)}<th scope="col">Referencia</th></tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.id} data-fuerte={f.fuerte ? 'si' : undefined}>
                    <td>{f.texto}</td>
                    {f.valores.map((v, i) => (
                      <td key={cols[i].clave} data-tipo={cols[i].tipo} title={v === null && cols[i].tipo !== 'total' && cols[i].ingresos > 0 ? sinPorColumna : undefined}>
                        {v === null ? <span className="an-gris">—</span> : <>{`${cifra(v, 1)} %`}{(cols[i].tipo === 'asignado' || cols[i].tipo === 'total') && <Punto valor={v} r={f.referencia} />}</>}
                      </td>
                    ))}
                    <td className="an-ref">{f.referencia ? textoReferencia(f.referencia) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="an-nota an-pie">«—»: {sinPorColumna} «Sin asignar» lleva también lo marcado «común» que no tiene regla de reparto.</p>
        </Caja>

        <Caja titulo="Lo que hay que mirar este mes" nota="Sumied lo encuentra solo">
          <ul className="an-alrt" aria-label="Avisos del mes">
            {avisos.map((a, i) => (
              <li key={i} data-tono={a.tono}><IconoAviso tono={a.tono} /><span><b>{a.fuerte}</b> {a.resto}</span></li>
            ))}
          </ul>
        </Caja>
      </div>

      <div className="an-fila">
        <Caja titulo="Resultado mes a mes" nota="últimos 12 meses · toda la empresa">
          <div className="an-dentro">
            <div className="an-evo" role="img" aria-label={`Resultado de los últimos 12 meses: ${barras.map((b) => `${b.etiqueta} ${cifra(b.valor)}`).join(', ')}`}
              data-neg={hayNegativas ? 'si' : undefined} data-pos={hayPositivas ? 'si' : undefined}>
              {barras.map((b) => (
                <div key={b.mes} title={`${nombreMes(b.mes)}: ${cifra(b.valor)} €`}>
                  <div className="an-evo-arriba" style={{ height: hayPositivas ? alto * (hayNegativas ? 0.6 : 1) : 0 }}>{!b.negativa && <i data-actual={b.actual ? 'si' : undefined} style={{ height: `${b.alto * 100}%` }} />}</div>
                  <div className="an-evo-abajo" style={{ height: hayNegativas ? alto * (hayPositivas ? 0.4 : 1) : 0 }}>{b.negativa && <i data-actual={b.actual ? 'si' : undefined} data-neg="si" style={{ height: `${b.alto * 100}%` }} />}</div>
                  <span>{b.etiqueta}</span>
                </div>
              ))}
            </div>
            <span className="an-nota">
              {mesSolo(inf.mes)}: <b>{cifra(delMes?.valor ?? 0)} €</b>{como ? ` · ${como}` : ''} · mismo mes del año pasado: {cifra(inf.pyg.lineas.filter((l) => l.total).at(-1)?.mesAnioAnterior ?? 0)} € ({nombreMes(mesAa)})
            </span>
          </div>
        </Caja>

        <Caja titulo="¿Qué deja cada 100 € vendidos?" nota="por canal, después de sus gastos">
          <div className="an-dentro">
            {canal.hay ? (
              <>
                <div className="an-plat">
                  {canal.filas.map((f) => (
                    <div key={f.nombre} className="an-plat-fila">
                      <span>{f.nombre}</span>
                      <div className="an-bar" role="img" aria-label={`${f.nombre}: deja ${cifra(f.queda, 1)} € de cada 100`}>
                        <i style={{ width: `${f.gasto}%` }} data-que="gasto" /><i style={{ width: `${Math.max(0, 100 - f.gasto)}%` }} data-que="queda" />
                      </div>
                      <b>{cifra(f.queda, 1)} €</b>
                    </div>
                  ))}
                </div>
                <span className="an-nota"><i className="an-ley" data-que="gasto" /> gastos del canal · <i className="an-ley" data-que="queda" /> lo que queda</span>
              </>
            ) : <p className="an-falta" role="note">{canal.motivo}</p>}
          </div>
        </Caja>
      </div>
      <p className="an-nota an-refs">Referencias por defecto de Sumied: materia prima {textoReferencia(REFERENCIAS_POR_DEFECTO.materiaPrima)}, personal {textoReferencia(REFERENCIAS_POR_DEFECTO.personal)}, resultado {textoReferencia(REFERENCIAS_POR_DEFECTO.resultado)}. El despacho podrá fijar las suyas en Configuración › Valores para las empresas.</p>
    </>
  )
}

// ── Cuenta de resultados ────────────────────────────────────────────────────────────────────────────────────────────────

function CuentaDeResultados({ inf, vista, setVista }: { inf: InformeCliente; vista: VistaPyg; setVista: (v: VistaPyg) => void }) {
  const navegar = useNavigate()
  const filas = filasPyg(inf, vista)
  const ventas = ventasDe(inf)
  const anio = inf.mes.slice(0, 4)
  const anioAnt = inf.periodos.anioAnterior.desde.slice(0, 4)
  const mayor = (cuenta: string) => navegar(`${rutaConta(`${CONTA.rutas.libros}/mayor/libro-mayor`)}?cuenta=${encodeURIComponent(cuenta)}&ejercicio=${anio}`)
  const importe = (v: number, cuenta: string | null, texto: string) => {
    const t = Math.round(v * 100) === 0 ? '' : cifra(v)
    if (!cuenta || !t) return t
    return <button type="button" className="an-cifra" title={`Abrir el mayor de ${texto}`} onClick={() => mayor(cuenta)}>{t}</button>
  }

  return (
    <>
      <section className="an-caja an-caja-pyg" aria-label="Cuenta de pérdidas y ganancias">
        <div className="an-desliza">
          <table className="an-pyg" aria-label="Cuenta de pérdidas y ganancias">
            <thead>
              <tr>
                <th scope="col">Cuenta de pérdidas y ganancias</th><th scope="col">{mesSolo(inf.mes)}</th><th scope="col">% ventas</th>
                <th scope="col">Acumulado {anio}</th><th scope="col">% ventas</th><th scope="col">Acumulado {anioAnt}</th><th scope="col">Variación</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const conSigno = f.clase === 'total' || f.clase === 'resultado'
                const v = variacion(f.anio, f.anioAnterior)
                return (
                  <tr key={f.clave} data-clase={f.clase} data-vacia={f.vacia ? 'si' : undefined}>
                    <td>{f.texto}</td>
                    <td data-neg={f.mes < 0 ? 'si' : undefined}>{importe(f.mes, f.cuenta, f.texto)}</td>
                    <td>{sobreVentas(f.mes, ventas.mes, conSigno)}</td>
                    <td data-neg={f.anio < 0 ? 'si' : undefined}>{importe(f.anio, f.cuenta, f.texto)}</td>
                    <td>{sobreVentas(f.anio, ventas.anio, conSigno)}</td>
                    <td data-neg={f.anioAnterior < 0 ? 'si' : undefined}>{Math.round(f.anioAnterior * 100) === 0 ? '' : cifra(f.anioAnterior)}</td>
                    <td data-neg={v.startsWith('−') ? 'si' : undefined}>{v}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
      <div className="an-seg an-vistas" role="group" aria-label="Cómo se ve la cuenta de resultados">
        {VISTAS_PYG.map((x) => (
          <button key={x.id} type="button" aria-pressed={vista === x.id} disabled={!x.lista} title={x.lista ? undefined : `${AUN_NO}: la base da los grupos y subgrupos, aún no cada subcuenta.`}
            data-apagado={x.lista ? undefined : 'si'} onClick={() => setVista(x.id)}>{x.nombre}</button>
        ))}
      </div>
    </>
  )
}
