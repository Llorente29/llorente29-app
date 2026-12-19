// src/modules/conta/estimacion/PersonasTrabajadores.tsx
//
// TRA1b (19/12) · «Trabajadores › Por persona»: la ficha de cada trabajador del autónomo (NIF, nombre, año de nacimiento, provincia,
// situación familiar y contrato) y lo suyo mes a mes (percibido, retenido y cotizado). ERP10 solo guarda el personal agregado: aquí
// el 190 sale con una línea clave A por persona. Lo percibido y retenido por persona debe sumar lo que el libro de personal declara
// en el 111; lo que no se reparta sale en el 190 «sin trabajador» y lo marca su comprobación. Un 190 presentado cierra el año.

import { useMemo, useState } from 'react'
import { FilePlus2, Save, X } from 'lucide-react'
import { useLeer } from '@/modules/conta/libros/contexto'
import {
  borrarTrabajador, guardarMesesTrabajador, guardarTrabajador, leerTrabajadores, type MesTrabajadorTecleado, type Trabajador, type TrabajadorAGuardar,
} from '@/modules/conta/services/bienesService'
import { eur } from './libro'
import './estimacion.css'
import './bienes.css'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const SITUACIONES = [['1', '1 · Soltero, viudo, divorciado o separado con hijos a cargo'], ['3', '3 · Otra, o no lo ha comunicado (la 2, casado, pide el NIF del cónyuge: aún no)']]
const CONTRATOS = [['1', '1 · General'], ['2', '2 · Duración inferior al año (y artistas)'], ['3', '3 · Otras relaciones laborales especiales de carácter dependiente'], ['4', '4 · Relación esporádica de trabajadores manuales (peonadas o jornales)']]

const vacio = (): TrabajadorAGuardar => ({ id: null, nif: '', nombre: '', anioNacimiento: '', provincia: '', situacionFamiliar: '3', contrato: '1' })
const aFicha = (t: Trabajador): TrabajadorAGuardar => ({ id: t.id, nif: t.nif, nombre: t.nombre, anioNacimiento: String(t.anioNacimiento), provincia: t.provincia,
  situacionFamiliar: t.situacionFamiliar, contrato: t.contrato })
const meses0 = (): MesTrabajadorTecleado[] => MESES.map((_, i) => ({ mes: i + 1, bruto: '', retencion: '', cotizacion: '' }))

export function PersonasTrabajadores({ accountId, companyId, anio }: { accountId: string; companyId: string; anio: number }) {
  const [vuelta, setVuelta] = useState(0)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [f, setF] = useState<TrabajadorAGuardar | null>(null)
  const [grid, setGrid] = useState<MesTrabajadorTecleado[] | null>(null)
  const r = useLeer(async () => leerTrabajadores(accountId, companyId, anio), `${companyId}:trabajadores:${anio}:${vuelta}`)
  const trabajadores = r.datos?.trabajadores ?? []
  const totales = useMemo(() => {
    const m = new Map<string, { bruto: number; retencion: number; cotizacion: number }>()
    for (const x of r.datos?.meses ?? []) {
      const t = m.get(x.trabajadorId) ?? { bruto: 0, retencion: 0, cotizacion: 0 }
      m.set(x.trabajadorId, { bruto: t.bruto + x.bruto, retencion: t.retencion + x.retencion, cotizacion: t.cotizacion + x.cotizacion })
    }
    return m
  }, [r.datos])
  const ficha = f ?? vacio()
  const pon = (c: Partial<TrabajadorAGuardar>) => setF({ ...ficha, ...c })

  const abrir = (t: Trabajador | null) => {
    setAviso(null)
    if (!t) { setF(vacio()); setGrid(null); return }
    setF(aFicha(t))
    const g = meses0()
    for (const x of r.datos?.meses ?? []) {
      if (x.trabajadorId !== t.id) continue
      g[x.mes - 1] = { mes: x.mes, bruto: eur(x.bruto), retencion: eur(x.retencion), cotizacion: eur(x.cotizacion) }
    }
    setGrid(g)
  }
  async function hacer(fn: () => Promise<string | { id: string; texto: string }>, tras?: (id?: string) => void) {
    setOcupado(true); setAviso(null)
    try {
      const x = await fn()
      setAviso({ tono: 'ok', texto: typeof x === 'string' ? x : x.texto })
      tras?.(typeof x === 'string' ? undefined : x.id)
      setVuelta((v) => v + 1)
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha hecho: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setOcupado(false) }
  }
  const guardarFicha = () => void hacer(() => guardarTrabajador(companyId, ficha), (id) => { setF({ ...ficha, id: id ?? ficha.id }); if (!grid) setGrid(meses0()) })
  const guardarMeses = () => ficha.id && grid && void hacer(() => guardarMesesTrabajador(companyId, ficha.id!, anio, grid))
  const borrar = () => {
    if (!ficha.id || !window.confirm(`¿Borrar a ${ficha.nombre} con todas sus líneas de todos los años?`)) return
    void hacer(() => borrarTrabajador(companyId, ficha.id!), () => { setF(null); setGrid(null) })
  }
  const ponMes = (i: number, c: Partial<MesTrabajadorTecleado>) => setGrid((g) => (g ?? meses0()).map((x, j) => (j === i ? { ...x, ...c } : x)))

  return (
    <div className="au-inm-cuerpo" data-prueba="trabajadores-personas">
      <div className="au-cab" style={{ gap: 6 }}>
        <button type="button" className="au-ib" title="Guardar la ficha" aria-label="Guardar la ficha" onClick={guardarFicha} disabled={ocupado || !ficha.nombre.trim() || !ficha.nif.trim()}><Save aria-hidden /></button>
        <button type="button" className="au-ib" title="Borrar al trabajador" aria-label="Borrar al trabajador" onClick={borrar} disabled={!ficha.id || ocupado}><X aria-hidden /></button>
        <button type="button" className="au-ib" title="Nuevo trabajador" aria-label="Nuevo trabajador" onClick={() => abrir(null)} disabled={ocupado}><FilePlus2 aria-hidden /></button>
      </div>
      {aviso && <div className="au-caja au-inm-aviso" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
      {r.error && <div className="au-caja au-inm-aviso" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
      <div className="au-inm-lista">
        <div className="au-tarj">
          <table>
            <thead><tr><th>Nombre</th><th>NIF</th><th className="au-num">Nacido en</th><th className="au-num">Percibido {anio}</th><th className="au-num">Retenido {anio}</th><th className="au-num">Cotizado {anio}</th></tr></thead>
            <tbody>
              {!r.datos && !r.error && <tr><td colSpan={6} className="au-vacia">Leyendo…</td></tr>}
              {r.datos && trabajadores.length === 0 && <tr><td colSpan={6} className="au-vacia">Sin trabajadores fichados. Pulsa «Nuevo trabajador» para dar de alta al primero.</td></tr>}
              {trabajadores.map((t) => {
                const s = totales.get(t.id) ?? { bruto: 0, retencion: 0, cotizacion: 0 }
                return (
                  <tr key={t.id} data-clic="si" tabIndex={0} aria-selected={t.id === ficha.id} onClick={() => abrir(t)} onKeyDown={(k) => { if (k.key === 'Enter') abrir(t) }}>
                    <td className="au-corta">{t.nombre}</td><td>{t.nif}</td><td className="au-num">{t.anioNacimiento}</td>
                    <td className="au-num">{eur(s.bruto)}</td><td className="au-num">{eur(s.retencion)}</td><td className="au-num">{eur(s.cotizacion)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="au-inm-datos" style={{ gridTemplateColumns: '1fr' }}>
        <div className="au-bloque" aria-label="Ficha del trabajador">
          <h3>{ficha.id ? 'Ficha del trabajador' : 'Nuevo trabajador'}</h3>
          <div className="au-fila" style={{ flexWrap: 'wrap' }}>
            <label className="au-campo" style={{ flex: 1, minWidth: 240 }}><span>Apellidos y nombre</span>
              <input className="au-control" aria-label="Apellidos y nombre" value={ficha.nombre} onChange={(x) => pon({ nombre: x.target.value })} /></label>
            <label className="au-campo" style={{ width: 140 }}><span>NIF</span>
              <input className="au-control" aria-label="NIF" value={ficha.nif} onChange={(x) => pon({ nif: x.target.value.toUpperCase() })} /></label>
            <label className="au-campo" style={{ width: 120 }}><span>Año de nacimiento</span>
              <input className="au-control au-num" aria-label="Año de nacimiento" inputMode="numeric" value={ficha.anioNacimiento} onChange={(x) => pon({ anioNacimiento: x.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>
            <label className="au-campo" style={{ width: 110 }}><span>Provincia (01–53, obligatoria)</span>
              <input className="au-control au-num" aria-label="Provincia" inputMode="numeric" value={ficha.provincia} onChange={(x) => pon({ provincia: x.target.value.replace(/\D/g, '').slice(0, 2) })} /></label>
          </div>
          <div className="au-fila" style={{ flexWrap: 'wrap' }}>
            <label className="au-campo" style={{ flex: 1, minWidth: 260 }}><span>Situación familiar</span>
              <select className="au-control" aria-label="Situación familiar" value={ficha.situacionFamiliar} onChange={(x) => pon({ situacionFamiliar: x.target.value })}>
                {SITUACIONES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
            <label className="au-campo" style={{ flex: 1, minWidth: 260 }}><span>Contrato</span>
              <select className="au-control" aria-label="Contrato" value={ficha.contrato} onChange={(x) => pon({ contrato: x.target.value })}>
                {CONTRATOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          </div>
          {ficha.id && grid && (
            <>
              <h3>Mes a mes de {anio}</h3>
              <div className="au-tarj">
                <table>
                  <thead><tr><th>Mes</th><th className="au-num">Percibido (base de la retención)</th><th className="au-num">Retenido</th><th className="au-num">Cotizado por el trabajador</th></tr></thead>
                  <tbody>
                    {grid.map((g, i) => (
                      <tr key={g.mes}>
                        <td>{MESES[i]}</td>
                        {(['bruto', 'retencion', 'cotizacion'] as const).map((c) => (
                          <td key={c} className="au-num"><input className="au-control au-num" aria-label={`${MESES[i]} ${c}`} inputMode="decimal" placeholder="0,00" value={g[c]}
                            onChange={(x) => ponMes(i, { [c]: x.target.value } as Partial<MesTrabajadorTecleado>)} /></td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="au-fila"><button type="button" className="au-ib" title={`Guardar los meses de ${anio}`} aria-label={`Guardar los meses de ${anio}`} onClick={guardarMeses} disabled={ocupado}><Save aria-hidden /></button></div>
            </>
          )}
          <p className="au-nota">Lo percibido y lo retenido por persona debe sumar lo del libro de personal (lo que va al 111); lo que quede sin repartir sale en el 190 «sin trabajador» y su comprobación lo avisa. «Cotizado» es la cuota de Seguridad Social a cargo del trabajador (gastos deducibles del 190). Con el 190 del año presentado no se cambia.</p>
        </div>
      </div>
    </div>
  )
}
