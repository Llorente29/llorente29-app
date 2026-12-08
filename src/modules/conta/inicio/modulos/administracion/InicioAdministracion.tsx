// src/modules/conta/inicio/modulos/administracion/InicioAdministracion.tsx
//
// D5 · El Inicio de Administración con el aspecto nuevo: el MISMO marco que los demás (MarcoInicio). De serie: los
// usuarios, sus permisos y el estado de las conexiones (ERP10 y bancos), cada línea con su botón a donde se resuelve.

import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { CONTA, rutaBancos, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { Contexto } from '@/modules/conta/esqueleto/productos'
import { Boton } from '@/modules/conta/piel/piezas'
import { Fallo, Leyendo, Lineas, MarcoInicio, Tarjeta, type Linea } from '../../marco/MarcoInicio'
import { paraElContexto, veces } from '../../marco/configInicio'
import { leerBancosConectados, leerConexionErp10, leerPersonas, leerUsuarios } from './datos'
import { CATALOGO_ADMINISTRACION, estadoErp10, lineasBancos, porPerfil, resumenUsuarios, type IdTarjetaAdministracion } from './vista'

const R = CONTA.rutas
const TONO = { ok: undefined, no: undefined, aviso: 'ambar', error: 'rojo' } as const

export default function InicioAdministracion({ ctx }: { ctx: Contexto | null }) {
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const catalogo = paraElContexto(CATALOGO_ADMINISTRACION, ctx)
  const companyId = activa?.id ?? null
  const u = useLeer(accountId ? () => leerUsuarios(accountId) : null, `${accountId}:d5-usuarios`)
  const p = useLeer(accountId ? () => leerPersonas(accountId) : null, `${accountId}:d5-permisos`)
  // ERP10: si no se puede leer (p. ej. la base no tiene el conector), se dice; no es un fallo de la pantalla.
  const e = useLeer(accountId && companyId ? () => leerConexionErp10(accountId, companyId) : null, `${accountId}:${companyId}:d5-erp10`)
  const b = useLeer(accountId && companyId ? () => leerBancosConectados(accountId, companyId) : null, `${accountId}:${companyId}:d5-bancos`)

  if (!accountId || !companyId || !activa) return <div className="ip"><p className="ip-nada">Elige una empresa para ver su Inicio.</p></div>

  const usuarios = () => { navegar(rutaConta(R.adminUsuarios)) }
  const contenido = (id: IdTarjetaAdministracion): ReactNode => {
    switch (id) {
      case 'usuarios': {
        if (u.error) return <Tarjeta titulo="Usuarios"><Fallo texto={u.error} reintentar={u.recargar} /></Tarjeta>
        if (!u.datos) return <Tarjeta titulo="Usuarios"><Leyendo /></Tarjeta>
        const r = resumenUsuarios(u.datos.lista, hoy)
        const todas: Linea[] = [
          { id: 'activos', n: r.activos, titulo: veces(r.activos, 'usuario activo', 'usuarios activos'), apoyo: `${veces(r.administradores, 'administrador', 'administradores')}${r.deBaja ? ` · ${r.deBaja} de baja` : ''}`, boton: 'Ver', ir: usuarios },
          { id: 'clave', n: r.clavePorCambiar, titulo: `${veces(r.clavePorCambiar, 'tiene', 'tienen')} la clave provisional`, apoyo: 'La cambian al entrar la primera vez', boton: 'Ver', ir: usuarios, tono: 'ambar' },
          { id: 'caducada', n: r.caducada, titulo: `${veces(r.caducada, 'clave caducada', 'claves caducadas')}`, apoyo: 'No pueden entrar hasta tener otra', boton: 'Ver', ir: usuarios, tono: 'rojo' },
          { id: 'caduca', n: r.caduca, titulo: `${veces(r.caduca, 'clave caduca', 'claves caducan')} en 30 días`, apoyo: 'Fecha de caducidad de su ficha', boton: 'Ver', ir: usuarios, tono: 'ambar' },
          { id: 'nunca', n: r.nuncaEntro, titulo: `${veces(r.nuncaEntro, 'no ha entrado', 'no han entrado')} nunca`, apoyo: 'Dados de alta y sin ninguna entrada', boton: 'Ver', ir: usuarios },
        ]
        const lineas = todas.filter((l, i) => i === 0 || (l.n ?? 0) > 0)
        return (
          <Tarjeta titulo="Usuarios" pie={<><span className="ip-gris">Mantenimiento de usuarios</span>{u.datos.esAdmin && <button type="button" className="ip-enlace" onClick={usuarios}>Dar de alta</button>}</>}>
            <Lineas lineas={lineas} etiqueta="Usuarios" />
          </Tarjeta>
        )
      }
      case 'permisos': return (
        <Tarjeta titulo="Permisos" pie={<><span className="ip-gris">Por usuario y por módulo</span><button type="button" className="ip-enlace" onClick={() => navegar(rutaConta(R.adminPermisosModulo))}>Por módulo</button></>}>
          {p.error ? <Fallo texto={p.error} reintentar={p.recargar} /> : !p.datos ? <Leyendo />
            : porPerfil(p.datos).length === 0 ? <p className="ip-nada">Nadie con permisos todavía.</p>
              : <Lineas etiqueta="Permisos" lineas={porPerfil(p.datos).map((x) => ({ id: x.perfil, n: x.n, titulo: `${x.etiqueta}`, apoyo: veces(x.n, 'usuario', 'usuarios'), boton: 'Ver', ir: () => navegar(rutaConta(R.adminPermisos)) }))} />}
        </Tarjeta>
      )
      case 'conexiones': {
        const erp = e.error ? { nivel: 'aviso' as const, texto: `No se ha podido leer: ${e.error}` } : e.datos ? estadoErp10(e.datos, activa.nombre) : null
        const lineas: Linea[] = []
        if (erp) lineas.push({ id: 'erp10', n: null, marca: 'ERP10', titulo: 'ERP10', apoyo: erp.texto, boton: erp.nivel === 'ok' ? 'Ver' : 'Conectar', tono: TONO[erp.nivel], ir: () => navegar(rutaConta(R.traerErp10)) })
        for (const x of b.datos ? lineasBancos(b.datos, new Date()) : []) {
          lineas.push({ id: `banco-${x.banco}-${lineas.length}`, n: null, marca: (x.banco.trim()[0] ?? 'B').toUpperCase(), titulo: x.banco, apoyo: x.linea.texto, tono: TONO[x.linea.nivel],
            boton: x.linea.renovar ? 'Renovar' : 'Ver', ir: () => (x.linea.renovar ? window.open(x.linea.renovar, '_blank', 'noopener') : navegar(rutaBancos('cuentas'))) })
        }
        const leyendo = (!e.datos && !e.error) || (!b.datos && !b.error)
        return (
          <Tarjeta titulo="Conexiones" nota={b.datos ? veces(b.datos.length, 'banco conectado', 'bancos conectados') : undefined}
            pie={<><span className="ip-gris">ERP10 y Bancos › Conexión del banco</span><button type="button" className="ip-enlace" onClick={() => navegar(rutaBancos('cuentas'))}>Conectar un banco</button></>}>
            {b.error && <Fallo texto={b.error} reintentar={b.recargar} />}
            {leyendo ? <Leyendo /> : <Lineas lineas={lineas} etiqueta="Conexiones" />}
            {b.datos && b.datos.length === 0 && <p className="ip-nada">Ningún banco conectado: sus movimientos se suben con el extracto.</p>}
          </Tarjeta>
        )
      }
    }
  }

  const r = u.datos ? resumenUsuarios(u.datos.lista, hoy) : null
  return (
    <MarcoInicio clave="administracion" modulo="Administración" catalogo={catalogo} contenido={contenido}
      frase={r ? `${veces(r.activos, 'usuario activo', 'usuarios activos')}` : null}
      acciones={u.datos?.esAdmin ? <Boton tipo="primario" onClick={usuarios}>Usuarios</Boton> : undefined} />
  )
}
