// src/modules/conta/estimacion/TrabajadoresPage.tsx
//
// TRA1a (19/12) · Ingresos y gastos › Otras › «Trabajadores» de un autónomo en estimación: el personal de cada mes y actividad,
// como la pantalla de personal de ERP10 (tabla 018): nº de trabajadores, sueldo, especie, base y retención de IRPF, Seguridad Social
// a cargo de la empresa, indemnizaciones, dietas, aportaciones y mutua. Lo que se teclea (origen «Sumied») entra en el 111, el 130
// y el cuadre igual que lo traído de ERP10. Un mes de un 130 ya presentado no se toca. Guardar y borrar confirman con lo hecho o
// dicen por qué no (regla 8). Las personas (NIF, nombre, 190 clave A) son la vista «Por persona» (TRA1b).

import { useMemo, useState } from 'react'
import { FilePlus2, Save, X } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { borrarPersonal, guardarPersonal, leerPersonal, type PersonalAGuardar } from '@/modules/conta/services/bienesService'
import type { Personal } from './bienes'
import { eur } from './libro'
import { esEstimacion } from './regimen'
import { useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import { PersonasTrabajadores } from './PersonasTrabajadores'
import './estimacion.css'
import './bienes.css'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const CAMPOS: { campo: keyof PersonalAGuardar; texto: string; ayuda: string }[] = [
  { campo: 'sueldo', texto: 'Sueldos y salarios', ayuda: 'Grupo 04 de gastos' },
  { campo: 'especie', texto: 'Retribución en especie', ayuda: 'Grupo 04 de gastos' },
  { campo: 'baseIrpf', texto: 'Base de la retención', ayuda: 'Lo sujeto a retención de IRPF (va al 111; no es gasto)' },
  { campo: 'cuotaIrpf', texto: 'Retención de IRPF', ayuda: 'Lo retenido a los trabajadores (va al 111; no es gasto)' },
  { campo: 'seguridadSocial', texto: 'Seguridad Social a cargo de la empresa', ayuda: 'Grupo 08 de gastos' },
  { campo: 'indemnizaciones', texto: 'Indemnizaciones', ayuda: 'Grupo 05 de gastos' },
  { campo: 'dietas', texto: 'Dietas', ayuda: 'Grupo 06 de gastos' },
  { campo: 'aportaciones', texto: 'Aportaciones a previsión social', ayuda: 'Grupo 07 de gastos' },
  { campo: 'mutua', texto: 'Mutualidades', ayuda: 'Grupo 09 de gastos' },
]
const suma = (p: Personal) => p.sueldo + p.especie + p.seguridadSocial + p.indemnizaciones + p.dietas + p.aportaciones + p.mutua

export default function TrabajadoresPage() {
  const e = useEstimacion('gastos')
  const [anio, setAnio] = useState(Number(hoyEnMadrid().slice(0, 4)))
  const [anioTxt, setAnioTxt] = useState(String(anio))
  const mesHoy = Number(hoyEnMadrid().slice(5, 7))
  const [vuelta, setVuelta] = useState(0)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [f, setF] = useState<PersonalAGuardar | null>(null)
  const [vista, setVista] = useState<'mes' | 'personas'>('mes')

  const r = useLeer(e.accountId && e.companyId && e.datos ? async () => leerPersonal(e.accountId!, e.companyId!, `${anio}-01-01`, `${anio}-12-31`) : null,
    `${e.companyId}:personal:${anio}:${vuelta}:${e.datos ? 'si' : 'no'}`)
  const lineas = useMemo(() => [...(r.datos ?? [])].sort((a, b) => a.mes - b.mes || a.linea - b.linea), [r.datos])
  const actividades = e.datos?.actividades ?? []
  const actPorDefecto = e.datos?.reglas.actividadPorDefecto?.id ?? actividades[0]?.id ?? ''
  const numAct = (id: string) => { const a = actividades.find((x) => x.id === id); return a ? `${a.numero ?? ''} · ${a.descripcion}` : '' }
  const txt = (c: number) => eur(c)

  const vacio = (): PersonalAGuardar => ({ id: null, actividadId: actPorDefecto, ejercicio: anio, mes: mesHoy, trabajadores: '1', sueldo: '', especie: '', baseIrpf: '', cuotaIrpf: '',
    seguridadSocial: '', indemnizaciones: '', dietas: '', aportaciones: '', mutua: '' })
  const aFicha = (p: Personal): PersonalAGuardar => ({ id: p.id, actividadId: p.actividadId, ejercicio: p.ejercicio, mes: p.mes, trabajadores: String(p.trabajadores),
    sueldo: txt(p.sueldo), especie: txt(p.especie), baseIrpf: txt(p.baseIrpf), cuotaIrpf: txt(p.cuotaIrpf), seguridadSocial: txt(p.seguridadSocial),
    indemnizaciones: txt(p.indemnizaciones), dietas: txt(p.dietas), aportaciones: txt(p.aportaciones), mutua: txt(p.mutua) })
  const ficha = f ?? vacio()
  const pon = (c: Partial<PersonalAGuardar>) => setF({ ...ficha, ...c })

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que="La pantalla de trabajadores" />

  async function hacer(fn: () => Promise<string | { id: string; texto: string }>, tras?: () => void) {
    setOcupado(true); setAviso(null)
    try {
      const x = await fn()
      setAviso({ tono: 'ok', texto: typeof x === 'string' ? x : x.texto })
      tras?.()
      setVuelta((v) => v + 1)
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha hecho: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setOcupado(false) }
  }
  const guardar = () => e.companyId && void hacer(() => guardarPersonal(e.companyId!, ficha), () => setF(null))
  const borrar = () => {
    if (!e.companyId || !ficha.id) return
    if (!window.confirm(`¿Borrar la línea de personal de ${MESES[ficha.mes - 1]} de ${ficha.ejercicio}?`)) return
    void hacer(() => borrarPersonal(e.companyId!, ficha.id!), () => setF(null))
  }
  const listo = !!ficha.actividadId && !ocupado
  const tot = lineas.reduce((s, p) => ({ gasto: s.gasto + suma(p), ret: s.ret + p.cuotaIrpf }), { gasto: 0, ret: 0 })

  return (
    <div className="au au-in au-inm" data-llena="si" data-prueba="trabajadores">
      <header className="au-cab au-in-cab">
        <h1>Trabajadores</h1>
        <span className="au-sepv" />
        <button type="button" className="au-enlace" aria-pressed={vista === 'mes'} onClick={() => setVista('mes')}>Por mes y actividad</button>
        <button type="button" className="au-enlace" aria-pressed={vista === 'personas'} onClick={() => setVista('personas')}>Por persona (190)</button>
        <span className="au-sepv" />
        {vista === 'mes' && <>
        <button type="button" className="au-ib" title="Guardar" aria-label="Guardar" onClick={guardar} disabled={!listo}><Save aria-hidden /></button>
        <button type="button" className="au-ib" title="Borrar" aria-label="Borrar" onClick={borrar} disabled={!ficha.id || ocupado}><X aria-hidden /></button>
        <button type="button" className="au-ib" title="Nueva" aria-label="Nueva" onClick={() => { setF(vacio()); setAviso(null) }} disabled={ocupado}><FilePlus2 aria-hidden /></button>
        </>}
        <span className="au-sepv" />
        <label className="au-campo" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><span>Año</span>
          <input className="au-control au-num" aria-label="Año" style={{ width: 80 }} inputMode="numeric" value={anioTxt}
            onChange={(x) => { const t = x.target.value.replace(/\D/g, '').slice(0, 4); setAnioTxt(t); const n = Number(t); if (t.length === 4 && n >= 2000 && n <= 2100) { setAnio(n); setF(null) } }} /></label>
        <span className="au-esp" />
      </header>
      {vista === 'personas' && e.accountId && e.companyId && <PersonasTrabajadores accountId={e.accountId} companyId={e.companyId} anio={anio} />}
      {vista === 'mes' && <div className="au-inm-cuerpo">
        {aviso && <div className="au-caja au-inm-aviso" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
        {r.error && <div className="au-caja au-inm-aviso" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
        <div className="au-inm-lista">
          <div className="au-tarj">
            <table>
              <thead><tr><th>Mes</th><th>Actividad</th><th className="au-num">Trabajadores</th><th className="au-num">Sueldos y especie</th><th className="au-num">Retención IRPF</th><th className="au-num">Seg. Social empresa</th><th>Origen</th></tr></thead>
              <tbody>
                {!r.datos && !r.error && <tr><td colSpan={7} className="au-vacia">Leyendo…</td></tr>}
                {r.datos && lineas.length === 0 && <tr><td colSpan={7} className="au-vacia">Sin personal en {anio}. Pulsa «Nueva» para apuntar el de un mes.</td></tr>}
                {lineas.map((p) => (
                  <tr key={p.id} data-clic="si" tabIndex={0} aria-selected={p.id === ficha.id} onClick={() => { setF(aFicha(p)); setAviso(null) }}
                    onKeyDown={(k) => { if (k.key === 'Enter') { setF(aFicha(p)); setAviso(null) } }}>
                    <td>{MESES[p.mes - 1]}</td><td className="au-corta" title={numAct(p.actividadId)}>{numAct(p.actividadId)}</td><td className="au-num">{p.trabajadores}</td>
                    <td className="au-num">{eur(p.sueldo + p.especie)}</td><td className="au-num">{eur(p.cuotaIrpf)}</td><td className="au-num">{eur(p.seguridadSocial)}</td>
                    <td>{p.origen === "sumied" ? "Sumied" : "ERP10"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lineas.length > 0 && <p className="au-nota">En {anio}: gasto de personal <b>{eur(tot.gasto)} €</b> · retenciones <b>{eur(tot.ret)} €</b>.</p>}
        </div>
        <div className="au-inm-datos" style={{ gridTemplateColumns: '1fr' }}>
          <div className="au-bloque" aria-label="Personal del mes">
            <h3>{ficha.id ? 'Personal del mes' : 'Nueva línea de personal'}</h3>
            <div className="au-fila">
              <label className="au-campo" style={{ width: 150 }}><span>Mes</span>
                <select className="au-control" aria-label="Mes" value={ficha.mes} onChange={(x) => pon({ mes: Number(x.target.value) })}>
                  {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select></label>
              <label className="au-campo" style={{ flex: 1 }}><span>Actividad</span>
                <select className="au-control" aria-label="Actividad" value={ficha.actividadId} onChange={(x) => pon({ actividadId: x.target.value })}>
                  {actividades.map((a) => <option key={a.id} value={a.id}>{numAct(a.id)}</option>)}
                </select></label>
              <label className="au-campo" style={{ width: 110 }}><span>Trabajadores</span>
                <input className="au-control au-num" aria-label="Trabajadores" inputMode="numeric" value={ficha.trabajadores} onChange={(x) => pon({ trabajadores: x.target.value.replace(/\D/g, '') })} /></label>
            </div>
            <div className="au-fila" style={{ flexWrap: 'wrap' }}>
              {CAMPOS.map((c) => (
                <label key={c.campo} className="au-campo" style={{ width: 215 }} title={c.ayuda}><span>{c.texto}</span>
                  <input className="au-control au-num" aria-label={c.texto} inputMode="decimal" placeholder="0,00" value={String(ficha[c.campo] ?? '')} onChange={(x) => pon({ [c.campo]: x.target.value } as Partial<PersonalAGuardar>)} /></label>
              ))}
            </div>
            <p className="au-nota">Los sueldos, la Seguridad Social y lo demás van al libro de gastos y al 130; la retención, al 111. Si ya hay un 130 presentado de ese trimestre, el mes no se cambia.</p>
          </div>
        </div>
      </div>}
    </div>
  )
}
