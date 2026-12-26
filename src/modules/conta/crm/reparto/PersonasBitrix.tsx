// src/modules/conta/crm/reparto/PersonasBitrix.tsx
//
// CRMREP B · Tres secciones de «Responsables de Bitrix24», para quien cambia los ajustes del CRM y es administrador:
//   · Crear e invitar: los usuarios ACTIVOS de Bitrix24 sin usuario en Sumied, con casillas. Nada sale hasta pulsar.
//     Cada uno: usuario «Trabajador» (nunca encargado ni administrador), sus accesos (personalizado: Despacho en
//     «Modificar» y lo demás cerrado, o lo que se marque aquí) y el rol del CRM elegido (nunca uno con «ajustes»).
//     Al acabar: Recalcular y la frase con cifras (regla 8); los fallos, con su motivo.
//   · «Es este usuario de Sumied»: unir a mano una fila con un usuario que ya existe, con su recuento.
//   · Posibles duplicados (mismo correo o mismo nombre): «Unir en…» pasa lo del CRM al bueno, con su recuento.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { leerRoles } from '@/modules/conta/crm/equipo/api'
import * as api from '@/modules/conta/crm/reparto/api'
import {
  accesoInicial, fraseDelEnvio, fraseDelLote, gruposDeDuplicados, motivoNoInvitable, preguntaEnviarATodos, rolesParaInvitar, sinInvitar,
  type AccesoNuevo, type IdModulo, type ResultadoEnvio, type ResultadoInvitar,
} from '@/modules/conta/crm/reparto/modelo'

const TINTA = 'var(--s-tinta)'
const GRIS = 'var(--s-apoyo)'
const ACCION = 'var(--s-accion)'
const ROJO = 'var(--crm-mal-tinta)'
const VERDE = 'var(--crm-bien)'
const caja: CSSProperties = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 10, background: 'var(--s-superficie)', padding: 16, minWidth: 0, overflowX: 'auto' }
// En el móvil las tablas se desplazan dentro de su caja; la página no.
const desliza: CSSProperties = { overflowX: 'auto', maxWidth: '100%' }
const th: CSSProperties = { textAlign: 'left', fontWeight: 500, color: GRIS, fontSize: 12, padding: '6px 8px', borderBottom: '1px solid var(--s-borde-decorativo)' }
const td: CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--crm-suave-2)', fontSize: 13, color: TINTA, verticalAlign: 'middle' }
const boton = (principal: boolean): CSSProperties => ({
  border: principal ? 0 : '1px solid var(--s-borde-decorativo)', background: principal ? ACCION : 'var(--s-superficie)', color: principal ? '#fff' : TINTA,
  borderRadius: 6, padding: '6px 10px', fontSize: 13, cursor: 'pointer',
})
const sel: CSSProperties = { fontSize: 13, padding: '4px 6px', borderRadius: 6, border: '1px solid var(--s-borde-decorativo)', background: 'var(--s-superficie)', color: TINTA }
const n = (x: number) => x.toLocaleString('es-ES')

const MODULOS: { id: IdModulo; etiqueta: string; abre: string }[] = [
  { id: 'despacho', etiqueta: 'Despacho', abre: 'Nexo, Clientes del despacho y Portal de los clientes' },
  { id: 'contabilidad', etiqueta: 'Contabilidad', abre: 'asientos, bancos, listados y cierres' },
  { id: 'facturacion', etiqueta: 'Facturación', abre: 'ventas, compras, cuotas y emisión' },
  { id: 'impuestos', etiqueta: 'Obligaciones', abre: 'impuestos y certificados' },
  { id: 'personal', etiqueta: 'Laboral', abre: 'personas, contratos y nóminas' },
  { id: 'administracion', etiqueta: 'Administración', abre: 'usuarios y permisos' },
]
const NIVELES = ['Nada', 'Ver', 'Modificar', 'Borrar']

interface Props { cuenta: string; alCambiar: (aviso: { ok: boolean; texto: string }) => void }

export default function PersonasBitrix({ cuenta, alCambiar }: Props) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm-reparto-personas', cuenta], queryFn: () => api.leerPersonas(cuenta) })
  const roles = useQuery({ queryKey: ['crm-roles', cuenta], queryFn: () => leerRoles(cuenta) })
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [rol, setRol] = useState<string | null>(null)
  const [acceso, setAcceso] = useState<AccesoNuevo>(accesoInicial)
  const [casarCon, setCasarCon] = useState<Record<string, string>>({})
  const [unirEn, setUnirEn] = useState<Record<string, string>>({})
  const [lote, setLote] = useState<{ frase: string; fallos: string[]; recalculo: string | null; hecho: boolean } | null>(null)
  const [progreso, setProgreso] = useState<string | null>(null)
  const [mandarYa, setMandarYa] = useState(false)
  const [envio, setEnvio] = useState<{ frase: string; fallos: string[]; hecho: boolean } | null>(null)
  const bienvenidas = useQuery({ queryKey: ['crm-reparto-bienvenidas', cuenta], queryFn: () => api.leerBienvenidas(cuenta) })

  const { elegibles, porDefecto } = useMemo(() => rolesParaInvitar(roles.data ?? []), [roles.data])
  const rolElegido = rol ?? porDefecto

  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ['crm-reparto-personas', cuenta] })
    void qc.invalidateQueries({ queryKey: ['crm-reparto-bienvenidas', cuenta] })
    void qc.invalidateQueries({ queryKey: ['crm-reparto', cuenta] })
    void qc.invalidateQueries({ queryKey: ['crm'] })
  }
  const casar = useMutation({
    mutationFn: (x: { bitrix: string; user: string }) => api.casar(cuenta, x.bitrix, x.user),
    onSuccess: (r) => { alCambiar({ ok: true, texto: r.frase }); refrescar() },
    onError: (e: Error) => alCambiar({ ok: false, texto: e.message }),
  })
  const unir = useMutation({
    mutationFn: (x: { malo: string; bueno: string }) => api.unirUsuarios(cuenta, x.malo, x.bueno),
    onSuccess: (r) => { alCambiar({ ok: true, texto: r.frase }); refrescar() },
    onError: (e: Error) => alCambiar({ ok: false, texto: e.message }),
  })

  async function crearEInvitar() {
    const p = q.data
    if (!p || !rolElegido) return
    const filas = p.bitrix_sin_usuario.filter((b) => marcadas.has(b.bitrix_id) && !motivoNoInvitable(b))
    const rs: ResultadoInvitar[] = []
    setLote(null)
    for (const [i, b] of filas.entries()) {
      const nombre = b.nombre ?? b.correo ?? `Usuario ${b.bitrix_id}`
      setProgreso(`Invitando ${i + 1} de ${filas.length}: ${nombre}…`)
      try {
        const r = await api.invitar(cuenta, b.correo!, acceso, mandarYa)
        try {
          await api.trasInvitar(cuenta, r.user_id, b.bitrix_id, rolElegido)
          rs.push({ nombre, ok: true, enviada: r.enviada, motivo: r.nuevo ? r.motivo : 'ya tenía usuario en Sumied: entra con su contraseña de siempre' })
        } catch (e) {
          rs.push({ nombre, ok: true, enviada: r.enviada, motivo: `no se ha unido a su usuario de Bitrix24: ${(e as Error).message}` })
        }
      } catch (e) {
        rs.push({ nombre, ok: false, enviada: false, motivo: (e as Error).message })
      }
    }
    setProgreso('Recalculando…')
    const recalculo = await api.recalcular(cuenta).then((r) => r.frase, (e: Error) => `No se ha podido recalcular: ${e.message}`)
    setProgreso(null)
    setMarcadas(new Set())
    setLote({ ...fraseDelLote(rs, mandarYa), recalculo, hecho: rs.some((r) => r.ok) })
    refrescar()
  }

  /** «Enviar invitación»: una persona o todas las pendientes, una a una; cada envío dice cómo acabó (regla 8). */
  async function enviar(quienes: { nombre: string; correo: string }[]) {
    const rs: ResultadoEnvio[] = []
    setEnvio(null)
    for (const [i, u] of quienes.entries()) {
      setProgreso(`Enviando ${i + 1} de ${quienes.length}: ${u.nombre || u.correo}…`)
      try {
        const r = await api.enviarInvitacion(cuenta, u.correo)
        rs.push({ nombre: u.nombre || u.correo, ok: true, enviada: r.enviada, motivo: r.enviada ? null : (r.motivo ?? 'ya terminó su bienvenida: entra con su contraseña') })
      } catch (e) {
        rs.push({ nombre: u.nombre || u.correo, ok: false, enviada: false, motivo: (e as Error).message })
      }
    }
    setProgreso(null)
    setEnvio(fraseDelEnvio(rs))
    refrescar()
  }

  if (q.isLoading) return <section style={caja}><p style={{ margin: 0, fontSize: 13, color: GRIS }}>Cargando los usuarios…</p></section>
  if (q.isError) return <section style={caja}><p role="alert" style={{ margin: 0, fontSize: 13, color: ROJO }}>{(q.error as Error).message}</p></section>
  const p = q.data!
  const libres = p.usuarios.filter((u) => !u.bitrix_id)
  const invitables = p.bitrix_sin_usuario.filter((b) => !motivoNoInvitable(b))
  const nMarcadas = invitables.filter((b) => marcadas.has(b.bitrix_id)).length
  const grupos = gruposDeDuplicados(p)
  const pendientes = sinInvitar(p, bienvenidas.data ?? [])
  const ocupado = !!progreso || casar.isPending || unir.isPending
  const nombreDe = (id: string) => p.usuarios.find((u) => u.user_id === id)?.nombre ?? 'otro usuario'

  return (
    <>
      <section style={caja} data-prueba="reparto-invitar">
        <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Usuarios activos de Bitrix24 sin usuario en Sumied ({n(p.bitrix_sin_usuario.length)})</h2>
        <p style={{ fontSize: 12, color: GRIS, margin: '0 0 8px' }}>
          Marca a quién crear e invitar, o di en cada fila qué usuario de Sumied es. No sale ningún correo si no marcas «Mandarles ya el correo de bienvenida».
          {!p.puede && ' Solo un administrador que cambia los ajustes de Nexo puede crear, invitar o unir.'}
        </p>
        {p.bitrix_sin_usuario.length === 0 ? <p style={{ fontSize: 13, margin: 0 }}>Ninguno: todos los activos tienen usuario.</p> : (
          <div style={desliza}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
            <thead><tr>
              <th style={th}><input type="checkbox" aria-label="Marcar todos" disabled={!p.puede || ocupado}
                checked={invitables.length > 0 && nMarcadas === invitables.length}
                onChange={(e) => setMarcadas(e.target.checked ? new Set(invitables.map((b) => b.bitrix_id)) : new Set())} /></th>
              <th style={th}>Nombre en Bitrix24</th><th style={th}>Correo</th><th style={{ ...th, textAlign: 'right' }}>Fichas</th><th style={th}>Es este usuario de Sumied</th>
            </tr></thead>
            <tbody>{p.bitrix_sin_usuario.map((b) => {
              const motivo = motivoNoInvitable(b)
              return (
                <tr key={b.bitrix_id} data-prueba="reparto-invitar-fila">
                  <td style={td}><input type="checkbox" aria-label={`Invitar a ${b.nombre ?? b.bitrix_id}`} disabled={!p.puede || ocupado || !!motivo}
                    checked={marcadas.has(b.bitrix_id)}
                    onChange={(e) => setMarcadas((m) => { const s = new Set(m); if (e.target.checked) s.add(b.bitrix_id); else s.delete(b.bitrix_id); return s })} /></td>
                  <td style={td}>{b.nombre ?? `Usuario ${b.bitrix_id}`}{b.cargo ? <span style={{ color: GRIS }}> · {b.cargo}</span> : null}</td>
                  <td style={td}>{b.correo ?? 'sin correo'}{motivo ? <div style={{ fontSize: 11, color: GRIS }}>{motivo}</div> : null}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{n(b.fichas)}</td>
                  <td style={td}>
                    <select style={sel} aria-label={`Usuario de Sumied de ${b.nombre ?? b.bitrix_id}`} disabled={!p.puede || ocupado}
                      value={casarCon[b.bitrix_id] ?? ''} onChange={(e) => setCasarCon((c) => ({ ...c, [b.bitrix_id]: e.target.value }))}>
                      <option value="">Elegir…</option>
                      {libres.map((u) => <option key={u.user_id} value={u.user_id}>{u.nombre} · {u.correo}</option>)}
                    </select>{' '}
                    <button type="button" style={boton(false)} disabled={!p.puede || ocupado || !casarCon[b.bitrix_id]}
                      onClick={() => casar.mutate({ bitrix: b.bitrix_id, user: casarCon[b.bitrix_id] })}>Es este usuario</button>
                  </td>
                </tr>
              )
            })}</tbody>
          </table></div>
        )}

        {invitables.length > 0 && (
          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
              <span>Rol de Nexo:</span>
              <select style={sel} aria-label="Rol de Nexo" value={rolElegido ?? ''} disabled={!p.puede || ocupado} onChange={(e) => setRol(e.target.value)}>
                {elegibles.map((r) => <option key={r.clave} value={r.clave}>{r.nombre}</option>)}
              </select>
              <Link to={`${rutaConta('crm/equipo')}?pestana=roles`} style={{ color: ACCION, fontSize: 12 }}>Ver y cambiar los roles</Link>
              <span style={{ fontSize: 12, color: GRIS }}>Usuario de la app: Trabajador (nunca encargado ni administrador).</span>
              <p style={{ fontSize: 12, color: GRIS, margin: 0, flexBasis: '100%' }} data-prueba="reparto-invitar-ayuda">
                Nadie entra con una contraseña puesta por el administrador: el acceso es siempre el enlace de bienvenida, donde cada persona pone la suya.
              </p>
            </div>
            <fieldset style={{ border: '1px solid var(--crm-suave-2)', borderRadius: 8, padding: '8px 10px', margin: 0, minWidth: 0 }} data-prueba="reparto-invitar-accesos">
              <legend style={{ fontSize: 12, color: GRIS, padding: '0 4px' }}>Accesos (perfil personalizado; se pueden cambiar después en Administración › Usuarios)</legend>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))', gap: 6 }}>
                {MODULOS.map((m) => (
                  <label key={m.id} style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }} title={`Abre ${m.abre}`}>
                    <span style={{ minWidth: 104 }}>{m.etiqueta}</span>
                    <select style={sel} value={acceso.modulos[m.id]} disabled={!p.puede || ocupado}
                      onChange={(e) => setAcceso((a) => ({ ...a, modulos: { ...a.modulos, [m.id]: Number(e.target.value) } }))}>
                      {NIVELES.map((t, i) => <option key={t} value={i}>{t}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <p style={{ fontSize: 12, color: GRIS, margin: '6px 0 0' }}>Despacho abre Nexo, Clientes del despacho y Portal de los clientes.</p>
            </fieldset>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={mandarYa} disabled={!p.puede || ocupado} data-prueba="reparto-invitar-mandar-ya"
                  onChange={(e) => setMandarYa(e.target.checked)} />
                Mandarles ya el correo de bienvenida
              </label>
              <button type="button" style={boton(true)} disabled={!p.puede || ocupado || nMarcadas === 0 || !rolElegido}
                onClick={() => void crearEInvitar()} data-prueba="reparto-invitar-boton">Crear usuarios ({n(nMarcadas)})</button>
              {progreso && <span role="status" style={{ fontSize: 13, color: GRIS }}>{progreso}</span>}
            </div>
          </div>
        )}
        {lote && (
          <div role={lote.fallos.length ? 'alert' : 'status'} data-prueba="reparto-invitar-aviso" style={{ marginTop: 10, fontSize: 13 }}>
            <p style={{ margin: 0, color: lote.hecho ? VERDE : ROJO }}>{lote.frase}</p>
            {lote.fallos.length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18, color: ROJO }}>{lote.fallos.map((f) => <li key={f}>{f}</li>)}</ul>}
            {lote.recalculo && <p style={{ margin: '4px 0 0', color: GRIS }}>{lote.recalculo} Ahora puedes pulsar «Aceptar todas las propuestas», arriba.</p>}
          </div>
        )}
      </section>

      <section style={caja} data-prueba="reparto-sin-invitar">
        <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Usuarios creados sin invitar ({n(pendientes.length)})</h2>
        <p style={{ fontSize: 12, color: GRIS, margin: '0 0 8px' }}>
          Usuarios de esta cuenta que nunca terminaron la bienvenida. «Enviar invitación» les manda el enlace para poner su contraseña
          (caduca en 7 días); no cambia su rol ni sus accesos. Lo mismo se puede hacer desde Ajustes › Usuarios › Invitar, pero ahí no hay reenvío.
        </p>
        {pendientes.length === 0 ? <p style={{ fontSize: 13, margin: 0 }}>Ninguno: todos terminaron su bienvenida.</p> : (
          <>
            <div style={desliza}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 480 }}>
              <thead><tr><th style={th}>Usuario</th><th style={th}>Correo</th><th style={th}></th></tr></thead>
              <tbody>{pendientes.map((u) => (
                <tr key={u.user_id} data-prueba="reparto-sin-invitar-fila">
                  <td style={td}>{u.nombre}</td><td style={td}>{u.correo}</td>
                  <td style={td}><button type="button" style={boton(false)} disabled={!p.puede || ocupado}
                    onClick={() => void enviar([u])}>Enviar invitación</button></td>
                </tr>
              ))}</tbody>
            </table></div>
            <div style={{ marginTop: 8 }}>
              <button type="button" style={boton(true)} disabled={!p.puede || ocupado} data-prueba="reparto-sin-invitar-todos"
                onClick={() => { if (window.confirm(preguntaEnviarATodos(pendientes))) void enviar(pendientes) }}>
                Enviar a todos ({n(pendientes.length)})</button>
            </div>
          </>
        )}
        {envio && (
          <div role={envio.fallos.length ? 'alert' : 'status'} data-prueba="reparto-sin-invitar-aviso" style={{ marginTop: 10, fontSize: 13 }}>
            <p style={{ margin: 0, color: envio.hecho ? VERDE : ROJO }}>{envio.frase}</p>
            {envio.fallos.length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18, color: ROJO }}>{envio.fallos.map((f) => <li key={f}>{f}</li>)}</ul>}
          </div>
        )}
      </section>

      <section style={caja} data-prueba="reparto-duplicados">
        <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Posibles duplicados ({n(grupos.length)})</h2>
        <p style={{ fontSize: 12, color: GRIS, margin: '0 0 8px' }}>
          Usuarios de Sumied con el mismo correo o el mismo nombre. «Unir en…» pasa al elegido sus tareas abiertas, fichas, clientes,
          propuestas, conversaciones y su usuario de Bitrix24. El usuario no se borra: Nexo deja de ofrecerlo.
        </p>
        {grupos.length === 0 ? <p style={{ fontSize: 13, margin: 0 }}>Ninguno.</p> : grupos.map((g) => (
          <div key={g.map((u) => u.user_id).join()} style={desliza}><table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 10, minWidth: 720 }}>
            <thead><tr><th style={th}>Usuario</th><th style={th}>Correo</th><th style={{ ...th, textAlign: 'right' }}>Tareas abiertas</th>
              <th style={{ ...th, textAlign: 'right' }}>Fichas</th><th style={{ ...th, textAlign: 'right' }}>Clientes</th><th style={th}>Bitrix24</th><th style={th}>Unir en…</th></tr></thead>
            <tbody>{g.map((u) => {
              const otros = g.filter((o) => o.user_id !== u.user_id)
              const destino = unirEn[u.user_id] ?? ''
              return (
                <tr key={u.user_id} data-prueba="reparto-duplicado-fila">
                  <td style={td}>{u.nombre}</td><td style={td}>{u.correo}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{n(u.tareas)}</td><td style={{ ...td, textAlign: 'right' }}>{n(u.fichas)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{n(u.clientes)}</td><td style={td}>{u.bitrix_id ? 'unido' : '—'}</td>
                  <td style={td}>
                    <select style={sel} aria-label={`Unir ${u.nombre} en`} value={destino} disabled={!p.puede || ocupado}
                      onChange={(e) => setUnirEn((m) => ({ ...m, [u.user_id]: e.target.value }))}>
                      <option value="">Elegir…</option>
                      {otros.map((o) => <option key={o.user_id} value={o.user_id}>{o.nombre} · {o.correo}</option>)}
                    </select>{' '}
                    <button type="button" style={boton(false)} disabled={!p.puede || ocupado || !destino}
                      onClick={() => {
                        if (window.confirm(`¿Unir ${u.nombre} en ${nombreDe(destino)}? Pasan ${n(u.tareas)} tareas abiertas, ${n(u.fichas)} fichas y ${n(u.clientes)} clientes.`)) {
                          unir.mutate({ malo: u.user_id, bueno: destino })
                        }
                      }}>Unir</button>
                  </td>
                </tr>
              )
            })}</tbody>
          </table></div>
        ))}
        {p.unidos.length > 0 && (
          <p style={{ fontSize: 12, color: GRIS, margin: '4px 0 0' }}>
            Ya unidos: {p.unidos.map((x) => `${x.nombre ?? 'un usuario'} en ${nombreDe(x.unido_a)}`).join(' · ')}.
          </p>
        )}
      </section>
    </>
  )
}
