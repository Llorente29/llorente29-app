// src/modules/conta/analisis/PestanaAnalitica.tsx
//
// E6an · La pestaña «Analítica» de Listados › Analítica › Análisis (maqueta E6, estado 6 «Resultados por local» y la
// lectura y los meses del estado 7). Por local, por marca y por plataforma, los que estén encendidos en Parámetros.
//
//   · Arriba, las cuatro cifras del mes.
//   · «Lo que hay que mirar»: las frases que interpretan (quién gana, quién pierde y por qué, con la cifra; frente al mes
//     anterior y al año pasado; los huecos del dato), junto a «Quién vende y quién deja»: el peso de cada uno en los
//     ingresos y en el resultado, en barras.
//   · La cuenta de resultados por local (estado 6): ingresos, materia prima, personal, alquiler, plataformas y otros
//     servicios, otros gastos, resultado, % sobre sus ingresos y peso; con el punto de la referencia del Resumen; el total,
//     el mes anterior y el mismo mes del año pasado. Un clic en una cifra del total abre su mayor.
//   · «Mes a mes»: cada local con sus 12 meses en barras, el mes, el anterior y el año pasado.
//   · Por marca: lo mismo con lo que vende cada una (los gastos no llevan marca: se dice). Por plataforma: lo que cuesta
//     cada una (comisión y promociones; las ventas por plataforma no están en la contabilidad: se dice).
// Lee conta_analitica_meses (una vez por empresa y mes) y, solo «Por plataforma», conta_informe_plataformas de los 12
// meses y del mismo mes del año pasado.

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Check, Info, XCircle } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { leerAnaliticaMeses, leerInformePlataformas } from '@/modules/conta/services/informeClienteService'
import type { InformePlataformas } from '@/modules/conta/lib/informePlataformas'
import { cifra, mesCorto, mesSolo, nombreMes, pct, punto, TEXTO_PUNTO, variacion, type Referencia } from '@/modules/conta/lib/analisis'
import {
  barras, columnas, columnasDelMes, doceMeses, filasCuenta, gastos, lecturaLocales, lecturaMarcas, lecturaPlataformas, margen, maximoDe, pesoGasto,
  mesesPlataformas, plataformas, plural, sobre, sumarMeses, type AnaliticaMeses, type Columna, type Frase, type Partidas, type Plataformas,
} from '@/modules/conta/lib/analiticaMeses'
import { UMBRALES } from './umbrales'
import './analitica.css'

export type EjeVer = 'local' | 'marca' | 'plataforma'
export interface NombresEjes { local: string; marca: string; plataforma: string }

/** Lee lo que hace falta para el eje y el mes, y lo pinta. */
export function PestanaAnalitica({ empresa, mes, eje, nombres }: { empresa: string; mes: string; eje: EjeVer; nombres: NombresEjes }) {
  const clave = `${empresa}|${mes}`
  const [r, setR] = useState<{ clave: string; datos: AnaliticaMeses | null; error: string | null }>({ clave: '', datos: null, error: null })
  const [p, setP] = useState<{ clave: string; datos: Plataformas | null }>({ clave: '', datos: null })
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    if (eje === 'plataforma') return
    let vivo = true
    leerAnaliticaMeses(empresa, mes).then(
      (datos) => { if (vivo) setR({ clave, datos, error: null }) },
      (e: unknown) => { if (vivo) setR({ clave, datos: null, error: e instanceof Error ? e.message : String(e) }) },
    )
    return () => { vivo = false }
  }, [empresa, mes, clave, vuelta, eje])
  useEffect(() => {
    if (eje !== 'plataforma') return
    let vivo = true
    // Los 12 meses y el mismo mes del año pasado; un mes que no se lee queda en null (sin barra), no rompe la pestaña.
    const meses = mesesPlataformas(mes)
    Promise.all(meses.map((m) => leerInformePlataformas(empresa, m))).then((ds) => {
      if (!vivo) return
      const porMes = new Map<string, InformePlataformas | null>(meses.map((m, i) => [m, ds[i]]))
      setP({ clave, datos: plataformas(mes, porMes) })
    })
    return () => { vivo = false }
  }, [empresa, mes, clave, eje])

  if (eje === 'plataforma') {
    if (p.clave !== clave || !p.datos) return <p className="an-vacio" role="status">Leyendo lo que cobran las plataformas…</p>
    return <PantallaPlataformas mes={mes} p={p.datos} nombres={nombres} />
  }
  if (r.clave !== clave) return <p className="an-vacio" role="status">Leyendo la analítica de {nombreMes(mes)}…</p>
  if (r.error || !r.datos) {
    return (
      <div className="an-error" role="alert">
        <XCircle aria-hidden="true" />
        <span><b>No se ha podido leer la analítica de {nombreMes(mes)}.</b> {r.error}</span>
        <button type="button" className="an-btn" onClick={() => setVuelta((v) => v + 1)}>Volver a leer</button>
      </div>
    )
  }
  return <PantallaAnalitica a={r.datos} eje={eje} nombres={nombres} />
}

// ── Piezas ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

function Caja({ titulo, nota, children, className }: { titulo: string; nota?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`an-caja${className ? ` ${className}` : ''}`} aria-label={titulo}>
      <h3>{titulo}{nota && <small>{nota}</small>}</h3>
      {children}
    </section>
  )
}

function Frases({ frases, titulo }: { frases: readonly Frase[]; titulo: string }) {
  const icono = (t: Frase['tono']) => (t === 'bien' ? <Check aria-hidden="true" /> : t === 'info' ? <Info aria-hidden="true" /> : t === 'mal' ? <XCircle aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />)
  return (
    <Caja titulo={titulo} nota="Sumied lo lee solo, con las cifras">
      <ul className="an-alrt" aria-label={titulo}>
        {frases.map((f, i) => <li key={i} data-tono={f.tono}>{icono(f.tono)}<span><b>{f.fuerte}</b>{f.resto ? ` ${f.resto}` : ''}</span></li>)}
      </ul>
    </Caja>
  )
}

function Punto({ valor, r }: { valor: number | null; r: Referencia | null }) {
  const p = punto(valor, r)
  if (!p) return null
  return <span className="an-sem" data-punto={p} role="img" aria-label={TEXTO_PUNTO[p]} title={TEXTO_PUNTO[p]} />
}

/** «+12,3 %» / «×2,1» / «—» y su color (sube bien o sube mal). */
function Variacion({ ahora, antes, subirEsBueno = true }: { ahora: number; antes: number | null; subirEsBueno?: boolean }) {
  if (antes === null || Math.round(antes * 100) === 0) return <span className="an-gris" title="Sin dato con que comparar">—</span>
  const v = variacion(ahora, antes)
  if (!v) {
    const d = ahora - antes
    return <span data-va={(d > 0) === subirEsBueno ? 'bien' : 'mal'}>{d > 0 ? '+' : ''}{cifra(d, 0)} €</span>
  }
  const sube = Math.abs(ahora) > Math.abs(antes) ? ahora > 0 : ahora < 0
  return <span data-va={sube === subirEsBueno ? 'bien' : 'mal'}>{v}</span>
}

/** Las 12 barras de una fila de «Mes a mes». */
function Mini({ c, cifraDe, maximo, mes, nombre }: { c: Columna; cifraDe: (p: Partidas) => number; maximo: number; mes: string; nombre: string }) {
  const { valores } = barras(c, cifraDe, maximo, mes)
  const neg = valores.some((v) => v.negativa && v.alto > 0), pos = valores.some((v) => !v.negativa && v.alto > 0)
  const alto = 34
  return (
    <div className="e6an-mini" role="img" aria-label={`${nombre}, últimos 12 meses: ${valores.map((v) => `${v.etiqueta} ${v.vacio ? 'sin datos' : cifra(v.valor)}`).join(', ')}`}>
      {valores.map((v) => (
        <div key={v.mes} title={`${nombreMes(v.mes)}: ${v.vacio ? 'sin datos' : `${cifra(v.valor)} €`}`}>
          <div className="e6an-arr" style={{ height: pos ? alto * (neg ? 0.6 : 1) : 0 }}>{!v.negativa && !v.vacio && <i data-actual={v.actual ? 'si' : undefined} style={{ height: `${Math.max(v.alto * 100, 3)}%` }} />}</div>
          <div className="e6an-aba" style={{ height: neg ? alto * (pos ? 0.4 : 1) : 0 }}>{v.negativa && <i data-neg="si" data-actual={v.actual ? 'si' : undefined} style={{ height: `${Math.max(v.alto * 100, 3)}%` }} />}</div>
          {v.vacio && <span className="e6an-hueco" aria-hidden="true" />}
        </div>
      ))}
    </div>
  )
}

function EtiquetasMeses({ mes }: { mes: string }) {
  return <div className="e6an-mini e6an-mini-et" aria-hidden="true">{doceMeses(mes).map((m) => <div key={m}><span>{mesCorto(m).charAt(0).toUpperCase()}</span></div>)}</div>
}

// ── Por local y por marca ───────────────────────────────────────────────────────────────────────────────────────────────

/** Lo que se ve, sin leer nada (se prueba pintado: tests/unit/modules/conta/e6an/analitica.test.tsx). */
export function PantallaAnalitica({ a, eje, nombres }: { a: AnaliticaMeses; eje: 'local' | 'marca'; nombres: NombresEjes }) {
  const navegar = useNavigate()
  const nombreEje = eje === 'local' ? nombres.local : nombres.marca
  const ne = nombreEje.toLowerCase(), nes = plural(nombreEje)
  const cols = useMemo(() => columnas(a, eje, { local: nombres.local, marca: nombres.marca }), [a, eje, nombres.local, nombres.marca])
  const delMes = columnasDelMes(cols)
  const total = cols.find((c) => c.tipo === 'total')!
  const asign = delMes.filter((c) => c.tipo === 'asignado')
  const frases = eje === 'local' ? lecturaLocales(a, cols, nombres.local) : lecturaMarcas(a, cols, nombres.marca)
  const soloVentas = eje === 'marca' && asign.length > 0 && asign.every((c) => Math.round(gastos(c.mes) * 100) === 0)
  const mesAnt = sumarMeses(a.mes, -1), mesAa = sumarMeses(a.mes, -12)
  const anio = a.mes.slice(0, 4)
  const mayor = (cuenta: string) => navegar(`${rutaConta(`${CONTA.rutas.libros}/mayor/libro-mayor`)}?cuenta=${encodeURIComponent(cuenta)}&ejercicio=${anio}`)
  const CUENTA: Partial<Record<keyof Partidas, string>> = { ingresos: '70', materiaPrima: '60', personal: '64', alquiler: '621', comisiones: '623' }
  const mejor = [...asign].sort((x, y) => (eje === 'local' ? y.mes.resultado - x.mes.resultado : y.mes.ingresos - x.mes.ingresos))[0]
  const huecos = delMes.filter((c) => c.tipo === 'comun_sin_repartir' || c.tipo === 'sin_asignar')
  const hueco = huecos.reduce((s, c) => s + (eje === 'local' ? c.mes.resultado : c.mes.ingresos), 0)
  const cifraSerie = eje === 'local' ? (p: Partidas) => p.resultado : (p: Partidas) => p.ingresos
  const filasMes = cols.filter((c) => c.tipo !== 'comun')
  // Los locales (o marcas) se miden entre sí; lo común, lo sin asignar y el total, cada uno con su escala.
  const maximo = maximoDe(cols.filter((c) => c.tipo === 'asignado'), cifraSerie)

  return (
    <div className="e6an" data-eje={eje}>
      <div className="an-kpi" role="list" aria-label="Cifras del mes">
        <div role="listitem"><span>Ingresos de {soloMesMin(a.mes)}</span><b>{cifra(total.mes.ingresos)} €</b>
          <small>{asign.length} {asign.length === 1 ? ne : nes} con ventas{total.anterior.ingresos ? ` · ${variacion(total.mes.ingresos, total.anterior.ingresos) || '='} frente a ${soloMesMin(mesAnt)}` : ''}</small></div>
        <div role="listitem" data-tono={total.mes.resultado < 0 ? 'mal' : 'bien'}><span>Resultado de {soloMesMin(a.mes)}</span><b>{cifra(total.mes.resultado)} €</b>
          <small>{margen(total.mes) !== null ? `${pct(margen(total.mes)!)} de lo ingresado` : ''}</small></div>
        <div role="listitem"><span>{eje === 'local' ? `El ${ne} que más deja` : `La ${ne} que más vende`}</span>
          <b className="e6an-kpi-nombre">{mejor ? mejor.nombre : '—'}</b>
          <small>{mejor ? (eje === 'local' ? `${cifra(mejor.mes.resultado)} € · ${pct(margen(mejor.mes) ?? 0)} de lo que ingresa` : `${cifra(mejor.mes.ingresos)} € · ${pct(sobre(mejor.mes.ingresos, total.mes.ingresos) ?? 0)} del total`) : `ningún ${ne} con ventas`}</small></div>
        <div role="listitem" data-tono={huecos.length ? 'aviso' : undefined}><span>{eje === 'local' ? `Sin ${ne} o común sin repartir` : `Ingresos sin ${ne}`}</span>
          <b>{cifra(hueco)} €</b><small>{huecos.length ? (eje === 'local' ? 'de resultado que aún no es de ningún local' : `${pct(sobre(hueco, total.mes.ingresos) ?? 0)} de los ingresos`) : 'todo asignado'}</small></div>
      </div>

      <div className="an-fila">
        <Frases frases={frases} titulo="Lo que hay que mirar este mes" />
        <Caja titulo={eje === 'local' ? 'Quién vende y quién deja' : 'Quién vende'} nota={eje === 'local' ? '% de los ingresos y % del resultado del mes' : '% de los ingresos del mes'}>
          <div className="an-dentro">
            <div className="e6an-peso" role="list" aria-label={`Peso de cada ${ne}`}>
              {delMes.filter((c) => c.tipo !== 'total').map((c) => {
                const pv = sobre(c.mes.ingresos, total.mes.ingresos) ?? 0
                const pr = total.mes.resultado > 0 ? sobre(c.mes.resultado, total.mes.resultado) : null
                return (
                  <div key={c.clave} role="listitem" className="e6an-peso-fila" data-tipo={c.tipo}>
                    <span className="e6an-peso-nom" title={c.nombre}>{c.nombre}</span>
                    <div className="e6an-peso-barras">
                      <div className="e6an-b" title={`Ingresos: ${pct(pv)}`}><i data-que="ventas" style={{ width: `${Math.max(0, Math.min(100, pv))}%` }} /><em>{pct(pv)}</em></div>
                      {eje === 'local' && !soloVentas && (
                        <div className="e6an-b" title={pr === null ? 'Resultado: sin resultado positivo con que comparar' : `Resultado: ${pct(pr)}`}>
                          <i data-que={pr !== null && pr < 0 ? 'pierde' : 'deja'} style={{ width: `${pr === null ? 0 : Math.max(0, Math.min(100, Math.abs(pr)))}%` }} /><em>{pr === null ? '—' : pct(pr)}</em>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
            <span className="an-nota">
              <i className="an-ley e6an-ley" data-que="ventas" /> de los ingresos{eje === 'local' && <> · <i className="an-ley e6an-ley" data-que="deja" /> del resultado</>}
              {eje === 'local' && total.mes.resultado > 0 ? ` · ${cifra(total.mes.resultado)} € entre todos` : ''}
            </span>
          </div>
        </Caja>
      </div>

      {!soloVentas && (
        <Caja titulo={`Cuenta de resultados por ${ne}`} nota={`${nombreMes(a.mes)} · el punto compara con la referencia del Resumen`} className="an-caja-pyg">
          <div className="an-desliza">
            <table className="an-pyg e6an-cuenta" aria-label={`Cuenta de resultados por ${ne}`}>
              <thead>
                <tr>
                  <th scope="col">{mesSolo(a.mes)} {anio}</th>
                  {delMes.map((c) => <th key={c.clave} scope="col" data-tipo={c.tipo}>{c.nombre}</th>)}
                  <th scope="col" data-tipo="cmp">{mesSolo(mesAnt)}</th>
                  <th scope="col" data-tipo="cmp">{mesSolo(mesAa)} {mesAa.slice(0, 4)}</th>
                </tr>
              </thead>
              <tbody>
                {filasCuenta(delMes).map((f) => {
                  const pctFila = f.clase === 'pct'
                  const totalEn = (p: Partidas) => (f.id === 'margen' ? margen(p) : f.id === 'peso' ? null : f.clase === 'gasto' ? -p[f.id as keyof Partidas] : p[f.id as keyof Partidas])
                  return (
                    <tr key={f.id} data-clase={f.clase === 'resultado' ? 'resultado' : f.clase === 'ingreso' ? 'total' : f.clase === 'pct' ? 'pct' : 'linea'}>
                      <td>{f.texto}</td>
                      {f.valores.map((v, i) => {
                        const c = delMes[i]
                        const ref = f.clase === 'gasto' ? f.referencia : f.id === 'margen' ? f.referencia : null
                        const valorRef = f.clase === 'gasto' ? pesoGasto(c, f.id as keyof Partidas) : v
                        const conPunto = ref && (c.tipo === 'asignado' || c.tipo === 'total') && c.mes.ingresos > 0
                        const cuenta = c.tipo === 'total' ? CUENTA[f.id as keyof Partidas] : undefined
                        const texto = v === null ? '' : pctFila ? pct(v) : Math.round(v * 100) === 0 ? '' : cifra(v)
                        return (
                          <td key={c.clave} data-tipo={c.tipo} data-neg={!pctFila && v !== null && v < 0 ? 'si' : undefined}
                            title={f.clase === 'gasto' && valorRef !== null && texto ? `${pct(valorRef)} de sus ingresos` : undefined}>
                            {cuenta && texto ? <button type="button" className="an-cifra" title={`Abrir el mayor de ${f.texto.toLowerCase()} de ${anio}`} onClick={() => mayor(cuenta)}>{texto}</button> : texto}
                            {conPunto && texto && <Punto valor={valorRef} r={ref} />}
                          </td>
                        )
                      })}
                      {[total.anterior, total.anioPasado].map((p, i) => {
                        const v = totalEn(p)
                        const t = v === null ? '' : pctFila ? pct(v) : Math.round(v * 100) === 0 ? '' : cifra(v)
                        return <td key={i} data-tipo="cmp" data-neg={!pctFila && v !== null && v < 0 ? 'si' : undefined}>{t}</td>
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="an-nota an-pie">
            Cada gasto, con el % que se lleva de los ingresos de su columna (al pasar por encima). Las dos últimas columnas son el total de la empresa.
            {eje === 'local' && a.primerMesConLocal && a.primerMesConLocal > mesAa ? ` Antes de ${nombreMes(a.primerMesConLocal)}, los apuntes no llevan ${ne}: esas columnas no se pueden partir por ${ne}.` : ''}
          </p>
        </Caja>
      )}

      <Caja titulo="Mes a mes y frente al año pasado" nota={`${eje === 'local' ? 'resultado' : 'ingresos'} de cada ${ne}, últimos 12 meses`} className="an-caja-pyg">
        <div className="an-desliza">
          <table className="an-pyg e6an-meses" aria-label={`Mes a mes por ${ne}`}>
            <thead>
              <tr>
                <th scope="col">{mayusc(nombreEje)}</th>
                <th scope="col" className="e6an-col-mini"><EtiquetasMeses mes={a.mes} /></th>
                <th scope="col">{mesSolo(a.mes)}</th>
                {eje === 'local' && <th scope="col">% s/ ingresos</th>}
                <th scope="col">frente a {mesCorto(mesAnt)}</th>
                <th scope="col">frente a {mesCorto(mesAa)} {mesAa.slice(0, 4)}</th>
              </tr>
            </thead>
            <tbody>
              {filasMes.map((c) => {
                const ahora = cifraSerie(c.mes)
                const sinDato = (p: Partidas) => Math.round(p.ingresos * 100) === 0 && Math.round(gastos(p) * 100) === 0
                return (
                  <tr key={c.clave} data-clase={c.tipo === 'total' ? 'resultado' : 'linea'} data-tipo={c.tipo}>
                    <td>{c.nombre}</td>
                    <td className="e6an-col-mini"><Mini c={c} cifraDe={cifraSerie} maximo={c.tipo === 'asignado' ? maximo : maximoDe([{ ...c, tipo: 'asignado' }], cifraSerie)} mes={a.mes} nombre={c.nombre} /></td>
                    <td data-neg={ahora < 0 ? 'si' : undefined}>{sinDato(c.mes) ? '' : cifra(ahora)}</td>
                    {eje === 'local' && <td>{margen(c.mes) === null ? '' : pct(margen(c.mes)!)}</td>}
                    <td><Variacion ahora={ahora} antes={sinDato(c.mes) || sinDato(c.anterior) ? null : cifraSerie(c.anterior)} /></td>
                    <td><Variacion ahora={ahora} antes={sinDato(c.mes) || sinDato(c.anioPasado) ? null : cifraSerie(c.anioPasado)} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="an-nota an-pie">«—»: no hay con qué comparar (ese mes no tuvo nada en esa fila). La barra oscura es {nombreMes(a.mes)}{eje === 'local' ? '; las rojas, meses en pérdidas' : ''}. Las {nes} se miden entre sí; {eje === 'local' ? 'lo común, lo sin asignar' : `lo sin ${ne}`} y el total, cada uno con su escala.</p>
      </Caja>
    </div>
  )
}

const soloMesMin = (mes: string) => mesSolo(mes).toLowerCase()
const mayusc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// ── Por plataforma ──────────────────────────────────────────────────────────────────────────────────────────────────────

export function PantallaPlataformas({ mes, p, nombres }: { mes: string; p: Plataformas; nombres: NombresEjes }) {
  const frases = lecturaPlataformas(mes, p, nombres.marca)
  const mesAnt = sumarMeses(mes, -1), mesAa = sumarMeses(mes, -12)
  const sv = sobre(p.total.total, p.ventasMarcas)
  const maximo = Math.max(0, ...p.filas.flatMap((f) => f.serie.map((s) => s.total ?? 0)))
  const comoColumna = (f: Plataformas['total']): Columna => ({
    clave: f.clave, nombre: f.nombre, tipo: 'asignado', mes: { ingresos: 0, materiaPrima: 0, personal: 0, alquiler: 0, comisiones: 0, otros: 0, resultado: f.total },
    anterior: { ingresos: 0, materiaPrima: 0, personal: 0, alquiler: 0, comisiones: 0, otros: 0, resultado: f.anterior ?? 0 },
    anioPasado: { ingresos: 0, materiaPrima: 0, personal: 0, alquiler: 0, comisiones: 0, otros: 0, resultado: f.anioPasado ?? 0 },
    serie: f.serie.map((s) => ({ mes: s.mes, p: { ingresos: s.total ?? 0, materiaPrima: 0, personal: 0, alquiler: 0, comisiones: 0, otros: 0, resultado: s.total ?? 0 } })),
  })
  const top = p.filas[0]
  return (
    <div className="e6an" data-eje="plataforma">
      <div className="an-kpi" role="list" aria-label="Cifras del mes">
        <div role="listitem"><span>Lo que se llevan las plataformas</span><b>{p.hay ? `${cifra(p.total.total)} €` : '—'}</b>
          <small>{p.hay ? `${cifra(p.total.comision)} € comisión · ${cifra(p.total.promociones)} € promociones` : 'aún sin datos'}</small></div>
        <div role="listitem" data-tono={sv !== null && sv > UMBRALES.plataformasSobreVentas ? 'mal' : undefined}><span>Sobre lo que venden las {plural(nombres.marca)}</span><b>{sv === null ? '—' : pct(sv, 0)}</b>
          <small>{p.ventasMarcas ? `de ${cifra(p.ventasMarcas)} € vendidos antes de promociones` : 'sin ventas por marca este mes'}</small></div>
        <div role="listitem"><span>La que más cuesta</span><b className="e6an-kpi-nombre">{top ? top.nombre : '—'}</b>
          <small>{top ? `${cifra(top.total)} € · ${pct(sobre(top.total, p.total.total) ?? 0)} del total` : ''}</small></div>
        <div role="listitem"><span>Frente a {soloMesMin(mesAnt)}</span><b>{p.total.anterior === null ? '—' : <Variacion ahora={p.total.total} antes={p.total.anterior} subirEsBueno={false} />}</b>
          <small>{p.total.anterior === null ? 'sin datos de ese mes' : `${cifra(p.total.anterior)} € en ${soloMesMin(mesAnt)}`}</small></div>
      </div>

      <Frases frases={frases} titulo="Lo que hay que mirar este mes" />

      {p.hay && p.filas.length > 0 && (
        <Caja titulo={`Lo que cuesta cada ${nombres.plataforma.toLowerCase()}`} nota={`${nombreMes(mes)} · comisión (623) y promociones`} className="an-caja-pyg">
          <div className="an-desliza">
            <table className="an-pyg e6an-meses" aria-label={`Lo que cuesta cada ${nombres.plataforma.toLowerCase()}`}>
              <thead>
                <tr>
                  <th scope="col">{mayusc(nombres.plataforma)}</th><th scope="col">Comisión</th><th scope="col">Promociones</th><th scope="col">Total</th><th scope="col">Peso</th>
                  <th scope="col" className="e6an-col-mini"><EtiquetasMeses mes={mes} /></th>
                  <th scope="col">frente a {mesCorto(mesAnt)}</th><th scope="col">frente a {mesCorto(mesAa)} {mesAa.slice(0, 4)}</th>
                </tr>
              </thead>
              <tbody>
                {[...p.filas, p.total].map((f) => (
                  <tr key={f.clave} data-clase={f.clave === 'total' ? 'resultado' : 'linea'}>
                    <td>{f.nombre}</td>
                    <td>{cifra(f.comision)}</td><td>{cifra(f.promociones)}</td><td><b>{cifra(f.total)}</b></td>
                    <td>{f.clave === 'total' ? '100 %' : pct(sobre(f.total, p.total.total) ?? 0)}</td>
                    <td className="e6an-col-mini"><Mini c={comoColumna(f)} cifraDe={(x) => x.resultado} maximo={f.clave === 'total' ? Math.max(0, ...f.serie.map((s) => s.total ?? 0)) : maximo} mes={mes} nombre={f.nombre} /></td>
                    <td><Variacion ahora={f.total} antes={f.anterior} subirEsBueno={false} /></td>
                    <td><Variacion ahora={f.total} antes={f.anioPasado} subirEsBueno={false} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="an-nota an-pie">Aquí, subir es peor: verde si cuesta menos, rojo si cuesta más. «—»: ese mes no hay con qué comparar.</p>
        </Caja>
      )}
    </div>
  )
}

