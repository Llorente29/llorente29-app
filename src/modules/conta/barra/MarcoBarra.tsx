// src/modules/conta/barra/MarcoBarra.tsx
//
// Paso 2 de Sumied (20/12) · El marco de la barra clara (lienzo «El despacho que se hace solo», aprobado por Julio el 20/12).
// De arriba abajo, sin barra lateral:
//   1. la barra, del color de la página con una línea fina debajo: la marca, las secciones (la activa subrayada en tinta),
//      «Todo Sumied» (todas las pantallas de hoy), «Busca o pide algo» (Ctrl K) y la persona;
//   2. fuera de Hoy, la cabecera de la empresa: su nombre, «Cambiar de cliente» (Ctrl E), el periodo de la pantalla y
//      «Ver esta pantalla como siempre»;
//   3. la pantalla, que rueda dentro.
//
// Pinta con las fichas del sistema (.s-despacho en diseno/tokens.css). La raíz lleva también .cx-colores: la barra está
// fuera de .cx y sin ella no tendría los espacios, la línea ni las medidas (--s-1…, --s-linea), que no cambian (20/12).
// Pinta: las pantallas de hoy van dentro con sus clases de
// siempre y heredan las fichas nuevas a la vez. Qué sale y adónde lleva: mapaBarra.ts. Cómo se ve: barra.css.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { MARCA } from '@/marca/marca'
import { LogoHorizontal } from '@/marca/PiezasMarca'
import { useLasDosPlantillas } from './interruptor'
import { usePlantillaElegida } from './plantilla'
import { signOut } from '@/services/authService'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { Campana } from '@/modules/conta/avisos/Campana'
import { Buscador } from '@/modules/conta/marco/nuevo/Buscador'
import { BotonCambiarEmpresa, SeleccionEmpresaProveedor } from '@/modules/conta/seleccion/SeleccionEmpresa'
import { iniciales } from '@/modules/conta/piel/marco'
import { MarcoContexto } from '@/modules/conta/marco/nuevo/contexto'
import { AccionesDePagina } from '@/modules/conta/marco/AccionesDePagina'
import { FueraDeLaPiel } from '@/modules/conta/piel/useAspecto'
import { gruposQueSalen } from '@/modules/conta/cinta360/queSale'
import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { useMarcoDeLaCinta } from '@/modules/conta/cinta360/useMarcoDeLaCinta'
import { MODULOS_CINTA } from '@/modules/conta/cinta360/mapaCinta'
import { SECCIONES_BARRA, seccionDeLaRuta } from './mapaBarra'
import './barra.css'

const AUN_NO = 'Aún no está en Sumied'

export function MarcoBarra({ children }: { children: ReactNode }) {
  return (
    <SeleccionEmpresaProveedor alEntrar={false}>
      <Marco>{children}</Marco>
    </SeleccionEmpresaProveedor>
  )
}

function Marco({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { userName, soloContabilidad } = useCuentaConta()
  const empresas = useEmpresasSiHay()
  const [buscando, setBuscando] = useState(false)
  const abrirBuscador = useCallback(() => setBuscando(true), [])
  // Lo que el marco de siempre deja a sus pantallas (fila de acciones, periodo, empresa, nivel): el mismo que usa la cinta.
  const { ctx, marco, grupos, propias, setHuecoAcciones, setHuecoPeriodo, nombrePagina, esInicio } = useMarcoDeLaCinta({ densidad: 'comoda', abrirBuscador })
  const activa = seccionDeLaRuta(pathname, rutaConta)

  // Ctrl K (⌘K en Mac) abre «Busca o pide algo» desde cualquier sitio.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando((v) => !v) }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [])

  const empresa = empresas?.activa?.nombre ?? null

  return (
    <MarcoContexto.Provider value={marco}>
    <div className="cx-colores s-despacho sb" data-tema="claro" data-densidad="comoda" data-prueba="marco-barra">
      <header className="sb-barra">
        <Link to={rutaConta(CONTA.rutas.inicio)} className="sb-marca" aria-label={`${MARCA.nombre}, Hoy`}>
          <LogoHorizontal alto={22} />
        </Link>
        <nav className="sb-secciones" aria-label="Secciones">
          {SECCIONES_BARRA.map((s) => s.ruta === null
            ? <span key={s.id} className="sb-seccion" aria-disabled="true" title={AUN_NO} data-prueba={`barra-${s.id}`}>{s.nombre}</span>
            : (
              <Link key={s.id} to={rutaConta(s.ruta)} className="sb-seccion" aria-current={s.id === activa ? 'page' : undefined}
                data-prueba={`barra-${s.id}`}>{s.nombre}</Link>
            ))}
        </nav>
        <div className="sb-derecha">
          <TodoSumied ctx={ctx} />
          <button type="button" className="sb-buscar" onClick={() => setBuscando(true)} aria-keyshortcuts="Control+K">
            <Search size={15} aria-hidden="true" /><span>Busca o pide algo</span><kbd>Ctrl K</kbd>
          </button>
          <Campana clase="sb-campana" />
          <Persona nombre={userName} />
        </div>
      </header>

      {!esInicio && (
        <div className="sb-cliente">
          <span className="sb-cliente-nombre">{empresa ?? 'Ninguna empresa todavía'}</span>
          <BotonCambiarEmpresa />
          <div className="sb-periodo" ref={setHuecoPeriodo} />
          <Link to="?piel=siempre" className="sb-enlace" data-prueba="barra-ver-como-siempre">Ver esta pantalla como siempre</Link>
        </div>
      )}

      <div className="sb-cuerpo">
        {/* Las pantallas de siempre, con sus clases de siempre (sus estilos cuelgan de ellas) y el aspecto de siempre;
            los colores, la letra y las medidas, los del sistema (heredan --s-* de .s-despacho). */}
        <FueraDeLaPiel.Provider value={true}>
          <div className="cx cxm s-esqueleto s-marco sb-pagina" data-densidad="comoda">
            <main className="cx-principal cxm-principal s-principal">
              {!esInicio && propias !== 'encabezado' && (
                <AccionesDePagina grupos={grupos} conBarra={propias === 'barra'} hueco={setHuecoAcciones} etiqueta={`Acciones de ${nombrePagina}`} />
              )}
              {children}
            </main>
          </div>
        </FueraDeLaPiel.Provider>
      </div>

      {buscando && <Buscador cerrar={() => setBuscando(false)} solo={soloContabilidad} conPregunta={false} ctx={ctx} />}
    </div>
    </MarcoContexto.Provider>
  )
}

/** «Todo Sumied»: todas las pantallas de hoy, por módulo, para que la barra no deje nada fuera mientras se adaptan. */
function TodoSumied({ ctx }: { ctx: Contexto }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const navegar = useNavigate()
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc) }
  }, [abierto])
  return (
    <div className="sb-menu-caja" ref={caja}>
      <button type="button" className="sb-boton-fantasma" aria-haspopup="menu" aria-expanded={abierto} data-prueba="barra-todo"
        onClick={() => setAbierto((v) => !v)}>Todo Sumied</button>
      {abierto && (
        <div className="sb-menu sb-todo" role="menu" aria-label="Todas las pantallas">
          {MODULOS_CINTA.map((m) => (
            <div key={m.id} className="sb-todo-modulo">
              <span className="sb-menu-titulo">{m.nombre}</span>
              {gruposQueSalen(m, ctx).flatMap((g) => [...g.botones, ...(g.mas ?? [])]).map((b) => {
                const nombre = b.numero ? `${b.numero} · ${b.nombre}` : b.nombre
                return b.ruta === null
                  ? <span key={b.id} role="menuitem" aria-disabled="true" title={AUN_NO}>{nombre}</span>
                  : <button key={b.id} type="button" role="menuitem" onClick={() => { setAbierto(false); navegar(rutaConta(b.ruta as string)) }}>{nombre}</button>
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Persona({ nombre }: { nombre: string | null }) {
  const [abierto, setAbierto] = useState(false)
  const lasDos = useLasDosPlantillas()
  const [, elegir] = usePlantillaElegida()
  return (
    <div className="sb-menu-caja">
      <button type="button" className="sb-persona" aria-haspopup="menu" aria-expanded={abierto} aria-label={nombre ?? 'Tu cuenta'}
        onClick={() => setAbierto((v) => !v)}>{iniciales(nombre)}</button>
      {abierto && (
        <div className="sb-menu sb-menu-derecha" role="menu">
          {nombre && <span className="sb-menu-titulo">{nombre}</span>}
          {/* 21/12 · Con las dos plantillas en la cuenta, cada persona elige la suya (barra/plantilla.ts). */}
          {lasDos && (
            <button type="button" role="menuitem" data-prueba="cambiar-plantilla"
              onClick={() => { setAbierto(false); elegir('cinta') }}>Usar la cinta verde</button>
          )}
          <button type="button" role="menuitem" onClick={() => { void signOut() }}>Cerrar sesión</button>
        </div>
      )}
    </div>
  )
}
