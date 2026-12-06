// src/modules/conta/administracion/ConfiguracionDespacho.tsx
//
// Usuarios y entrada (05/12) · Administración › Configuración: la dirección del despacho (<dirección>.sumied.com), por
// la que entran sus usuarios con su código o su nombre y su clave. Estaba metida en la barra de «Mantenimiento de
// usuarios»; en la maqueta 18a2 esa ventana no la lleva, y en la cinta de ERP10 lo del programa va en «Configuración».
// Una ventana de trabajo (E1) pequeña, centrada, con la barra de iconos de siempre (guardar).

import { useEffect, useLayoutEffect, useState } from 'react'
import { useActiveAccount } from '@/modules/multitenancy/hooks/useActiveAccount'
import { useVentanaDeTrabajo } from '@/modules/conta/nucleo/ventanas/contexto'
import { rpc } from '@/modules/conta/services/bd'
import { leerDireccion } from './usuarios'
import { Dibujo } from './dibujos'
import { normalizarDireccion, porQueNoValeLaDireccion } from '../../../../supabase/functions/_shared/despacho.ts'
import './usuarios.css'

const TAMANO_CONFIGURACION = { w: 620, h: 190 } as const

export default function ConfiguracionDespacho() {
  const { activeAccountId } = useActiveAccount() as { activeAccountId: string | null }
  const ventana = useVentanaDeTrabajo()
  const tamano = ventana?.tamano
  useLayoutEffect(() => tamano?.(TAMANO_CONFIGURACION), [tamano])
  const [direccion, setDireccion] = useState('')
  const [guardada, setGuardada] = useState<string | null>(null)
  const [esAdmin, setEsAdmin] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)

  useEffect(() => {
    let vivo = true
    if (activeAccountId) {
      leerDireccion(activeAccountId).then((r) => { if (!vivo) return; setEsAdmin(r.esAdmin); setGuardada(r.direccion); setDireccion(r.direccion ?? '') })
        .catch(() => { if (vivo) setAviso({ tono: 'mal', texto: 'No se ha podido leer la configuración.' }) })
    }
    return () => { vivo = false }
  }, [activeAccountId])

  async function guardar() {
    if (!activeAccountId || !esAdmin) return
    const d = normalizarDireccion(direccion)
    const porque = d ? porQueNoValeLaDireccion(d) : null
    if (porque) { setAviso({ tono: 'mal', texto: porque }); return }
    try {
      const r = await rpc<{ texto?: string }>('conta_despacho_direccion_poner', { p_account: activeAccountId, p_direccion: d || null })
      setAviso({ tono: 'bien', texto: String(r?.texto ?? 'Guardado.') }); setGuardada(d || null)
    } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message.replace(/^[a-z_]+: /, '') : 'No se ha podido guardar.' }) }
  }

  const sinCambios = normalizarDireccion(direccion) === (guardada ?? '')
  const cuerpo = (
    <div className="adu adu-conf" data-pantalla="configuracion">
      <div className="adu-barra" role="toolbar" aria-label="Configuración">
        <button type="button" className="adu-icono" title="Guardar" aria-label="Guardar" disabled={!esAdmin || sinCambios} onClick={() => { void guardar() }}><Dibujo d="guardar" /></button>
        {aviso
          ? <span className={`adu-aviso adu-${aviso.tono}`} role={aviso.tono === 'mal' ? 'alert' : 'status'}>{aviso.texto}</span>
          : !esAdmin && <span className="adu-aviso">La cambia el administrador del despacho.</span>}
      </div>
      <fieldset className="adu-recuadro"><legend>Entrada de los usuarios</legend>
        <label className="adu-campo"><span className="adu-rotulo">Dirección del despacho</span>
          <span className="adu-dir">
            <input aria-label="Dirección del despacho" value={direccion} disabled={!esAdmin} placeholder="qbo" autoCapitalize="off" spellCheck={false}
              onChange={(e) => setDireccion(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void guardar() }} />
            <span>.sumied.com</span>
          </span>
        </label>
        <div className="adu-pista">Sus usuarios entran en esa dirección con su código o su nombre y su clave.</div>
      </fieldset>
    </div>
  )
  if (ventana) return cuerpo
  return (
    <div className="adu-fondo">
      <div className="adu-ventana" role="dialog" aria-label="Configuración" style={{ width: TAMANO_CONFIGURACION.w, height: TAMANO_CONFIGURACION.h }}>
        <div className="adu-titulo"><span className="adu-logo">S</span>Configuración</div>
        {cuerpo}
      </div>
    </div>
  )
}
