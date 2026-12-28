// src/modules/conta/estimacion/LibroEstimacionPage.tsx
//
// AUT1 · Contabilidad › Listados › Libros contables › «Ingresos» y «Gastos» de un autónomo en estimación (maqueta aprobada,
// #libro-ingresos y #libro-gastos): el año, el trimestre (1T–4T), «Acumulado al trimestre» o «Solo el trimestre» y la
// actividad; la tabla del libro (N.º, Fecha, N.º factura, Cliente/Proveedor, N.I.F., Act., Grupo, Base, I.V.A., Retención,
// Total) y, a la derecha, los totales por grupo y por trimestre. Salida en PDF y Excel (como ERP10). Las facturas emitidas
// salen de Facturación de Sumied; las recibidas, de las aprobadas; los otros, de «Otros ingresos / gastos».
// Una fila sin grupo sale igual, en rojo, y cuenta (regla 7). Lo que está por revisar no entra y se dice.

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, FileDown, FileSpreadsheet } from 'lucide-react'
import { rutaConta, CONTA } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { excelTabla } from '@/modules/conta/libros/exportar'
import { leerEmitidas, leerGruposPuestos, leerOtros, leerRecibidas } from '@/modules/conta/services/estimacionService'
import { leerBienes, leerExistencias, leerPersonal } from '@/modules/conta/services/bienesService'
import { anotacionesExistencias } from './existencias'
import { anotacionesAmortizacion, anotacionesPersonal, type Bien, type Personal } from './bienes'
import {
  TITULO_LIBRO, armarLibro, columnasLibro, eur, fechaEs, filasExcel, limitesTrimestre, textoIvaAparte, textoPeriodo,
  type ModoTrimestre, type TipoLibro, type Trimestre,
} from './libro'
import { pdfLibro } from './pdfLibro'
import { POR_ASIGNAR } from './actividad'
import { esEstimacion, textoRegimen } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import { hastaLoComputable } from './hastaLoComputable'
import './estimacion.css'

export default function LibroEstimacionPage({ tipo }: { tipo: TipoLibro }) {
  const e = useEstimacion(tipo)
  const navegar = useNavigate()
  const hoy = hoyTrimestre(hoyEnMadrid())
  const [anio, setAnio] = useState(hoy.anio)
  const [t, setT] = useState<Trimestre>(hoy.trimestre)
  const [modo, setModo] = useState<ModoTrimestre>('acumulado')
  const [actividad, setActividad] = useState<string>('')
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const { desde, hasta } = limitesTrimestre(anio, t, modo)

  const apuntes = useLeer(e.accountId && e.companyId && e.datos ? async () => {
    const a = e.accountId!, c = e.companyId!
    if (tipo === 'ingresos') {
      // Lo guardado, solo de las facturas del periodo (sin ids leía todas las emitidas de ERP10 desde 2018).
      const [facturas, otros, existencias] = await Promise.all([leerEmitidas(a, c, desde, hasta), leerOtros(a, c, 'ingreso', desde, hasta), leerExistencias(a, c, desde, hasta)])
      const puestos = await leerGruposPuestos(a, c, 'emitida', facturas.map((x) => x.id))
      return { facturas, otros, puestos, bienes: [] as Bien[], personal: [] as Personal[], existencias }
    }
    // REC1 · Las recibidas sin guardar (leídas del PDF, de Compras) son propuestas: el libro las cuenta aparte y no las anota.
    // BIE1 · Y lo que no sale de un documento: la amortización calculada desde Inmovilizado (grupos 22 y 23, al final de cada
    // trimestre) y el personal de cada mes (grupos 04–09).
    const [facturas, otros, puestos, bienes, personal, existencias] = await Promise.all([leerRecibidas(a, c, desde, hasta), leerOtros(a, c, 'gasto', desde, hasta), leerGruposPuestos(a, c, 'recibida'),
      leerBienes(a, c), leerPersonal(a, c, desde, hasta), leerExistencias(a, c, desde, hasta)])
    return { facturas, otros, puestos, bienes: bienes.bienes, personal, existencias }
  } : null, `${e.companyId}:libro:${tipo}:${desde}:${hasta}:${e.datos ? 'si' : 'no'}`)

  const libro = useMemo(() => (e.datos && apuntes.datos ? armarLibro({
    tipo, facturas: apuntes.datos.facturas, otros: apuntes.datos.otros, puestos: apuntes.datos.puestos,
    actividades: e.datos.actividades, reglas: e.datos.reglas, grupos: e.datos.grupos, actividad: actividad || null,
    extras: [...anotacionesExistencias(apuntes.datos.existencias, tipo, desde, hasta), ...(tipo === 'gastos' ? [
      ...anotacionesPersonal(apuntes.datos.personal, desde, hasta),
      ...anotacionesAmortizacion(apuntes.datos.bienes, anio, modo === 'acumulado' ? ([1, 2, 3, 4] as Trimestre[]).filter((q) => q <= t) : [t], hoy.anio, e.datos.reglas.actividadPorDefecto?.id ?? null),
    ] : [])],
  }) : null), [e.datos, apuntes.datos, tipo, actividad, desde, hasta, anio, modo, t, hoy.anio])

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que={TITULO_LIBRO[tipo]} />

  const titulo = TITULO_LIBRO[tipo]
  const empresa = e.empresa?.razonSocial ?? e.empresa?.nombre ?? ''
  const numAct = new Map((e.datos?.actividades ?? []).map((a) => [a.id, a.id === e.datos?.reglas.actividadPorDefecto?.id ? e.datos.reglas.actividadPorDefecto.numero : a.numero]))
  const actividadesConNumero = (e.datos?.actividades ?? []).map((a) => ({ ...a, numero: numAct.get(a.id) ?? a.numero }))
  const periodo = textoPeriodo(anio, t, modo)
  const fichero = `${tipo === 'ingresos' ? 'libro-de-ingresos' : 'libro-de-gastos'}-${anio}-${t}T${modo === 'acumulado' ? '-acumulado' : ''}`

  const bajarExcel = () => {
    if (!libro) return
    const ok = excelTabla(`${fichero}.xlsx`, titulo, columnasLibro(tipo), filasExcel(libro, actividadesConNumero))
    setAviso(ok ? { tono: 'ok', texto: `Descargado ${fichero}.xlsx: ${libro.totales.n} anotaciones, base ${eur(libro.totales.base)} €, I.V.A. ${eur(libro.totales.iva)} €, retención ${eur(libro.totales.retencion)} €.` }
      : { tono: 'mal', texto: 'No hay nada que bajar en este periodo: el libro está vacío.' })
  }
  const bajarPdf = () => {
    if (!libro) return
    const ok = pdfLibro(`${fichero}.pdf`, { titulo, empresa, periodo, libro, actividades: actividadesConNumero })
    setAviso(ok ? { tono: 'ok', texto: `Descargado ${fichero}.pdf: ${libro.totales.n} anotaciones y los totales por grupo.` }
      : { tono: 'mal', texto: 'No hay nada que bajar en este periodo: el libro está vacío.' })
  }

  // El N.º de cada anotación, como la maqueta: las facturas, 1, 2, 3…; los otros, «O-» y su número. GRP1: una factura
  // repartida en varios grupos lleva un solo número y cada línea su parte («4/1», «4/2»).
  let k = 0
  // BIE1 · La amortización calculada y el personal no son documentos: sin número («—»), como la maqueta.
  const numeros = (libro?.anotaciones ?? []).map((a) => (a.origen === 'amortizacion' || a.origen === 'personal' || a.origen === 'existencias' ? '—' : a.origen === 'otro' ? `O-${a.numero}` : a.parte ? `${a.parte.i === 1 ? ++k : k}/${a.parte.i}` : String(++k)))

  return (
    <div className="au" data-llena="si" data-prueba={`libro-${tipo}`}>
      <section className="au-ventana" aria-label={titulo}>
        <header className="au-cab au-libro-cab">
          <h1>{titulo}</h1>
          <span className="au-sepv" />
          <div className="au-seg" role="group" aria-label="Libro">
            <button type="button" aria-pressed={tipo === 'ingresos'} onClick={() => navegar(rutaConta(CONTA.rutas.estLibroIngresos))}>Ingresos</button>
            <button type="button" aria-pressed={tipo === 'gastos'} onClick={() => navegar(rutaConta(CONTA.rutas.estLibroGastos))}>Gastos</button>
          </div>
          <span className="au-esp" />
          <button type="button" className="au-hb" onClick={bajarPdf} disabled={!libro}><FileDown aria-hidden /> PDF</button>
          <button type="button" className="au-hb" onClick={bajarExcel} disabled={!libro}><FileSpreadsheet aria-hidden /> Excel</button>
          <button type="button" className="au-hb" data-tipo="pri" title="Formato AEAT: el libro registro unificado de I.V.A. e I.R.P.F." onClick={() => navegar(rutaConta(tipo === 'ingresos' ? CONTA.rutas.estRegistroVentas : CONTA.rutas.estRegistroCompras))}><Download aria-hidden /> Formato AEAT</button>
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
              <select className="au-control" aria-label="Actividad" value={actividad} onChange={(x) => setActividad(x.target.value)}>
                <option value="">Todas las actividades</option>
                {actividadesConNumero.map((a) => <option key={a.id} value={a.id}>{a.numero ? `${a.numero} · ` : ''}{a.descripcion}</option>)}
              </select>
              <span className="au-nota">{fechaEs(desde)} – {fechaEs(hasta)}</span>
            </div>
            {aviso && <div className="au-caja au-resultado" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
            {apuntes.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{apuntes.error}</div></div>}
            <div className="au-tabla-scroll">
              <table className="au-libro">
                <thead><tr>{columnasLibro(tipo).map((c, i) => <th key={c} className={i >= 7 || i === 0 ? 'au-num' : undefined}>{c}</th>)}</tr></thead>
                <tbody>
                  {!libro && !apuntes.error && <tr><td colSpan={11} className="au-vacia">Leyendo el libro…</td></tr>}
                  {libro && libro.anotaciones.length === 0 && <tr><td colSpan={11} className="au-vacia">Sin anotaciones en {periodo}.</td></tr>}
                  {libro?.anotaciones.map((a, i) => (
                    <tr key={a.id}>
                      <td className="au-num" title={a.origen === 'otro' ? (tipo === 'ingresos' ? 'Otro ingreso' : 'Otro gasto') : undefined}>{numeros[i]}</td>
                      <td>{fechaEs(a.fecha)}</td>
                      <td>{a.origen === 'otro' ? '—' : a.numero}</td>
                      <td className="au-corta" title={a.origen === 'amortizacion' ? a.concepto : a.tercero || a.concepto}>{a.origen === 'amortizacion'
                        ? <span className="au-chip" data-tono="az">Calculada desde Inmovilizado</span>
                        : a.tercero || a.concepto}</td>
                      <td>{a.nif}</td>
                      <td className="au-num" title={a.actividadDe && a.actividadDe !== 'guardada' ? `${a.actividadId ? 'Propuesta por Sumied' : POR_ASIGNAR}: ${a.actividadDe}` : undefined}>
                        {!a.actividadId && (a.origen === 'emitida' || a.origen === 'recibida') ? <span className="au-chip" data-tono="rev">Por asignar</span> : (a.actividadId && numAct.get(a.actividadId)) ?? ''}</td>
                      <td title={a.parte ? `${a.grupoDe}: línea ${a.parte.i} de ${a.parte.n}` : a.grupoDe}>{a.grupo ?? <span className="au-chip" data-tono="mal">Sin grupo</span>}</td>
                      <td className="au-num">{eur(a.base)}</td>
                      <td className="au-num">{a.iva ? eur(a.iva) : ''}</td>
                      <td className="au-num">{a.retencion ? eur(a.retencion) : ''}</td>
                      <td className="au-num">{eur(a.total)}</td>
                    </tr>
                  ))}
                  {libro && libro.anotaciones.length > 0 && (
                    <tr className="au-tot">
                      <td colSpan={7}>Total · {libro.totales.n} {libro.totales.n === 1 ? 'anotación' : 'anotaciones'}</td>
                      <td className="au-num">{eur(libro.totales.base)}</td>
                      <td className="au-num">{eur(libro.totales.iva)}</td>
                      <td className="au-num">{eur(libro.totales.retencion)}</td>
                      <td className="au-num">{eur(libro.totales.total)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <aside className="au-lado" aria-label="Totales por grupo">
            <h2>Totales por grupo</h2>
            <div>
              {libro?.porGrupo.filter((g) => g.n > 0).map((g) => (
                <div className="au-lr" key={g.grupo ?? 'sin'}>
                  <span>{g.grupo ? `${g.grupo} · ${g.descripcion}` : 'Sin grupo'}{g.noComputa && <span className="au-chip" data-tono="gris" style={{ marginLeft: 6 }}>no computa</span>}</span>
                  <b>{eur(g.base)}</b>
                </div>
              ))}
              {libro && <div className="au-lr" data-tot="si"><span>Total {tipo}</span><b>{eur(libro.totales.base)}</b></div>}
              {/* COM1 · El I.V.A. que no se deduce va al gasto en su grupo (19), y el de las ventas de quien no deduce, al ingreso (06, VEN1), sin base: se dice aparte para que lo de arriba sume su total. */}
              {libro?.porGrupo.filter((g) => g.computa !== g.base).map((g) => (
                <div className="au-lr" key={`gasto-${g.grupo ?? 'sin'}`} data-prueba="iva-al-gasto">
                  <span>{textoIvaAparte(tipo)}{g.grupo ? ` (grupo ${g.grupo})` : ''}</span><b>{eur(g.computa - g.base)}</b>
                </div>
              ))}
              {/* Regla 9 · Del total de arriba a lo computable, línea a línea: suplidos, lo que no va al 130 y el resultado. */}
              {libro && (() => {
                const c = hastaLoComputable(libro)
                return c.suplidos === 0 && c.fuera === 0 && libro.computable === libro.totales.base ? null : <>
                  {c.suplidos !== 0 && <div className="au-lr"><span>Suplidos, además</span><b>{eur(c.suplidos)}</b></div>}
                  {c.fuera !== 0 && <div className="au-lr"><span>Se resta lo que no va al 130 (grupos sin casilla del 130 o sin grupo)</span><b>{eur(-c.fuera)}</b></div>}
                  <div className="au-lr" data-tot="si" data-prueba="libro-computable"><span>{tipo === 'ingresos' ? 'Ingresos computables' : 'Gastos deducibles'}</span><b>{eur(libro.computable)}</b></div>
                </>
              })()}
            </div>
            {libro && libro.porTrimestre.length > 1 && (
              <div>
                <h2>Por trimestre</h2>
                {libro.porTrimestre.map((q) => <div className="au-lr" key={q.trimestre}><span>{q.trimestre}T</span><b>{eur(q.base)}</b></div>)}
              </div>
            )}
            {libro && libro.propuestas.n > 0 && (
              <div className="au-caja" data-tono="prop" data-prueba="libro-propuestas"><span className="au-ic">S</span>
                <div><b>{libro.propuestas.n} {libro.propuestas.n === 1 ? 'factura propuesta' : 'facturas propuestas'} por Sumied</b> aún sin guardar ({eur(libro.propuestas.base)} € de base). Entran en el libro al guardarlas.{' '}
                  <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(tipo === 'ingresos' ? CONTA.rutas.estExpedidas : CONTA.rutas.estRecibidas))}>Revisarlas</button></div>
              </div>
            )}
            {libro && libro.porAsignar.n > 0 && (
              <div className="au-caja" data-tono="rev" data-prueba="libro-por-asignar"><span className="au-ic">!</span>
                <div><b>{libro.porAsignar.n} {libro.porAsignar.n === 1 ? 'factura' : 'facturas'} con la actividad por asignar</b> ({eur(libro.porAsignar.base)} € de base): están en el libro y en el 130, pero no en el libro de ninguna actividad.{' '}
                  <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(tipo === 'ingresos' ? CONTA.rutas.estExpedidas : CONTA.rutas.estRecibidas))}>Asignarlas</button></div>
              </div>
            )}
            {libro && libro.sinGrupo > 0 && (
              <div className="au-caja" data-tono="mal"><span className="au-ic">!</span>
                <div><b>{libro.sinGrupo} {libro.sinGrupo === 1 ? 'anotación sin grupo' : 'anotaciones sin grupo'}</b>: salen en el libro y no cuentan en ninguna casilla. Pónselo en «{tipo === 'ingresos' ? 'Facturas expedidas' : 'Facturas recibidas'}» o en la actividad.</div>
              </div>
            )}
            {libro && (
              <div className="au-caja" data-tono="info"><span className="au-ic">i</span>
                <div>{tipo === 'ingresos' ? 'Ingresos computables' : 'Gastos deducibles'} del periodo: <b>{eur(libro.computable)} €</b> (los grupos que van a la casilla {tipo === 'ingresos' ? '01' : '02'} del 130{tipo === 'gastos' ? ', sin la difícil justificación' : ''}).{' '}
                  <button type="button" className="au-enlace" onClick={() => navegar(`${rutaConta(CONTA.rutas.estModelo130)}?anio=${anio}&t=${t}`)}>Ver el 130</button></div>
              </div>
            )}
            {libro && tipo === 'gastos' && libro.amortizacionCalculada > 0 && (
              <div className="au-caja" data-tono="ok" data-prueba="libro-amortizacion"><span className="au-ic">✓</span>
                <div>La amortización ({eur(libro.amortizacionCalculada)} €) sale de las fichas de <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.estInmovilizado))}>Inmovilizado</button>: es la misma del{' '}
                  <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.estLibroBienes))}>libro de bienes de inversión</button>.</div>
              </div>
            )}
            {e.datos && <p className="au-nota">{textoRegimen(e.datos.regimen)} · la fecha de cada anotación es la de la factura.</p>}
          </aside>
        </div>
      </section>
    </div>
  )
}
