// src/modules/conta/estimacion/RegistroEstimacionPage.tsx
//
// LIB2 (19/12) · Contabilidad › Listados › Libros registro › «Ventas e ingresos» y «Compras y gastos» de un autónomo en
// estimación (estaban apagados): los libros registro de la AEAT con los libros de Sumied (las mismas anotaciones que el 130 y
// los libros de ingresos y de gastos). Cada pantalla enseña su hoja, la baja sola o baja el «Formato AEAT» entero (EXPEDIDAS y
// RECIBIDAS, el que ya tienen las sociedades). Una fila sin NIF o sin número sale igual, avisada (regla 7).

import { useMemo, useState } from 'react'
import { FileSpreadsheet, Download } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { excelAeat, excelLibroExpedidas, excelLibroRecibidas } from '@/modules/conta/libros/exportar'
import { faltaParaCompletar, nombreFichero } from '@/modules/conta/lib/libroRegistro'
import { datosFiscales } from '@/modules/conta/services/librosService'
import { leerEmitidas, leerGrupos, leerGruposPuestos, leerOtros, leerRecibidas } from '@/modules/conta/services/estimacionService'
import { armarLibro, eur, fechaEs, limitesTrimestre, textoPeriodo, type Grupo, type ModoTrimestre, type Trimestre } from './libro'
import { anotacionesAeat } from './formatoAeat'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import './estimacion.css'

export type TipoRegistro = 'ventas' | 'compras'
const TITULO: Record<TipoRegistro, string> = { ventas: 'Libro registro de ventas e ingresos', compras: 'Libro registro de compras y gastos' }

export default function RegistroEstimacionPage({ tipo }: { tipo: TipoRegistro }) {
  const e = useEstimacion('ingresos')
  const hoy = hoyTrimestre(hoyEnMadrid())
  const [anio, setAnio] = useState(hoy.anio)
  const [t, setT] = useState<Trimestre>(hoy.trimestre)
  const [modo, setModo] = useState<ModoTrimestre>('acumulado')
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const { desde, hasta } = limitesTrimestre(anio, t, modo)

  const datos = useLeer(e.accountId && e.companyId && e.datos ? async () => {
    const a = e.accountId!, c = e.companyId!
    const [facturas, otrosI, recibidas, otrosG, puestosG, gruposI, gruposG, fiscal] = await Promise.all([
      leerEmitidas(a, c, desde, hasta), leerOtros(a, c, 'ingreso', desde, hasta), leerRecibidas(a, c, desde, hasta), leerOtros(a, c, 'gasto', desde, hasta), leerGruposPuestos(a, c, 'recibida'),
      leerGrupos('ingresos'), leerGrupos('gastos'), datosFiscales(c)])
    const puestosI = await leerGruposPuestos(a, c, 'emitida', facturas.map((x) => x.id))
    return { facturas, otrosI, puestosI, recibidas, otrosG, puestosG, gruposI: gruposI as Grupo[], gruposG: gruposG as Grupo[], fiscal }
  } : null, `${e.companyId}:registro:${desde}:${hasta}:${e.datos ? 'si' : 'no'}`)

  const anot = useMemo(() => {
    if (!e.datos || !datos.datos) return null
    const d = datos.datos
    const base = { actividades: e.datos.actividades, reglas: e.datos.reglas, actividad: null }
    const ing = armarLibro({ ...base, tipo: 'ingresos', facturas: d.facturas, otros: d.otrosI, puestos: d.puestosI, grupos: d.gruposI })
    const gas = armarLibro({ ...base, tipo: 'gastos', facturas: d.recibidas, otros: d.otrosG, puestos: d.puestosG, grupos: d.gruposG })
    return { exp: anotacionesAeat(ing, d.facturas, e.datos.actividades), rec: anotacionesAeat(gas, d.recibidas, e.datos.actividades) }
  }, [e.datos, datos.datos])

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que={TITULO[tipo]} />

  const filas = anot ? (tipo === 'ventas' ? anot.exp : anot.rec) : []
  const porCompletar = filas.filter((a) => faltaParaCompletar(a).length > 0).length
  const periodo = textoPeriodo(anio, t, modo)
  const fiscal = datos.datos?.fiscal
  const nombre = fiscal?.nif ? nombreFichero(anio, fiscal.nif, fiscal.razon) : null
  const fichero = `${tipo === 'ventas' ? 'libro-registro-ventas' : 'libro-registro-compras'}-${anio}-${t}T${modo === 'acumulado' ? '-acumulado' : ''}.xlsx`

  const bajarHoja = () => {
    if (!anot) return
    const ok = tipo === 'ventas' ? excelLibroExpedidas(fichero, anot.exp) : excelLibroRecibidas(fichero, anot.rec)
    setAviso(ok ? { tono: 'ok', texto: `Descargado ${fichero}: ${filas.length} ${filas.length === 1 ? 'fila' : 'filas'} de ${periodo}.` } : { tono: 'mal', texto: 'No hay nada que bajar en este periodo.' })
  }
  const bajarFormato = () => {
    if (!anot) return
    if (!nombre) { setAviso({ tono: 'mal', texto: 'No se puede nombrar el fichero: la empresa no tiene NIF. Ponlo en Ajustes › Tu empresa.' }); return }
    const ok = excelAeat(nombre, anot.exp, anot.rec)
    setAviso(ok ? { tono: 'ok', texto: `Descargado ${nombre}: EXPEDIDAS ${anot.exp.length}, RECIBIDAS ${anot.rec.length}; ${periodo}. Sin hoja de bienes de inversión.` } : { tono: 'mal', texto: 'No hay nada que bajar en este periodo.' })
  }

  const rec = tipo === 'compras'
  return (
    <div className="au" data-llena="si" data-prueba={`registro-${tipo}`}>
      <section className="au-ventana" aria-label={TITULO[tipo]}>
        <header className="au-cab au-libro-cab">
          <h1>{TITULO[tipo]}</h1>
          <span className="au-esp" />
          <button type="button" className="au-hb" onClick={bajarHoja} disabled={!anot}><FileSpreadsheet aria-hidden /> Excel</button>
          <button type="button" className="au-hb" data-tipo="pri" onClick={bajarFormato} disabled={!anot}><Download aria-hidden /> Formato AEAT</button>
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
            {porCompletar > 0 && <div className="au-caja au-resultado" data-tono="mal" role="status"><span className="au-ic">!</span><div>{porCompletar} {porCompletar === 1 ? 'fila' : 'filas'} sin NIF o sin número: salen igual en el fichero, con huecos.</div></div>}
            {!anot && !datos.error && <p className="au-vacia">Leyendo los libros…</p>}
            {anot && (
              <div className="au-tabla-scroll"><table className="au-libro">
                <thead><tr><th>Fecha</th><th>N.º factura</th><th>Tipo</th><th>{rec ? 'Expedidor' : 'Destinatario'}</th><th>N.I.F.</th><th>Act.</th><th className="au-num">Base</th><th className="au-num">Tipo I.V.A.</th><th className="au-num">Cuota</th><th className="au-num">Total</th><th className="au-num">Retención</th></tr></thead>
                <tbody>
                  {filas.length === 0 && <tr><td colSpan={11} className="au-vacia">Sin facturas en {periodo}.</td></tr>}
                  {filas.map((f) => <tr key={f.id}><td>{fechaEs(f.issueDate)}</td><td>{f.number}</td><td>{f.invoiceType}</td><td className="au-corta">{f.counterpartName}</td><td>{f.counterpartTaxId}</td><td>{f.activityCode}{f.activityType}</td>
                    <td className="au-num">{eur(Math.round(f.taxBase * 100))}</td><td className="au-num">{f.taxRate ?? ''}</td><td className="au-num">{eur(Math.round(f.taxAmount * 100))}</td><td className="au-num">{eur(Math.round((f.total ?? 0) * 100))}</td><td className="au-num">{f.withholdingAmount != null ? eur(Math.round(f.withholdingAmount * 100)) : ''}</td></tr>)}
                </tbody></table></div>
            )}
          </div>
          <aside className="au-lado" aria-label="Notas">
            <p className="au-nota">Sale de los libros de ingresos y de gastos: las mismas anotaciones que el 130. Una fila por tipo de I.V.A. de cada factura. «Formato AEAT» baja las hojas EXPEDIDAS y RECIBIDAS del requerimiento; no lleva la hoja BIENES-INVERSIÓN (el inmovilizado del autónomo tiene su propio libro, en Listados › Bienes inversión).</p>
          </aside>
        </div>
      </section>
    </div>
  )
}
