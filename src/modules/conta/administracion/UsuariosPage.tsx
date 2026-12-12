// src/modules/conta/administracion/UsuariosPage.tsx
//
// Usuarios y entrada (Julio, 05/12) · Administración › Usuarios: «Mantenimiento de usuarios» de ERP10, fiel a la maqueta
// 18a2 aprobada (maqueta_18a2_usuarios_1366.png). Una ventana de trabajo (E1) de tamaño fijo (920 × 560) y centrada, con su barra de
// iconos (guardar, nuevo, documento); arriba la lista (Código con su lupa, Nombre, N.I.F., Correo electrónico, Fecha
// alta, Fecha baja, Categoría) y abajo la ficha del elegido: Código, Nombre, Apellidos, N.I.F., Correo, Notas agenda;
// «Otros datos» (Categoría, Cargo, Área, Clave, Caducidad, Fecha alta, Fecha baja); «Permisos» y «Configuración de
// módulos».
//
// A01c (Julio, 06/12 08:24, sobre la captura de producción: «no sé en qué se parecen estas pantallas»): calco más fiel
// a ERP10, sin más cambio que el color aprobado (cabecera azul oscuro de Sumied en lugar del verde): iconos de la barra
// de 24 px; rejilla con la banda clara en Código, filas de 19 px, letra de 12 px, rayas verticales finas y los anchos
// de ERP10; campos de 19 px con borde recto; Categoría y Área desplegables; recuadros con la cabecera clara y los iconos
// grandes de «Configuración de módulos». Sin sobre junto al correo: Sumied no manda nada desde aquí.
//
// La clave (Julio, 05/12 00:22: «prefiero poner una contraseña en la pantalla de usuario y ya está. Y la contraseña
// simple»; y sobre la captura de producción: «Clave», la definitiva, no temporal): el administrador la escribe en «Otros
// datos», pulsa Guardar y ya entra; sin correo, sin «Activa tu cuenta» y sin cambiarla al entrar (no hay «Cambio
// clave»). Vacía en un usuario que ya existe = no se cambia. La caducidad, opcional: vacía, no caduca.
//
// Dar de baja, como ERP10: se pone la Fecha baja y se guarda (y se quita para volver a darle de alta).
// Permisos: «Administrador» es el de hoy (el rol); los demás de ERP10 se ven en su sitio, apagados, con «Aún no está en
// Sumied». «Ver otros usuarios» sale marcado: hoy todos los del despacho ven esta lista.
// La dirección del despacho no va aquí: está en Administración › Configuración (ConfiguracionDespacho.tsx).
//
// Lo escribe solo el administrador del despacho (la función conta-usuarios lo comprueba con su sesión). Los demás lo ven.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { useNavigate } from 'react-router-dom'
import { tabla } from '@/modules/conta/services/bd'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useActiveAccount } from '@/modules/multitenancy/hooks/useActiveAccount'
import { useVentanaDeTrabajo } from '@/modules/conta/nucleo/ventanas/contexto'
import { VACIO, cambiosDeBaja, fecha, leerUsuarios, rolAlMarcar, type Borrador, type UsuarioDespacho } from './usuarios'
import { AUN_NO, Dibujo } from './dibujos'
import { MINIMO_CLAVE, porQueNoValeLaClave } from '../../../../supabase/functions/_shared/despacho.ts'
import './usuarios.css'

/** El tamaño de la ventana de la maqueta 18a2 (a 1366 × 768): fijo, centrada en la zona de trabajo. */
const TAMANO_USUARIOS = { w: 920, h: 560 } as const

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

function Casilla({ etiqueta, marcada, puede, titulo, alCambiar }: { etiqueta: string; marcada: boolean; puede: boolean; titulo?: string; alCambiar?: (v: boolean) => void }) {
  return (
    <label className="adu-casilla" data-apagada={puede ? undefined : 'si'} title={titulo}>
      {etiqueta}
      <input type="checkbox" checked={marcada} disabled={!puede} onChange={(e) => alCambiar?.(e.target.checked)} />
    </label>
  )
}

function Campo({ etiqueta, ancho, children }: { etiqueta: ReactNode; ancho: number | 'resto'; children: ReactNode }) {
  return <label className="adu-campo" data-resto={ancho === 'resto' ? 'si' : undefined} style={ancho === 'resto' ? undefined : { width: ancho }}><span className="adu-rotulo">{etiqueta}</span>{children}</label>
}

/**
 * El desplegable de ERP10 (Categoría, Área): la caja con su flecha a la derecha. Abre las que ya usan otros usuarios
 * del despacho; también se puede escribir una nueva.
 */
function Combo({ valor, opciones, deshabilitado, etiqueta, alCambiar }: { valor: string; opciones: string[]; deshabilitado: boolean; etiqueta: string; alCambiar: (v: string) => void }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    addEventListener('pointerdown', fuera)
    return () => removeEventListener('pointerdown', fuera)
  }, [abierto])
  return (
    <span className="adu-combo" ref={caja}>
      <input value={valor} disabled={deshabilitado} onChange={(e) => alCambiar(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && e.altKey) setAbierto(true); if (e.key === 'Escape') setAbierto(false) }} />
      <button type="button" className="adu-combo-flecha" tabIndex={-1} aria-label={`Elegir ${etiqueta}`} aria-expanded={abierto} disabled={deshabilitado}
        onClick={() => setAbierto((a) => !a)}><svg viewBox="0 0 8 5" width="7" height="5" aria-hidden="true"><path d="M0 0h8L4 5z" fill="currentColor" /></svg></button>
      {abierto && (
        <ul className="adu-combo-lista" role="listbox" aria-label={etiqueta}>
          <li role="option" aria-selected={!valor} onClick={() => { alCambiar(''); setAbierto(false) }}>&nbsp;</li>
          {opciones.map((o) => <li key={o} role="option" aria-selected={o === valor} onClick={() => { alCambiar(o); setAbierto(false) }}>{o}</li>)}
          {opciones.length === 0 && <li className="adu-combo-nada" aria-disabled="true">Escribe la primera</li>}
        </ul>
      )}
    </span>
  )
}

/** Las que ya usa el despacho en ese campo (para los desplegables), sin repetir y por orden. */
const usadas = (lista: UsuarioDespacho[], k: 'categoria' | 'area') =>
  [...new Set(lista.map((u) => (u[k] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))

export default function UsuariosPage() {
  const { activeAccountId } = useActiveAccount() as { activeAccountId: string | null }
  const ventana = useVentanaDeTrabajo()
  const tamano = ventana?.tamano
  useLayoutEffect(() => tamano?.(TAMANO_USUARIOS), [tamano])

  const [lista, setLista] = useState<UsuarioDespacho[]>([])
  const [elegido, setElegido] = useState<string | null>(null)
  const [borrador, setBorrador] = useState<Borrador>(VACIO)
  const [esAdmin, setEsAdmin] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [clave, setClave] = useState('')
  const [buscar, setBuscar] = useState<string | null>(null)
  const campoClave = useRef<HTMLInputElement>(null)
  const campoNombre = useRef<HTMLInputElement>(null)

  const cargar = useCallback(async () => {
    if (!activeAccountId) return
    try {
      const r = await leerUsuarios(activeAccountId)
      setLista(r.lista); setEsAdmin(r.esAdmin)
    } catch { setAviso({ tono: 'mal', texto: 'No se han podido leer los usuarios.' }) }
  }, [activeAccountId])

  useEffect(() => {
    let vivo = true
    if (activeAccountId) {
      leerUsuarios(activeAccountId).then((r) => {
        if (!vivo) return
        setLista(r.lista); setEsAdmin(r.esAdmin)
        const primero = r.lista[0]
        if (primero) { setElegido(primero.id); setBorrador({ ...primero }) }
      }).catch(() => { if (vivo) setAviso({ tono: 'mal', texto: 'No se han podido leer los usuarios.' }) })
    }
    return () => { vivo = false }
  }, [activeAccountId])

  const actual = useMemo(() => lista.find((u) => u.id === elegido) ?? null, [lista, elegido])
  const navegar = useNavigate()
  // Permisos (05/12, #995): «Control de accesos del usuario» del elegido (por su persona, no por su número).
  const abrirPermisos = async () => {
    if (!actual) return
    const { data } = await tabla('conta_usuario').select('user_id').eq('id', actual.id).maybeSingle()
    const id = (data as { user_id?: string } | null)?.user_id
    navegar(id ? `${rutaConta(CONTA.rutas.adminPermisos)}?usuario=${id}` : rutaConta(CONTA.rutas.adminPermisos))
  }
  const visibles = useMemo(() => {
    const q = (buscar ?? '').trim().toLowerCase()
    if (!q) return lista
    return lista.filter((u) => String(u.numero) === q || [u.nombre, u.apellidos].filter(Boolean).join(' ').toLowerCase().includes(q))
  }, [lista, buscar])

  function elegir(u: UsuarioDespacho | null) { setElegido(u?.id ?? null); setBorrador(u ? { ...u } : VACIO); setClave(''); setAviso(null) }
  const poner = (k: keyof Borrador, v: unknown) => setBorrador((b) => ({ ...b, [k]: v }))

  async function guardar() {
    if (!activeAccountId || !esAdmin) return
    const malClave = actual && !clave ? null : porQueNoValeLaClave(clave)
    if (malClave) { setAviso({ tono: 'mal', texto: `Clave: ${malClave}` }); campoClave.current?.focus(); return }
    setOcupado(true); setAviso(null)
    try {
      const campos = {
        nombre: borrador.nombre, apellidos: borrador.apellidos, nif: borrador.nif, correo: borrador.correo,
        categoria: borrador.categoria, cargo: borrador.cargo, area: borrador.area, caduca_el: borrador.caduca_el || null,
        notas_agenda: borrador.notas_agenda === true, rol: borrador.rol ?? 'worker',
      }
      if (actual) {
        const r = await llamar<{ texto: string }>('guardar', { account_id: activeAccountId, id: actual.id, ...campos, ...(clave ? { clave } : {}) })
        let texto = r.texto
        // Dar de baja (o de alta otra vez), como ERP10: con la Fecha baja de la ficha.
        const baja = cambiosDeBaja(actual.baja_el, borrador.baja_el)
        if (baja) texto = (await llamar<{ texto: string }>(baja.accion, { account_id: activeAccountId, id: actual.id, ...(baja.fecha ? { fecha: baja.fecha } : {}) })).texto
        setAviso({ tono: 'bien', texto })
      } else {
        const r = await llamar<{ texto: string; usuario: { id: string; numero: number } }>('crear', { account_id: activeAccountId, ...campos, clave })
        setAviso({ tono: 'bien', texto: r.texto })
        setElegido(r.usuario.id); setBorrador((b) => ({ ...b, id: r.usuario.id, numero: r.usuario.numero }))
      }
      setClave('')
      await cargar()
    } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido guardar.' }) }
    setOcupado(false)
  }

  function nuevo() { elegir(null); setTimeout(() => campoNombre.current?.focus(), 0) }

  const soloVer = !esAdmin
  const categorias = useMemo(() => usadas(lista, 'categoria'), [lista])
  const areas = useMemo(() => usadas(lista, 'area'), [lista])
  const siguiente = (lista.at(-1)?.numero ?? 0) + 1

  const cuerpo = (
    <div className="adu" data-pantalla="usuarios">
      <div className="adu-barra" role="toolbar" aria-label="Usuarios">
        <button type="button" className="adu-icono" title="Guardar" aria-label="Guardar" disabled={soloVer || ocupado} onClick={() => { void guardar() }}><Dibujo d="guardar" tam={24} /></button>
        <span className="adu-hueco" />
        <button type="button" className="adu-icono" title="Nuevo usuario" aria-label="Nuevo usuario" disabled={soloVer || ocupado} onClick={nuevo}><Dibujo d="nuevo" tam={24} /></button>
        <button type="button" className="adu-icono" title={`Documento · ${AUN_NO}`} aria-label={`Documento (${AUN_NO})`} disabled><Dibujo d="documento" tam={24} /></button>
        {aviso
          ? <span className={`adu-aviso adu-${aviso.tono}`} role={aviso.tono === 'mal' ? 'alert' : 'status'}>{aviso.texto}</span>
          : soloVer && <span className="adu-aviso">Los usuarios los da de alta el administrador del despacho. Tú puedes verlos.</span>}
      </div>

      <div className="adu-lista">
        <table>
          {/* Los anchos de ERP10 (Código, Nombre ancho, N.I.F., Correo ancho, las dos fechas); Categoría, lo que queda. */}
          <colgroup><col style={{ width: 62 }} /><col style={{ width: 206 }} /><col style={{ width: 98 }} /><col style={{ width: 214 }} /><col style={{ width: 84 }} /><col style={{ width: 84 }} /><col /></colgroup>
          <thead>
            <tr>
              <th className="adu-num">
                <button type="button" className="adu-lupa" title="Buscar por código o nombre" aria-label="Buscar usuario" onClick={() => setBuscar((b) => (b === null ? '' : null))}><Dibujo d="lupa" tam={13} /></button>
                Código
              </th>
              <th>Nombre</th><th className="adu-centro">N.I.F.</th><th>Correo electrónico</th>
              <th className="adu-centro">Fecha alta</th><th className="adu-centro">Fecha baja</th><th>Categoría</th>
            </tr>
            {buscar !== null && (
              <tr className="adu-buscar"><th colSpan={7}><input autoFocus aria-label="Buscar por código o nombre" placeholder="Código o nombre" value={buscar} onChange={(e) => setBuscar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setBuscar(null) }} /></th></tr>
            )}
          </thead>
          <tbody>
            {visibles.map((u) => (
              <tr key={u.id} data-elegido={u.id === elegido ? 'si' : undefined} data-baja={u.baja_el ? 'si' : undefined} onClick={() => elegir(u)}>
                <td className="adu-num">{u.numero}</td><td>{[u.nombre, u.apellidos].filter(Boolean).join(' ').toUpperCase()}</td><td>{u.nif ?? ''}</td>
                <td>{u.correo ?? ''}</td><td>{fecha(u.alta_el)}</td><td>{fecha(u.baja_el)}</td><td>{u.categoria ?? ''}</td>
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={7} className="adu-vacio">Aún no hay usuarios. Pulsa el icono de nuevo para dar de alta el primero.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="adu-ficha">
        <div className="adu-fila">
          <Campo etiqueta="Código" ancho={50}><input className="adu-gris" value={actual ? String(actual.numero) : String(siguiente)} readOnly /></Campo>
          <Campo etiqueta={<span className="adu-subrayado">Nombre</span>} ancho={120}><input ref={campoNombre} value={borrador.nombre ?? ''} disabled={soloVer} onChange={(e) => poner('nombre', e.target.value)} /></Campo>
          <Campo etiqueta="Apellidos" ancho={166}><input value={borrador.apellidos ?? ''} disabled={soloVer} onChange={(e) => poner('apellidos', e.target.value)} /></Campo>
          <Campo etiqueta="N.I.F." ancho={100}><input value={borrador.nif ?? ''} disabled={soloVer} onChange={(e) => poner('nif', e.target.value)} /></Campo>
          <Campo etiqueta="Correo electrónico" ancho="resto"><input type="email" value={borrador.correo ?? ''} disabled={soloVer} onChange={(e) => poner('correo', e.target.value)} /></Campo>
          <label className="adu-campo adu-notas"><span className="adu-rotulo">Notas agenda</span>
            <input type="checkbox" checked={borrador.notas_agenda === true} disabled={soloVer} onChange={(e) => poner('notas_agenda', e.target.checked)} /></label>
        </div>

        <fieldset className="adu-recuadro"><legend>Otros datos</legend>
          <div className="adu-fila">
            <Campo etiqueta="Categoría" ancho={122}><Combo etiqueta="Categoría" valor={borrador.categoria ?? ''} opciones={categorias} deshabilitado={soloVer} alCambiar={(v) => poner('categoria', v)} /></Campo>
            <Campo etiqueta="Cargo" ancho="resto"><input value={borrador.cargo ?? ''} disabled={soloVer} onChange={(e) => poner('cargo', e.target.value)} /></Campo>
            <Campo etiqueta="Área" ancho={108}><Combo etiqueta="Área" valor={borrador.area ?? ''} opciones={areas} deshabilitado={soloVer} alCambiar={(v) => poner('area', v)} /></Campo>
            <Campo etiqueta="Clave" ancho={86}>
              <input ref={campoClave} type="text" value={clave} disabled={soloVer} autoComplete="off" spellCheck={false} data-campo="clave"
                placeholder={actual ? '••••••' : ''} title={actual ? `Escribe otra para cambiarla (mínimo ${MINIMO_CLAVE} caracteres). Vacía, no cambia.` : `Mínimo ${MINIMO_CLAVE} caracteres. Con ella y su código o su nombre entra en la dirección del despacho.`}
                onChange={(e) => setClave(e.target.value)} />
            </Campo>
            <Campo etiqueta="Caducidad" ancho={106}><input type="date" value={borrador.caduca_el ?? ''} disabled={soloVer} title="Opcional: vacía, no caduca" onChange={(e) => poner('caduca_el', e.target.value || null)} /></Campo>
            <Campo etiqueta="Fecha alta" ancho={76}><input className="adu-gris" value={actual ? fecha(actual.alta_el) : ''} readOnly /></Campo>
            <Campo etiqueta="Fecha baja" ancho={106}><input type="date" value={borrador.baja_el ?? ''} disabled={soloVer || !actual} title="Pon la fecha y guarda para darle de baja; quítala para darle de alta otra vez"
              onChange={(e) => poner('baja_el', e.target.value || null)} /></Campo>
          </div>
        </fieldset>

        <div className="adu-pie">
          <fieldset className="adu-recuadro adu-permisos"><legend>Permisos</legend>
            <div className="adu-fila adu-casillas">
              <Casilla etiqueta="Administrador" marcada={borrador.rol === 'admin'} puede={!soloVer} alCambiar={(v) => poner('rol', rolAlMarcar(v, actual?.rol))} />
              <Casilla etiqueta="Solo lectura" marcada={false} puede={false} titulo={AUN_NO} />
              <Casilla etiqueta="Creación de empresas" marcada={false} puede={false} titulo={AUN_NO} />
              <Casilla etiqueta="No chequear actualización" marcada={false} puede={false} titulo={AUN_NO} />
              <Casilla etiqueta="Ver otros usuarios" marcada puede={false} titulo="Hoy todos los del despacho ven esta lista; quitárselo a uno aún no está en Sumied" />
            </div>
          </fieldset>
          <fieldset className="adu-recuadro adu-modulos"><legend>Configuración de módulos</legend>
            {/* Permisos (#995): los tres abren «Control de accesos del usuario» del elegido (módulos, copiar y apartados, en una ventana). */}
            <div className="adu-modulos-iconos" title="Control de accesos del usuario">
              <button type="button" className="adu-icono adu-grande" title="Módulos del usuario" aria-label="Módulos del usuario" disabled={soloVer || !actual} onClick={() => { void abrirPermisos() }}><Dibujo d="lista" tam={30} /></button>
              <button type="button" className="adu-icono adu-grande" title="Copiar los permisos de otro usuario" aria-label="Copiar los permisos de otro usuario" disabled={soloVer || !actual} onClick={() => { void abrirPermisos() }}><Dibujo d="copiar" tam={30} /></button>
              <button type="button" className="adu-icono adu-grande" title="Permisos dentro de cada módulo" aria-label="Permisos dentro de cada módulo" disabled={soloVer || !actual} onClick={() => { void abrirPermisos() }}><Dibujo d="modulos" tam={30} /></button>
            </div>
          </fieldset>
        </div>
      </div>
    </div>
  )

  // Dentro de una ventana de trabajo (E1), su barra de título es la de la ventana; fuera (móvil, núcleo apagado), la suya.
  if (ventana) return cuerpo
  return (
    <div className="adu-fondo">
      <div className="adu-ventana" role="dialog" aria-label="Mantenimiento de usuarios" style={{ width: TAMANO_USUARIOS.w }}>
        <div className="adu-titulo"><span className="adu-logo">S</span>Mantenimiento de usuarios</div>
        {cuerpo}
      </div>
    </div>
  )
}
