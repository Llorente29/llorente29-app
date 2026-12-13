// src/modules/conta/estimacion/OtrosEstimacionPage.tsx
//
// AUT1 · Contabilidad › Ingresos / Gastos › «Otros ingresos» y «Otros gastos» de un autónomo en estimación (maqueta
// aprobada, #otros-ingresos y #otros-gastos; ERP10 «Introducción de otros ingresos / otros gastos»): lo que no tiene
// factura —la cuota de autónomos, un seguro, unas dietas—. Año, Número (lo pone Sumied), Fecha y Actividad; el cliente o
// proveedor si lo hay; Grupo, Concepto e Importe en una o varias líneas («+»); el cobro o el pago. Abajo, «Últimos
// ingresos / gastos». Guardar confirma con lo guardado (número, líneas y total) o dice por qué no (regla 8).

import { useMemo, useState } from 'react'
import { FilePlus2, Plus, Save, Trash2 } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { borrarOtro, guardarOtro, leerOtros, type OtroAGuardar, type OtroFicha } from '@/modules/conta/services/estimacionService'
import { eur, fechaEs } from './libro'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import './estimacion.css'

type Linea = OtroAGuardar['lineas'][number]
const importeTxt = (c: number) => eur(c).replace(/\./g, '')

export default function OtrosEstimacionPage({ tipo }: { tipo: 'ingreso' | 'gasto' }) {
  const libro = tipo === 'ingreso' ? 'ingresos' : 'gastos'
  const e = useEstimacion(libro)
  const hoyIso = hoyEnMadrid()
  const [anio, setAnio] = useState(hoyTrimestre(hoyIso).anio)
  const [vuelta, setVuelta] = useState(0)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const titulo = tipo === 'ingreso' ? 'Introducción de otros ingresos' : 'Introducción de otros gastos'
  const vacio = (): OtroAGuardar => ({
    id: null, fecha: hoyIso, actividadId: e.datos?.reglas.actividadPorDefecto?.id ?? null, tercero: '', nif: '', cobroFecha: null, cobroMedio: '',
    lineas: [{ grupo: (tipo === 'ingreso' ? e.datos?.reglas.actividadPorDefecto?.grupoIngresos : e.datos?.reglas.actividadPorDefecto?.grupoGastos) ?? '', concepto: '', importe: '' }],
  })
  const [o, setO] = useState<OtroAGuardar | null>(null)
  const ficha = o ?? vacio()
  const pon = (c: Partial<OtroAGuardar>) => setO({ ...ficha, ...c })
  const ponLinea = (i: number, c: Partial<Linea>) => pon({ lineas: ficha.lineas.map((l, j) => (j === i ? { ...l, ...c } : l)) })

  const r = useLeer(e.accountId && e.companyId ? () => leerOtros(e.accountId!, e.companyId!, tipo, `${anio}-01-01`, `${anio}-12-31`) : null, `${e.companyId}:otros:${tipo}:${anio}:${vuelta}`)
  const lista = useMemo(() => [...(r.datos ?? [])].reverse(), [r.datos])
  const actividadDe = (id: string | null) => e.datos?.actividades.find((a) => a.id === id) ?? null

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que={titulo} />

  const abrir = (m: OtroFicha) => {
    setAviso(null)
    setO({ id: m.id, fecha: m.fecha, actividadId: m.actividadId, tercero: m.tercero, nif: m.nif, cobroFecha: m.cobroFecha, cobroMedio: m.cobroMedio ?? '',
      lineas: m.lineas.map((l) => ({ grupo: l.grupo, concepto: l.concepto, importe: importeTxt(l.importe) })) })
  }
  const elegido = ficha.id ? lista.find((m) => m.id === ficha.id) ?? null : null

  async function guardar() {
    if (!e.companyId) return
    setGuardando(true); setAviso(null)
    try {
      const x = await guardarOtro(e.companyId, tipo, ficha)
      setAviso({ tono: 'ok', texto: x.texto })
      setO({ ...ficha, id: x.id })
      setVuelta((v) => v + 1)
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha guardado: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }
  async function borrar() {
    if (!e.companyId || !ficha.id) return
    if (!window.confirm(`¿Borrar el otro ${tipo} n.º ${elegido?.numero ?? ''}? Se borran también sus líneas.`)) return
    setGuardando(true); setAviso(null)
    try {
      const texto = await borrarOtro(e.companyId, ficha.id)
      setAviso({ tono: 'ok', texto }); setO(null); setVuelta((v) => v + 1)
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha borrado: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }
  const total = ficha.lineas.reduce((s, l) => s + Math.round(Number(l.importe.replace(/\./g, '').replace(',', '.')) * 100 || 0), 0)
  const listo = !!ficha.fecha && ficha.lineas.every((l) => l.grupo && l.concepto.trim() && l.importe.trim())

  return (
    <div className="au" data-prueba={`otros-${tipo}`}>
      <section className="au-ventana" aria-label={titulo}>
        <header className="au-cab">
          <h1>{titulo}</h1>
          <span className="au-sepv" />
          <button type="button" className="au-hb" data-tipo="pri" onClick={() => void guardar()} disabled={!listo || guardando}><Save aria-hidden /> {guardando ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" className="au-hb" onClick={() => { setO(null); setAviso(null) }} disabled={guardando}><FilePlus2 aria-hidden /> Nuevo</button>
          {ficha.id && <button type="button" className="au-hb" data-tipo="mal" onClick={() => void borrar()} disabled={guardando}><Trash2 aria-hidden /> Borrar</button>}
        </header>
        {aviso && <div className="au-caja au-resultado" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
        <div className="au-ficha" aria-label={`Ficha del otro ${tipo}`}>
          <div className="au-fila">
            <div className="au-campo" style={{ width: 70 }}><span>Año</span><div className="au-cc" data-gris="si">{ficha.fecha.slice(0, 4)}</div></div>
            <div className="au-campo" style={{ flex: '1 1 220px' }}><span>Empresa</span><div className="au-cc" data-gris="si">{e.empresa?.razonSocial ?? e.empresa?.nombre}</div></div>
            <label className="au-campo" style={{ flex: '1 1 220px' }}><span>Actividad</span>
              <select className="au-control" aria-label="Actividad" value={ficha.actividadId ?? ''} onChange={(x) => pon({ actividadId: x.target.value || null })}>
                <option value="">Sin actividad</option>
                {(e.datos?.actividades ?? []).map((a) => <option key={a.id} value={a.id}>{(a.id === e.datos?.reglas.actividadPorDefecto?.id ? e.datos.reglas.actividadPorDefecto.numero : a.numero) ?? ''} {a.descripcion}</option>)}
              </select>
            </label>
            <div className="au-campo" style={{ width: 80 }}><span>Número</span><div className="au-cc" data-gris="si">{elegido?.numero ?? 'nuevo'}</div></div>
            <label className="au-campo"><span>Fecha</span><input className="au-control" type="date" aria-label="Fecha" value={ficha.fecha} onChange={(x) => pon({ fecha: x.target.value })} /></label>
          </div>
          <div className="au-fila">
            <label className="au-campo" style={{ flex: '1 1 260px' }}><span>{tipo === 'ingreso' ? 'Cliente (si lo hay)' : 'Proveedor (si lo hay)'}</span>
              <input className="au-control" aria-label={tipo === 'ingreso' ? 'Cliente' : 'Proveedor'} maxLength={40} value={ficha.tercero} onChange={(x) => pon({ tercero: x.target.value })} /></label>
            <label className="au-campo" style={{ width: 140 }}><span>N.I.F.</span><input className="au-control" aria-label="N.I.F." maxLength={15} value={ficha.nif} onChange={(x) => pon({ nif: x.target.value })} /></label>
          </div>
          <div className="au-bloque" style={{ marginBottom: 8 }}>
            <h3>Grupo, concepto e importe</h3>
            <table className="au-lineas">
              <thead><tr><th style={{ width: 280 }}>{tipo === 'ingreso' ? 'Grupo de ingresos' : 'Grupo de gastos'}</th><th>Concepto</th><th className="au-num" style={{ width: 130 }}>Importe</th><th style={{ width: 40 }} /></tr></thead>
              <tbody>
                {ficha.lineas.map((l, i) => (
                  <tr key={i}>
                    <td><select className="au-control" aria-label={`Grupo de la línea ${i + 1}`} value={l.grupo} onChange={(x) => ponLinea(i, { grupo: x.target.value })}>
                      {!l.grupo && <option value="">Elige el grupo</option>}
                      {(e.datos?.grupos ?? []).map((g) => <option key={g.codigo} value={g.codigo}>{g.codigo} · {g.descripcion}</option>)}
                    </select></td>
                    <td><input className="au-control" aria-label={`Concepto de la línea ${i + 1}`} maxLength={40} value={l.concepto} onChange={(x) => ponLinea(i, { concepto: x.target.value })} /></td>
                    <td><input className="au-control au-num" aria-label={`Importe de la línea ${i + 1}`} inputMode="decimal" value={l.importe} onChange={(x) => ponLinea(i, { importe: x.target.value })} /></td>
                    <td>{ficha.lineas.length > 1 && <button type="button" className="au-hb" aria-label={`Quitar la línea ${i + 1}`} onClick={() => pon({ lineas: ficha.lineas.filter((_, j) => j !== i) })}>×</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="au-fila" style={{ marginTop: 6 }}>
              <button type="button" className="au-hb" onClick={() => pon({ lineas: [...ficha.lineas, { grupo: ficha.lineas[ficha.lineas.length - 1]?.grupo ?? '', concepto: '', importe: '' }] })}><Plus aria-hidden /> Repartir en otro grupo</button>
              <span className="au-esp" /><span className="au-nota">Total</span><b className="au-num">{eur(total)} €</b>
            </div>
          </div>
          <div className="au-fila">
            <label className="au-campo"><span>{tipo === 'ingreso' ? 'Fecha de cobro' : 'Fecha de pago'}</span><input className="au-control" type="date" aria-label={tipo === 'ingreso' ? 'Fecha de cobro' : 'Fecha de pago'} value={ficha.cobroFecha ?? ''} onChange={(x) => pon({ cobroFecha: x.target.value || null })} /></label>
            <label className="au-campo" style={{ width: 220 }}><span>{tipo === 'ingreso' ? 'Medio de cobro' : 'Medio de pago'}</span><input className="au-control" aria-label={tipo === 'ingreso' ? 'Medio de cobro' : 'Medio de pago'} maxLength={40} placeholder="Banco, efectivo…" value={ficha.cobroMedio} onChange={(x) => pon({ cobroMedio: x.target.value })} /></label>
          </div>
        </div>
        <div className="au-filtros">
          <b>{tipo === 'ingreso' ? 'Últimos ingresos' : 'Últimos gastos'}</b>
          <input className="au-control" style={{ width: 80 }} type="number" aria-label="Año de la lista" value={anio} onChange={(x) => setAnio(Number(x.target.value) || anio)} />
          <span className="au-nota">{lista.length} {lista.length === 1 ? 'apunte' : 'apuntes'}</span>
        </div>
        {r.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
        <div className="au-tabla-scroll">
          <table>
            <thead><tr><th className="au-num">Número</th><th>Fecha</th><th>Act.</th><th>Grupo</th><th>Concepto</th><th className="au-num">Importe</th></tr></thead>
            <tbody>
              {!r.datos && !r.error && <tr><td colSpan={6} className="au-vacia">Leyendo…</td></tr>}
              {r.datos && lista.length === 0 && <tr><td colSpan={6} className="au-vacia">Sin otros {tipo}s en {anio}.</td></tr>}
              {lista.map((m) => (
                <tr key={m.id} data-clic="si" tabIndex={0} aria-selected={m.id === ficha.id} onClick={() => abrir(m)} onKeyDown={(k) => { if (k.key === 'Enter') abrir(m) }}>
                  <td className="au-num">{m.numero}</td><td>{fechaEs(m.fecha)}</td><td className="au-num">{actividadDe(m.actividadId)?.numero ?? ''}</td>
                  <td>{[...new Set(m.lineas.map((l) => l.grupo))].join(', ')}</td>
                  <td className="au-corta">{m.lineas.map((l) => l.concepto).join(' · ')}</td>
                  <td className="au-num">{eur(m.lineas.reduce((s, l) => s + l.importe, 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
