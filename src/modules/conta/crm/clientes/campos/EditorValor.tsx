// src/modules/conta/crm/clientes/campos/EditorValor.tsx
//
// CRM26 · El campo de edición de un valor según el tipo del campo (texto, fecha, lista, sí/no…). Lo usa la sección «Datos»
// de la ficha (antes, el panel «Más datos»).
import type { Campo } from '@/modules/conta/crm/clientes/campos/modelo'

export function EditorValor({ campo, valor, onChange }: { campo: Campo; valor: string | string[]; onChange: (v: string | string[]) => void }) {
  const id = `cp-${campo.clave}`
  switch (campo.tipo) {
    case 'texto_largo':
      return <textarea id={id} className="fc-esc-campo cp-area" value={valor as string} onChange={(e) => onChange(e.target.value)} aria-label={campo.nombre} rows={3} />
    case 'fecha':
      return <input id={id} type="date" className="fc-esc-campo" value={valor as string} onChange={(e) => onChange(e.target.value)} aria-label={campo.nombre} />
    case 'numero': case 'importe':
      return <input id={id} inputMode="decimal" className="fc-esc-campo" value={valor as string} onChange={(e) => onChange(e.target.value)} aria-label={campo.nombre} />
    case 'si_no':
      return (
        <select id={id} className="fc-esc-campo" value={valor as string} onChange={(e) => onChange(e.target.value)} aria-label={campo.nombre}>
          <option value="">Sin decir</option><option value="si">Sí</option><option value="no">No</option>
        </select>
      )
    case 'lista':
      return (
        <select id={id} className="fc-esc-campo" value={valor as string} onChange={(e) => onChange(e.target.value)} aria-label={campo.nombre}>
          <option value="">Sin elegir</option>
          {campo.opciones.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}
        </select>
      )
    case 'lista_multiple': {
      const sel = new Set(valor as string[])
      return (
        <div className="cp-multiple" role="group" aria-label={campo.nombre}>
          {campo.opciones.map((o) => (
            <label key={o.clave} className="cp-marca">
              <input type="checkbox" checked={sel.has(o.clave)}
                onChange={(e) => { const s = new Set(sel); if (e.target.checked) s.add(o.clave); else s.delete(o.clave); onChange([...s]) }} />
              {o.nombre}
            </label>
          ))}
        </div>
      )
    }
    default:
      return <input id={id} type={campo.tipo === 'correo' ? 'email' : campo.tipo === 'telefono' ? 'tel' : 'text'} className="fc-esc-campo"
        value={valor as string} onChange={(e) => onChange(e.target.value)} aria-label={campo.nombre} />
  }
}
