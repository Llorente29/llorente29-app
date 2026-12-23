// src/modules/conta/administracion/ControlAccesosPage.tsx
//
// Permisos (Julio, 05/12, 20:26) · «Control de accesos del usuario»: en ERP10 son tres ventanas (accesos a los módulos, a
// las empresas y dentro de los módulos); en Sumied, una sola (maqueta 18a2, «Permisos por usuario»):
//   1. Arriba, el usuario y el resumen en una línea («Jenny · Contable: Despacho, Contabilidad… · 12 empresas · sin borrar»).
//   2. El perfil de partida (Administrador, Contable, Laboral, Solo consulta o Facturación): se elige y se ajusta; si se
//      toca algo, dice «Personalizado».
//   3. Empresas: «Todas las del despacho» o «Solo estas», con buscador, «Marcar las de su cartera» e «Invertir selección».
//   4. Cada módulo con sus apartados y «Ver», «Modificar» y «Borrar» (cada uno incluye el anterior). La fila del módulo
//      es «Igual para todo el módulo».
//   5. «Copiar los permisos de otro usuario».
// Lo comprueba el servidor (la puerta de la API y la RLS): aquí solo se elige. Lo guarda solo un administrador del
// despacho, y nadie los suyos.

import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '@/context/AppContext'
import { CONTA, rutaConta } from '@/config/navegacion'
import {
  ETIQUETA_PERFIL, MODULOS_ACCESO, NIVELES, PERFILES, dePerfil, guardarAcceso, leerDe, leerEmpresas, leerPersonas, nivelEn,
  perfilQueEs, resumen, sinRepetidos, type Acceso, type EmpresaAcceso, type IdModuloAcceso, type IdPerfil, type Nivel, type PersonaAcceso,
} from './permisos'
import { Dibujo } from './dibujos'
import './usuarios.css'
import './permisos.css'

type Datos = { personas: PersonaAcceso[]; empresas: EmpresaAcceso[] } | null

export default function ControlAccesosPage() {
  const { activeAccountId, authUserId } = useApp()
  const { search } = useLocation()
  const navegar = useNavigate()
  const elegido = new URLSearchParams(search).get('usuario')
  const [datos, setDatos] = useState<Datos>(null)
  const [cargado, setCargado] = useState<{ usuario: string; acceso: Acceso } | null>(null)
  const [borrador, setBorrador] = useState<Acceso | null>(null)
  const [buscar, setBuscar] = useState('')
  const [copiarDe, setCopiarDe] = useState('')
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    if (!activeAccountId) return
    let vivo = true
    Promise.all([leerPersonas(activeAccountId), leerEmpresas(activeAccountId)])
      .then(([personas, empresas]) => { if (vivo) setDatos({ personas, empresas }) })
      .catch((e: Error) => { if (vivo) { setDatos({ personas: [], empresas: [] }); setAviso({ tono: 'mal', texto: e.message }) } })
    return () => { vivo = false }
  }, [activeAccountId])

  // El usuario elegido: el de la dirección o el primero que no soy yo.
  const usuario = elegido ?? datos?.personas.find((p) => p.user_id !== authUserId)?.user_id ?? null
  useEffect(() => {
    if (!activeAccountId || !usuario) return
    let vivo = true
    leerDe(activeAccountId, usuario)
      .then((a) => {
        if (!vivo) return
        const limpio: Acceso = { ...a, modulos: a.modulos ?? {}, apartados: a.apartados ?? {}, empresas: a.empresas ?? [] }
        setCargado({ usuario, acceso: limpio })
        setBorrador(limpio)
      })
      .catch((e: Error) => { if (vivo) setAviso({ tono: 'mal', texto: e.message }) })
    return () => { vivo = false }
  }, [activeAccountId, usuario])

  const persona = datos?.personas.find((p) => p.user_id === usuario) ?? null
  const esYo = usuario === authUserId
  const a = cargado?.usuario === usuario ? borrador : null
  const cambiado = !!a && !!cargado && (JSON.stringify({ ...a, apartados: sinRepetidos(a.modulos, a.apartados) }) !==
    JSON.stringify({ ...cargado.acceso, apartados: sinRepetidos(cargado.acceso.modulos, cargado.acceso.apartados) }) || cargado.acceso.sin_guardar === true)

  const elegirUsuario = (id: string) => { setAviso(null); navegar(`${rutaConta(CONTA.rutas.adminPermisos)}?usuario=${id}`, { replace: true }) }

  // Cualquier cambio en módulos o apartados recalcula el perfil (si coincide con uno, ese; si no, «Personalizado»).
  const poner = (cambio: Partial<Acceso>) => setBorrador((b) => {
    if (!b) return b
    const n = { ...b, ...cambio }
    return 'modulos' in cambio || 'apartados' in cambio ? { ...n, perfil: perfilQueEs(n.modulos, sinRepetidos(n.modulos, n.apartados)) } : n
  })
  const elegirPerfil = (p: IdPerfil) => { if (p !== 'personalizado') setBorrador((b) => (b ? { ...b, perfil: p, ...dePerfil(p) } : b)) }

  // Marcar «Ver», «Modificar» o «Borrar»: cada uno incluye el anterior; desmarcar baja al anterior.
  const nivelNuevo = (actual: Nivel, n: Nivel): Nivel => (actual >= n ? ((n - 1) as Nivel) : n)
  const ponerModulo = (m: IdModuloAcceso, n: Nivel) => {
    if (!a) return
    const nuevo = nivelNuevo((a.modulos[m] ?? 0) as Nivel, n)
    // «Igual para todo el módulo»: la fila del módulo quita lo distinto de sus apartados.
    const apartados = Object.fromEntries(Object.entries(a.apartados).filter(([k]) => !k.startsWith(`${m}.`)))
    poner({ modulos: { ...a.modulos, [m]: nuevo }, apartados })
  }
  const ponerApartado = (m: IdModuloAcceso, ap: string, n: Nivel) => {
    if (!a) return
    const nuevo = nivelNuevo(nivelEn(a, m, ap), n)
    poner({ apartados: { ...a.apartados, [`${m}.${ap}`]: nuevo } })
  }

  const empresasVistas = useMemo(() => {
    const q = buscar.trim().toLowerCase()
    return (datos?.empresas ?? []).filter((e) => !q || e.nombre.toLowerCase().includes(q) || (e.nif ?? '').toLowerCase().includes(q))
  }, [datos, buscar])
  const marcadas = new Set(a?.empresas ?? [])
  const marcar = (id: string) => poner({ empresas: marcadas.has(id) ? [...marcadas].filter((x) => x !== id) : [...marcadas, id] })
  const deSuCartera = (datos?.empresas ?? []).filter((e) => e.lleva === usuario).map((e) => e.id)
  const invertir = () => poner({ empresas: (datos?.empresas ?? []).map((e) => e.id).filter((id) => !marcadas.has(id)) })

  const copiar = async () => {
    if (!activeAccountId || !copiarDe) return
    try {
      const otro = await leerDe(activeAccountId, copiarDe)
      poner({ perfil: otro.perfil, modulos: otro.modulos ?? {}, apartados: otro.apartados ?? {}, todas: otro.todas, empresas: otro.empresas ?? [] })
      setAviso({ tono: 'bien', texto: `Copiados los permisos de ${datos?.personas.find((p) => p.user_id === copiarDe)?.nombre ?? 'ese usuario'}. Falta guardar.` })
    } catch (e) { setAviso({ tono: 'mal', texto: (e as Error).message }) }
  }

  const guardar = async () => {
    if (!activeAccountId || !usuario || !a) return
    setOcupado(true)
    try {
      const nuevo = await guardarAcceso(activeAccountId, usuario, a)
      const limpio: Acceso = { ...nuevo, modulos: nuevo.modulos ?? {}, apartados: nuevo.apartados ?? {}, empresas: nuevo.empresas ?? [] }
      setCargado({ usuario, acceso: limpio })
      setBorrador(limpio)
      const personas = await leerPersonas(activeAccountId)
      setDatos((d) => (d ? { ...d, personas } : d))
      setAviso({ tono: 'bien', texto: 'Guardado. Vale desde su próxima petición: no hace falta que vuelva a entrar.' })
    } catch (e) { setAviso({ tono: 'mal', texto: (e as Error).message }) } finally { setOcupado(false) }
  }

  const soloVer = esYo || ocupado || !a
  return (
    <div className="adu acc" data-pantalla="permisos-usuario">
      <div className="adu-titulo">Control de accesos del usuario</div>
      <div className="adu-barra" role="toolbar" aria-label="Permisos por usuario">
        <button type="button" className="adu-icono" title="Guardar" aria-label="Guardar" disabled={soloVer || !cambiado} onClick={() => { void guardar() }}><Dibujo d="guardar" tam={24} /></button>
        <span className="adu-sep" />
        <label className="acc-copiar">Copiar los permisos de otro usuario
          <select value={copiarDe} disabled={soloVer} onChange={(e) => setCopiarDe(e.target.value)}>
            <option value="">—</option>
            {datos?.personas.filter((p) => p.user_id !== usuario).map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
          </select>
        </label>
        <button type="button" className="adu-btn" disabled={soloVer || !copiarDe} onClick={() => { void copiar() }}>Copiar</button>
      </div>
      {aviso && <div className={`adu-aviso adu-${aviso.tono}`} role="status">{aviso.texto}</div>}
      {esYo && <div className="adu-aviso">Tus propios permisos los cambia otro administrador del despacho.</div>}

      <fieldset className="adu-grupo acc-cabeza"><legend>Usuario</legend>
        <div className="adu-fila">
          <label className="adu-ancho">Usuario
            <select value={usuario ?? ''} onChange={(e) => elegirUsuario(e.target.value)} aria-label="Usuario">
              {datos?.personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}{p.activo ? '' : ' (de baja)'}</option>)}
            </select>
          </label>
          <label>Perfil
            <select value={a?.perfil ?? ''} disabled={soloVer} onChange={(e) => elegirPerfil(e.target.value as IdPerfil)} aria-label="Perfil">
              {PERFILES.map((p) => <option key={p.id} value={p.id}>{p.etiqueta}</option>)}
              <option value="personalizado" disabled>Personalizado</option>
            </select>
          </label>
        </div>
        {a && persona && <p className="acc-resumen" data-prueba="resumen">{resumen(persona.nombre, a)}{cambiado ? ' · sin guardar' : ''}</p>}
      </fieldset>

      {a && (
        <div className="acc-cuerpo">
          <table className="adu-lista acc-tabla" aria-label="Módulos y pantallas">
            <thead><tr><th>Módulo · pantalla</th>{NIVELES.map((n) => <th key={n.n} className="acc-n">{n.etiqueta}</th>)}</tr></thead>
            <tbody>
              {MODULOS_ACCESO.map((m) => (
                <FilasModulo key={m.id} m={m} a={a} soloVer={soloVer} ponerModulo={ponerModulo} ponerApartado={ponerApartado} />
              ))}
            </tbody>
          </table>

          <fieldset className="adu-grupo acc-empresas"><legend>Empresas</legend>
            <label className="adu-check"><input type="radio" name="acc-todas" checked={a.todas} disabled={soloVer} onChange={() => poner({ todas: true })} />Todas las del despacho</label>
            <label className="adu-check"><input type="radio" name="acc-todas" checked={!a.todas} disabled={soloVer} onChange={() => poner({ todas: false })} />Solo estas</label>
            {!a.todas && (
              <>
                <div className="adu-fila">
                  <input placeholder="Buscar por nombre o NIF" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar empresa" />
                  <button type="button" className="adu-btn" disabled={soloVer || deSuCartera.length === 0} title={deSuCartera.length ? undefined : 'No tiene empresas asignadas en el despacho'}
                    onClick={() => poner({ empresas: [...new Set([...marcadas, ...deSuCartera])] })}>Marcar las de su cartera</button>
                  <button type="button" className="adu-btn" disabled={soloVer} onClick={invertir}>Invertir selección</button>
                </div>
                <ul className="acc-lista-empresas">
                  {empresasVistas.map((e) => (
                    <li key={e.id}><label className="adu-check"><input type="checkbox" checked={marcadas.has(e.id)} disabled={soloVer} onChange={() => marcar(e.id)} />{e.nombre}{e.nif ? ` · ${e.nif}` : ''}</label></li>
                  ))}
                  {empresasVistas.length === 0 && <li className="adu-vacio">Ninguna empresa con ese nombre.</li>}
                </ul>
                <p className="adu-nota">{marcadas.size} de {datos?.empresas.length ?? 0} marcadas.</p>
              </>
            )}
          </fieldset>
        </div>
      )}
      <p className="acc-pie">
        «Ver» deja abrir y consultar; «Modificar», además, cambiar; «Borrar», además, borrar o anular. La fila del módulo pone lo mismo en todas sus
        pantallas. Lo comprueba el servidor en cada petición: lo que aquí no está marcado no se puede hacer aunque se escriba la dirección.
        Perfil de ahora: {a ? ETIQUETA_PERFIL[a.perfil] : '—'}.
      </p>
    </div>
  )
}

function FilasModulo({ m, a, soloVer, ponerModulo, ponerApartado }: {
  m: (typeof MODULOS_ACCESO)[number]; a: Acceso; soloVer: boolean
  ponerModulo: (m: IdModuloAcceso, n: Nivel) => void; ponerApartado: (m: IdModuloAcceso, ap: string, n: Nivel) => void
}) {
  const nm = (a.modulos[m.id] ?? 0) as Nivel
  const mezcla = m.apartados.some((x) => nivelEn(a, m.id, x.id) !== nm)
  return (
    <>
      <tr className="acc-modulo">
        <td><strong>{m.letra} · {m.etiqueta}</strong>{mezcla && <span className="adu-nota"> · distinto por pantalla</span>}</td>
        {NIVELES.map((n) => (
          <td key={n.n} className="acc-n">
            <input type="checkbox" aria-label={`${m.etiqueta}: ${n.etiqueta} (igual para todo el módulo)`} checked={nm >= n.n} disabled={soloVer}
              onChange={() => ponerModulo(m.id, n.n)} />
          </td>
        ))}
      </tr>
      {m.apartados.length > 1 && m.apartados.map((x) => {
        const na = nivelEn(a, m.id, x.id)
        return (
          <tr key={x.id} className="acc-apartado">
            <td>{x.etiqueta}</td>
            {NIVELES.map((n) => (
              <td key={n.n} className="acc-n">
                <input type="checkbox" aria-label={`${m.etiqueta} · ${x.etiqueta}: ${n.etiqueta}`} checked={na >= n.n} disabled={soloVer}
                  onChange={() => ponerApartado(m.id, x.id, n.n)} />
              </td>
            ))}
          </tr>
        )
      })}
    </>
  )
}
