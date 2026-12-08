// src/modules/conta/administracion/PermisosModuloPage.tsx
//
// Permisos (05/12) · «Permisos por módulo»: la misma información que «Control de accesos del usuario», vista desde el
// módulo (como ERP10): se elige un módulo y, debajo, qué usuarios entran y con qué en cada pantalla. Pulsar un usuario
// abre su ventana de permisos.

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '@/context/AppContext'
import { CONTA, rutaConta } from '@/config/navegacion'
import { ETIQUETA_PERFIL, MODULOS_ACCESO, nivelEn, leerPersonas, type IdModuloAcceso, type IdPerfil, type PersonaAcceso } from './permisos'
import './usuarios.css'
import './permisos.css'

const PALABRA = ['—', 'Ver', 'Modificar', 'Borrar']

export default function PermisosModuloPage() {
  const { activeAccountId } = useApp()
  const navegar = useNavigate()
  const [modulo, setModulo] = useState<IdModuloAcceso>('contabilidad')
  const [personas, setPersonas] = useState<PersonaAcceso[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!activeAccountId) return
    let vivo = true
    leerPersonas(activeAccountId).then((l) => { if (vivo) setPersonas(l) }).catch((e: Error) => { if (vivo) setError(e.message) })
    return () => { vivo = false }
  }, [activeAccountId])

  const m = MODULOS_ACCESO.find((x) => x.id === modulo) ?? MODULOS_ACCESO[0]
  // Sin fila y sin ser administrador: «sin límites» (como hoy). Se ve como Administrador, con su perfil dicho.
  const nivel = (p: PersonaAcceso, ap?: string) => (p.perfil === 'sin_limites' ? 3 : nivelEn({ modulos: p.modulos ?? {}, apartados: p.apartados ?? {} }, m.id, ap))
  return (
    <div className="adu acc" data-pantalla="permisos-modulo">
      <div className="adu-titulo">Permisos por módulo</div>
      <div className="acc-filtros">
        <label>Módulo
          <select value={modulo} onChange={(e) => setModulo(e.target.value as IdModuloAcceso)} aria-label="Módulo">
            {MODULOS_ACCESO.map((x) => <option key={x.id} value={x.id}>{x.letra} · {x.etiqueta}</option>)}
          </select>
        </label>
      </div>
      {error && <div className="adu-aviso adu-mal" role="status">{error}</div>}
      <table className="adu-lista" aria-label={`Quién entra en ${m.etiqueta}`}>
        <thead><tr><th>Usuario</th><th>Perfil</th><th>Empresas</th><th>{m.etiqueta}</th>{m.apartados.length > 1 && m.apartados.map((x) => <th key={x.id}>{x.etiqueta}</th>)}</tr></thead>
        <tbody>
          {personas?.map((p) => (
            <tr key={p.user_id} data-baja={p.activo ? undefined : 'si'} onClick={() => navegar(`${rutaConta(CONTA.rutas.adminPermisos)}?usuario=${p.user_id}`)}>
              <td>{p.nombre}</td>
              <td>{p.perfil === 'sin_limites' ? 'Sin límites (como hasta hoy)' : ETIQUETA_PERFIL[p.perfil as IdPerfil] ?? p.perfil}</td>
              <td>{p.todas ? 'Todas' : p.empresas}</td>
              <td className="acc-nivel" data-n={nivel(p)}>{PALABRA[nivel(p)]}</td>
              {m.apartados.length > 1 && m.apartados.map((x) => <td key={x.id} className="acc-nivel" data-n={nivel(p, x.id)}>{PALABRA[nivel(p, x.id)]}</td>)}
            </tr>
          ))}
          {personas && personas.length === 0 && <tr><td colSpan={4} className="adu-vacio">No hay usuarios en el despacho.</td></tr>}
        </tbody>
      </table>
      <p className="acc-pie">Pulsa un usuario para cambiar sus permisos. «Ver» deja consultar; «Modificar», además, cambiar; «Borrar», además, borrar o anular.</p>
    </div>
  )
}
