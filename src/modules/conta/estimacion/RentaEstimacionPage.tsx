// src/modules/conta/estimacion/RentaEstimacionPage.tsx
//
// REN1 (19/12) · Obligaciones › Modelos › Renta › «Rendimiento para la Renta» de un autónomo en estimación directa: el
// apartado de actividades en estimación directa del modelo 100, casilla a casilla y por actividad, sacado de los MISMOS libros
// que el 130 del 4T (renta.ts). Cada casilla dice de qué grupos sale. A la derecha, el CUADRE con el 130 del 4T (REGLA 1:
// ingresos = su 01, gastos sin el 5 % = su 02 sin el 5 %), los avisos y lo que el libro lleva y no computa. Excel, como ERP10.
// Solo lee: no escribe nada (las casillas son la entrada del motor de Renta para la declaración del titular).

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, FileSpreadsheet, SendHorizontal } from 'lucide-react'
import { rutaConta, CONTA } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { excelTabla } from '@/modules/conta/libros/exportar'
import { leerAjustes130, leerLibros130, leerModelos } from '@/modules/conta/services/modelo130Service'
import { leerGrupos } from '@/modules/conta/services/estimacionService'
import { leerBienes } from '@/modules/conta/services/bienesService'
import { pasarLibrosALaRenta } from '@/modules/conta/services/rentaLibrosService'
import { amortizacionFichas, anotacionesAmortizacion } from './bienes'
import { eur } from './libro'
import { calcular130 } from './modelo130'
import { rendimientoRenta, TEXTO_CASILLA, type ActividadRenta } from './renta'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import './estimacion.css'

const CALCULADAS_SIMPLIFICADA = ['0180', '0218', '0221', '0222', '0223', '0224']
const CALCULADAS_NORMAL = ['0180', '0218', '0219', '0220', '0224']

export default function RentaEstimacionPage() {
  const e = useEstimacion('gastos')
  const navegar = useNavigate()
  const ht = hoyTrimestre(hoyEnMadrid())
  // La Renta que se prepara es la del año que acaba de cerrarse; en diciembre, la del año en curso.
  const [anio, setAnio] = useState(ht.trimestre === 4 ? ht.anio : ht.anio - 1)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [pasando, setPasando] = useState(false)

  const d = useLeer(e.accountId && e.companyId && e.datos ? async () => {
    const a = e.accountId!, c = e.companyId!
    const [mods, modsAnterior, ajustes, gi, bienes] = await Promise.all([leerModelos(a, c, anio), leerModelos(a, c, anio - 1), leerAjustes130(a, c, anio), leerGrupos('ingresos'), leerBienes(a, c)])
    const libros = await leerLibros130({ accountId: a, companyId: c, ejercicio: anio, trimestre: 4, presentados: mods.modelos, presentadosAnterior: modsAnterior.modelos,
      actividades: e.datos!.actividades, reglas: e.datos!.reglas, gruposIngresos: gi, gruposGastos: e.datos!.grupos })
    return { ajustes, libros, gi, bienes: bienes.bienes }
  } : null, `${e.companyId}:renta-libros:${anio}:${e.datos ? 'si' : 'no'}`)

  const calc = useMemo(() => {
    if (!d.datos || !e.datos || !esEstimacion(e.datos.regimen) || e.datos.regimen === 'objetiva') return null
    // Como el 130: una actividad con fichas de bienes amortiza por sus fichas; sin fichas, la tecleada en su ficha.
    const porDefecto = e.datos.reglas.actividadPorDefecto?.id ?? null
    const conFichas = new Set(d.datos.bienes.map((b) => b.actividadId ?? porDefecto))
    const tecleada = new Map(e.datos.actividades.filter((x) => !conFichas.has(x.id)).map((x) => [x.id, d.datos!.ajustes.amortizaciones.get(x.id) ?? 0] as [string, number]))
    const fichas = amortizacionFichas(d.datos.bienes, anio, 4, ht.anio)
    const r130 = calcular130({ regimen: e.datos.regimen, ejercicio: anio, trimestre: 4, ingresosComputables: d.datos.libros.ingresos.computable, retenciones: 0,
      gastosComputables: d.datos.libros.gastos.computable, amortizacionAnual: [...tecleada.values()].reduce((s, x) => s + x, 0), amortizacionFichas: fichas, anteriores: [], rendimientoAnterior: null })
    try {
      return rendimientoRenta({
        regimen: e.datos.regimen, ejercicio: anio, actividades: e.datos.actividades,
        ingresos: d.datos.libros.ingresos.anotaciones,
        gastos: [...d.datos.libros.gastos.anotaciones, ...anotacionesAmortizacion(d.datos.bienes, anio, [1, 2, 3, 4], ht.anio, porDefecto)],
        gruposIngresos: d.datos.gi, gruposGastos: e.datos.grupos, amortizacionTecleada: tecleada,
        del130: { ingresos: r130.casillas['01'], gastosSinDificil: r130.casillas['02'] - r130.desglose.dificil },
      })
    } catch (x) { return { error: (x as Error).message } }
  }, [d.datos, e.datos, anio, ht.anio])

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que="El rendimiento para la Renta" />
  if (e.datos && e.datos.regimen === 'objetiva') return <SinEstimacion que="El rendimiento para la Renta (en módulos sale de signos e índices, no de los libros)" />

  const r = calc && !('error' in calc) ? calc : null
  const empresa = e.empresa?.razonSocial ?? e.empresa?.nombre ?? ''
  const normal = e.datos?.regimen === 'directa_normal'
  const calculadas = normal ? CALCULADAS_NORMAL : CALCULADAS_SIMPLIFICADA
  const filasDe = (a: ActividadRenta) => Object.keys(a.casillas).filter((k) => !calculadas.includes(k) && a.casillas[k] !== 0).sort()
  const fichero = `rendimiento-renta-${anio}`
  const bajarExcel = () => {
    if (!r) return
    const filas = r.actividades.flatMap((a) => [...filasDe(a), ...calculadas].map((k) => [a.nombre, k, TEXTO_CASILLA[k] ?? '', (a.casillas[k] ?? 0) / 100,
      a.lineas.filter((l) => l.casilla === k).map((l) => `${l.como} (${l.n})`).join(' · ')]))
    const ok = excelTabla(`${fichero}.xlsx`, `Renta ${anio}`, ['Actividad', 'Casilla', 'Concepto', 'Importe', 'De dónde sale'], filas)
    setAviso(ok ? { tono: 'ok', texto: `Descargado ${fichero}.xlsx: ${r.actividades.length} ${r.actividades.length === 1 ? 'actividad' : 'actividades'}, rendimiento neto ${eur(r.totales.rendimiento)} €.` } : { tono: 'mal', texto: 'No hay nada que bajar: los libros del año están vacíos.' })
  }

  // REN2 · No se pasa lo que no cuadra con el 130 ni lo que tiene una actividad por asignar (aviso en rojo).
  const sinPasar = !r ? 'Aún no hay rendimiento calculado.' : r.actividades.length === 0 ? `Sin ingresos ni gastos en ${anio}: no hay nada que pasar.`
    : !r.cuadre130.cuadra ? 'No cuadra con el 130 del 4T: no se pasa a la declaración hasta que cuadre.'
    : r.avisos.some((x) => x.tono === 'mal') ? 'Hay avisos en rojo (actividad por asignar…): corrígelos antes de pasar.' : null
  const pasar = async () => {
    if (!r || !e.companyId || !e.accountId || sinPasar || pasando) return
    setPasando(true)
    try {
      const x = await pasarLibrosALaRenta(e.accountId, e.companyId, anio, r.actividades)
      setAviso({ tono: 'ok', texto: `Pasado a la declaración de ${anio} de ${empresa}: ${x.casillas} casillas de ${x.actividades} ${x.actividades === 1 ? 'actividad' : 'actividades'}${x.creada ? ' (declaración nueva, en borrador)' : x.sustituidas > 0 ? ` (sustituyen a ${x.sustituidas} de la vez anterior)` : ''}. Lo tecleado a mano no se ha tocado.` })
    } catch (x) { setAviso({ tono: 'mal', texto: (x as Error).message }) } finally { setPasando(false) }
  }

  return (
    <div className="au" data-prueba="renta-libros">
      <section className="au-ventana" aria-label="Rendimiento para la Renta">
        <header className="au-cab au-libro-cab">
          <h1>Rendimiento para la Renta</h1>
          <span className="au-sepv" />
          <span className="au-esp" />
          <button type="button" className="au-hb" onClick={() => navegar(`${rutaConta(CONTA.rutas.estModelo130)}?anio=${anio}&t=4`)}><BookOpen aria-hidden /> 130 del 4T</button>
          <button type="button" className="au-hb" onClick={pasar} disabled={!!sinPasar || pasando} title={sinPasar ?? 'Lleva estas casillas a la declaración de la Renta del titular'} data-prueba="renta-pasar"><SendHorizontal aria-hidden /> {pasando ? 'Pasando…' : 'Pasar a la declaración'}</button>
          <button type="button" className="au-hb" onClick={bajarExcel} disabled={!r}><FileSpreadsheet aria-hidden /> Excel</button>
        </header>
        <div className="au-cuerpo">
          <div className="au-principal">
            <div className="au-filtros">
              <div className="au-campo" style={{ width: 330 }}><span>Empresa</span><div className="au-cc" data-gris="si"><span className="au-nombre">{empresa}</span></div></div>
              <label className="au-campo" style={{ width: 90 }}><span>Ejercicio</span><input className="au-control" type="number" aria-label="Ejercicio" value={anio} min={2000} max={2100} onChange={(x) => setAnio(Number(x.target.value) || ht.anio)} /></label>
              <div className="au-campo"><span>Modalidad</span><div className="au-cc" data-gris="si"><span className="au-nombre">{normal ? 'Directa normal' : 'Directa simplificada'}</span></div></div>
            </div>
            {aviso && <div className="au-caja au-resultado" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
            {d.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{d.error}</div></div>}
            {calc && 'error' in calc && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{calc.error}</div></div>}
            {!calc && !d.error && <p className="au-vacia">Leyendo los libros de {anio}…</p>}
            {r && r.actividades.length === 0 && <p className="au-vacia">Sin ingresos ni gastos en {anio}: no hay rendimiento que llevar a la Renta.</p>}
            {r?.actividades.map((a) => (
              <div className="au-tabla-scroll" key={a.actividadId ?? 'sin'} style={{ marginBottom: 16 }}>
                <table className="au-libro" data-prueba="renta-actividad">
                  <caption style={{ textAlign: 'left', fontWeight: 650, padding: '6px 0' }}>Actividad {a.nombre}</caption>
                  <thead><tr><th>Casilla</th><th>Concepto</th><th className="au-num">Importe</th><th>De dónde sale</th></tr></thead>
                  <tbody>
                    {filasDe(a).map((k) => (
                      <tr key={k}>
                        <td>{k}</td><td className="au-corta" title={TEXTO_CASILLA[k]}>{TEXTO_CASILLA[k] ?? k}</td><td className="au-num">{eur(a.casillas[k])}</td>
                        <td className="au-corta" title={a.lineas.filter((l) => l.casilla === k).map((l) => `${l.como}: ${l.n} apuntes, ${eur(l.importe)} €`).join('\n')}>
                          {a.lineas.filter((l) => l.casilla === k).map((l) => `${l.como} (${l.n})`).join(' · ')}</td>
                      </tr>
                    ))}
                    {calculadas.map((k) => (
                      <tr key={k} className={k === '0224' ? 'au-tot' : undefined}>
                        <td>{k}</td><td>{TEXTO_CASILLA[k]}</td><td className="au-num">{eur(a.casillas[k] ?? 0)}</td>
                        <td>{k === '0222' ? `${r.dificilRegla.porcentaje} % de (0221) si es positiva, máximo ${eur(r.dificilRegla.tope)} € por titular (${r.dificilRegla.norma})` : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
          <aside className="au-lado" aria-label="Cuadre">
            <h2>Cuadre con el 130</h2>
            {r && (r.cuadre130.cuadra
              ? <div className="au-caja" data-tono="ok" data-prueba="cuadre-renta"><span className="au-ic">✓</span>
                <div>Lo mismo que el 130 del 4T de {anio}: ingresos {eur(r.cuadre130.ingresos)} € (su 01) y gastos {eur(r.cuadre130.gastos)} € (su 02 sin la difícil justificación).</div></div>
              : <div className="au-caja" data-tono="mal" data-prueba="cuadre-renta"><span className="au-ic">!</span>
                <div>No cuadra con el 130 del 4T: ingresos {eur(r.cuadre130.ingresosRenta)} € frente a {eur(r.cuadre130.ingresos)} €; gastos {eur(r.cuadre130.gastosRenta)} € frente a {eur(r.cuadre130.gastos)} €.</div></div>)}
            {r && <>
              <div className="au-lr"><span>Ingresos computables</span><b>{eur(r.totales.ingresos)}</b></div>
              <div className="au-lr"><span>Gastos deducibles</span><b>{eur(r.totales.gastos)}</b></div>
              {!normal && <div className="au-lr"><span>Difícil justificación</span><b>{eur(r.totales.dificil)}</b></div>}
              <div className="au-lr" data-tot="si"><span>Rendimiento neto</span><b>{eur(r.totales.rendimiento)}</b></div>
              {r.avisos.map((x, i) => <div key={i} className="au-caja" data-tono={x.tono} role={x.tono === 'mal' ? 'alert' : undefined}><span className="au-ic">!</span><div>{x.texto}</div></div>)}
              {r.noComputan.length > 0 && <>
                <h2>No computan</h2>
                {r.noComputan.map((l, i) => <div key={i} className="au-lr" title={l.como}><span>{l.tipo === 'ingresos' ? 'Ingresos' : 'Gastos'} · {l.grupo ?? 'sin grupo'} · {l.descripcion} ({l.n})</span><b>{eur(l.importe)}</b></div>)}
              </>}
            </>}
          </aside>
        </div>
      </section>
    </div>
  )
}
