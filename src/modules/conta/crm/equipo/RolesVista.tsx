// src/modules/conta/crm/equipo/RolesVista.tsx
//
// CRM17 · La pestaña «Roles» de «Equipo» (módulo 2 del mapa del CRM, PR 3). A la izquierda, los roles del despacho
// (cinco de serie y los propios) con cuánta gente tiene cada uno; a la derecha, lo que puede el elegido: qué ve de
// fichas, tareas y conversaciones (lo suyo, lo de su departamento o todo), qué puede cambiar, y si borra, exporta, ve
// importes o cambia ajustes. La base es la que lo cumple (políticas de fichas y tareas). El Administrador no se cambia;
// uno de serie se puede ajustar y volver a como viene; uno propio se crea partiendo de otro y se quita diciendo a qué
// rol pasa su gente. Quien no es administrador del CRM lo ve, sin poder cambiarlo. Todo cambio se deshace.
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Lock, Plus, RotateCcw, Shield, Trash2, Users } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { borrarRol, guardarRol, leerRolPersonas } from '@/modules/conta/crm/equipo/api'
import { useRoles } from '@/modules/conta/crm/equipo/useRoles'
import {
  ALCANCES, CAMBIOS, cambiosDeRol, deSerie, destinosAlQuitar, estaCambiado, LUEGO_CONVERSACIONES, OBJETOS, PERMISOS,
  problemaDeRol, resumenRol, ROL_POR_DEFECTO, type DatosRol, type RolDef,
} from '@/modules/conta/crm/equipo/roles'
import type { AvisoEquipo } from '@/modules/conta/crm/equipo/DepartamentosVista'
import { Chip } from '@/modules/conta/crm/piel/Piel'

export default function RolesVista({ cuenta, puedo, equipo, alAbrirPersona, alAviso }: {
  cuenta: string; puedo: boolean; equipo: readonly PersonaEquipo[]; alAbrirPersona: (clave: string) => void; alAviso: (a: AvisoEquipo | null) => void
}) {
  const qc = useQueryClient()
  const q = useRoles(cuenta)
  const roles = q.roles
  const quien = useQuery({ queryKey: ['crm', cuenta, 'roles', 'personas'], staleTime: 60_000, queryFn: () => leerRolPersonas(cuenta) })
  const [elegido, setElegido] = useState<string>(ROL_POR_DEFECTO)
  const rol = roles.find((r) => r.clave === elegido) ?? roles[0]
  const [borrador, setBorrador] = useState<RolDef | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [nuevo, setNuevo] = useState<{ nombre: string; como: string } | null>(null)
  const [quitar, setQuitar] = useState<{ pasarA: string } | null>(null)

  // Al cambiar de rol (o al llegar de la base), el borrador vuelve a lo guardado.
  // Por su contenido, no por el objeto: una relectura igual no borra lo que se está editando.
  const huella = rol ? JSON.stringify(rol) : ''
  const [huellaVista, setHuellaVista] = useState('')
  if (huella !== huellaVista) { setHuellaVista(huella); setBorrador(rol ? { ...rol } : null); setQuitar(null); setFallo(null) }

  const porRol = useMemo(() => {
    const m = new Map<string, PersonaEquipo[]>()
    for (const f of quien.data ?? []) {
      const p = equipo.find((x) => x.user_id === f.user_id && x.grupo === 'equipo')
      if (!p) continue
      m.set(f.clave, [...(m.get(f.clave) ?? []), p])
    }
    return m
  }, [quien.data, equipo])

  async function hacer<T>(f: () => Promise<T>, aviso: (r: T) => AvisoEquipo | null) {
    setOcupado(true); setFallo(null)
    try {
      const r = await f()
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['crm', cuenta, 'roles'] }),
        qc.invalidateQueries({ queryKey: ['crm', cuenta, 'equipo'] }),
      ])
      alAviso(aviso(r))
      return r
    } catch (e) { setFallo((e as Error).message); return null } finally { setOcupado(false) }
  }

  if (q.isError) return <p className="eq-error" role="alert">No se han podido leer los roles: {(q.error as Error).message}</p>
  if (!rol || !borrador) return <p className="eq-nota">Cargando los roles…</p>

  const esAdmin = rol.clave === 'administrador'
  const editable = puedo && !esAdmin
  const cambios = cambiosDeRol(rol, borrador)
  const sucio = Object.keys(cambios).length > 0
  const problema = sucio ? problemaDeRol(borrador, roles) : null
  const gente = porRol.get(rol.clave) ?? []
  const poner = (d: Partial<RolDef>) => setBorrador((b) => (b ? { ...b, ...d } : b))

  const guardar = () => {
    const antes: DatosRol = {}
    for (const k of Object.keys(cambios) as (keyof DatosRol)[]) (antes as Record<string, unknown>)[k] = rol[k as keyof RolDef]
    void hacer(() => guardarRol(cuenta, rol.clave, cambios), () => ({
      texto: `«${borrador.nombre.trim()}» guardado: ${resumenRol(borrador)}`,
      deshacer: () => void hacer(() => guardarRol(cuenta, rol.clave, antes), () => ({ texto: 'Deshecho.' })),
    }))
  }

  const volverASerie = () => {
    const antes = cambiosDeRol(deSerie(rol.clave)!, rol)
    void hacer(() => borrarRol(cuenta, rol.clave, null), (r) => ({
      texto: r.texto, deshacer: () => void hacer(() => guardarRol(cuenta, rol.clave, antes), () => ({ texto: 'Deshecho.' })),
    }))
  }

  const crear = async () => {
    if (!nuevo) return
    const p = problemaDeRol({ clave: '', nombre: nuevo.nombre }, roles)
    if (p) { setFallo(p); return }
    const r = await hacer(() => guardarRol(cuenta, null, { nombre: nuevo.nombre.trim(), como: nuevo.como }), (x) => ({
      texto: `${x.texto} Parte de «${roles.find((y) => y.clave === nuevo.como)?.nombre}»: ajústalo a la derecha.`,
    }))
    if (r) { setNuevo(null); setElegido(r.clave) }
  }

  const quitarRol = async () => {
    const pasarA = rol.personas > 0 ? quitar?.pasarA ?? null : null
    const r = await hacer(() => borrarRol(cuenta, rol.clave, pasarA), (x) => ({ texto: x.texto }))
    if (r) { setQuitar(null); setElegido(pasarA ?? ROL_POR_DEFECTO) }
  }

  return (
    <div className="eq-rl">
      <section className="crm-tarjeta eq-rl-lista" aria-label="Roles del despacho">
        <header className="eq-rl-cab">
          <div><h2 className="eq-rl-titulo">Roles</h2><p className="eq-nota">Cada persona tiene uno. Quien no tiene ninguno es Técnico (o Administrador, si lo es de Sumied).</p></div>
          {puedo && !nuevo && (
            <button className="eq-boton eq-boton-chico" onClick={() => { setFallo(null); setNuevo({ nombre: '', como: rol.clave === 'administrador' ? ROL_POR_DEFECTO : rol.clave }) }}>
              <Plus size={14} aria-hidden />Nuevo rol</button>
          )}
        </header>
        {nuevo && (
          <form className="eq-rl-nuevo" onSubmit={(e) => { e.preventDefault(); void crear() }}>
            <label className="eq-campo"><span>Nombre del rol</span>
              <input autoFocus aria-label="Nombre del rol nuevo" value={nuevo.nombre} maxLength={40} placeholder="Por ejemplo: Asesor sénior" onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} /></label>
            <label className="eq-campo"><span>Parte de</span>
              <select className="eq-select" value={nuevo.como} onChange={(e) => setNuevo({ ...nuevo, como: e.target.value })}>
                {roles.map((r) => <option key={r.clave} value={r.clave}>{r.nombre}</option>)}
              </select></label>
            <div className="eq-rl-nuevo-pie">
              <button type="button" className="eq-boton eq-boton-chico" onClick={() => { setNuevo(null); setFallo(null) }}>Cancelar</button>
              <button type="submit" className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado || !nuevo.nombre.trim()}><Copy size={13} aria-hidden />Crear rol</button>
            </div>
          </form>
        )}
        <ul className="eq-rl-roles" role="listbox" aria-label="Elige un rol">
          {roles.map((r) => (
            <li key={r.clave} role="option" aria-selected={r.clave === rol.clave}>
              <button className="eq-rl-rol" onClick={() => { setElegido(r.clave); if (window.innerWidth < 960) requestAnimationFrame(() => document.querySelector('.eq-rl-detalle')?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }}>
                <span className="eq-rl-rol-ico" aria-hidden>{r.clave === 'administrador' ? <Lock size={14} /> : <Shield size={14} />}</span>
                <span className="eq-rl-rol-txt">
                  <b>{r.nombre}</b>
                  <small>{resumenRol(r)}</small>
                </span>
                <span className="eq-rl-rol-der">
                  {!r.de_serie && <Chip tono="violeta">Propio</Chip>}
                  {estaCambiado(r) && <Chip tono="ambar">Cambiado</Chip>}
                  <span className="eq-num" title={`${r.personas} ${r.personas === 1 ? 'persona' : 'personas'}`}><Users size={12} aria-hidden /> {r.personas}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="crm-tarjeta eq-rl-detalle" aria-label={`Rol ${rol.nombre}`}>
        <header className="eq-rl-det-cab">
          {editable
            ? <label className="eq-rl-nombre"><span className="eq-sr">Nombre del rol</span>
                <input value={borrador.nombre} maxLength={40} onChange={(e) => poner({ nombre: e.target.value })} aria-label="Nombre del rol" /></label>
            : <h2 className="eq-rl-nombre-fijo">{rol.nombre}</h2>}
          <span className="eq-rl-det-chips">
            {rol.de_serie ? <Chip tono="gris">De serie</Chip> : <Chip tono="violeta">Propio</Chip>}
            {estaCambiado(rol) && <Chip tono="ambar">Cambiado</Chip>}
          </span>
        </header>
        {editable
          ? <label className="eq-campo eq-rl-que"><span>Para quién es</span>
              <input value={borrador.que ?? ''} maxLength={140} placeholder="Una línea que diga para quién es este rol" onChange={(e) => poner({ que: e.target.value })} /></label>
          : rol.que && <p className="eq-rl-que-fijo">{rol.que}</p>}
        {esAdmin && <p className="eq-nota eq-rl-aviso"><Lock size={13} aria-hidden /> El Administrador no se cambia: siempre lo ve y lo puede todo, para que nadie se quede sin poder montar el CRM.</p>}
        {!puedo && <p className="eq-nota eq-rl-aviso"><Lock size={13} aria-hidden /> Solo el administrador del CRM cambia los roles.</p>}

        <h3 className="eq-rl-sub">Qué ve</h3>
        <div className="eq-rl-matriz" role="table" aria-label="Qué ve">
          {OBJETOS.map((o) => (
            <div className="eq-rl-fila" role="row" key={o.objeto}>
              <span className="eq-rl-fila-nombre" role="rowheader">{o.nombre}</span>
              <Segmentos nombre={`Qué ve de ${o.nombre.toLowerCase()}`} opciones={ALCANCES} valor={borrador[o.objeto]} desactivado={!editable || ocupado}
                alCambiar={(v) => poner({ [o.objeto]: v } as Partial<RolDef>)} />
              {o.objeto === 'conversaciones' && <small className="eq-rl-luego">{LUEGO_CONVERSACIONES}</small>}
            </div>
          ))}
        </div>
        <p className="eq-nota">«Lo suyo» es lo que tiene a su nombre y lo que no tiene dueño. «Su departamento» suma lo de su gente y, si dirige un departamento, lo de todos los que cuelgan de él.</p>

        <h3 className="eq-rl-sub">Qué puede cambiar</h3>
        <div className="eq-rl-matriz" role="table" aria-label="Qué puede cambiar">
          <div className="eq-rl-fila" role="row">
            <span className="eq-rl-fila-nombre" role="rowheader">Fichas y tareas</span>
            <Segmentos nombre="Qué puede cambiar" opciones={CAMBIOS} valor={borrador.cambiar} desactivado={!editable || ocupado} alCambiar={(v) => poner({ cambiar: v })} />
          </div>
        </div>

        <h3 className="eq-rl-sub">Además</h3>
        <ul className="eq-rl-permisos">
          {PERMISOS.map((p) => (
            <li key={p.permiso}>
              <label className="eq-rl-permiso">
                <input type="checkbox" role="switch" checked={borrador[p.permiso]} disabled={!editable || ocupado}
                  onChange={(e) => poner({ [p.permiso]: e.target.checked } as Partial<RolDef>)} />
                <span><b>{p.nombre}</b><small>{p.que}{p.luego ? ` ${p.luego}` : ''}</small></span>
              </label>
            </li>
          ))}
        </ul>

        <h3 className="eq-rl-sub">Quién lo tiene <span className="eq-num">{rol.personas}</span></h3>
        {gente.length === 0
          ? <p className="eq-nota">Nadie tiene este rol. Se pone en la ficha de cada persona (Personas › su ficha › Rol en el CRM).</p>
          : <ul className="eq-rl-gente">{gente.map((p) => (
              <li key={p.clave}><button className="eq-rl-persona" onClick={() => alAbrirPersona(p.clave)}><Cara persona={p} tam={26} /><span>{p.nombre}</span></button></li>
            ))}</ul>}
        {rol.personas > gente.length && gente.length > 0 && <p className="eq-nota">Y {rol.personas - gente.length} con usuario de Sumied que no salen en Personas (desactivadas o de sistema).</p>}

        {fallo && <p className="eq-error" role="alert">{fallo}</p>}
        {problema && <p className="eq-error" role="alert">{problema}</p>}

        {quitar && (
          <div className="eq-rl-quitar" role="group" aria-label={`Quitar el rol ${rol.nombre}`}>
            {rol.personas > 0
              ? <label className="eq-campo"><span>{rol.personas === 1 ? 'La persona que lo tiene pasa a' : `Las ${rol.personas} personas que lo tienen pasan a`}</span>
                  <select className="eq-select" value={quitar.pasarA} onChange={(e) => setQuitar({ pasarA: e.target.value })}>
                    {destinosAlQuitar(roles, rol.clave).map((r) => <option key={r.clave} value={r.clave}>{r.nombre}</option>)}
                  </select></label>
              : <p className="eq-nota">Nadie lo tiene: se quita sin más.</p>}
            <div className="eq-rl-pie">
              <button className="eq-boton eq-boton-chico" onClick={() => setQuitar(null)}>Cancelar</button>
              <button className="eq-boton eq-boton-chico eq-boton-peligro" disabled={ocupado} onClick={() => void quitarRol()}><Trash2 size={13} aria-hidden />Quitar «{rol.nombre}»</button>
            </div>
          </div>
        )}

        {editable && !quitar && (
          <div className="eq-rl-pie">
            {rol.de_serie && estaCambiado(rol) && !sucio && (
              <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={volverASerie}><RotateCcw size={13} aria-hidden />Volver a como viene de serie</button>
            )}
            {!rol.de_serie && !sucio && (
              <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => setQuitar({ pasarA: ROL_POR_DEFECTO })}><Trash2 size={13} aria-hidden />Quitar rol</button>
            )}
            {sucio && <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => setBorrador({ ...rol })}>Descartar</button>}
            {sucio && <button className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado || !!problema} onClick={guardar}><Check size={13} aria-hidden />{ocupado ? 'Guardando…' : 'Guardar cambios'}</button>}
          </div>
        )}
      </section>
    </div>
  )
}

/** Tres o cuatro opciones en fila (radio, con teclado), para un alcance. */
function Segmentos<T extends string>({ nombre, opciones, valor, desactivado, alCambiar }: {
  nombre: string; opciones: readonly { valor: T; nombre: string }[]; valor: T; desactivado: boolean; alCambiar: (v: T) => void
}) {
  return (
    <span className="eq-rl-seg" role="radiogroup" aria-label={nombre}>
      {opciones.map((o) => (
        <label key={o.valor} className={`eq-rl-seg-op${o.valor === valor ? ' eq-rl-seg-on' : ''}${desactivado ? ' eq-rl-seg-off' : ''}`}>
          <input type="radio" name={nombre} value={o.valor} checked={o.valor === valor} disabled={desactivado} onChange={() => alCambiar(o.valor)} />
          {o.nombre}
        </label>
      ))}
    </span>
  )
}
