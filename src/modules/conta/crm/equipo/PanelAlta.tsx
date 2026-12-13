// src/modules/conta/crm/equipo/PanelAlta.tsx
//
// CRM15 · «Nueva persona» (módulo 2 del mapa del CRM, PR 1). Un panel a la derecha y en menos de un minuto: foto,
// nombre, cargo, correo y móvil; si se marca «Darle entrada a Sumied», su clave (la pone el administrador, como en
// Administración › Usuarios: sin correos) y su rol en el CRM. Si en Bitrix24 hay alguien que se le parece, lo propone
// para unirlos. Nadie recibe ningún correo ni aviso.
// CRM16 · Y su departamento, si el despacho tiene departamentos propios. El horario llega con el PR 5 del módulo.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Building2, Camera, KeyRound, Link2, X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { crearUsuarioSumied, guardarPersona, ponerDepartamento, subirFoto } from '@/modules/conta/crm/equipo/api'
import { arbol, nombreConCamino, type Departamento } from '@/modules/conta/crm/equipo/departamentos'
import { resumenRol, ROL_POR_DEFECTO } from '@/modules/conta/crm/equipo/roles'
import { useRoles } from '@/modules/conta/crm/equipo/useRoles'
import { parecidaEnBitrix, sinUnirDeBitrix, type PersonaEquipo, type RolCrm } from '@/modules/conta/crm/equipo/modelo'
import { useForma } from '@/modules/conta/crm/piel/forma'
import { MINIMO_CLAVE, porQueNoValeLaClave } from '../../../../../supabase/functions/_shared/despacho.ts'

export default function PanelAlta({ cuenta, equipo, departamentos = [], alCerrar, alCrear }: {
  cuenta: string; equipo: readonly PersonaEquipo[]; alCerrar: () => void; alCrear: (clave: string, texto: string) => void
  departamentos?: readonly Departamento[]
}) {
  const [forma] = useForma()
  const qc = useQueryClient()
  const primero = useRef<HTMLInputElement>(null)
  const [nombre, setNombre] = useState('')
  const [cargo, setCargo] = useState('')
  const [correo, setCorreo] = useState('')
  const [movil, setMovil] = useState('')
  const [foto, setFoto] = useState<File | null>(null)
  const [verFoto, setVerFoto] = useState<string | null>(null)
  const [acceso, setAcceso] = useState(false)
  const [clave, setClave] = useState('')
  const [rol, setRol] = useState<RolCrm>(ROL_POR_DEFECTO)
  const { roles } = useRoles(cuenta)
  const [bitrix, setBitrix] = useState<string>('')
  const [departamento, setDepartamento] = useState<string>('')
  const nodos = useMemo(() => arbol(departamentos), [departamentos])
  const [tocadoBitrix, setTocadoBitrix] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  // Si la entrada a Sumied ya se creó y lo siguiente falla, al volver a pulsar no se crea otra.
  const [creado, setCreado] = useState<{ userId: string; numero: number } | null>(null)

  useEffect(() => {
    primero.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [alCerrar])
  useEffect(() => () => { if (verFoto) URL.revokeObjectURL(verFoto) }, [verFoto])

  const libres = useMemo(() => sinUnirDeBitrix(equipo).filter((p) => p.grupo === 'equipo'), [equipo])
  const parecida = useMemo(() => parecidaEnBitrix(equipo, nombre, correo), [equipo, nombre, correo])
  // Mientras no se toque el desplegable, propone la que se parece; si se toca, manda lo elegido.
  const elegida = tocadoBitrix ? bitrix : parecida?.bitrix_id ?? ''
  const malClave = acceso ? porQueNoValeLaClave(clave) : null
  const puede = nombre.trim().length > 0 && !malClave && !guardando

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    if (!puede) return
    setGuardando(true); setFallo(null)
    try {
      const rutaFoto = foto ? await subirFoto(cuenta, foto) : null
      let userId: string | null = null
      let numero: number | null = null
      if (acceso && creado) { userId = creado.userId; numero = creado.numero } else if (acceso) {
        const u = await crearUsuarioSumied(cuenta, { nombre: nombre.trim(), clave, correo: correo.trim() || null, cargo: cargo.trim() || null })
        userId = u.usuario.user_id; numero = u.usuario.numero
        setCreado({ userId, numero })
      }
      const r = await guardarPersona(cuenta, null, {
        nombre: nombre.trim(), cargo: cargo.trim() || null, correo: correo.trim() || null, movil: movil.trim() || null,
        foto_ruta: rutaFoto, user_id: userId, bitrix_id: elegida || null, rol: acceso ? rol : null,
      })
      if (departamento) await ponerDepartamento(cuenta, r.clave, departamento)
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['crm', cuenta, 'equipo'] }),
        qc.invalidateQueries({ queryKey: ['crm', cuenta, 'departamentos'] }),
        qc.invalidateQueries({ queryKey: ['crm', cuenta, 'roles'] }),
      ])
      const entra = numero !== null ? ` Entra en Sumied con el usuario ${numero} y la clave que has puesto.` : ''
      const unida = elegida ? ' Queda unida con su usuario de Bitrix24.' : ''
      alCrear(r.clave, `${nombre.trim()} ya está en el equipo.${entra}${unida}`)
    } catch (err) {
      setFallo((err as Error).message)
      setGuardando(false)
    }
  }

  const persona = { clave: 'nueva', nombre: nombre || null, foto: verFoto } as unknown as PersonaEquipo

  return createPortal(
    <div className="cx"><div className="crm-piel crm-flotante" data-tema={forma.tema} data-densidad={forma.densidad}>
    <div className="eq-velo" onClick={alCerrar}>
      <aside className="eq-panel" role="dialog" aria-modal="true" aria-label="Nueva persona en el equipo" onClick={(e) => e.stopPropagation()}>
        <button className="eq-panel-cerrar" onClick={alCerrar} aria-label="Cerrar sin guardar"><X size={18} /></button>
        <form className="eq-alta" onSubmit={guardar}>
          <header className="eq-alta-cabeza">
            <h2>Nueva persona</h2>
            <p className="eq-nota">Solo el nombre es obligatorio. Lo demás se puede poner luego, pulsando el dato en su ficha.</p>
          </header>

          <div className="eq-alta-foto">
            <Cara persona={persona} tam={72} titulo={false} />
            <label className="eq-boton">
              <Camera size={15} aria-hidden />{foto ? 'Cambiar la foto' : 'Poner foto'}
              <input type="file" accept="image/*" hidden onChange={(e) => {
                const f = e.target.files?.[0] ?? null
                setFoto(f); setVerFoto(f ? URL.createObjectURL(f) : null)
              }} />
            </label>
          </div>

          <label className="eq-campo"><span>Nombre y apellidos</span>
            <input ref={primero} value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} required autoComplete="off" /></label>
          <label className="eq-campo"><span>Cargo</span>
            <input value={cargo} onChange={(e) => setCargo(e.target.value)} maxLength={80} placeholder="Por ejemplo: Asesora fiscal" /></label>
          <div className="eq-campos-2">
            <label className="eq-campo"><span>Correo</span>
              <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="off" /></label>
            <label className="eq-campo"><span>Móvil</span>
              <input type="tel" value={movil} onChange={(e) => setMovil(e.target.value)} autoComplete="off" /></label>
          </div>

          {nodos.length > 0 && (
            <label className="eq-campo"><span><Building2 size={13} aria-hidden /> Departamento</span>
              <select value={departamento} onChange={(e) => setDepartamento(e.target.value)}>
                <option value="">Sin departamento</option>
                {nodos.map((n) => <option key={n.id} value={n.id}>{nombreConCamino(n)}</option>)}
              </select>
            </label>
          )}

          {libres.length > 0 && (
            <label className="eq-campo"><span><Link2 size={13} aria-hidden /> ¿Está en Bitrix24?</span>
              <select value={elegida} onChange={(e) => { setTocadoBitrix(true); setBitrix(e.target.value) }}>
                <option value="">No, o no lo sé</option>
                {libres.map((p) => <option key={p.clave} value={p.bitrix_id ?? ''}>{p.nombre ?? 'Sin nombre'}{p.cargo ? ` · ${p.cargo}` : ''}</option>)}
              </select>
              {!tocadoBitrix && parecida && <small className="eq-nota">Propuesta: se parece a {parecida.nombre}. Si no es, elige «No».</small>}
            </label>
          )}

          <label className="eq-casilla">
            <input type="checkbox" checked={acceso} onChange={(e) => setAcceso(e.target.checked)} />
            <span><KeyRound size={14} aria-hidden /> Darle entrada a Sumied</span>
          </label>
          {acceso && (
            <div className="eq-alta-acceso">
              <label className="eq-campo"><span>Clave (mínimo {MINIMO_CLAVE})</span>
                <input value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" aria-invalid={!!clave && !!malClave} />
                {clave && malClave && <small className="eq-fallo-campo">{malClave}</small>}
              </label>
              <fieldset className="eq-roles">
                <legend>Rol en el CRM</legend>
                {roles.map((r) => (
                  <label key={r.clave} className="eq-rol">
                    <input type="radio" name="rol" checked={rol === r.clave} onChange={() => setRol(r.clave)} />
                    <span><b>{r.nombre}</b> · {r.que || resumenRol(r)}</span>
                  </label>
                ))}
              </fieldset>
              <p className="eq-nota">No se le manda ningún correo: dale tú su número de usuario y su clave. Lo demás de Sumied se ajusta en Administración › Usuarios.</p>
            </div>
          )}

          {fallo && <p className="eq-error" role="alert">{fallo}{creado ? ` Su usuario de Sumied (el ${creado.numero}) ya está creado: al volver a pulsar no se crea otro.` : ''}</p>}
          <div className="eq-alta-pie">
            <button type="button" className="eq-boton" onClick={alCerrar}>Cancelar</button>
            <button type="submit" className="eq-boton eq-boton-accion" disabled={!puede}>{guardando ? 'Guardando…' : 'Añadir al equipo'}</button>
          </div>
        </form>
      </aside>
    </div>
    </div></div>,
    document.body,
  )
}
