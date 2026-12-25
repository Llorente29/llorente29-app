// src/modules/conta/renta/mesa/Ingresos.tsx
//
// REN13 · Lo que no sale de los libros: sueldos, bancos, casas, ventas, planes y lo demás del declarante y de su cónyuge. En el panel, qué hay y
// qué falta por mirar; y el cuadro donde se escribe, por apartados y sin casillas (qué se pregunta: prerenta/ingresos.ts).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2, X } from 'lucide-react'
import { euros } from '@/modules/conta/renta/pantalla/formato'
import { APARTADOS, cuantosDe, errorIngresos, filaNueva, opcionesDe, QUE_VA_APARTE, sePregunta, SIN_INGRESOS, type Apartado, type CampoIngreso, type DefApartado, type DefLista, type Fila, type Ingresos } from '@/modules/conta/renta/prerenta/ingresos'
import * as api from './api'
import { leerCentimos, type PersonaRenta, type RentaMesa } from './modelo'
import { claveRenta } from './useMesa'

const estadoDe = (x: Ingresos, a: DefApartado) => { const n = cuantosDe(x, a); return `${n === 0 ? (x.visto[a.clave] ? 'No tiene' : 'Sin mirar') : n === 1 ? '1 dato' : `${n} datos`}${n && !x.visto[a.clave] ? ', sin acabar' : ''}` }

export function IngresosEnPanel({ cuenta, r, alCambiar }: { cuenta: string; r: RentaMesa; alCambiar: (ps: PersonaRenta[], de: PersonaRenta) => void }) {
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'familia', r.id], queryFn: () => api.leerFamilia(cuenta, r.id) })
  const ps = q.data ?? [], suyos = ps.filter((p) => p.papel === 'declarante' || (p.papel === 'conyuge' && !p.fallecimiento))
  const cerrada = r.estado === 'presentada' || r.estado === 'rectificada'
  if (!q.isSuccess) return null
  return (
    <section className="mesa-familia" aria-label="Ingresos">
      <h3>Ingresos</h3>
      {suyos.map((p) => {
        const x = p.ingresos ?? SIN_INGRESOS, vistos = APARTADOS.filter((a) => x.visto[a.clave]).length, empezado = vistos > 0 || !!x.aparte || APARTADOS.some((a) => cuantosDe(x, a) > 0), quien = p.papel === 'conyuge' ? 'su cónyuge' : 'el declarante'
        return (
          <div key={p.id ?? p.papel} className="mesa-ingresos">
            <p><b>{p.nombre || 'Sin nombre'}</b><small>{vistos === APARTADOS.length ? 'Todo mirado' : empezado ? `${vistos} de ${APARTADOS.length} apartados mirados` : 'Sueldos, bancos, casas, ventas y planes: sin mirar'}</small></p>
            {empezado && <ul>{APARTADOS.map((a) => <li key={a.clave} data-falta={!x.visto[a.clave]}><span>{a.titulo}</span><small>{estadoDe(x, a)}</small></li>)}</ul>}
            {x.aparte.trim() && <small>Se hace a mano: {x.aparte}</small>}
            {!cerrada && <button type="button" className="tar-boton" aria-label={`${empezado ? 'Cambiar' : 'Apuntar'} los ingresos de ${p.nombre || quien}`} onClick={() => alCambiar(ps, p)}>{empezado ? 'Cambiar sus ingresos' : 'Apuntar sus ingresos'}</button>}
          </div>
        )
      })}
    </section>
  )
}

interface FilaEscrita { clave: number; textos: Record<string, string> }
type Escrito = Partial<Record<Apartado, FilaEscrita[]>>
let siguiente = 1
const aTexto = (c: CampoIngreso, v: number | string | undefined) => (v === undefined ? '' : c.tipo === 'euros' ? euros(v as number).replace(/\s*€$/, '') : String(v))
const deFila = (l: DefLista, f: Fila): FilaEscrita => ({ clave: siguiente++, textos: Object.fromEntries(l.campos.map((c) => [c.clave, aTexto(c, f[c.clave])])) })

/** De lo escrito a lo que se guarda; un texto si no vale; nada si está vacío. */
function leerCampo(c: CampoIngreso, escrito: string): { valor?: number | string } | string {
  const t = escrito.trim()
  if (c.tipo === 'opcion') return { valor: escrito }
  if (!t) return {}
  if (c.tipo === 'si') return { valor: 1 }
  if (c.tipo === 'fecha') return /^(19|20)\d\d-\d\d-\d\d$/.test(t) ? { valor: t } : `«${c.texto}»: esa fecha no vale.`
  if (c.tipo === 'texto') { const x = c.forma ? t.toUpperCase().replace(/[^A-Z0-9,]/g, '') : t.slice(0, 60); return c.forma && !c.forma.es.test(x) ? `«${c.texto}»: ${c.forma.mal}.` : { valor: x } }
  if (c.tipo === 'numero') return /^\d{1,4}$/.test(t) && Number(t) <= c.maximo! ? { valor: Number(t) } : `«${c.texto}»: escribe un número entero${c.maximo! < 1000 ? ` hasta ${c.maximo}` : ''}.`
  const v = leerCentimos(t)
  return v == null ? `«${c.texto}» no es un importe: escríbelo como 1.234,56.` : { valor: v }
}

function Campo({ c, ejercicio, valor, alCambiar }: { c: CampoIngreso; ejercicio: number; valor: string; alCambiar: (t: string) => void }) {
  if (c.tipo === 'si') return <label className="tar-check mesa-nombre"><input type="checkbox" checked={valor === '1'} onChange={(e) => alCambiar(e.target.checked ? '1' : '')} /><span>{c.texto}{c.ayuda && <small className="tar-gris"> {c.ayuda}</small>}</span></label>
  if (c.tipo === 'opcion') return <label className="tn-campo mesa-nombre"><span>{c.texto}</span><select className="tar-select" value={valor} onChange={(e) => alCambiar(e.target.value)}>{opcionesDe(c, ejercicio, valor).map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}</select></label>
  if (c.tipo === 'fecha' || c.tipo === 'texto') return <label className="tn-campo"><span>{c.texto}</span><input className="tar-input" type={c.tipo === 'fecha' ? 'date' : 'text'} autoComplete="off" value={valor} onChange={(e) => alCambiar(e.target.value)} />{c.ayuda && <small className="tar-gris">{c.ayuda}</small>}</label>
  const entero = c.tipo === 'numero'
  return (
    <label className="tn-campo"><span>{c.texto}</span>
      <input className="tar-input" inputMode={entero ? 'numeric' : 'decimal'} autoComplete="off" placeholder={entero ? String(c.defecto ?? 0) : '0,00'} value={valor} onChange={(e) => alCambiar(e.target.value)} />
      {c.ayuda && <small className="tar-gris">{c.ayuda}</small>}
    </label>
  )
}

export function ApuntarIngresos({ ejercicio, persona, conConyuge, alGuardar, cerrar }: { ejercicio: number; persona: PersonaRenta; conConyuge: boolean; alGuardar: (x: Ingresos) => Promise<string | null>; cerrar: () => void }) {
  const [de] = useState(() => persona.ingresos ?? SIN_INGRESOS)
  const [visto, setVisto] = useState(de.visto)
  const [aparte, setAparte] = useState(de.aparte)
  const [sueltos, setSueltos] = useState<Record<string, string>>(() => Object.fromEntries(APARTADOS.flatMap((a) => a.sueltos.map((c) => [c.clave, aTexto(c, de.sueltos[c.clave])]))))
  const [listas, setListas] = useState<Escrito>(() => Object.fromEntries(APARTADOS.flatMap((a) => (a.lista ? [[a.clave, (de.listas[a.lista.clave] ?? []).map((f) => deFila(a.lista!, f))]] : []))))
  const [abierto, setAbierto] = useState<Apartado | null>(() => APARTADOS.find((a) => !de.visto[a.clave])?.clave ?? null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [tocado, setTocado] = useState(false)
  const nombre = persona.nombre || (persona.papel === 'conyuge' ? 'su cónyuge' : 'el declarante')
  const tocar = () => { setTocado(true); setError(null) }
  const filas = (a: Apartado) => listas[a] ?? []
  const cambiarFilas = (a: Apartado, f: (l: FilaEscrita[]) => FilaEscrita[]) => { tocar(); setListas((l) => ({ ...l, [a]: f(l[a] ?? []) })) }
  const campos = (a: DefApartado) => (a.lista ? a.lista.campos.filter((c) => c.clave !== 'conyuge' || conConyuge) : [])

  /** Lo escrito, listo para guardar; o qué está mal y en qué apartado. */
  const leer = (): { x: Ingresos } | { mal: string; donde: Apartado } => {
    const x: Ingresos = { visto, sueltos: {}, listas: {}, aparte: aparte.trim() }
    for (const a of APARTADOS) {
      for (const c of a.sueltos) {
        const v = leerCampo(c, sueltos[c.clave] ?? '')
        if (typeof v === 'string') return { mal: v, donde: a.clave }
        if (v.valor) x.sueltos[c.clave] = v.valor as number
      }
      if (!a.lista) continue
      const l: Fila[] = []
      for (const [i, f] of filas(a.clave).entries()) {
        const fila: Fila = {}
        for (const c of a.lista.campos) if (c.tipo === 'opcion') fila[c.clave] = f.textos[c.clave] ?? ''
        for (const c of campos(a)) {
          if (!sePregunta(c, fila)) { delete fila[c.clave]; continue }
          const v = leerCampo(c, f.textos[c.clave] ?? '')
          if (typeof v === 'string') return { mal: `${a.lista.uno} ${i + 1}: ${v}`, donde: a.clave }
          if (v.valor !== undefined) fila[c.clave] = v.valor
        }
        l.push(fila)
      }
      if (l.length) x.listas[a.lista.clave] = l
      const mal = errorIngresos({ ...SIN_INGRESOS, listas: { [a.lista.clave]: l } }, ejercicio, conConyuge)
      if (mal) return { mal, donde: a.clave }
    }
    return { x }
  }
  const enviar = async () => {
    if (ocupado) return
    const r = leer()
    if ('mal' in r) { setAbierto(r.donde); setError(r.mal); return }
    setError(null); setOcupado(true)
    const fallo = await alGuardar(r.x)
    if (fallo) { setError(fallo); setOcupado(false) }
  }
  const cuantos = (a: DefApartado) => filas(a.clave).length + a.sueltos.filter((c) => (sueltos[c.clave] ?? '').trim()).length
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !tocado) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn mesa-abrir" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`Ingresos de ${nombre}`} onSubmit={(e) => { e.preventDefault(); void enviar() }}>
        <header><h2>Ingresos de {nombre}</h2><button type="button" autoFocus className="tar-icono tf-cuadro" aria-label="Cerrar sin guardar" onClick={cerrar}><X size={16} /></button></header>
        <p className="tar-gris mesa-explica">Lo de {ejercicio} que no sale de sus libros. Marca cada apartado cuando esté todo: hasta entonces, la pre-renta lo pide.</p>
        {APARTADOS.map((a) => {
          const n = cuantos(a), abre = abierto === a.clave
          return (
            <section key={a.clave} className="mesa-apartado" data-visto={!!visto[a.clave]}>
              <h3><button type="button" aria-expanded={abre} onClick={() => setAbierto(abre ? null : a.clave)}><span>{a.titulo}</span><small>{n ? `${n} ${n === 1 ? 'dato' : 'datos'}${visto[a.clave] ? '' : ', sin acabar'}` : visto[a.clave] ? 'No tiene' : 'Sin mirar'}</small></button></h3>
              {abre && <div className="mesa-dentro">
                {a.ayuda && <p className="tar-gris mesa-explica">{a.ayuda}</p>}
                {a.lista && filas(a.clave).map((f, i) => {
                  const titulo = `${a.lista!.uno} ${i + 1}`
                  return (
                    <fieldset key={f.clave} className="mesa-persona">
                      <legend>{titulo}</legend>
                      <button type="button" className="tar-icono tf-cuadro mesa-quitar" aria-label={`Quitar: ${titulo}`} onClick={() => cambiarFilas(a.clave, (l) => l.filter((x) => x.clave !== f.clave))}><Trash2 size={15} /></button>
                      <div className="mesa-dos">
                        {campos(a).filter((c) => sePregunta(c, f.textos)).map((c) => <Campo key={c.clave} c={c} ejercicio={ejercicio} valor={f.textos[c.clave] ?? ''} alCambiar={(t) => cambiarFilas(a.clave, (l) => l.map((x) => (x.clave === f.clave ? { ...x, textos: { ...x.textos, [c.clave]: t } } : x)))} />)}
                      </div>
                    </fieldset>
                  )
                })}
                {a.lista && <button type="button" className="tar-boton" onClick={() => cambiarFilas(a.clave, (l) => [...l, deFila(a.lista!, filaNueva(a.lista!))])}><Plus size={14} aria-hidden />{a.lista.anadir}</button>}
                {a.sueltos.length > 0 && <div className="mesa-dos">{a.sueltos.map((c) => <Campo key={c.clave} c={c} ejercicio={ejercicio} valor={sueltos[c.clave] ?? ''} alCambiar={(t) => { tocar(); setSueltos((s) => ({ ...s, [c.clave]: t })) }} />)}</div>}
                <label className="tar-check mesa-esta-todo"><input type="checkbox" checked={!!visto[a.clave]} onChange={(e) => { tocar(); const si = e.target.checked; setVisto((v) => { const r = { ...v }; if (si) r[a.clave] = true; else delete r[a.clave]; return r }) }} /><span>{n ? 'Está todo' : 'No tiene nada de esto'}</span></label>
              </div>}
            </section>
          )
        })}
        <label className="tn-campo"><span>Algo que no cabe aquí</span>
          <input className="tar-input" value={aparte} maxLength={300} autoComplete="off" onChange={(e) => { tocar(); setAparte(e.target.value) }} />
          <small className="tar-gris">{QUE_VA_APARTE} Con algo escrito, su renta se queda sin cifra y se hace a mano.</small>
        </label>
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar los ingresos'}</button></footer>
      </form>
    </div>
  )
}
