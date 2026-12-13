// src/modules/conta/estimacion/FacturasEstimacionPage.tsx
//
// AUT1 · Contabilidad › Ingresos / Gastos › «Facturas expedidas» y «Facturas recibidas» de un autónomo en estimación
// (maqueta aprobada, #expedidas y #recibidas): arriba la ficha de la factura elegida con los campos de ERP10 —Año,
// Empresa, Actividad, Número, Fecha factura; Cliente/Proveedor, N.I.F., N.º factura; I.V.A. (hasta 4 líneas), Retención
// y Total; Grupo de ingresos/gastos, Concepto e Importe— y abajo «Últimas facturas» con su grupo.
//
// Facturar como despacho NO cambia por ser autónomo: la factura se emite en Facturación (o llega leída, la recibida) y
// aquí solo se decide dónde se apunta: su ACTIVIDAD y su GRUPO. Lo que no ha tocado nadie lleva el de su serie o el de su
// actividad (y se dice de dónde sale); al guardar, queda el que se elige, con quién y cuándo. La factura no cambia.

import { useMemo, useState } from 'react'
import { Save, Undo2 } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { leerEmitidas, leerGruposPuestos, leerRecibidas, ponerGrupo } from '@/modules/conta/services/estimacionService'
import { eur, fechaEs, grupoDeFactura, limitesTrimestre, type FacturaParaLibro, type TipoLibro, type Trimestre } from './libro'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import './estimacion.css'

export default function FacturasEstimacionPage({ tipo }: { tipo: TipoLibro }) {
  const e = useEstimacion(tipo)
  const hoy = hoyTrimestre(hoyEnMadrid())
  const [anio, setAnio] = useState(hoy.anio)
  const [t, setT] = useState<Trimestre | 0>(0)
  const [vuelta, setVuelta] = useState(0)
  const [elegida, setElegida] = useState<string | null>(null)
  // Lo que se está cambiando de la factura elegida (si es de otra factura, no vale: el formulario enseña lo suyo).
  const [edicion, setEdicion] = useState<{ id: string; grupo: string; actividad: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const { desde, hasta } = t ? limitesTrimestre(anio, t, 'trimestre') : { desde: `${anio}-01-01`, hasta: `${anio}-12-31` }
  const documento = tipo === 'ingresos' ? 'emitida' : 'recibida'
  const titulo = tipo === 'ingresos' ? 'Introducción de facturas expedidas' : 'Introducción de facturas recibidas'

  const r = useLeer(e.accountId && e.companyId ? async () => {
    const a = e.accountId!, c = e.companyId!
    const [fs, puestos] = await Promise.all([
      tipo === 'ingresos' ? leerEmitidas(a, c, desde, hasta).then((facturas) => ({ facturas, porRevisar: 0 })) : leerRecibidas(a, c, desde, hasta),
      leerGruposPuestos(a, c, documento),
    ])
    return { ...fs, puestos }
  } : null, `${e.companyId}:facturas:${tipo}:${desde}:${hasta}:${vuelta}`)

  const lista = useMemo(() => [...(r.datos?.facturas ?? [])].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero.localeCompare(a.numero, 'es', { numeric: true })), [r.datos])
  const f: FacturaParaLibro | null = lista.find((x) => x.id === elegida) ?? lista[0] ?? null
  const puesto = f ? r.datos?.puestos.get(f.id) : undefined
  const porId = useMemo(() => new Map((e.datos?.actividades ?? []).map((a) => [a.id, a])), [e.datos])
  const actDe = (id: string | null | undefined) => (id ? porId.get(id) : undefined) ?? e.datos?.reglas.actividadPorDefecto ?? null
  const efectivo = (x: FacturaParaLibro) => (e.datos ? grupoDeFactura(tipo, x, r.datos?.puestos.get(x.id), actDe(r.datos?.puestos.get(x.id)?.actividadId), e.datos.reglas) : { grupo: null, de: '' })
  const actual = f ? efectivo(f) : { grupo: null, de: '' }
  const actF = f ? actDe(puesto?.actividadId) : null

  const enEdicion = edicion && f && edicion.id === f.id ? edicion : null
  const grupo = enEdicion?.grupo ?? actual.grupo ?? ''
  const actividad = enEdicion?.actividad ?? actF?.id ?? ''
  const setGrupo = (g: string) => f && setEdicion({ id: f.id, grupo: g, actividad })
  const setActividad = (a: string) => f && setEdicion({ id: f.id, grupo, actividad: a })

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que={titulo} />

  const nombreGrupo = (c: string | null) => (c ? e.datos?.grupos.find((g) => g.codigo === c)?.descripcion ?? `Grupo ${c}` : null)
  const cambiado = !!f && (grupo !== (actual.grupo ?? '') || actividad !== (actF?.id ?? ''))
  const numAct = (id: string | null | undefined) => {
    const a = actDe(id)
    return a ? `${a.numero ?? ''}${a.numero ? ' · ' : ''}${a.descripcion}` : 'Sin actividad'
  }

  async function guardar(quitar = false) {
    if (!f || !e.companyId) return
    setGuardando(true); setAviso(null)
    try {
      const texto = await ponerGrupo(e.companyId, documento, f.id, quitar ? null : grupo || null, quitar ? null : actividad || null)
      setAviso({ tono: 'ok', texto })
      setEdicion(null)
      setVuelta((v) => v + 1)
    } catch (x) {
      setAviso({ tono: 'mal', texto: `No se ha guardado: ${x instanceof Error ? x.message : String(x)}` })
    } finally { setGuardando(false) }
  }

  const ivas = f?.ivas?.length ? f.ivas : f && f.base ? [{ pct: Math.round((f.iva / f.base) * 100), base: f.base, cuota: f.iva }] : []
  return (
    <div className="au" data-prueba={`facturas-${tipo}`}>
      <section className="au-ventana" aria-label={titulo}>
        <header className="au-cab">
          <h1>{titulo}</h1>
          <span className="au-sepv" />
          <button type="button" className="au-hb" data-tipo="pri" onClick={() => void guardar()} disabled={!cambiado || guardando || !grupo}><Save aria-hidden /> {guardando ? 'Guardando…' : 'Guardar'}</button>
          {puesto && <button type="button" className="au-hb" onClick={() => void guardar(true)} disabled={guardando}><Undo2 aria-hidden /> Volver al de su serie</button>}
          <span className="au-esp" />
          <span className="au-nota">{tipo === 'ingresos' ? 'Las facturas se emiten en Facturación; aquí se elige su actividad y su grupo.' : 'Las facturas llegan leídas y aprobadas en Compras; aquí se elige su actividad y su grupo.'}</span>
        </header>
        {aviso && <div className="au-caja au-resultado" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
        {r.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
        {f ? (
          <div className="au-ficha" aria-label="Ficha de la factura">
            <div className="au-fila">
              <div className="au-campo" style={{ width: 70 }}><span>Año</span><div className="au-cc" data-gris="si">{f.fecha.slice(0, 4)}</div></div>
              <div className="au-campo" style={{ flex: '1 1 240px' }}><span>Empresa</span><div className="au-cc" data-gris="si">{e.empresa?.razonSocial ?? e.empresa?.nombre}</div></div>
              <label className="au-campo" style={{ flex: '1 1 240px' }}><span>Actividad</span>
                <select className="au-control" value={actividad} onChange={(x) => setActividad(x.target.value)} aria-label="Actividad">
                  {!actividad && <option value="">Sin actividad</option>}
                  {(e.datos?.actividades ?? []).map((a) => <option key={a.id} value={a.id}>{numAct(a.id === e.datos?.reglas.actividadPorDefecto?.id ? null : a.id)}</option>)}
                </select>
              </label>
              <div className="au-campo" style={{ width: 110 }}><span>Fecha factura</span><div className="au-cc">{fechaEs(f.fecha)}</div></div>
            </div>
            <div className="au-fila">
              <div className="au-campo" style={{ flex: '1 1 280px' }}><span>{tipo === 'ingresos' ? 'Cliente' : 'Proveedor'}</span><div className="au-cc">{f.tercero || '—'}</div></div>
              <div className="au-campo" style={{ width: 130 }}><span>N.I.F.</span><div className="au-cc">{f.nif || '—'}</div></div>
              <div className="au-campo" style={{ width: 150 }}><span>N.º factura</span><div className="au-cc">{f.numero}</div></div>
            </div>
            <div className="au-bloques">
              <div className="au-bloque"><h3>I.V.A.</h3>
                <table className="au-mini"><thead><tr><th className="au-num">Bases</th><th className="au-num">%</th><th className="au-num">Cuotas</th></tr></thead>
                  <tbody>{[0, 1, 2, 3].map((i) => (
                    <tr key={i}><td><div className="au-cc" data-num="si" style={{ width: 96 }}>{ivas[i] ? eur(ivas[i].base) : ''}</div></td>
                      <td><div className="au-cc" data-num="si" style={{ width: 46 }}>{ivas[i] ? ivas[i].pct : ''}</div></td>
                      <td><div className="au-cc" data-num="si" style={{ width: 90 }}>{ivas[i] ? eur(ivas[i].cuota) : ''}</div></td></tr>
                  ))}</tbody></table>
              </div>
              <div className="au-bloque"><h3>Retención</h3>
                <table className="au-mini"><thead><tr><th className="au-num">Base</th><th className="au-num">%</th><th className="au-num">Cuota</th></tr></thead>
                  <tbody><tr><td><div className="au-cc" data-num="si" style={{ width: 96 }}>{f.retencion ? eur(f.base) : ''}</div></td>
                    <td><div className="au-cc" data-num="si" style={{ width: 46 }}>{f.retencion ? (f.retencionPct ?? Math.round((f.retencion / f.base) * 100)) : ''}</div></td>
                    <td><div className="au-cc" data-num="si" style={{ width: 90 }}>{f.retencion ? eur(f.retencion) : ''}</div></td></tr></tbody></table>
              </div>
              <div className="au-bloque"><h3>Total factura</h3><div className="au-cc" data-num="si" style={{ width: 120, fontWeight: 650 }}>{eur(f.total)}</div></div>
            </div>
            <div className="au-fila">
              <label className="au-campo" style={{ flex: '1 1 260px' }}><span>{tipo === 'ingresos' ? 'Grupo de ingresos' : 'Grupo de gastos'}</span>
                <select className="au-control" value={grupo} onChange={(x) => setGrupo(x.target.value)} aria-label={tipo === 'ingresos' ? 'Grupo de ingresos' : 'Grupo de gastos'}>
                  {!grupo && <option value="">Sin grupo</option>}
                  {(e.datos?.grupos ?? []).map((g) => <option key={g.codigo} value={g.codigo}>{g.codigo} · {g.descripcion}</option>)}
                </select>
              </label>
              <div className="au-campo" style={{ flex: '2 1 300px' }}><span>Concepto</span><div className="au-cc" title={f.concepto}>{f.concepto || '—'}</div></div>
              <div className="au-campo" style={{ width: 110 }}><span>Importe</span><div className="au-cc" data-num="si">{eur(f.base)}</div></div>
            </div>
            <p className="au-nota" style={{ margin: 0 }}>
              {actual.grupo ? <>Grupo {actual.grupo} {nombreGrupo(actual.grupo)}, <b>{actual.de}</b>.</> : <span style={{ color: 'var(--au-mal)' }}>Sin grupo: no tiene ni de la serie ni de la actividad. Elige uno y guarda.</span>}
            </p>
          </div>
        ) : null}
        <div className="au-filtros">
          <b>Últimas facturas</b>
          <input className="au-control" style={{ width: 80 }} type="number" aria-label="Año" value={anio} onChange={(x) => setAnio(Number(x.target.value) || hoy.anio)} />
          <div className="au-seg" role="group" aria-label="Trimestre">
            <button type="button" aria-pressed={t === 0} onClick={() => setT(0)}>Todo el año</button>
            {([1, 2, 3, 4] as Trimestre[]).map((q) => <button key={q} type="button" aria-pressed={t === q} onClick={() => setT(q)}>{q}T</button>)}
          </div>
          <span className="au-nota">{lista.length} {lista.length === 1 ? 'factura' : 'facturas'}{r.datos && r.datos.porRevisar > 0 ? ` · ${r.datos.porRevisar} por revisar en Compras (aún no entran)` : ''}</span>
        </div>
        <div className="au-tabla-scroll">
          <table>
            <thead><tr><th>Fecha</th><th>N.º factura</th><th>{tipo === 'ingresos' ? 'Cliente' : 'Proveedor'}</th><th>Act.</th><th>{tipo === 'ingresos' ? 'Grupo de ingreso' : 'Grupo de gasto'}</th><th className="au-num">Total factura</th><th>De dónde</th></tr></thead>
            <tbody>
              {!r.datos && !r.error && <tr><td colSpan={7} className="au-vacia">Leyendo las facturas…</td></tr>}
              {r.datos && lista.length === 0 && <tr><td colSpan={7} className="au-vacia">Sin facturas {tipo === 'ingresos' ? 'expedidas' : 'recibidas'} en este periodo.</td></tr>}
              {lista.map((x) => {
                const g = efectivo(x)
                return (
                  <tr key={x.id} data-clic="si" aria-selected={x.id === f?.id} tabIndex={0} onClick={() => setElegida(x.id)} onKeyDown={(k) => { if (k.key === 'Enter') setElegida(x.id) }}>
                    <td>{fechaEs(x.fecha)}</td><td>{x.numero}</td><td className="au-corta">{x.tercero}</td>
                    <td className="au-num">{actDe(r.datos?.puestos.get(x.id)?.actividadId)?.numero ?? ''}</td>
                    <td>{g.grupo ? `${g.grupo} · ${nombreGrupo(g.grupo)}` : <span className="au-chip" data-tono="mal">Sin grupo</span>}</td>
                    <td className="au-num">{eur(x.total)}</td>
                    <td>{r.datos?.puestos.has(x.id) ? <span className="au-chip" data-tono="ok">Guardado</span> : <span className="au-chip" data-tono="gris">{g.de}</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
