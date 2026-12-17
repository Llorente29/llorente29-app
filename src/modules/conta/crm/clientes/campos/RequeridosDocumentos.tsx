// src/modules/conta/crm/clientes/campos/RequeridosDocumentos.tsx
//
// FD14 · En «Personalizar ficha»: la lista de documentos que el despacho pide a cada tipo de cliente (regla 8: plantilla
// del despacho, nada por cliente). Se añade, se renombra, se cambia su caducidad y se desactiva (no se borra: los
// documentos ya subidos lo siguen nombrando). La cambia solo quien puede cambiar los ajustes del CRM (la base lo
// comprueba con _conta_crm_admin_de). Tabla conta_crm_documento_requerido comprobada en la 2113 (regla 40).
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { tabla } from '@/modules/conta/services/bd'
import { guardarRequerido, ponerDeSerie } from '@/modules/conta/crm/clientes/ficha/apiDocumentos'
import { Chip } from '@/modules/conta/crm/piel/Piel'

interface Requerido { id: string; tipo_cliente: string | null; nombre: string; caduca_meses: number | null; activo: boolean; orden: number }
interface Borrador { id: string | null; tipo: string; nombre: string; meses: string; activo: boolean }

/** Las claves de la lista «tipo_cliente» de la plantilla «asesoria» (CRM26). */
const TIPOS: [string, string][] = [['', 'Todos los clientes'], ['autonomo', 'Autónomo'], ['sociedad', 'Sociedad'], ['particular', 'Particular'],
  ['comunidad_bienes', 'Comunidad de bienes'], ['asociacion', 'Asociación o fundación']]
const nombreTipo = (t: string | null) => TIPOS.find(([k]) => k === (t ?? ''))?.[1] ?? t ?? 'Todos los clientes'

export default function RequeridosDocumentos({ cuenta, administra }: { cuenta: string; administra: boolean }) {
  const qc = useQueryClient()
  const clave = ['crm', cuenta, 'documentos', 'requeridos']
  const q = useQuery({
    queryKey: clave, staleTime: 60_000,
    queryFn: async () => {
      const r = await tabla('conta_crm_documento_requerido').select('id, tipo_cliente, nombre, caduca_meses, activo, orden').eq('account_id', cuenta).order('orden').limit(500)
      if (r.error) throw new Error(`No se ha podido leer la lista de documentos: ${r.error.message}`)
      return (r.data ?? []) as Requerido[]
    },
  })
  const [b, setB] = useState<Borrador | null>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const hacer = async (f: () => Promise<string>) => {
    setOcupado(true); setAviso(null)
    try { setAviso({ ok: true, texto: await f() }); setB(null); await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'documentos'] }) } catch (e) {
      setAviso({ ok: false, texto: e instanceof Error ? e.message : String(e) })
    } finally { setOcupado(false) }
  }
  const guardar = () => b && hacer(() => guardarRequerido(cuenta, { id: b.id, tipo: b.tipo || null, nombre: b.nombre, caducaMeses: b.meses ? Number(b.meses) : null, activo: b.activo }))
  const lista = q.data ?? []
  const grupos = TIPOS.map(([k, n]) => ({ k, n, filas: lista.filter((r) => (r.tipo_cliente ?? '') === k) })).filter((g) => g.filas.length)

  return (
    <section className="crm-tarjeta cp-bloque" aria-label="Documentos requeridos">
      <div className="cp-cab">
        <h2 className="cp-titulo">Documentos requeridos ({lista.filter((r) => r.activo).length} activos)</h2>
        {administra && !b && <button type="button" className="eq-boton eq-boton-accion" onClick={() => { setAviso(null); setB({ id: null, tipo: '', nombre: '', meses: '', activo: true }) }}><Plus size={14} aria-hidden /> Añadir documento</button>}
      </div>
      <p className="eq-ayuda" style={{ margin: '0 0 10px' }}>Lo que el despacho debe tener de cada cliente según su tipo. Sale en la sección «Documentos» de cada ficha, con lo que falta arriba.</p>
      {aviso && <p className={aviso.ok ? 'eq-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
      {b && (
        <form className="rl-form cp-form" onSubmit={(e) => { e.preventDefault(); void guardar() }} aria-label={b.id ? 'Cambiar documento requerido' : 'Documento requerido nuevo'}>
          <label>Documento<input value={b.nombre} onChange={(e) => setB({ ...b, nombre: e.target.value })} maxLength={120} required /></label>
          <label>Para<select value={b.tipo} onChange={(e) => setB({ ...b, tipo: e.target.value })}>{TIPOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label>Caduca a los (meses, vacío si no caduca)<input type="number" min={1} max={120} value={b.meses} onChange={(e) => setB({ ...b, meses: e.target.value })} /></label>
          <label className="cp-check"><input type="checkbox" checked={b.activo} onChange={(e) => setB({ ...b, activo: e.target.checked })} /> Se pide (desactivado, deja de pedirse; lo ya subido se queda)</label>
          <div className="cp-botones">
            <button type="button" className="eq-boton" onClick={() => setB(null)} disabled={ocupado}>Cancelar</button>
            <button type="submit" className="eq-boton eq-boton-accion" disabled={ocupado || b.nombre.trim().length < 2}>Guardar</button>
          </div>
        </form>
      )}
      {q.isError && <p className="eq-error" role="alert">{(q.error as Error).message}</p>}
      {!q.isLoading && !lista.length && (
        <p className="eq-ayuda">El despacho aún no tiene lista.{administra && <> <button type="button" className="eq-boton" disabled={ocupado} onClick={() => void hacer(() => ponerDeSerie(cuenta))}>Poner la lista de serie</button></>}</p>
      )}
      {grupos.map((g) => (
        <div key={g.k || 'todos'} style={{ marginTop: 10 }}>
          <h3 className="cp-titulo" style={{ fontSize: 13 }}>{g.n}</h3>
          <ol className="cp-lista">
            {g.filas.map((r) => (
              <li key={r.id} className="cp-campo">
                <span className="cp-nombre">{r.nombre}</span>
                {r.caduca_meses && <Chip tono="ambar">Caduca a los {r.caduca_meses} meses</Chip>}
                {!r.activo && <Chip tono="gris">No se pide</Chip>}
                {administra && (
                  <span className="cp-acciones">
                    <button type="button" className="cp-lapiz" disabled={ocupado} aria-label={`Cambiar ${r.nombre}`}
                      onClick={() => { setAviso(null); setB({ id: r.id, tipo: r.tipo_cliente ?? '', nombre: r.nombre, meses: r.caduca_meses ? String(r.caduca_meses) : '', activo: r.activo }) }}>
                      <Pencil size={14} aria-hidden />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        </div>
      ))}
      {lista.length > 0 && <p className="eq-ayuda" style={{ marginTop: 8 }}>Tipos de cliente: {TIPOS.slice(1).map(([, n]) => n).join(', ')}. «{nombreTipo(null)}» se pide a todos.</p>}
    </section>
  )
}
