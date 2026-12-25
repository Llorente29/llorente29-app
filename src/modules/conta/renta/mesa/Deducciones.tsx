// src/modules/conta/renta/mesa/Deducciones.tsx
//
// REN11 · Las deducciones de una renta: lo que hay apuntado, en el panel, y el cuadro donde se apunta. Solo se pregunta lo que existe en su
// comunidad y en su año. Lo que se apunta es lo pagado; el máximo y el porcentaje los pone el motor (prerenta/apuntado.ts).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { euros } from '@/modules/conta/renta/pantalla/formato'
import { CASILLAS_SI, cuantosApuntados, GRUPOS, IMPORTES, NADA_APUNTADO, sePide, type Apuntado, type ClaveImporte, type EstudiosHijo } from '@/modules/conta/renta/prerenta/apuntado'
import { CAMPOS_COMUNIDAD, camposDe, MAXIMO_CUANTOS } from '@/modules/conta/renta/prerenta/camposComunidad'
import * as api from './api'
import { edadAlCierre, leerCentimos, type PersonaRenta, type RentaMesa } from './modelo'
import { claveRenta } from './useMesa'

const suyo = (ps: readonly PersonaRenta[]) => ps.find((p) => p.papel === 'declarante')?.renta ?? NADA_APUNTADO

export function DeduccionesEnPanel({ cuenta, r, comunidad, ejercicio, alCambiar }: { cuenta: string; r: RentaMesa; comunidad: string | null; ejercicio: number; alCambiar: (ps: PersonaRenta[]) => void }) {
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'familia', r.id], queryFn: () => api.leerFamilia(cuenta, r.id) })
  const ps = q.data ?? [], a = suyo(ps)
  const dondeVive = ps.find((p) => p.papel === 'declarante')?.comunidad || comunidad
  const cerrada = r.estado === 'presentada' || r.estado === 'rectificada'
  // Lo que ya no se pide (se mudó) se ve igual, y se dice que no cuenta.
  const fuera = (c: Parameters<typeof sePide>[0]) => (sePide(c, dondeVive, ejercicio) ? '' : ' · no cuenta en su comunidad o su año')
  return (
    <section className="mesa-familia" aria-label="Deducciones">
      <h3>Deducciones</h3>
      {q.isPending && <p className="tar-gris">Leyendo las deducciones…</p>}
      {q.isError && <p className="tar-error" role="alert">{(q.error as Error).message}</p>}
      {q.isSuccess && !cuantosApuntados(a) && <p className="tar-gris">Nada apuntado: alquiler, estudios de los hijos, placas solares, familia numerosa…</p>}
      <ul>
        {IMPORTES.filter((c) => a.importes[c.clave] !== undefined).map((c) => <li key={c.clave}><b>{c.texto}</b><small>{euros(a.importes[c.clave]!)}{fuera(c)}</small></li>)}
        {a.numerosa && <li><b>Familia numerosa</b><small>{a.numerosa === 'especial' ? 'Categoría especial' : 'Categoría general'}</small></li>}
        {CASILLAS_SI.filter((c) => a.si[c.clave]).map((c) => <li key={c.clave}><b>{c.texto}</b><small>Sí{fuera(c)}</small></li>)}
        {CAMPOS_COMUNIDAD.filter((c) => a.propias[c.clave] !== undefined).map((c) => {
          const v = a.propias[c.clave], valor = c.tipo === 'euros' ? euros(v) : c.tipo === 'si' ? 'Sí' : c.tipo === 'cuantos' ? String(v) : c.opciones?.find((o) => o.valor === v)?.texto
          return <li key={c.clave}><b>{c.texto}</b><small>{valor}{camposDe(dondeVive, ejercicio).includes(c) ? '' : ' · no cuenta en su comunidad o su año'}</small></li>
        })}
        {ps.filter((p) => p.id && a.estudios[p.id]).map((p) => { const e = a.estudios[p.id!]; return <li key={p.id}><b>Estudios de {p.nombre}</b><small>{euros((e.escolaridad ?? 0) + (e.idiomas ?? 0) + (e.uniforme ?? 0))}</small></li> })}
      </ul>
      {q.isSuccess && !cerrada && <button type="button" className="tar-boton" onClick={() => alCambiar(ps)}>{cuantosApuntados(a) ? 'Cambiar las deducciones' : 'Apuntar deducciones'}</button>}
      {cerrada && <p className="tar-gris">Ya está presentada: las deducciones no se cambian.</p>}
    </section>
  )
}

const escrito = (cents: number | undefined) => (cents === undefined ? '' : euros(cents).replace(/\s*€$/, ''))
const DE_ESTUDIOS = [['escolaridad', 'Colegio', 'Infantil, primaria, ESO y FP básica; no bachillerato ni universidad'], ['idiomas', 'Idiomas', undefined], ['uniforme', 'Uniforme', undefined]] as const

export function ApuntarDeducciones({ nombre, ejercicio, comunidad, personas, alGuardar, cerrar }: {
  nombre: string; ejercicio: number; comunidad: string | null; personas: readonly PersonaRenta[]; alGuardar: (a: Apuntado) => Promise<string | null>; cerrar: () => void
}) {
  const [de] = useState(() => suyo(personas))
  const suyos = camposDe(comunidad, ejercicio)
  // Lo escrito, tal cual: se convierte al guardar. Las claves de los estudios: «estudios:persona:concepto».
  const [textos, setTextos] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(IMPORTES.map((c) => [c.clave, escrito(de.importes[c.clave])])),
    ...Object.fromEntries(Object.entries(de.estudios).flatMap(([id, e]) => DE_ESTUDIOS.map(([k]) => [`estudios:${id}:${k}`, escrito(e[k])]))),
    ...Object.fromEntries(CAMPOS_COMUNIDAD.filter((c) => c.tipo !== 'si').map((c) => { const v = de.propias[c.clave]; return [c.clave, c.tipo === 'euros' ? escrito(v) : v === undefined ? '' : String(v)] })),
  }))
  const [si, setSi] = useState<Record<string, boolean>>(() => ({ ...de.si, ...Object.fromEntries(CAMPOS_COMUNIDAD.filter((c) => c.tipo === 'si').map((c) => [c.clave, !!de.propias[c.clave]])), ...Object.fromEntries(Object.entries(de.estudios).map(([id, e]) => [`primerCiclo:${id}`, !!e.primerCiclo])) }))
  const [numerosa, setNumerosa] = useState(de.numerosa)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [tocado, setTocado] = useState(false)
  const tocar = () => { setTocado(true); setError(null) }
  const hijos = comunidad === 'madrid' ? personas.filter((p) => p.papel === 'descendiente' && p.id && (edadAlCierre(p.nacimiento, ejercicio) ?? 99) < 25) : []

  const enviar = async () => {
    if (ocupado) return
    let mal: string | null = null
    const leer = (clave: string, texto: string): number | undefined => {
      const t = (textos[clave] ?? '').trim()
      if (!t) return undefined
      const c = leerCentimos(t)
      if (c == null) mal ??= `«${texto}» no es un importe: escríbelo como 1.234,56.`
      return c ?? undefined
    }
    const importes: Partial<Record<ClaveImporte, number>> = {}
    for (const c of IMPORTES) { const v = leer(c.clave, c.texto); if (v !== undefined) importes[c.clave] = v }
    const propias: Record<string, number> = {}
    for (const c of CAMPOS_COMUNIDAD) {
      const t = (textos[c.clave] ?? '').trim()
      if (c.tipo === 'si') { if (si[c.clave]) propias[c.clave] = 1 }
      else if (c.tipo === 'euros') { const v = leer(c.clave, c.texto); if (v !== undefined) propias[c.clave] = v }
      else if (t && Number(t) !== 0) {
        if (!/^\d{1,2}$/.test(t) || Number(t) > (c.tipo === 'cuantos' ? MAXIMO_CUANTOS : 100)) mal ??= `«${c.texto}»: escribe cuántos son, del 1 al ${MAXIMO_CUANTOS}.`
        else propias[c.clave] = Number(t)
      }
    }
    const estudios: Record<string, EstudiosHijo> = {}
    for (const h of hijos) {
      const e: EstudiosHijo = {}
      for (const [k, texto] of DE_ESTUDIOS) { const v = leer(`estudios:${h.id}:${k}`, `${texto} de ${h.nombre}`); if (v !== undefined) e[k] = v }
      if (Object.keys(e).length) estudios[h.id!] = { ...e, ...(si[`primerCiclo:${h.id}`] ? { primerCiclo: true } : {}) }
    }
    if (si.numerosaReciente && !numerosa) mal ??= 'Di si la familia numerosa es general o especial.'
    if (mal) { setError(mal); return }
    setError(null); setOcupado(true)
    const fallo = await alGuardar({ ...de, importes, propias, numerosa, si: Object.fromEntries(CASILLAS_SI.filter((c) => si[c.clave]).map((c) => [c.clave, true as const])), estudios: hijos.length ? estudios : de.estudios })
    if (fallo) { setError(fallo); setOcupado(false) }
  }
  const euro = (clave: string, texto: string, ayuda?: string, cuantos = false) => (
    <label key={clave} className="tn-campo"><span>{texto}</span>
      <input className="tar-input" inputMode={cuantos ? 'numeric' : 'decimal'} autoComplete="off" value={textos[clave] ?? ''} placeholder={cuantos ? '0' : '0,00'} onChange={(e) => { tocar(); setTextos((t) => ({ ...t, [clave]: e.target.value })) }} />
      {ayuda && <small className="tar-gris">{ayuda}</small>}
    </label>
  )
  const elegir = (clave: string, texto: string, opciones: readonly { valor: number; texto: string }[], ayuda?: string) => (
    <label key={clave} className="tn-campo"><span>{texto}</span>
      <select className="tar-select" value={textos[clave] ?? ''} onChange={(e) => { tocar(); setTextos((t) => ({ ...t, [clave]: e.target.value })) }}><option value="">No</option>{opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}</select>
      {ayuda && <small className="tar-gris">{ayuda}</small>}
    </label>
  )
  const marca = (clave: string, texto: string, ayuda?: string) => <label key={clave} className="tar-check mesa-nombre"><input type="checkbox" checked={!!si[clave]} onChange={(e) => { tocar(); setSi((x) => ({ ...x, [clave]: e.target.checked })) }} /><span>{texto}{ayuda && <small className="tar-gris"> {ayuda}</small>}</span></label>
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !tocado) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn mesa-abrir" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`Las deducciones de ${nombre}`} onSubmit={(e) => { e.preventDefault(); void enviar() }}>
        <header><h2>Las deducciones de {nombre}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin guardar" onClick={cerrar}><X size={16} /></button></header>
        <p className="tar-gris mesa-explica">Escribe lo que pagó en {ejercicio}, sin ayudas ni becas. Sumied aplica el porcentaje, el máximo y el límite de renta. Los requisitos que no son de importe o edad los compruebas tú.</p>
        {!comunidad && <div className="tar-aviso" data-tono="duda" role="note">No se sabe en qué comunidad vive: apúntala en su familia y aquí saldrán también las suyas.</div>}
        {GRUPOS.map((g) => {
          const is = IMPORTES.filter((c) => c.grupo === g.clave && sePide(c, comunidad, ejercicio)), ss = CASILLAS_SI.filter((c) => c.grupo === g.clave && sePide(c, comunidad, ejercicio)), cs = suyos.filter((c) => c.grupo === g.clave)
          if (!is.length && !ss.length && !cs.length) return null
          return (
            <fieldset key={g.clave} className="mesa-persona">
              <legend>{g.titulo}</legend>
              <div className="emb-dos">
                {g.clave === 'familia' && <label className="tn-campo"><span>Título de familia numerosa</span>
                  <select className="tar-select" value={numerosa ?? ''} onChange={(e) => { tocar(); setNumerosa(e.target.value === 'general' || e.target.value === 'especial' ? e.target.value : null) }}><option value="">No tiene</option><option value="general">General</option><option value="especial">Especial</option></select>
                </label>}
                {is.map((c) => euro(c.clave, c.texto, 'ayuda' in c ? c.ayuda : undefined))}
                {cs.map((c) => (c.tipo === 'euros' ? euro(c.clave, c.texto, c.ayuda) : c.tipo === 'opcion' ? elegir(c.clave, c.texto, c.opciones ?? [], c.ayuda) : c.tipo === 'cuantos' ? euro(c.clave, c.texto, c.ayuda, true) : null))}
                {ss.map((c) => marca(c.clave, c.texto))}
                {cs.map((c) => (c.tipo === 'si' ? marca(c.clave, c.texto, c.ayuda) : null))}
              </div>
            </fieldset>
          )
        })}
        {hijos.map((h) => (
          <fieldset key={h.id} className="mesa-persona">
            <legend>Estudios de {h.nombre}</legend>
            <div className="emb-dos">{DE_ESTUDIOS.map(([k, texto, ayuda]) => euro(`estudios:${h.id}:${k}`, texto, ayuda))}{marca(`primerCiclo:${h.id}`, 'Va a infantil de 0 a 3 años')}</div>
          </fieldset>
        ))}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar las deducciones'}</button></footer>
      </form>
    </div>
  )
}
