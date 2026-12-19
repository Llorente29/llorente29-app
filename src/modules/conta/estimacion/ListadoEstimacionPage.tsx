// src/modules/conta/estimacion/ListadoEstimacionPage.tsx
//
// LIB1 (19/12) · Contabilidad › Listados › «I.V.A.», «Cuenta resultados» y «Suplidos» de un autónomo en estimación (estaban
// apagados). Salen de los libros de ingresos y de gastos (las mismas anotaciones que ven el libro y el 130), con el año, el
// trimestre y el modo («acumulado» o «solo el trimestre»), y Excel. La cuenta de resultados lleva además los meses de
// actividad del año. Una fila sin grupo sale igual (regla 7). El cuadre con ERP10 es contra sus listados (no hay API).

import { useMemo, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { excelTabla } from '@/modules/conta/libros/exportar'
import { leerEmitidas, leerGrupos, leerGruposPuestos, leerOtros, leerRecibidas } from '@/modules/conta/services/estimacionService'
import { leerBienes, leerExistencias, leerPersonal } from '@/modules/conta/services/bienesService'
import { anotacionesAmortizacion, anotacionesPersonal } from './bienes'
import { anotacionesExistencias } from './existencias'
import { armarLibro, eur, fechaEs, limitesTrimestre, textoPeriodo, type Grupo, type ModoTrimestre, type Trimestre } from './libro'
import { cuentaResultadosMensual, libroIva, libroSuplidos, mesesDeActividad, textoMeses } from './listados'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import './estimacion.css'

const MESES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
export type TipoListado = 'iva' | 'resultados' | 'suplidos'
const TITULO: Record<TipoListado, string> = { iva: 'Libro de I.V.A.', resultados: 'Cuenta de resultados', suplidos: 'Libro de suplidos' }

export default function ListadoEstimacionPage({ tipo }: { tipo: TipoListado }) {
  const e = useEstimacion('ingresos')
  const hoy = hoyTrimestre(hoyEnMadrid())
  const [anio, setAnio] = useState(hoy.anio)
  const [t, setT] = useState<Trimestre>(hoy.trimestre)
  const [modo, setModo] = useState<ModoTrimestre>('acumulado')
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const { desde, hasta } = limitesTrimestre(anio, t, modo)

  const datos = useLeer(e.accountId && e.companyId && e.datos ? async () => {
    const a = e.accountId!, c = e.companyId!
    const [facturas, otrosI, recibidas, otrosG, puestosG, bienes, personal, existencias] = await Promise.all([
      leerEmitidas(a, c, desde, hasta), leerOtros(a, c, 'ingreso', desde, hasta), leerRecibidas(a, c, desde, hasta), leerOtros(a, c, 'gasto', desde, hasta), leerGruposPuestos(a, c, 'recibida'),
      leerBienes(a, c), leerPersonal(a, c, desde, hasta), leerExistencias(a, c, desde, hasta)])
    const puestosI = await leerGruposPuestos(a, c, 'emitida', facturas.map((x) => x.id))
    return { facturas, otrosI, puestosI, recibidas, otrosG, puestosG, bienes: bienes.bienes, personal, existencias }
  } : null, `${e.companyId}:listado:${desde}:${hasta}:${e.datos ? 'si' : 'no'}`)

  const { gruposI, gruposG } = useLeerGrupos()
  const libros = useMemo(() => {
    if (!e.datos || !datos.datos || !gruposI || !gruposG) return null
    const d = datos.datos
    const base = { actividades: e.datos.actividades, reglas: e.datos.reglas, actividad: null }
    return {
      // EXI1 · La variación de existencias del 31/12 (grupo 09 si suben, 02 si bajan), como ERP10.
      ing: armarLibro({ ...base, tipo: 'ingresos', facturas: d.facturas, otros: d.otrosI, puestos: d.puestosI, grupos: gruposI, extras: anotacionesExistencias(d.existencias, 'ingresos', desde, hasta) }),
      gas: armarLibro({ ...base, tipo: 'gastos', facturas: d.recibidas, otros: d.otrosG, puestos: d.puestosG, grupos: gruposG,
        // LIB1 · Como el libro de gastos y el 130: la amortización de las fichas y el personal también son gasto (ERP10 los suma).
        extras: [...anotacionesExistencias(d.existencias, 'gastos', desde, hasta), ...anotacionesPersonal(d.personal, desde, hasta),
          ...anotacionesAmortizacion(d.bienes, anio, modo === 'acumulado' ? ([1, 2, 3, 4] as Trimestre[]).filter((q) => q <= t) : [t], hoy.anio, e.datos.reglas.actividadPorDefecto?.id ?? null)] }),
    }
  }, [e.datos, datos.datos, gruposI, gruposG, desde, hasta, anio, modo, t, hoy.anio])

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que={TITULO[tipo]} />

  const periodo = textoPeriodo(anio, t, modo)
  const fichero = `${tipo === 'iva' ? 'libro-de-iva' : tipo === 'suplidos' ? 'libro-de-suplidos' : 'cuenta-de-resultados'}-${anio}-${t}T${modo === 'acumulado' ? '-acumulado' : ''}`
  const iva = libros ? libroIva(libros.ing, libros.gas) : null
  const sup = libros ? libroSuplidos(libros.ing) : null
  const res = libros && gruposI && gruposG ? cuentaResultadosMensual(libros.ing, libros.gas, gruposI, gruposG) : null
  const filasRes = res ? [['INGRESOS'], ...res.ingresos, res.totalIngresos, ['GASTOS'], ...res.gastos, res.totalGastos, res.rendimiento, ...(res.sinClasificar ? [res.sinClasificar] : [])] : []

  const bajar = () => {
    let ok = false
    if (tipo === 'iva' && iva) ok = excelTabla(`${fichero}.xlsx`, TITULO[tipo], ['Libro', 'Fecha', 'N.º factura', 'Cliente / Proveedor', 'N.I.F.', 'Base', 'I.V.A.', 'Total'],
      iva.filas.map((f) => [f.clase === 'expedida' ? 'Expedida' : 'Recibida', fechaEs(f.fecha), f.numero, f.tercero, f.nif, f.base / 100, f.iva / 100, f.total / 100]))
    if (tipo === 'suplidos' && sup) ok = excelTabla(`${fichero}.xlsx`, TITULO[tipo], ['Fecha', 'N.º factura', 'Cliente', 'N.I.F.', 'Suplido'], sup.filas.map((f) => [fechaEs(f.fecha), f.numero, f.tercero, f.nif, f.suplido / 100]))
    if (tipo === 'resultados' && res) ok = excelTabla(`${fichero}.xlsx`, TITULO[tipo], ['Concepto', ...MESES_CORTO, 'Total'],
      filasRes.map((f) => ('meses' in f ? [f.concepto, ...f.meses.map((x) => x / 100), f.total / 100] : [f[0]])))
    setAviso(ok ? { tono: 'ok', texto: `Descargado ${fichero}.xlsx.` } : { tono: 'mal', texto: 'No hay nada que bajar en este periodo.' })
  }

  return (
    <div className="au" data-prueba={`listado-${tipo}`}>
      <section className="au-ventana" aria-label={TITULO[tipo]}>
        <header className="au-cab au-libro-cab">
          <h1>{TITULO[tipo]}</h1>
          <span className="au-esp" />
          <button type="button" className="au-hb" onClick={bajar} disabled={!libros}><FileSpreadsheet aria-hidden /> Excel</button>
        </header>
        <div className="au-cuerpo">
          <div className="au-principal">
            <div className="au-filtros">
              <input className="au-control" style={{ width: 80 }} type="number" aria-label="Año" value={anio} min={2000} max={2100} onChange={(x) => setAnio(Number(x.target.value) || hoy.anio)} />
              <div className="au-seg" role="group" aria-label="Trimestre">
                {([1, 2, 3, 4] as Trimestre[]).map((q) => <button key={q} type="button" aria-pressed={t === q} onClick={() => setT(q)}>{q}T</button>)}
              </div>
              <div className="au-seg" role="group" aria-label="Tipo de listado">
                <button type="button" aria-pressed={modo === 'acumulado'} onClick={() => setModo('acumulado')}>Acumulado al trimestre</button>
                <button type="button" aria-pressed={modo === 'trimestre'} onClick={() => setModo('trimestre')}>Solo el trimestre</button>
              </div>
              <span className="au-nota">{fechaEs(desde)} – {fechaEs(hasta)} · {periodo}</span>
            </div>
            {aviso && <div className="au-caja au-resultado" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
            {datos.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{datos.error}</div></div>}
            {!libros && !datos.error && <p className="au-vacia">Leyendo los libros…</p>}
            {tipo === 'iva' && iva && (
              <div className="au-tabla-scroll"><table className="au-libro">
                <thead><tr><th>Libro</th><th>Fecha</th><th>N.º factura</th><th>Cliente / Proveedor</th><th>N.I.F.</th><th className="au-num">Base</th><th className="au-num">I.V.A.</th><th className="au-num">Total</th></tr></thead>
                <tbody>
                  {iva.filas.length === 0 && <tr><td colSpan={8} className="au-vacia">Sin facturas en {periodo}.</td></tr>}
                  {iva.filas.map((f, i) => <tr key={`${f.clase}${f.numero}${i}`}><td>{f.clase === 'expedida' ? 'Expedida' : 'Recibida'}</td><td>{fechaEs(f.fecha)}</td><td>{f.numero}</td><td className="au-corta">{f.tercero}</td><td>{f.nif}</td>
                    <td className="au-num">{eur(f.base)}</td><td className="au-num">{eur(f.iva)}</td><td className="au-num">{eur(f.total)}</td></tr>)}
                  {iva.filas.length > 0 && <tr className="au-tot"><td colSpan={6}>I.V.A. repercutido {eur(iva.repercutido)} · soportado {eur(iva.soportado)}</td><td className="au-num">{eur(iva.diferencia)}</td><td /></tr>}
                </tbody></table></div>
            )}
            {tipo === 'suplidos' && sup && (
              <div className="au-tabla-scroll"><table className="au-libro">
                <thead><tr><th>Fecha</th><th>N.º factura</th><th>Cliente</th><th>N.I.F.</th><th className="au-num">Suplido</th></tr></thead>
                <tbody>
                  {sup.filas.length === 0 && <tr><td colSpan={5} className="au-vacia">Sin suplidos en {periodo}.</td></tr>}
                  {sup.filas.map((f, i) => <tr key={`${f.numero}${i}`}><td>{fechaEs(f.fecha)}</td><td>{f.numero}</td><td className="au-corta">{f.tercero}</td><td>{f.nif}</td><td className="au-num">{eur(f.suplido)}</td></tr>)}
                  {sup.filas.length > 0 && <tr className="au-tot"><td colSpan={4}>Total suplidos · {sup.filas.length}</td><td className="au-num">{eur(sup.total)}</td></tr>}
                </tbody></table></div>
            )}
            {tipo === 'resultados' && res && (
              <div className="au-tabla-scroll"><table className="au-libro">
                <thead><tr><th>Concepto</th>{MESES_CORTO.map((m) => <th key={m} className="au-num">{m}</th>)}<th className="au-num">Total</th></tr></thead>
                <tbody>
                  {filasRes.map((f, i) => 'meses' in f
                    ? <tr key={`${f.codigo}${f.concepto}${i}`} className={f.codigo ? undefined : 'au-tot'}><td>{f.concepto}</td>{f.meses.map((x, m) => <td key={m} className="au-num">{eur(x)}</td>)}<td className="au-num">{eur(f.total)}</td></tr>
                    : <tr key={`t${i}`}><th colSpan={14} style={{ textAlign: 'left' }}>{f[0]}</th></tr>)}
                </tbody></table></div>
            )}
          </div>
          <aside className="au-lado" aria-label="Notas">
            {tipo === 'resultados' && e.datos && (
              <div><h2>Meses de actividad {anio}</h2>
                {e.datos.actividades.map((a) => <div className="au-lr" key={a.id}><span>{a.numero ? `${a.numero} · ` : ''}{a.descripcion}</span><b>{textoMeses(mesesDeActividad(a, anio))}</b></div>)}
                <p className="au-nota">Por la fecha de inicio y de fin de cada actividad.</p></div>
            )}
            <p className="au-nota">Sale de los libros de ingresos y de gastos: las mismas anotaciones que el 130. {tipo === 'resultados' ? 'Ingresos (casilla 01, con suplidos) menos gastos (casilla 02), sin el 5 % de difícil justificación. Una línea por concepto y mes, como ERP10; la amortización se reparte en los tres meses de su trimestre y las existencias van el 31/12.' : ''}</p>
          </aside>
        </div>
      </section>
    </div>
  )
}

function useLeerGrupos(): { gruposI: Grupo[] | null; gruposG: Grupo[] | null } {
  const g = useLeer<{ i: Grupo[]; g: Grupo[] }>(async () => ({ i: await leerGrupos('ingresos'), g: await leerGrupos('gastos') }), 'listado:grupos')
  return { gruposI: g.datos?.i ?? null, gruposG: g.datos?.g ?? null }
}
