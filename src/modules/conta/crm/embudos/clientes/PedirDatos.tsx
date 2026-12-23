// src/modules/conta/crm/embudos/clientes/PedirDatos.tsx
//
// EMB3 · Al mover, si el paso pide algo que la ficha no tiene, se pregunta aquí mismo y se pasa de una vez. Al perder, el
// motivo. Con varias elegidas solo se pregunta el motivo, y vale para todas.
import { useState } from 'react'
import { X } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import type { PasoEmbudo } from '../modelo'
import type { Cambios } from './api'
import { leerImporte, opcionesDe, type Campo, type TarjetaCliente } from './modelo'
import { elegibles, MOTIVO, nombreCampo } from './pide'

export interface Pregunta { tarjetas: TarjetaCliente[]; a: PasoEmbudo; obligatorios: string[]; avisos: string[] }

export default function PedirDatos({ q, campos, personas, ocupado, cerrar, alSeguir }: {
  q: Pregunta; campos: readonly Campo[]; personas: PersonaChat[]; ocupado: boolean; cerrar: () => void
  /** Los datos que hay que guardar en cada ficha antes de moverla. */
  alSeguir: (cambios: (t: TarjetaCliente) => Cambios) => void
}) {
  const [v, setV] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const uno = q.tarjetas.length === 1 ? q.tarjetas[0] : null
  const poner = (k: string, x: string) => { setV({ ...v, [k]: x }); setError(null) }
  const val = (k: string) => (v[k] ?? '').trim()
  const pedidos = [...q.obligatorios, ...q.avisos]
  const soloMotivo = pedidos.length === 1 && pedidos[0] === MOTIVO

  const seguir = () => {
    for (const c of q.obligatorios) if (c === 'contacto' ? !val('telefono') && !val('correo') : !val(c)) return setError(c === MOTIVO ? 'Elige el motivo.' : `Falta ${nombreCampo(c, campos)}.`)
    const importe = leerImporte(val('importe'))
    if (Number.isNaN(importe) || (q.obligatorios.includes('importe') && !importe)) return setError('El importe tiene que ser un número mayor que cero, por ejemplo 1.200 o 48,40.')
    alSeguir((t) => {
      const c: Cambios = {}, datos: Record<string, unknown> = {}
      if (val('telefono')) c.telefono = val('telefono')
      if (val('correo')) c.correo = val('correo')
      if (val('nif')) c.nif = val('nif')
      if (val('importe')) c.importe = importe
      if (val('responsable_id')) c.responsable_id = val('responsable_id')
      for (const k of pedidos) if (k.startsWith('datos.') && val(k)) datos[k.slice(6)] = campos.find((x) => `datos.${x.clave}` === k)?.tipo === 'numero' && Number.isFinite(Number(val(k).replace(',', '.'))) ? Number(val(k).replace(',', '.')) : val(k)
      return Object.keys(datos).length ? { ...c, datos: { ...t.ficha.datos, ...datos } } : c
    })
  }

  const caja = (k: string, i: number) => {
    const extra = q.avisos.includes(k) ? <em> (si lo tienes)</em> : null
    if (k === 'contacto') return <div key={k} className="tn-dos">
      <label className="tn-campo"><span>Teléfono{extra}</span><input autoFocus={i === 0} className="tar-input" type="tel" maxLength={30} value={v.telefono ?? ''} onChange={(e) => poner('telefono', e.target.value)} /></label>
      <label className="tn-campo"><span>o correo{extra}</span><input className="tar-input" type="email" maxLength={160} value={v.correo ?? ''} onChange={(e) => poner('correo', e.target.value)} /></label></div>
    const campo = campos.find((c) => `datos.${c.clave}` === k), opciones = k === 'responsable_id' ? personas.map((p) => ({ clave: p.user_id, nombre: p.nombre })) : campo ? elegibles(opcionesDe([campo], campo.clave)) : []
    if (k === MOTIVO) return (
      <fieldset key={k} className="ped-motivos"><legend className={soloMotivo ? 'sr-only' : undefined}>Motivo</legend>
        {opciones.map((o) => <label key={o.clave} data-puesto={v[k] === o.clave}><input type="radio" name="motivo" checked={v[k] === o.clave} onChange={() => poner(k, o.clave)} />{o.nombre}</label>)}</fieldset>
    )
    return <label key={k} className="tn-campo"><span>{nombreCampo(k, campos)}{extra}</span>{opciones.length
      ? <select autoFocus={i === 0} className="tar-select" value={v[k] ?? ''} onChange={(e) => poner(k, e.target.value)}><option value="">Elegir</option>{opciones.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}</select>
      : <input autoFocus={i === 0} className="tar-input" type={campo?.tipo === 'fecha' ? 'date' : 'text'} inputMode={k === 'importe' ? 'decimal' : undefined} maxLength={200} value={v[k] ?? ''} onChange={(e) => poner(k, e.target.value)} />}</label>
  }
  const titulo = q.a.cierre === 'perdido' ? (uno ? `¿Por qué se pierde ${uno.nombre}?` : `¿Por qué se pierden los ${q.tarjetas.length}?`) : `Para pasar a «${q.a.nombre}»`
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn ped" role="dialog" aria-modal="true" aria-label={titulo} onSubmit={(e) => { e.preventDefault(); if (!ocupado) seguir() }}>
        <header><h2>{titulo}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin moverlo" onClick={cerrar}><X size={16} /></button></header>
        {q.a.cierre !== 'perdido' && uno && <p className="tar-gris">A {uno.nombre} le falta esto. Se guarda en su ficha y pasa.</p>}
        {pedidos.map(caja)}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer><button type="submit" className="tar-boton principal" disabled={ocupado}>{q.a.cierre === 'perdido' ? `Pasar a «${q.a.nombre}»` : 'Guardar y pasar'}</button></footer>
      </form>
    </div>
  )
}
