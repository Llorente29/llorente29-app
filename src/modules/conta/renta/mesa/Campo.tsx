// src/modules/conta/renta/mesa/Campo.tsx
//
// REN12 · De quien está en módulos, lo que su modelo 131 no dice: dónde está su quiosco de prensa y lo ingresado por cada producto del campo.
// Lo apuntado, en el panel, y el cuadro donde se cambia. Se guarda con las deducciones del declarante (prerenta/campo.ts).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2, X } from 'lucide-react'
import { euros } from '@/modules/conta/renta/pantalla/formato'
import { NADA_APUNTADO, type Apuntado } from '@/modules/conta/renta/prerenta/apuntado'
import { claseDe, errorAgraria, EUROS_AGRARIOS, ingresosDelCampo, leerAgrarias, leerQuiosco, MARCAS_AGRARIAS, nombreQuiosco, PARTES_AGRARIAS, PRODUCTOS, QUIOSCOS } from '@/modules/conta/renta/prerenta/campo'
import type { ActividadAgraria, ProductoAgrario } from '@/modules/conta/renta/motor/agrarias'
import * as api from './api'
import { leerCentimos, type PersonaRenta, type RentaMesa } from './modelo'
import { claveRenta } from './useMesa'

const suyo = (ps: readonly PersonaRenta[]) => ps.find((p) => p.papel === 'declarante')?.renta ?? NADA_APUNTADO

/** `enModulos`: su última pre-renta era de módulos. Con algo apuntado sale siempre. */
export function CampoEnPanel({ cuenta, r, enModulos, alCambiar }: { cuenta: string; r: RentaMesa; enModulos: boolean; alCambiar: (ps: PersonaRenta[]) => void }) {
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'familia', r.id], queryFn: () => api.leerFamilia(cuenta, r.id) })
  const ps = q.data ?? [], a = suyo(ps), hay = !!a.quiosco || a.agrarias.length > 0
  if (!q.isSuccess || (!enModulos && !hay)) return null
  const cerrada = r.estado === 'presentada' || r.estado === 'rectificada'
  return (
    <section className="mesa-familia" aria-label="Quiosco o campo">
      <h3>Quiosco o campo</h3>
      {!hay && <p className="tar-gris">Solo si su actividad en módulos es un quiosco de prensa en la calle, o es agrícola, ganadera, forestal o de mejillón.</p>}
      <ul>
        {a.quiosco && <li><b>Quiosco de prensa</b><small>{nombreQuiosco(a.quiosco)}</small></li>}
        {a.agrarias.map((x, i) => <li key={i}><b>{x.productos.map((p) => PRODUCTOS.find((k) => k.clave === p.producto)!.nombre).join(' · ')}</b><small>{euros(ingresosDelCampo([x]))} ingresados</small></li>)}
      </ul>
      {!cerrada && <button type="button" className="tar-boton" onClick={() => alCambiar(ps)}>{hay ? 'Cambiar el quiosco o el campo' : 'Apuntar quiosco o campo'}</button>}
    </section>
  )
}

interface FilaProducto { clave: number; producto: ProductoAgrario | ''; ingresos: string; transformado: boolean }
interface Explotacion { clave: number; productos: FilaProducto[]; textos: Record<string, string>; si: Record<string, boolean> }
const escrito = (cents: number | undefined) => (cents === undefined ? '' : euros(cents).replace(/\s*€$/, ''))
let siguiente = 1
const filaNueva = (): FilaProducto => ({ clave: siguiente++, producto: '', ingresos: '', transformado: false })
const deGuardada = (a: ActividadAgraria): Explotacion => ({
  clave: siguiente++, productos: a.productos.map((p) => ({ clave: siguiente++, producto: p.producto, ingresos: escrito(p.ingresos), transformado: !!p.transformado })),
  textos: { ...Object.fromEntries(EUROS_AGRARIOS.map((c) => [c.clave, escrito(a[c.clave])])), ...Object.fromEntries(PARTES_AGRARIAS.map((c) => [c.clave, a[c.clave] ? String(a[c.clave]) : ''])), bateas: a.bateas ? String(a.bateas) : '' },
  si: Object.fromEntries(MARCAS_AGRARIAS.map((c) => [c.clave, !!a[c.clave]])),
})
const claseDeLoEscrito = (e: Explotacion) => claseDe({ productos: e.productos.flatMap((p) => (p.producto ? [{ producto: p.producto, ingresos: 0 }] : [])) })

export function ApuntarCampo({ nombre, ejercicio, personas, alGuardar, cerrar }: { nombre: string; ejercicio: number; personas: readonly PersonaRenta[]; alGuardar: (a: Apuntado) => Promise<string | null>; cerrar: () => void }) {
  const [de] = useState(() => suyo(personas))
  const [quiosco, setQuiosco] = useState(de.quiosco)
  const [es, setEs] = useState<Explotacion[]>(() => de.agrarias.map(deGuardada))
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [tocado, setTocado] = useState(false)
  const tocar = () => { setTocado(true); setError(null) }
  const cambiar = (clave: number, f: (e: Explotacion) => Explotacion) => { tocar(); setEs((l) => l.map((e) => (e.clave === clave ? f(e) : e))) }
  const cambiarFila = (e: Explotacion, fila: number, c: Partial<FilaProducto>) => cambiar(e.clave, (x) => ({ ...x, productos: x.productos.map((p) => (p.clave === fila ? { ...p, ...c } : p)) }))

  /** De lo escrito a lo que se guarda; un texto si algo no vale. */
  const leer = (e: Explotacion): ActividadAgraria | string => {
    const clase = claseDeLoEscrito(e), productos: ActividadAgraria['productos'] = [], suelto: Record<string, unknown> = {}
    for (const p of e.productos) {
      if (!p.producto && !p.ingresos.trim()) continue
      const v = leerCentimos(p.ingresos)
      if (!p.producto) return 'Elige el producto de cada ingreso.'
      if (v == null) return 'Escribe lo ingresado por cada producto como 1.234,56.'
      productos.push({ producto: p.producto, ingresos: v, ...(p.transformado ? { transformado: true } : {}) })
    }
    for (const c of EUROS_AGRARIOS) {
      const t = (e.textos[c.clave] ?? '').trim()
      if (!t || !c.clases.includes(clase)) continue
      const v = leerCentimos(t)
      if (v == null) return `«${c.texto}» no es un importe: escríbelo como 1.234,56.`
      suelto[c.clave] = v
    }
    for (const c of [...PARTES_AGRARIAS, { clave: 'bateas', texto: 'Bateas', clases: ['mejillon'] as const }]) {
      const t = (e.textos[c.clave] ?? '').trim()
      if (!t || !(c.clases as readonly string[]).includes(clase)) continue
      if (!/^\d{1,3}$/.test(t) || Number(t) > (c.clave === 'bateas' ? 99 : 100)) return `«${c.texto}»: escribe un número entero${c.clave === 'bateas' ? '' : ' del 0 al 100'}.`
      suelto[c.clave] = Number(t)
    }
    for (const c of MARCAS_AGRARIAS) if (e.si[c.clave]) suelto[c.clave] = true
    const cruda = { productos, ...suelto } as ActividadAgraria
    return errorAgraria(cruda) ?? leerAgrarias([cruda])[0]
  }
  const enviar = async () => {
    if (ocupado) return
    const agrarias: ActividadAgraria[] = []
    for (const e of es) { const a = leer(e); if (typeof a === 'string') { setError(a); return } agrarias.push(a) }
    setError(null); setOcupado(true)
    const fallo = await alGuardar({ ...de, quiosco, agrarias })
    if (fallo) { setError(fallo); setOcupado(false) }
  }
  const texto = (e: Explotacion, clave: string, que: string, ayuda: string | undefined, entero: boolean) => (
    <label key={clave} className="tn-campo"><span>{que}</span>
      <input className="tar-input" inputMode={entero ? 'numeric' : 'decimal'} autoComplete="off" placeholder={entero ? '0' : '0,00'} value={e.textos[clave] ?? ''} onChange={(x) => cambiar(e.clave, (y) => ({ ...y, textos: { ...y.textos, [clave]: x.target.value } }))} />
      {ayuda && <small className="tar-gris">{ayuda}</small>}
    </label>
  )
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !tocado) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn mesa-abrir" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`Quiosco o campo de ${nombre}`} onSubmit={(e) => { e.preventDefault(); void enviar() }}>
        <header><h2>Quiosco o campo de {nombre}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin guardar" onClick={cerrar}><X size={16} /></button></header>
        <p className="tar-gris mesa-explica">Lo que su modelo 131 no dice y la renta de {ejercicio} necesita. Sumied pone los índices y las reducciones.</p>
        <label className="tn-campo"><span>Quiosco de prensa en la calle</span>
          <select autoFocus className="tar-select" value={quiosco ?? ''} onChange={(e) => { tocar(); setQuiosco(leerQuiosco(e.target.value)) }}><option value="">No tiene</option>{QUIOSCOS.map((q) => <option key={q.clave} value={q.clave}>{q.nombre}</option>)}</select>
        </label>
        {es.length > 0 && <p className="tar-gris mesa-explica">En el campo, pon lo ingresado en el año por cada producto, con sus subvenciones, sus indemnizaciones y su parte de la PAC.</p>}
        {es.map((e, n) => {
          const clase = claseDeLoEscrito(e), titulo = es.length > 1 ? `Explotación ${n + 1}` : 'Explotación'
          return (
            <fieldset key={e.clave} className="mesa-persona mesa-campo">
              <legend>{titulo}</legend>
              <button type="button" className="tar-icono tf-cuadro mesa-quitar" aria-label={`Quitar la ${titulo.toLowerCase()}`} onClick={() => { tocar(); setEs((l) => l.filter((x) => x.clave !== e.clave)) }}><Trash2 size={15} /></button>
              {e.productos.map((p, i) => (
                <div key={p.clave} className="emb-dos">
                  <label className="tn-campo mesa-nombre"><span>Producto{e.productos.length > 1 ? ` ${i + 1}` : ''}</span>
                    <select className="tar-select" value={p.producto} onChange={(x) => cambiarFila(e, p.clave, { producto: x.target.value as ProductoAgrario | '', transformado: false })}><option value="">Elige</option>{PRODUCTOS.map((k) => <option key={k.clave} value={k.clave}>{k.nombre}</option>)}</select>
                  </label>
                  <label className="tn-campo"><span>Ingresado</span><input className="tar-input" inputMode="decimal" autoComplete="off" placeholder="0,00" value={p.ingresos} onChange={(x) => cambiarFila(e, p.clave, { ingresos: x.target.value })} /></label>
                  {PRODUCTOS.find((k) => k.clave === p.producto)?.seTransforma && <label className="tar-check"><input type="checkbox" checked={p.transformado} onChange={(x) => cambiarFila(e, p.clave, { transformado: x.target.checked })} /><span>Vende el producto ya transformado</span></label>}
                </div>
              ))}
              <div className="mesa-filtros"><button type="button" className="tar-boton" onClick={() => cambiar(e.clave, (x) => ({ ...x, productos: [...x.productos, filaNueva()] }))}><Plus size={14} aria-hidden />Otro producto</button></div>
              <div className="emb-dos">
                {EUROS_AGRARIOS.filter((c) => c.clases.includes(clase)).map((c) => texto(e, c.clave, c.texto, c.ayuda, false))}
                {PARTES_AGRARIAS.filter((c) => c.clases.includes(clase)).map((c) => texto(e, c.clave, c.texto, c.ayuda, true))}
                {clase === 'mejillon' && texto(e, 'bateas', 'Bateas', undefined, true)}
                {MARCAS_AGRARIAS.filter((c) => c.clases.includes(clase)).map((c) => <label key={c.clave} className="tar-check mesa-nombre"><input type="checkbox" checked={!!e.si[c.clave]} onChange={(x) => cambiar(e.clave, (y) => ({ ...y, si: { ...y.si, [c.clave]: x.target.checked } }))} /><span>{c.texto}</span></label>)}
              </div>
            </fieldset>
          )
        })}
        <div className="mesa-filtros" role="group" aria-label="Añadir"><button type="button" className="tar-boton" onClick={() => { tocar(); setEs((l) => [...l, { clave: siguiente++, productos: [filaNueva()], textos: {}, si: {} }]) }}><Plus size={14} aria-hidden />{es.length ? 'Otra explotación' : 'Explotación del campo'}</button></div>
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button></footer>
      </form>
    </div>
  )
}
