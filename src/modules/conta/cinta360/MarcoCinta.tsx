// src/modules/conta/cinta360/MarcoCinta.tsx
//
// Paso 2 de Sumied (20/12) · El marco de la cinta (maqueta «ERP 360 del despacho»). De arriba abajo, sin barra lateral:
//   1. la franja: la marca, las pestañas de los módulos, «Buscar todo» (Ctrl K) y la persona;
//   2. la cinta: los botones grandes del módulo elegido, en grupos con su título;
//   3. la barra de contexto: «Estás gestionando: <empresa>» (con el cambio de empresa de siempre), los recientes y la
//      densidad (Cómoda / Compacta);
//   4. la pantalla, que rueda dentro (la página no se mueve).
//
// Como en la cinta del núcleo: cambiar de pestaña no cambia de pantalla, solo enseña otros botones; pulsar un botón abre su
// pantalla. Lo que no tiene pantalla, apagado con «Aún no está en Sumied» (no se esconde, regla 7).
//
// Qué sale y adónde lleva: mapaCinta.ts. Cómo se ve: las variables de cinta360.css. Aquí solo se dibuja.

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { MARCA } from '@/marca/marca'
import { signOut } from '@/services/authService'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { Buscador } from '@/modules/conta/marco/nuevo/Buscador'
import { BotonCambiarEmpresa, SeleccionEmpresaProveedor } from '@/modules/conta/seleccion/SeleccionEmpresa'
import { iniciales } from '@/modules/conta/piel/marco'
import { ICONOS_CINTA } from './iconos'
import { MODULOS_CINTA, moduloCinta, moduloDeLaRuta, type BotonCinta } from './mapaCinta'
import { useRecientes } from './recientes'
import './cinta360.css'

const AUN_NO = 'Aún no está en Sumied'
type Densidad = 'compacta' | 'comoda'
const CLAVE_DENSIDAD = 'sumied:cinta:densidad'

export function MarcoCinta({ children, periodo = null }: { children: ReactNode; periodo?: string | null }) {
  return (
    <SeleccionEmpresaProveedor alEntrar={false}>
      <Marco periodo={periodo}>{children}</Marco>
    </SeleccionEmpresaProveedor>
  )
}

function Marco({ children, periodo }: { children: ReactNode; periodo: string | null }) {
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const { accountId, userId, userName, soloContabilidad } = useCuentaConta()
  const empresas = useEmpresasSiHay()
  const [moduloId, setModuloId] = useState(() => moduloDeLaRuta(pathname, rutaConta))
  const [buscando, setBuscando] = useState(false)
  const [densidad, setDensidad] = useState<Densidad>(() => (leerDensidad() === 'comoda' ? 'comoda' : 'compacta'))
  const { recientes, apuntarReciente } = useRecientes(accountId, userId)
  const modulo = moduloCinta(moduloId)

  // Ctrl K (⌘K en Mac) abre «Buscar todo» desde cualquier sitio, también escribiendo en un campo.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando((v) => !v) }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [])

  const abrir = useCallback((boton: BotonCinta) => {
    if (boton.ruta === null) return
    apuntarReciente({ ruta: boton.ruta, nombre: boton.numero ? `${boton.numero} · ${boton.nombre}` : boton.nombre })
    navegar(rutaConta(boton.ruta))
  }, [apuntarReciente, navegar])

  const cambiarDensidad = (d: Densidad) => {
    setDensidad(d)
    try { localStorage.setItem(CLAVE_DENSIDAD, d) } catch { /* sin almacén: solo en memoria */ }
  }

  const empresa = empresas?.activa?.nombre ?? null

  return (
    <div className="c360" data-densidad={densidad} data-prueba="marco-cinta">
      <header>
        <div className="c360-franja">
          <Link to={rutaConta(CONTA.rutas.inicio)} className="c360-marca" aria-label={`${MARCA.nombre}, inicio`}>
            <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
              <rect x="3" y="2" width="20" height="10" rx="5" fill="var(--c360-acento)" />
              <rect x="3" y="14" width="20" height="10" rx="5" fill="var(--c360-marca-texto)" />
            </svg>
            <span>{MARCA.nombre}</span>
          </Link>
          <nav className="c360-modulos" aria-label="Módulos" role="tablist">
            {MODULOS_CINTA.map((m) => {
              const Icono = ICONOS_CINTA[m.icono]
              return (
                <button key={m.id} type="button" role="tab" className="c360-pestana" aria-selected={m.id === modulo.id}
                  data-prueba={`cinta-modulo-${m.id}`} onClick={() => setModuloId(m.id)}>
                  <Icono size={16} aria-hidden="true" /><span>{m.nombre}</span>
                </button>
              )
            })}
          </nav>
          <div className="c360-derecha">
            <button type="button" className="c360-buscar" onClick={() => setBuscando(true)} aria-keyshortcuts="Control+K">
              <Search size={15} aria-hidden="true" /><span>Buscar todo</span><kbd>Ctrl K</kbd>
            </button>
            <Persona nombre={userName} />
          </div>
        </div>

        <div className="c360-cinta" role="tabpanel" aria-label={modulo.nombre}>
          {modulo.grupos.map((g) => (
            <div key={g.titulo} className="c360-grupo" role="group" aria-label={g.titulo}>
              <div className="c360-grupo-botones">
                {g.botones.map((x) => <Boton key={x.id} boton={x} actual={x.ruta !== null && rutaConta(x.ruta) === pathname} abrir={abrir} />)}
              </div>
              <span className="c360-grupo-titulo">{g.titulo}</span>
            </div>
          ))}
        </div>

        <div className="c360-contexto">
          <span className="c360-contexto-empresa">
            <span>Estás gestionando: <b>{empresa ?? 'ninguna empresa todavía'}</b>{periodo ? ` · ${periodo}` : ''}</span>
            <BotonCambiarEmpresa />
            <Link to="?piel=siempre" className="c360-chip-reciente" data-prueba="ver-inicio-de-siempre">Ver el Inicio de siempre</Link>
          </span>
          <nav className="c360-recientes" aria-label="Recientes">
            <span className="c360-recientes-titulo">Recientes</span>
            {recientes.length === 0
              ? <span className="c360-recientes-titulo">lo que abras desde la cinta saldrá aquí</span>
              : recientes.map((r) => <Link key={r.ruta} to={rutaConta(r.ruta)} className="c360-chip-reciente">{r.nombre}</Link>)}
          </nav>
          <div className="c360-densidad" role="group" aria-label="Densidad">
            <button type="button" aria-pressed={densidad === 'comoda'} onClick={() => cambiarDensidad('comoda')}>Cómoda</button>
            <button type="button" aria-pressed={densidad === 'compacta'} onClick={() => cambiarDensidad('compacta')}>Compacta</button>
          </div>
        </div>
      </header>

      <div className="c360-cuerpo">{children}</div>

      {buscando && <Buscador cerrar={() => setBuscando(false)} solo={soloContabilidad} conPregunta={false} />}
    </div>
  )
}

function Boton({ boton, actual, abrir }: { boton: BotonCinta; actual: boolean; abrir: (b: BotonCinta) => void }) {
  const Icono = boton.icono ? ICONOS_CINTA[boton.icono] : null
  const apagado = boton.ruta === null
  return (
    <button type="button" className="c360-boton" data-prueba={`cinta-boton-${boton.id}`}
      aria-current={actual ? 'page' : undefined} aria-disabled={apagado || undefined} title={apagado ? AUN_NO : undefined}
      onClick={() => abrir(boton)}>
      {boton.numero ? <span className="c360-numero">{boton.numero}</span> : Icono ? <Icono aria-hidden="true" /> : null}
      <span>{boton.nombre}</span>
    </button>
  )
}

function Persona({ nombre }: { nombre: string | null }) {
  const [abierto, setAbierto] = useState(false)
  const letras = iniciales(nombre)
  return (
    <div className="c360-salir">
      <button type="button" className="c360-persona" aria-haspopup="menu" aria-expanded={abierto} aria-label={nombre ?? 'Tu cuenta'}
        onClick={() => setAbierto((v) => !v)}>{letras}</button>
      {abierto && (
        <div className="c360-menu" role="menu">
          {nombre && <span className="c360-menu-titulo">{nombre}</span>}
          <button type="button" role="menuitem" onClick={() => { void signOut() }}>Cerrar sesión</button>
        </div>
      )}
    </div>
  )
}

function leerDensidad(): string | null {
  try { return localStorage.getItem(CLAVE_DENSIDAD) } catch { return null }
}
