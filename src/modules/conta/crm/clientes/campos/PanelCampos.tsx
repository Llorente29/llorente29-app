// src/modules/conta/crm/clientes/campos/PanelCampos.tsx
//
// CRM26 · El panel «Más datos» de la ficha 360: los campos propios del cliente (los de su sector y los que cree la
// cuenta), cada uno editable en su sitio. Los sensibles salen con candado a quien no administra. «Personalizar» lleva a
// los campos de la cuenta. Cada cambio deja su nota en la línea de tiempo (lo hace la base).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Lock, Pencil, SlidersHorizontal, X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { guardarDato, leerCampos, leerDatos } from '@/modules/conta/crm/clientes/campos/api'
import { camposVisibles, valorParaEditar, verValor, type Campo } from '@/modules/conta/crm/clientes/campos/modelo'
import './campos.css'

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

export function PanelCampos({ cuenta, partyId, alCambiar }: { cuenta: string; partyId: string; alCambiar?: () => void }) {
  const qc = useQueryClient()
  const cfg = useQuery({ queryKey: ['crm', cuenta, 'campos'], staleTime: 300_000, queryFn: () => leerCampos(cuenta) })
  const dat = useQuery({ queryKey: ['crm', cuenta, 'campos', partyId], staleTime: 60_000, queryFn: () => leerDatos(cuenta, partyId) })
  const [editando, setEditando] = useState<string | null>(null)
  const [borrador, setBorrador] = useState<string | string[]>('')
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const campos = camposVisibles(cfg.data)
  const datos = dat.data?.datos ?? {}
  const tapados = new Set(dat.data?.tapados ?? [])

  const empezar = (c: Campo) => { setAviso(null); setEditando(c.clave); setBorrador(valorParaEditar(c, datos[c.clave])) }
  const guardar = async (c: Campo) => {
    setGuardando(true)
    try {
      const v = await guardarDato(cuenta, partyId, c.clave, borrador)
      setEditando(null)
      setAviso({ ok: true, texto: `«${c.nombre}» guardado: ${verValor(c, v) ?? 'vacío'}. Queda apuntado en su historial.` })
      await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'campos', partyId] })
      alCambiar?.()
    } catch (e) {
      setAviso({ ok: false, texto: `No se ha guardado «${c.nombre}»: ${(e as Error).message}` })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className="crm-tarjeta fc-panel" aria-label="Más datos">
      <header className="fc-panel-cab">
        <SlidersHorizontal size={15} aria-hidden /><b>Más datos</b>
        {cfg.data?.administra && <Link className="cl-enlace fc-der" to={rutaConta('crm/clientes/campos')}>Personalizar</Link>}
      </header>
      {(cfg.isError || dat.isError) && <p className="eq-error" role="alert">{((cfg.error ?? dat.error) as Error).message}</p>}
      {cfg.isLoading && <p className="fc-tenue">Cargando sus datos…</p>}
      {cfg.data && campos.length === 0 && (
        <p className="fc-tenue">
          Esta cuenta aún no tiene campos propios.{' '}
          {cfg.data.administra ? <Link className="cl-enlace" to={rutaConta('crm/clientes/campos')}>Elige tu sector o crea los tuyos</Link> : 'Los crea el administrador.'}
        </p>
      )}
      <dl className="cp-lista">
        {campos.map((c) => {
          const tapado = tapados.has(c.clave)
          const ver = verValor(c, datos[c.clave])
          return (
            <div key={c.id} className="cp-fila">
              <dt>{c.nombre}{c.sensible && <Lock size={11} aria-label="dato delicado" />}</dt>
              {editando === c.clave ? (
                <dd className="cp-editar">
                  <EditorValor campo={c} valor={borrador} onChange={setBorrador} />
                  <span className="cp-botones">
                    <button type="button" className="eq-boton eq-boton-chico eq-boton-accion" disabled={guardando} onClick={() => void guardar(c)}><Check size={13} aria-hidden /> Guardar</button>
                    <button type="button" className="eq-boton eq-boton-chico" disabled={guardando} onClick={() => setEditando(null)}><X size={13} aria-hidden /> Cancelar</button>
                  </span>
                </dd>
              ) : (
                <dd>
                  {tapado ? <span className="fc-tenue"><Lock size={11} aria-hidden /> Solo lo ve el administrador</span>
                    : ver ? <span className="cp-valor">{ver}</span> : <span className="fc-tenue">—</span>}
                  {!tapado && (
                    <button type="button" className="cp-lapiz" onClick={() => empezar(c)} aria-label={`Cambiar ${c.nombre}`} title={`Cambiar ${c.nombre}`}>
                      <Pencil size={12} aria-hidden />
                    </button>
                  )}
                </dd>
              )}
            </div>
          )
        })}
      </dl>
      {aviso && <p className={aviso.ok ? 'cp-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
    </section>
  )
}
