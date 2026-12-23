// src/modules/conta/estimacion/ApartadoRegimen.tsx
//
// AUT1 · En la ficha de la empresa («Tu empresa», Datos generales), el «Tipo de régimen» de ERP10 —Plan general, Directa
// normal, Directa simplificada, Objetiva (módulos)— y, con estimación, sus Actividades como en ERP10 (número, epígrafe,
// tipo, régimen de I.V.A. y grupos de ingresos y de gastos por defecto) y los libros que tiene que llevar (añadido de
// Sumied, maqueta aprobada). Cambiar el régimen cambia lo que enseña Contabilidad (la cinta y las pantallas); no borra
// nada: los asientos de antes se quedan y se dice cuántos. Cada guardado confirma con lo guardado o dice por qué no.

import { useState } from 'react'
import { Save } from 'lucide-react'
import { refrescarContextoEsqueleto } from '@/modules/conta/esqueleto/useEsqueleto'
import { useLeer } from '@/modules/conta/libros/contexto'
import {
  contarAsientos, guardarActividadErp10, guardarRegimen, leerActividades, leerGrupos, leerRegimen, type ActividadFicha,
} from '@/modules/conta/services/estimacionService'
import { REGIMENES, esEstimacion, librosQueLleva, textoRegimen, type Regimen } from './regimen'
import { Ajustes130 } from './Ajustes130'
import './estimacion.css'
import './modelo130.css'

const REGIMENES_IVA: { valor: string; texto: string }[] = [
  { valor: '', texto: 'Sin poner' }, { valor: 'general', texto: 'Régimen general' }, { valor: 'recargo_equivalencia', texto: 'Recargo de equivalencia' },
  { valor: 'simplificado', texto: 'Régimen simplificado' }, { valor: 'reagp', texto: 'Agricultura, ganadería y pesca' }, { valor: 'exento', texto: 'Exento' },
]

export function ApartadoRegimen({ accountId, companyId, userId }: { accountId: string; companyId: string; userId: string | null }) {
  const [vuelta, setVuelta] = useState(0)
  const r = useLeer(async () => {
    const [regimen, actividades, gi, gg] = await Promise.all([leerRegimen(accountId, companyId), leerActividades(accountId, companyId), leerGrupos('ingresos'), leerGrupos('gastos')])
    return { regimen, actividades, gi, gg, asientos: esEstimacion(regimen) ? await contarAsientos(accountId, companyId) : 0 }
  }, `${accountId}:${companyId}:regimen:${vuelta}`)
  const [elegido, setElegido] = useState<Regimen | null>(null)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const actual = r.datos?.regimen ?? null
  const valor = elegido ?? actual ?? 'plan_general'

  async function guardar() {
    if (!actual || valor === actual) return
    setGuardando(true); setAviso(null)
    try {
      const t = await guardarRegimen(accountId, companyId, userId, valor, textoRegimen(valor), actual)
      setAviso({ tono: 'ok', texto: `${t} ${esEstimacion(valor) ? 'Contabilidad enseña ahora los libros de ingresos y de gastos (Ficheros, Ingresos / Gastos, Listados); los asientos que tenga se quedan guardados.' : 'Contabilidad vuelve a enseñar el plan de cuentas y los asientos.'}` })
      setElegido(null); setVuelta((v) => v + 1)
      refrescarContextoEsqueleto()
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) })
    } finally { setGuardando(false) }
  }

  return (
    <section className="au au-tarjeta-ficha" style={{ height: 'auto', padding: 0, background: 'transparent', marginBottom: 16 }} aria-label="Tipo de régimen" data-prueba="ficha-regimen">
      <div className="au-ventana">
        <header className="au-cab">
          <h1>Tipo de régimen</h1>
          <span className="au-esp" />
          <select className="au-control" aria-label="Tipo de régimen" value={valor} disabled={!r.datos || guardando} onChange={(x) => { setElegido(x.target.value as Regimen); setAviso(null) }}>
            {REGIMENES.map((x) => <option key={x.valor} value={x.valor}>{x.texto}</option>)}
          </select>
          <button type="button" className="au-hb" data-tipo="pri" onClick={() => void guardar()} disabled={!actual || valor === actual || guardando}><Save aria-hidden /> {guardando ? 'Guardando…' : 'Guardar'}</button>
        </header>
        {r.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
        {aviso && <div className="au-caja au-resultado" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
        <div style={{ padding: '10px 16px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p className="au-nota" style={{ margin: 0 }}>{REGIMENES.find((x) => x.valor === valor)?.ayuda}</p>
          {r.datos && esEstimacion(r.datos.regimen) && r.datos.asientos > 0 && (
            <div className="au-caja" data-tono="info"><span className="au-ic">i</span>
              <div>Tiene <b>{r.datos.asientos} {r.datos.asientos === 1 ? 'asiento' : 'asientos'}</b> de cuando llevaba plan general: siguen guardados (no se borran) y no se ven con este régimen.</div>
            </div>
          )}
          {r.datos && (
            <div className="au-bloque">
              <h3>Libros que tiene que llevar<span className="au-anadido">Añadido de Sumied</span></h3>
              <p style={{ margin: '0 0 4px', fontSize: 13 }}>{librosQueLleva(valor, r.datos.actividades.map((a) => ({ kind: a.kind, vivo: a.viva }))).join(' · ')}</p>
              <p className="au-nota" style={{ margin: 0 }}>Sale de sus actividades (art. 68 del Reglamento del IRPF).</p>
            </div>
          )}
          {r.datos && esEstimacion(valor) && <Actividades key={vuelta} accountId={accountId} lista={r.datos.actividades} gi={r.datos.gi} gg={r.datos.gg} alGuardar={() => setVuelta((v) => v + 1)} />}
          {r.datos && (valor === 'directa_normal' || valor === 'directa_simplificada') && actual === valor && <Ajustes130 accountId={accountId} companyId={companyId} actividades={r.datos.actividades} />}
        </div>
      </div>
    </section>
  )
}

function Actividades({ accountId, lista, gi, gg, alGuardar }: { accountId: string; lista: ActividadFicha[]; gi: { codigo: string; descripcion: string }[]; gg: { codigo: string; descripcion: string }[]; alGuardar: () => void }) {
  const [filas, setFilas] = useState(lista)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [guardando, setGuardando] = useState<string | null>(null)
  const pon = (id: string, c: Partial<ActividadFicha>) => setFilas((fs) => fs.map((f) => (f.id === id ? { ...f, ...c } : f)))
  const cambiada = (f: ActividadFicha) => {
    const o = lista.find((x) => x.id === f.id)
    return !!o && (o.numero !== f.numero || o.regimenIva !== f.regimenIva || o.grupoIngresos !== f.grupoIngresos || o.grupoGastos !== f.grupoGastos)
  }
  async function guardar(f: ActividadFicha) {
    setGuardando(f.id); setAviso(null)
    try { setAviso({ tono: 'ok', texto: await guardarActividadErp10(accountId, f) }); alGuardar() } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) } finally { setGuardando(null) }
  }
  return (
    <div className="au-bloque" aria-label="Actividades">
      <h3>Actividades</h3>
      {aviso && <div className="au-caja" data-tono={aviso.tono} role="status" style={{ marginBottom: 8 }}><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
      {!filas.length ? <p className="au-nota">Sin actividades: ponlas en «A qué te dedicas».</p> : (
        <table className="au-lineas">
          <thead><tr><th>Número</th><th>Epígrafe I.A.E.</th><th>Descripción</th><th>Tipo</th><th>Régimen de I.V.A.</th><th>Grupo de ingresos</th><th>Grupo de gastos</th><th /></tr></thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id}>
                <td><input className="au-control" style={{ width: 64 }} inputMode="numeric" aria-label={`Número en ERP10 de ${f.descripcion}`} value={f.numero ?? ''} onChange={(x) => pon(f.id, { numero: x.target.value.trim() ? Number(x.target.value.replace(/\D/g, '')) || null : null })} /></td>
                {/* FIX2 · El epígrafe como viene de ERP10 («849.5»), no la clave del catálogo en solo cifras («8495»). */}
                <td>{f.epigrafe ?? '—'}</td>
                <td>{f.descripcion}{!f.viva && <span className="au-chip" data-tono="gris" style={{ marginLeft: 6 }}>de baja</span>}</td>
                <td>{f.kind === 'professional' ? 'Profesional' : 'Empresarial'}</td>
                <td><select className="au-control" aria-label={`Régimen de I.V.A. de ${f.descripcion}`} value={f.regimenIva ?? ''} onChange={(x) => pon(f.id, { regimenIva: x.target.value || null })}>{REGIMENES_IVA.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}</select></td>
                <td><select className="au-control" aria-label={`Grupo de ingresos de ${f.descripcion}`} value={f.grupoIngresos ?? ''} onChange={(x) => pon(f.id, { grupoIngresos: x.target.value || null })}><option value="">Sin poner</option>{gi.map((g) => <option key={g.codigo} value={g.codigo}>{g.codigo} · {g.descripcion}</option>)}</select></td>
                <td><select className="au-control" aria-label={`Grupo de gastos de ${f.descripcion}`} value={f.grupoGastos ?? ''} onChange={(x) => pon(f.id, { grupoGastos: x.target.value || null })}><option value="">Sin poner</option>{gg.map((g) => <option key={g.codigo} value={g.codigo}>{g.codigo} · {g.descripcion}</option>)}</select></td>
                <td><button type="button" className="au-hb" data-tipo={cambiada(f) ? 'pri' : undefined} disabled={!cambiada(f) || guardando === f.id} onClick={() => void guardar(f)}>{guardando === f.id ? 'Guardando…' : 'Guardar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="au-nota" style={{ margin: '6px 0 0' }}>El grupo de la actividad es el que lleva cada factura de esa actividad si nadie le pone otro.</p>
    </div>
  )
}
