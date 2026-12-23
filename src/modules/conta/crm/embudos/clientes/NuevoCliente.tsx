// src/modules/conta/crm/embudos/clientes/NuevoCliente.tsx
//
// EMB2 · «Nuevo cliente», con lo que se sepa: solo el nombre hace falta. Si el teléfono o el correo ya están en otra ficha, lo
// dice antes de crearla y deja abrir la que hay.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import * as api from './api'
import { eur, leerImporte, opcionesDe, type Campo } from './modelo'

export default function NuevoCliente({ titulo = 'Nuevo cliente', cuenta, campos, yo, personas, cerrar, alCrear, alAbrir }: {
  titulo?: string; cuenta: string; campos: readonly Campo[]; yo: string | null; personas: PersonaChat[]; cerrar: () => void
  /** Devuelve por qué no se ha creado; null si ha ido bien. */
  alCrear: (n: api.NuevoCliente) => Promise<string | null>; alAbrir: (id: string) => void
}) {
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [correo, setCorreo] = useState('')
  const [servicio, setServicio] = useState('')
  const [canal, setCanal] = useState('')
  const [importe, setImporte] = useState('')
  const [quien, setQuien] = useState(yo ?? '')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const servicios = opcionesDe(campos, 'servicio'), canales = opcionesDe(campos, 'canal')
  const buscable = telefono.replace(/\D/g, '').length >= 9 || /\S+@\S+\.\S+/.test(correo)
  const parecidosQ = useQuery({ queryKey: ['crm', cuenta, 'parecidos', telefono, correo], queryFn: () => api.parecidos(cuenta, telefono, correo), enabled: buscable, staleTime: 30_000 })
  const cobra = leerImporte(importe)

  const enviar = async () => {
    if (ocupado) return
    if (!nombre.trim()) return setError('Escribe su nombre, aunque sea solo el de pila.')
    if (Number.isNaN(cobra)) return setError('El importe tiene que ser un número, por ejemplo 1.200 o 48,40.')
    setError(null); setOcupado(true)
    const fallo = await alCrear({
      titulo: nombre.trim(), telefono: telefono.trim() || null, correo: correo.trim() || null, importe: cobra, responsable_id: quien || null,
      datos: { ...(servicio && { servicio }), ...(canal && { canal }) },
    })
    if (fallo) { setError(fallo); setOcupado(false) }
  }
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !nombre.trim()) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn" role="dialog" aria-modal="true" aria-label={titulo} onSubmit={(e) => { e.preventDefault(); void enviar() }}>
        <header><h2>{titulo}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin crearlo" onClick={cerrar}><X size={16} /></button></header>
        <input autoFocus className="tn-titulo" value={nombre} maxLength={200} onChange={(e) => { setNombre(e.target.value); setError(null) }} placeholder="Nombre de la persona o de la empresa" aria-label="Nombre" autoComplete="off" />
        <div className="emb-dos">
          <label className="tn-campo"><span>Teléfono</span><input className="tar-input" type="tel" value={telefono} maxLength={30} onChange={(e) => setTelefono(e.target.value)} /></label>
          <label className="tn-campo"><span>Correo</span><input className="tar-input" type="email" value={correo} maxLength={160} onChange={(e) => setCorreo(e.target.value)} /></label>
          {servicios.length > 0 && <label className="tn-campo"><span>Qué quiere</span>
            <select className="tar-select" value={servicio} onChange={(e) => {
              const o = servicios.find((x) => x.clave === e.target.value), antes = servicios.find((x) => x.clave === servicio)
              // El precio de lo que quiere, salvo que ya se haya escrito otro.
              if (!importe || importe === (antes?.precio ? eur(Math.round(antes.precio * 100)).replace(' €', '') : '')) setImporte(o?.precio ? eur(Math.round(o.precio * 100)).replace(' €', '') : '')
              setServicio(e.target.value)
            }}><option value="">Aún no se sabe</option>{servicios.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}</select>
          </label>}
          <label className="tn-campo"><span>Importe, en euros</span><input className="tar-input" inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} /></label>
          {canales.length > 0 && <label className="tn-campo"><span>Cómo ha llegado</span>
            <select className="tar-select" value={canal} onChange={(e) => setCanal(e.target.value)}><option value="">Sin apuntar</option>{canales.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}</select>
          </label>}
          <label className="tn-campo"><span>Lo lleva</span>
            <select className="tar-select" value={quien} onChange={(e) => setQuien(e.target.value)}>
              {yo && <option value={yo}>Yo</option>}
              {personas.filter((p) => p.user_id !== yo).map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
              <option value="">Nadie todavía</option>
            </select>
          </label>
        </div>
        {(parecidosQ.data ?? []).length > 0 && buscable && (
          <div className="tar-aviso" data-tono="duda" role="status"><span>Ya hay una ficha con ese teléfono o ese correo:{' '}
            {parecidosQ.data!.map((p) => <button key={p.id} type="button" className="tar-enlace cln-parecida" onClick={() => alAbrir(p.id)}>{p.titulo}</button>)}</span></div>
        )}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Creando…' : titulo === 'Nuevo cliente' ? 'Crear cliente' : 'Crear'}</button></footer>
      </form>
    </div>
  )
}
