// src/modules/conta/renta/mesa/Familia.tsx
//
// REN3 · La familia de una renta: lo que se lee en el panel y el cuadro donde se cambia (cónyuge, hijos y ascendientes a cargo).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2, X } from 'lucide-react'
import * as api from './api'
import { COMUNIDADES, nombreComunidad } from './comunidades'
import { calculaSumied, edadAlCierre, errorFamilia, PAPELES, personaNueva, type Modalidad, type Papel, type PersonaRenta, type RentaMesa } from './modelo'
import { claveRenta } from './useMesa'

export function FamiliaEnPanel({ cuenta, r, ejercicio, alCambiar }: { cuenta: string; r: RentaMesa; ejercicio: number; alCambiar: (ps: PersonaRenta[]) => void }) {
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'familia', r.id], queryFn: () => api.leerFamilia(cuenta, r.id) })
  const ps = q.data ?? []
  const cerrada = r.estado === 'presentada' || r.estado === 'rectificada'
  const comunidad = ps.find((p) => p.papel === 'declarante')?.comunidad ?? null
  return (
    <section className="mesa-familia" aria-label="La familia">
      <h3>La familia<span className="tar-num">{r.modalidad === 'conjunta' ? 'Conjunta' : 'Individual'}</span></h3>
      {q.isPending && <p className="tar-gris">Leyendo la familia…</p>}
      {q.isError && <p className="tar-error" role="alert">{(q.error as Error).message}</p>}
      <ul>
        {ps.map((p) => {
          const edad = edadAlCierre(p.nacimiento, ejercicio)
          return <li key={p.id}><b>{p.nombre || 'Sin nombre'}</b><small>{[PAPELES[p.papel], edad == null ? 'falta la fecha de nacimiento' : `${edad} ${edad === 1 ? 'año' : 'años'}`, p.discapacidad ? `discapacidad del ${p.discapacidad} %` : null,
            p.papel === 'declarante' ? (p.comunidad ? nombreComunidad(p.comunidad) : 'falta la comunidad') : null].filter(Boolean).join(' · ')}</small></li>
        })}
      </ul>
      {!calculaSumied(comunidad) && <div className="tar-aviso" data-tono="duda" role="note"><span>Sumied todavía no calcula los tipos de {nombreComunidad(comunidad)}: esta, en Renta WEB.</span></div>}
      {q.isSuccess && !cerrada && <button type="button" className="tar-boton" onClick={() => alCambiar(ps)}>{ps.length > 1 ? 'Cambiar la familia' : 'Apuntar cónyuge e hijos'}</button>}
      {cerrada && <p className="tar-gris">Ya está presentada: la familia no se cambia.</p>}
    </section>
  )
}

const OTROS: readonly { papel: Papel; boton: string }[] = [{ papel: 'conyuge', boton: 'Cónyuge' }, { papel: 'descendiente', boton: 'Hijo' }, { papel: 'ascendiente', boton: 'Ascendiente' }]

export function EditarFamilia({ nombre, ejercicio, modalidad: de, personas, alGuardar, cerrar }: {
  nombre: string; ejercicio: number; modalidad: Modalidad; personas: PersonaRenta[]; alGuardar: (m: Modalidad, ps: PersonaRenta[]) => Promise<string | null>; cerrar: () => void
}) {
  const [modalidad, setModalidad] = useState<Modalidad>(de)
  // Cada fila lleva su clave de pantalla: al quitar una del medio, las demás no cambian de sitio lo escrito.
  const [ps, setPs] = useState(() => personas.map((p, i) => ({ ...p, clave: p.id ?? `n${i}` })))
  const [siguiente, setSiguiente] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [tocado, setTocado] = useState(false)
  const tocar = () => { setTocado(true); setError(null) }
  const poner = (clave: string, c: Partial<PersonaRenta>) => { tocar(); setPs((l) => l.map((p) => (p.clave === clave ? { ...p, ...c } : p))) }
  const anadir = (papel: Papel) => { tocar(); setPs((l) => [...l, { ...personaNueva(papel), clave: `x${siguiente}` }]); setSiguiente((n) => n + 1) }
  const hayConyuge = ps.some((p) => p.papel === 'conyuge')

  const enviar = async () => {
    if (ocupado) return
    const mal = errorFamilia(modalidad, ps, ejercicio)
    if (mal) { setError(mal); return }
    setError(null); setOcupado(true)
    const fallo = await alGuardar(modalidad, ps)
    if (fallo) { setError(fallo); setOcupado(false) }
  }
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !tocado) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn mesa-abrir" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`La familia de ${nombre}`} onSubmit={(e) => { e.preventDefault(); void enviar() }}>
        <header><h2>La familia de {nombre}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin guardar" onClick={cerrar}><X size={16} /></button></header>
        <label className="tn-campo"><span>Cómo se presenta</span>
          <select autoFocus className="tar-select" value={modalidad} onChange={(e) => { tocar(); setModalidad(e.target.value as Modalidad) }}><option value="individual">Individual</option><option value="conjunta">Conjunta</option></select>
        </label>
        {ps.map((p) => (
          <fieldset key={p.clave} className="mesa-persona">
            <legend>{PAPELES[p.papel]}</legend>
            {p.papel !== 'declarante' && <button type="button" className="tar-icono tf-cuadro mesa-quitar" aria-label={`Quitar a ${p.nombre.trim() || PAPELES[p.papel].toLowerCase()}`} onClick={() => { tocar(); setPs((l) => l.filter((x) => x.clave !== p.clave)) }}><Trash2 size={15} /></button>}
            <div className="emb-dos">
              <label className="tn-campo mesa-nombre"><span>Nombre y apellidos</span><input className="tar-input" value={p.nombre} maxLength={200} autoComplete="off" onChange={(e) => poner(p.clave, { nombre: e.target.value })} /></label>
              <label className="tn-campo"><span>Fecha de nacimiento</span><input className="tar-input" type="date" value={p.nacimiento} max={`${ejercicio}-12-31`} onChange={(e) => poner(p.clave, { nacimiento: e.target.value })} /></label>
              <label className="tn-campo"><span>Discapacidad</span>
                <select className="tar-select" value={p.discapacidad ?? ''} onChange={(e) => poner(p.clave, { discapacidad: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Ninguna</option><option value="33">Del 33 % al 64 %</option><option value="65">65 % o más</option>
                  {p.discapacidad != null && ![33, 65].includes(p.discapacidad) && <option value={p.discapacidad}>{p.discapacidad} %</option>}
                </select>
              </label>
              {p.papel === 'declarante' && (
                <label className="tn-campo mesa-nombre"><span>Dónde vivía el 31 de diciembre de {ejercicio}</span>
                  <select className="tar-select" value={p.comunidad} onChange={(e) => poner(p.clave, { comunidad: e.target.value })}><option value="">Sin apuntar</option>{COMUNIDADES.map((c) => <option key={c.clave} value={c.clave}>{c.nombre}</option>)}</select>
                </label>
              )}
            </div>
          </fieldset>
        ))}
        <div className="mesa-filtros" role="group" aria-label="Añadir a la familia">
          {OTROS.filter((o) => o.papel !== 'conyuge' || !hayConyuge).map((o) => <button key={o.papel} type="button" className="tar-boton" onClick={() => anadir(o.papel)}><Plus size={14} aria-hidden />{o.boton}</button>)}
        </div>
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar la familia'}</button></footer>
      </form>
    </div>
  )
}
