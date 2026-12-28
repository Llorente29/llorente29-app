// src/modules/conta/estimacion/LibroBienesPage.tsx
//
// BIE1 (14/12) · Contabilidad › Listados › Libros contables › «Bienes inversión» (y en Favoritos) de un autónomo en estimación,
// fiel a la maqueta aprobada (autónomos, #libro-bienes): la empresa, la actividad, el ejercicio y «Hasta» 1T–4T; el libro
// (N.º, Fecha, Descripción, Proveedor, Factura, Act., Precio, V. residual, Coef., Años ant., Ejercicio, Acumulada, Pendiente)
// con su total; y a la derecha el CUADRE: la amortización del año hasta el trimestre es la misma que la ficha de Inmovilizado
// y que el grupo 22 (y 23) del libro de gastos. El cuadre se mide de verdad: se arma el libro de gastos con sus facturas y sus
// otros gastos; si lleva además documentos en los grupos 22 o 23, lo dice (se contaría dos veces). Excel y PDF, como ERP10.

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileDown, FileSpreadsheet, Mail, Monitor, Printer } from 'lucide-react'
import { jsPDF } from 'jspdf'
import { rutaConta, CONTA } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { excelTabla } from '@/modules/conta/libros/exportar'
import { leerGruposPuestos, leerOtros, leerRecibidas } from '@/modules/conta/services/estimacionService'
import { leerBienes } from '@/modules/conta/services/bienesService'
import { acumuladaAlTrimestre, amortizadoAntes, anotacionesAmortizacion, baseAmortizable, pctTexto, type Bien } from './bienes'
import { armarLibro, eur, fechaEs, limitesTrimestre, type Trimestre } from './libro'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import { letrasSeguras } from '../../../../supabase/functions/_shared/pdfLetras'
import './estimacion.css'
import './bienes.css'

const COLUMNAS = ['N.º', 'Fecha', 'Descripción', 'Proveedor', 'Factura', 'Act.', 'Precio', 'V. residual', 'Coef.', 'Años ant.', 'Ejercicio', 'Acumulada', 'Pendiente']

export default function LibroBienesPage() {
  const e = useEstimacion('gastos')
  const navegar = useNavigate()
  const hoy = hoyTrimestre(hoyEnMadrid())
  const [anio, setAnio] = useState(hoy.anio)
  const [t, setT] = useState<Trimestre>(hoy.trimestre)
  const [actividad, setActividad] = useState('')
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const { desde, hasta } = limitesTrimestre(anio, t, 'acumulado')

  const r = useLeer(e.accountId && e.companyId && e.datos ? async () => {
    const a = e.accountId!, c = e.companyId!
    const [b, facturas, otros, puestos] = await Promise.all([leerBienes(a, c), leerRecibidas(a, c, desde, hasta), leerOtros(a, c, 'gasto', desde, hasta), leerGruposPuestos(a, c, 'recibida')])
    return { bienes: b.bienes, facturas, otros, puestos }
  } : null, `${e.companyId}:libro-bienes:${desde}:${hasta}:${e.datos ? 'si' : 'no'}`)

  const porDefecto = e.datos?.reglas.actividadPorDefecto?.id ?? null
  const datos = useMemo(() => {
    if (!r.datos || !e.datos) return null
    const enAct = (b: Bien) => !actividad || (b.actividadId ?? porDefecto) === actividad
    const bienes = r.datos.bienes.filter((b) => enAct(b) && b.fechaFuncionamiento <= hasta)
    const filas = bienes.map((b) => {
      const antes = amortizadoAntes(b, anio, hoy.anio)
      const ej = acumuladaAlTrimestre(b, anio, t, hoy.anio)
      return { b, antes, ej, acumulada: antes + ej, pendiente: baseAmortizable(b) - antes - ej }
    })
    const suma = (k: 'antes' | 'ej' | 'acumulada' | 'pendiente') => filas.reduce((s, f) => s + f[k], 0)
    // El libro de gastos acumulado al trimestre, con la amortización calculada: su grupo 22 + 23 es el cuadre.
    const trimestres = ([1, 2, 3, 4] as Trimestre[]).filter((q) => q <= t)
    const libro = armarLibro({ tipo: 'gastos', facturas: r.datos.facturas, otros: r.datos.otros, puestos: r.datos.puestos, actividades: e.datos.actividades, reglas: e.datos.reglas,
      grupos: e.datos.grupos, actividad: actividad || null, extras: anotacionesAmortizacion(r.datos.bienes, anio, trimestres, hoy.anio, porDefecto) })
    const g2223 = libro.porGrupo.filter((g) => g.grupo === '22' || g.grupo === '23').reduce((s, g) => s + g.base, 0)
    return { filas, precio: filas.reduce((s, f) => s + f.b.precio, 0), residual: filas.reduce((s, f) => s + f.b.valorResidual, 0), antes: suma('antes'), ej: suma('ej'), acumulada: suma('acumulada'), pendiente: suma('pendiente'), g2223, calculada: libro.amortizacionCalculada }
  }, [r.datos, e.datos, actividad, porDefecto, hasta, anio, t, hoy.anio])

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que="El libro de bienes de inversión" />

  const actividades = e.datos?.actividades ?? []
  const numAct = (id: string | null) => { const a = actividades.find((x) => x.id === (id ?? porDefecto)); return a ? (a.id === porDefecto ? e.datos!.reglas.actividadPorDefecto!.numero : a.numero) : null }
  const empresa = e.empresa?.razonSocial ?? e.empresa?.nombre ?? ''
  const fichero = `libro-de-bienes-de-inversion-${anio}-hasta-${t}T`
  const filasTexto = (datos?.filas ?? []).map((f) => [f.b.codigo, fechaEs(f.b.fechaFuncionamiento), f.b.descripcion, f.b.proveedor ?? '', f.b.facturaCompra ?? '', numAct(f.b.actividadId) ?? '',
    eur(f.b.precio), eur(f.b.valorResidual), pctTexto(f.b.porcentaje), eur(f.antes), eur(f.ej), eur(f.acumulada), eur(f.pendiente)])
  const bajarExcel = () => {
    if (!datos) return
    const ok = excelTabla(`${fichero}.xlsx`, 'Bienes de inversión', COLUMNAS, datos.filas.map((f) => [f.b.codigo, fechaEs(f.b.fechaFuncionamiento), f.b.descripcion, f.b.proveedor ?? '', f.b.facturaCompra ?? '',
      numAct(f.b.actividadId) ?? '', f.b.precio / 100, f.b.valorResidual / 100, f.b.porcentaje ?? 0, f.antes / 100, f.ej / 100, f.acumulada / 100, f.pendiente / 100]))
    setAviso(ok ? { tono: 'ok', texto: `Descargado ${fichero}.xlsx: ${datos.filas.length} bienes, amortización de ${anio} hasta el ${t}T ${eur(datos.ej)} €.` } : { tono: 'mal', texto: 'No hay nada que bajar: el libro está vacío.' })
  }
  const bajarPdf = () => {
    if (!datos || !datos.filas.length) { setAviso({ tono: 'mal', texto: 'No hay nada que bajar: el libro está vacío.' }); return }
    const doc = letrasSeguras(new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }))
    const w = [10, 20, 52, 50, 24, 9, 20, 18, 12, 18, 18, 18, 18], der = [true, false, false, false, false, true, true, true, true, true, true, true, true]
    const m = 12, ancho = doc.internal.pageSize.getWidth()
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text('Libro de bienes de inversión', m, 14)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(`${empresa} · ${anio} · amortización hasta el ${t}.º trimestre`, m, 19)
    let y = 28
    const fila = (v: (string | number)[], negrita = false) => { doc.setFont('helvetica', negrita ? 'bold' : 'normal'); let x = m
      v.forEach((c, k) => { doc.text(doc.splitTextToSize(String(c), w[k] - 1.5)[0] ?? '', der[k] ? x + w[k] - 1 : x, y, { align: der[k] ? 'right' : 'left' }); x += w[k] }); y += 5 }
    doc.setFontSize(7.5); fila(COLUMNAS.map((c) => c.toUpperCase()), true); doc.line(m, y - 3, ancho - m, y - 3); doc.setFontSize(8)
    filasTexto.forEach((f) => fila(f))
    fila(['', '', `Total · ${datos.filas.length}`, '', '', '', eur(datos.precio), eur(datos.residual), '', eur(datos.antes), eur(datos.ej), eur(datos.acumulada), eur(datos.pendiente)], true)
    doc.save(`${fichero}.pdf`)
    setAviso({ tono: 'ok', texto: `Descargado ${fichero}.pdf: ${datos.filas.length} bienes y su total.` })
  }
  const cuadra = datos ? datos.g2223 === datos.ej : true

  return (
    <div className="au" data-llena="si" data-prueba="libro-bienes">
      <section className="au-ventana" aria-label="Libro de bienes de inversión">
        <header className="au-cab au-libro-cab">
          <h1>Libro de bienes de inversión</h1>
          <span className="au-sepv" />
          <span className="au-esp" />
          <button type="button" className="au-hb" aria-pressed="true" disabled title="Ya lo estás viendo en pantalla"><Monitor aria-hidden /> Pantalla</button>
          <button type="button" className="au-hb" onClick={() => window.print()} disabled={!datos}><Printer aria-hidden /> Imprimir</button>
          <button type="button" className="au-hb" onClick={bajarPdf} disabled={!datos}><FileDown aria-hidden /> PDF</button>
          <button type="button" className="au-hb" onClick={bajarExcel} disabled={!datos}><FileSpreadsheet aria-hidden /> Excel</button>
          <button type="button" className="au-hb" disabled title="Mandarlo por correo: aún no está en Sumied"><Mail aria-hidden /> Correo</button>
        </header>
        <div className="au-cuerpo">
          <div className="au-principal">
            <div className="au-filtros au-bienes-filtros">
              <div className="au-campo" style={{ width: 330 }}><span>Empresa</span><div className="au-cc" data-gris="si"><span className="au-nombre">{empresa}</span></div></div>
              <label className="au-campo" style={{ width: 200 }}><span>Actividad</span>
                <select className="au-control" aria-label="Actividad" value={actividad} onChange={(x) => setActividad(x.target.value)}>
                  <option value="">Todas las actividades</option>
                  {actividades.map((a) => <option key={a.id} value={a.id}>{numAct(a.id) ? `${numAct(a.id)} · ` : ''}{a.descripcion}</option>)}
                </select></label>
              <label className="au-campo" style={{ width: 80 }}><span>Ejercicio</span><input className="au-control" type="number" aria-label="Ejercicio" value={anio} min={2000} max={2100} onChange={(x) => setAnio(Number(x.target.value) || hoy.anio)} /></label>
              <div className="au-campo"><span>Hasta</span>
                <div className="au-seg" role="group" aria-label="Hasta el trimestre">
                  {([1, 2, 3, 4] as Trimestre[]).map((q) => <button key={q} type="button" aria-pressed={t === q} onClick={() => setT(q)}>{q}T</button>)}
                </div></div>
            </div>
            {aviso && <div className="au-caja au-resultado" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
            {r.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
            <div className="au-tabla-scroll">
              <table className="au-libro">
                <thead><tr>{COLUMNAS.map((c, k) => <th key={c} className={k === 0 || k >= 5 ? 'au-num' : undefined}>{c}</th>)}</tr></thead>
                <tbody>
                  {!datos && !r.error && <tr><td colSpan={13} className="au-vacia">Leyendo el libro…</td></tr>}
                  {datos && datos.filas.length === 0 && <tr><td colSpan={13} className="au-vacia">Sin bienes de inversión en {anio}. Se dan de alta en <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.estInmovilizado))}>Inmovilizado</button>.</td></tr>}
                  {datos?.filas.map((f) => (
                    <tr key={f.b.id}>
                      <td className="au-num">{f.b.codigo}</td><td>{fechaEs(f.b.fechaFuncionamiento)}</td><td className="au-corta" title={f.b.descripcion}>{f.b.descripcion}</td>
                      <td className="au-corta au-bienes-prov" title={f.b.proveedor ?? ''}>{f.b.proveedor ?? ''}</td><td>{f.b.facturaCompra ?? ''}</td><td className="au-num">{numAct(f.b.actividadId) ?? ''}</td>
                      <td className="au-num">{eur(f.b.precio)}</td><td className="au-num">{eur(f.b.valorResidual)}</td><td className="au-num">{pctTexto(f.b.porcentaje)}</td>
                      <td className="au-num">{eur(f.antes)}</td><td className="au-num">{eur(f.ej)}</td><td className="au-num">{eur(f.acumulada)}</td><td className="au-num">{eur(f.pendiente)}</td>
                    </tr>
                  ))}
                  {datos && datos.filas.length > 0 && (
                    <tr className="au-tot">
                      <td colSpan={6}>Total · amortización hasta el {t}.º trimestre de {anio}</td>
                      <td className="au-num">{eur(datos.precio)}</td><td className="au-num">{eur(datos.residual)}</td><td />
                      <td className="au-num">{eur(datos.antes)}</td><td className="au-num">{eur(datos.ej)}</td><td className="au-num">{eur(datos.acumulada)}</td><td className="au-num">{eur(datos.pendiente)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <aside className="au-lado au-bienes-lado" aria-label="Cuadre">
            <h2>Cuadre</h2>
            {datos && (cuadra
              ? <div className="au-caja" data-tono="ok" data-prueba="cuadre"><span className="au-ic">✓</span>
                <div>Amortización de {anio} hasta el {t}T: <b>{eur(datos.ej)} €</b>. Es lo mismo que la ficha de{' '}
                  <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.estInmovilizado))}>Inmovilizado</button> y que el grupo 22 del{' '}
                  <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.estLibroGastos))}>libro de gastos</button> ({eur(datos.g2223)} €).</div></div>
              : <div className="au-caja" data-tono="rev" data-prueba="cuadre"><span className="au-ic">!</span>
                <div>Amortización de {anio} hasta el {t}T: <b>{eur(datos.ej)} €</b>, pero el grupo 22 y 23 del{' '}
                  <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.estLibroGastos))}>libro de gastos</button> suma {eur(datos.g2223)} €: lleva {eur(datos.g2223 - datos.calculada)} € de facturas u otros gastos en esos grupos, además de la amortización de las fichas. Se cuenta dos veces. Lo de ERP10 se queda tal cual (Julio, 14/12): esto es solo para que se sepa.</div></div>)}
            {datos && <>
              <div className="au-lr"><span>Elementos</span><b>{datos.filas.length}</b></div>
              <div className="au-lr"><span>Precio de adquisición</span><b>{eur(datos.precio)}</b></div>
              <div className="au-lr"><span>Amortizado hasta {anio - 1}</span><b>{eur(datos.antes)}</b></div>
              <div className="au-lr"><span>Amortizado en {anio}</span><b>{eur(datos.ej)}</b></div>
              {datos.residual !== 0 && <div className="au-lr" data-prueba="bienes-residual"><span>Valor residual (no se amortiza)</span><b>{eur(datos.residual)}</b></div>}
              <div className="au-lr" data-tot="si"><span>Pendiente</span><b>{eur(datos.pendiente)}</b></div>
            </>}
          </aside>
        </div>
      </section>
    </div>
  )
}
