// src/modules/conta/crm/constituciones/NuevaConstitucion.tsx
//
// CIR1 · Abrir una constitución por CIRCE, con sus gastos de terceros previstos. Con el nombre basta: lo demás se completa
// después en el panel. (EMB1: el cuadro de «Nueva tarea», encima del tablero.)
import { useState } from 'react'
import { X } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import * as api from './api'
import { euros, gastosPrevistos, leerCapital, PREFIJO, type Estatutos } from './modelo'

export default function NuevaConstitucion({ cuenta, yo, personas, alAbrir, cerrar }: {
  cuenta: string; yo: string | null; personas: PersonaChat[]; alAbrir: (id: string, nombre: string) => void; cerrar: () => void
}) {
  const [nombre, setNombre] = useState('')
  const [contacto, setContacto] = useState('')
  const [telefono, setTelefono] = useState('')
  const [correo, setCorreo] = useState('')
  const [estatutos, setEstatutos] = useState<Estatutos>('tipo')
  const [capital, setCapital] = useState('')
  const [socioEmpresa, setSocioEmpresa] = useState(false)
  const [quien, setQuien] = useState(yo ?? '')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const cap = leerCapital(capital)
  const gastos = Number.isNaN(cap) ? null : gastosPrevistos({ estatutos, capital: cap, socio_empresa: socioEmpresa })

  const enviar = async () => {
    if (ocupado) return
    if (!nombre.trim()) return setError('Escribe el nombre de la sociedad, aunque sea provisional.')
    if (Number.isNaN(cap)) return setError('El capital tiene que ser un número mayor que cero.')
    setError(null); setOcupado(true)
    try {
      const id = await api.abrir(cuenta, {
        titulo: `${PREFIJO}${nombre.trim()}`, telefono: telefono.trim() || null, correo: correo.trim() || null, responsable_id: quien || null,
        datos: { estatutos, capital: cap, socio_empresa: socioEmpresa, contacto: contacto.trim(), hechos: [] },
      })
      alAbrir(id, nombre.trim())
    } catch (x) { setError(x instanceof Error ? x.message : String(x)); setOcupado(false) }
  }
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !nombre.trim()) cerrar() }}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn" role="dialog" aria-modal="true" aria-label="Nueva constitución" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
        <header><h2>Nueva constitución</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin abrirla" onClick={cerrar}><X size={16} /></button></header>
        <input autoFocus className="tn-titulo" value={nombre} maxLength={180} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre de la sociedad" aria-label="Nombre de la sociedad" autoComplete="off" />
        <div className="emb-dos">
          <label className="tn-campo"><span>Persona de contacto</span><input className="tar-input" value={contacto} maxLength={120} onChange={(e) => setContacto(e.target.value)} /></label>
          <label className="tn-campo"><span>La lleva</span>
            <select className="tar-select" value={quien} onChange={(e) => setQuien(e.target.value)}>
              {yo && <option value={yo}>Yo</option>}
              {personas.filter((p) => p.user_id !== yo).map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
              <option value="">Nadie todavía</option>
            </select>
          </label>
          <label className="tn-campo"><span>Teléfono</span><input className="tar-input" type="tel" value={telefono} maxLength={30} onChange={(e) => setTelefono(e.target.value)} /></label>
          <label className="tn-campo"><span>Correo</span><input className="tar-input" type="email" value={correo} maxLength={160} onChange={(e) => setCorreo(e.target.value)} /></label>
          <label className="tn-campo"><span>Estatutos</span>
            <select className="tar-select" value={estatutos} onChange={(e) => setEstatutos(e.target.value as Estatutos)}><option value="tipo">Tipo</option><option value="medida">A medida</option></select>
          </label>
          <label className="tn-campo"><span>Capital, en euros</span><input className="tar-input" inputMode="decimal" value={capital} placeholder="3.000" onChange={(e) => setCapital(e.target.value)} /></label>
        </div>
        <label className="tar-check"><input type="checkbox" checked={socioEmpresa} onChange={(e) => setSocioEmpresa(e.target.checked)} />Algún socio es una empresa</label>
        <div className="tar-aviso" data-tono="accion"><span>
          {gastos ? <>Gastos de terceros previstos: unos <b>{euros(gastos.cent)}</b>. Provisión recomendada: <b>{euros(gastos.provisionCent)}</b>, más honorarios.</>
            : cap == null ? 'Escribe el capital para ver los gastos previstos.' : 'Sin tarifa fija: pide presupuesto a la notaría.'}
        </span></div>
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Abriendo…' : 'Abrir constitución'}</button></footer>
      </form>
    </div>
  )
}
