// src/modules/conta/administracion/UsuariosPage.tsx
//
// Usuarios y entrada (Julio, 05/12) · Administración › Usuarios: «Mantenimiento de usuarios» de ERP10 (captura 19:46,
// maqueta 18a2). Arriba la lista (Código, Nombre, N.I.F., Correo, Fecha alta, Fecha baja, Categoría); abajo la ficha
// del usuario elegido (Código, Nombre, Apellidos, N.I.F., Correo; Otros datos: Categoría, Cargo, Área, Clave temporal,
// Caducidad, Fecha alta, Fecha baja; Permisos). Lo que añade Sumied, en la misma barra: la dirección del despacho, la
// clave nueva y el enlace o QR de primera entrada (un uso, 48 h).
//
// Lo escribe solo el administrador del despacho (la función conta-usuarios lo comprueba con su sesión). Los demás lo ven.

import { useCallback, useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { supabase } from '@/lib/supabase'
import { useNavigate } from 'react-router-dom'
import { rpc, tabla } from '@/modules/conta/services/bd'
import { CONTA, rutaConta } from '@/config/navegacion'
import { VACIO, fecha, leerUsuarios, rolEnPalabras, type Borrador, type UsuarioDespacho } from './usuarios'
import { useActiveAccount } from '@/modules/multitenancy/hooks/useActiveAccount'
import { porQueNoValeLaDireccion, normalizarDireccion } from '../../../../supabase/functions/_shared/despacho.ts'
import './usuarios.css'

async function llamar<T>(accion: string, cuerpo: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Sin conexión con el servidor.')
  const { data, error } = await supabase.functions.invoke('conta-usuarios', { body: { accion, ...cuerpo } })
  if (error) {
    let texto = 'No se ha podido guardar.'
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) texto = j.error } catch { /* el texto de siempre */ }
    throw new Error(texto)
  }
  return data as T
}

export default function UsuariosPage() {
  const { activeAccount, activeAccountId } = useActiveAccount() as { activeAccount: { id: string; despacho_direccion?: string | null } | null; activeAccountId: string | null }
  const [lista, setLista] = useState<UsuarioDespacho[]>([])
  const [elegido, setElegido] = useState<string | null>(null)
  const [borrador, setBorrador] = useState<Borrador>(VACIO)
  const [esAdmin, setEsAdmin] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [entrega, setEntrega] = useState<{ titulo: string; clave?: string; url?: string; qr?: string } | null>(null)
  const [direccion, setDireccion] = useState('')
  const [direccionGuardada, setDireccionGuardada] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(async () => {
    if (!activeAccountId) return
    try {
      const r = await leerUsuarios(activeAccountId)
      setLista(r.lista); setEsAdmin(r.esAdmin); setDireccionGuardada(r.direccion); setDireccion(r.direccion ?? '')
    } catch { setAviso({ tono: 'mal', texto: 'No se han podido leer los usuarios.' }) }
  }, [activeAccountId])

  useEffect(() => {
    let vivo = true
    if (activeAccountId) {
      leerUsuarios(activeAccountId).then((r) => {
        if (!vivo) return
        setLista(r.lista); setEsAdmin(r.esAdmin); setDireccionGuardada(r.direccion); setDireccion(r.direccion ?? '')
      }).catch(() => { if (vivo) setAviso({ tono: 'mal', texto: 'No se han podido leer los usuarios.' }) })
    }
    return () => { vivo = false }
  }, [activeAccountId])

  const actual = useMemo(() => lista.find((u) => u.id === elegido) ?? null, [lista, elegido])
  const navegar = useNavigate()
  // Permisos (05/12): «Control de accesos del usuario» del elegido (por su persona, no por su número).
  const abrirPermisos = async () => {
    if (!actual) return
    const { data } = await tabla('conta_usuario').select('user_id').eq('id', actual.id).maybeSingle()
    const id = (data as { user_id?: string } | null)?.user_id
    navegar(id ? `${rutaConta(CONTA.rutas.adminPermisos)}?usuario=${id}` : rutaConta(CONTA.rutas.adminPermisos))
  }
  function elegir(u: UsuarioDespacho | null) { setElegido(u?.id ?? null); setBorrador(u ? { ...u } : VACIO) }

  const poner = (k: keyof Borrador, v: unknown) => setBorrador((b) => ({ ...b, [k]: v }))

  async function guardar() {
    if (!activeAccountId || !esAdmin) return
    setOcupado(true); setAviso(null)
    try {
      const campos = {
        nombre: borrador.nombre, apellidos: borrador.apellidos, nif: borrador.nif, correo: borrador.correo,
        categoria: borrador.categoria, cargo: borrador.cargo, area: borrador.area, caduca_el: borrador.caduca_el || null,
        notas_agenda: borrador.notas_agenda === true, rol: borrador.rol ?? 'worker',
      }
      if (actual) {
        const r = await llamar<{ texto: string }>('guardar', { account_id: activeAccountId, id: actual.id, ...campos })
        setAviso({ tono: 'bien', texto: r.texto })
      } else {
        const r = await llamar<{ texto: string; clave_temporal: string; usuario: { id: string; numero: number } }>('crear', { account_id: activeAccountId, ...campos })
        setAviso({ tono: 'bien', texto: r.texto })
        setEntrega({ titulo: `Usuario ${r.usuario.numero}: su clave temporal`, clave: r.clave_temporal })
        setElegido(r.usuario.id); setBorrador((b) => ({ ...b, id: r.usuario.id, numero: r.usuario.numero }))
      }
      await cargar()
    } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido guardar.' }) }
    setOcupado(false)
  }

  async function accion(que: 'clave' | 'enlace' | 'baja' | 'alta') {
    if (!activeAccountId || !actual || !esAdmin) return
    setOcupado(true); setAviso(null)
    try {
      const r = await llamar<{ texto: string; clave_temporal?: string; url?: string }>(que, { account_id: activeAccountId, id: actual.id })
      setAviso({ tono: 'bien', texto: r.texto })
      if (r.clave_temporal) setEntrega({ titulo: `Usuario ${actual.numero}: clave nueva`, clave: r.clave_temporal })
      if (r.url) setEntrega({ titulo: `Usuario ${actual.numero}: enlace de primera entrada`, url: r.url, qr: await QRCode.toDataURL(r.url, { margin: 1, width: 180 }) })
      await cargar()
    } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido hacer.' }) }
    setOcupado(false)
  }

  async function guardarDireccion() {
    if (!activeAccountId) return
    const d = normalizarDireccion(direccion)
    const porque = d ? porQueNoValeLaDireccion(d) : null
    if (porque) { setAviso({ tono: 'mal', texto: porque }); return }
    try {
      const r = await rpc<{ texto?: string }>('conta_despacho_direccion_poner', { p_account: activeAccountId, p_direccion: d || null })
      setAviso({ tono: 'bien', texto: String(r?.texto ?? 'Guardado.') })
    } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message.replace(/^[a-z_]+: /, '') : 'No se ha podido guardar.' }); return }
    await cargar()
  }

  void activeAccount
  const soloVer = !esAdmin

  return (
    <div className="adu" data-pantalla="usuarios">
      <div className="adu-titulo">Mantenimiento de usuarios</div>
      <div className="adu-barra" role="toolbar" aria-label="Usuarios">
        <button type="button" className="adu-ico" title="Guardar" aria-label="Guardar" disabled={soloVer || ocupado} onClick={() => { void guardar() }}>💾</button>
        <button type="button" className="adu-ico" title="Nuevo usuario" aria-label="Nuevo usuario" disabled={soloVer || ocupado} onClick={() => elegir(null)}>＋</button>
        <span className="adu-sep" />
        <button type="button" className="adu-btn" disabled={soloVer || ocupado || !actual} onClick={() => { void accion('clave') }}>Clave nueva</button>
        <button type="button" className="adu-btn" disabled={soloVer || ocupado || !actual} onClick={() => { void accion('enlace') }}>Enlace de primera entrada</button>
        {actual?.baja_el
          ? <button type="button" className="adu-btn" disabled={soloVer || ocupado} onClick={() => { void accion('alta') }}>Dar de alta otra vez</button>
          : <button type="button" className="adu-btn" disabled={soloVer || ocupado || !actual} onClick={() => { void accion('baja') }}>Dar de baja</button>}
        <button type="button" className="adu-btn" disabled={soloVer || !actual} onClick={() => { void abrirPermisos() }}>Control de accesos</button>
        <span className="adu-direccion">
          Dirección del despacho
          <input aria-label="Dirección del despacho" value={direccion} disabled={soloVer} onChange={(e) => setDireccion(e.target.value)} placeholder="qbo" />
          <span>.sumied.com</span>
          <button type="button" className="adu-btn" disabled={soloVer || normalizarDireccion(direccion) === (direccionGuardada ?? '')} onClick={() => { void guardarDireccion() }}>Guardar dirección</button>
        </span>
      </div>
      {aviso && <div className={`adu-aviso adu-${aviso.tono}`} role={aviso.tono === 'mal' ? 'alert' : 'status'}>{aviso.texto}</div>}
      {soloVer && <div className="adu-aviso">Los usuarios los da de alta el administrador del despacho. Tú puedes verlos.</div>}

      <table className="adu-lista">
        <thead><tr><th>Código</th><th>Nombre</th><th>N.I.F.</th><th>Correo electrónico</th><th>Fecha alta</th><th>Fecha baja</th><th>Categoría</th></tr></thead>
        <tbody>
          {lista.map((u) => (
            <tr key={u.id} data-elegido={u.id === elegido ? 'si' : undefined} data-baja={u.baja_el ? 'si' : undefined} onClick={() => elegir(u)}>
              <td className="adu-num">{u.numero}</td><td>{[u.nombre, u.apellidos].filter(Boolean).join(' ').toUpperCase()}</td><td>{u.nif ?? ''}</td>
              <td>{u.correo ?? ''}</td><td>{fecha(u.alta_el)}</td><td>{fecha(u.baja_el)}</td><td>{u.categoria ?? ''}</td>
            </tr>
          ))}
          {lista.length === 0 && <tr><td colSpan={7} className="adu-vacio">Aún no hay usuarios de despacho. Pulsa ＋ para dar de alta el primero.</td></tr>}
        </tbody>
      </table>

      <div className="adu-ficha">
        <div className="adu-fila">
          <label>Código<input value={actual ? String(actual.numero) : String((lista.at(-1)?.numero ?? 0) + 1)} readOnly /></label>
          <label className="adu-ancho">Nombre<input value={borrador.nombre ?? ''} disabled={soloVer} onChange={(e) => poner('nombre', e.target.value)} /></label>
          <label className="adu-ancho">Apellidos<input value={borrador.apellidos ?? ''} disabled={soloVer} onChange={(e) => poner('apellidos', e.target.value)} /></label>
          <label>N.I.F.<input value={borrador.nif ?? ''} disabled={soloVer} onChange={(e) => poner('nif', e.target.value)} /></label>
          <label className="adu-ancho">Correo electrónico<input type="email" value={borrador.correo ?? ''} disabled={soloVer} onChange={(e) => poner('correo', e.target.value)} /></label>
          <label className="adu-check">Notas agenda<input type="checkbox" checked={borrador.notas_agenda === true} disabled={soloVer} onChange={(e) => poner('notas_agenda', e.target.checked)} /></label>
        </div>
        <fieldset className="adu-grupo"><legend>Otros datos</legend>
          <div className="adu-fila">
            <label>Categoría<input value={borrador.categoria ?? ''} disabled={soloVer} onChange={(e) => poner('categoria', e.target.value)} /></label>
            <label className="adu-ancho">Cargo<input value={borrador.cargo ?? ''} disabled={soloVer} onChange={(e) => poner('cargo', e.target.value)} /></label>
            <label>Área<input value={borrador.area ?? ''} disabled={soloVer} onChange={(e) => poner('area', e.target.value)} /></label>
            <label>Clave temporal<input value={actual ? (actual.clave_temporal ? 'Sí' : 'No') : 'Sí'} readOnly /></label>
            <label>Caducidad<input type="date" value={borrador.caduca_el ?? ''} disabled={soloVer} onChange={(e) => poner('caduca_el', e.target.value || null)} /></label>
            <label>Fecha alta<input value={actual ? fecha(actual.alta_el) : ''} readOnly /></label>
            <label>Fecha baja<input value={actual ? fecha(actual.baja_el) : ''} readOnly /></label>
          </div>
        </fieldset>
        <fieldset className="adu-grupo"><legend>Permisos</legend>
          <div className="adu-fila">
            {(['admin', 'manager', 'worker'] as const).map((r) => (
              <label key={r} className="adu-check">{rolEnPalabras(r)}
                <input type="radio" name="adu-rol" checked={(borrador.rol ?? 'worker') === r} disabled={soloVer} onChange={() => poner('rol', r)} />
              </label>
            ))}
            {actual?.ultima_entrada && <span className="adu-nota">Última entrada: {new Date(actual.ultima_entrada).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}</span>}
          </div>
        </fieldset>
      </div>

      {entrega && (
        <div className="adu-entrega" role="dialog" aria-label={entrega.titulo}>
          <div className="adu-entrega-titulo">{entrega.titulo}<button type="button" aria-label="Cerrar" onClick={() => setEntrega(null)}>✕</button></div>
          {entrega.clave && <p>Clave temporal: <strong className="adu-clave">{entrega.clave}</strong>. Dásela en persona o por teléfono: la cambiará la primera vez que entre. No se vuelve a enseñar.</p>}
          {entrega.url && <>
            <p>Mándale este enlace o que lea el QR con el móvil. Vale una vez y 48 horas: le deja dentro y le pide su clave.</p>
            {entrega.qr && <img src={entrega.qr} alt="QR de primera entrada" width={180} height={180} />}
            <p className="adu-url">{entrega.url}</p>
            <button type="button" className="adu-btn" onClick={() => { void navigator.clipboard?.writeText(entrega.url ?? '') }}>Copiar el enlace</button>
          </>}
        </div>
      )}
    </div>
  )
}
