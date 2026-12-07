import type { ReactNode } from 'react'
// src/modules/conta/nucleo/Arriba.tsx
//
// K02 · La barra de arriba del núcleo (maqueta nucleo_1, 16/11): oscura, de
// 42 px. A la izquierda, el nombre de la marca y la empresa con su ejercicio
// («Empresa de ejemplo, S.L. 2026 ▾»), que abre el cambio de empresa y de
// ejercicio; en medio, la caja del buscador («Buscar un proveedor, un número
// de factura, un importe…»), que abre el buscador de hoy (decisión 9); a la
// derecha, la persona, con su menú: Ajustes, Novedades y Favoritos (decisión
// 5), su nivel y su densidad, y cerrar sesión.
//
// 19s (maqueta 19s, 2.ª vuelta, aprobada por Julio el 05/12): UNA sola franja fina y clara, como la barra de título de
// ERP10: el logo, la empresa, el ejercicio y el despacho, separados por «·»; la lista de lo abierto (E1); y a la derecha
// el buscador y la persona. Lo que decía la banda «Estás gestionando» (el despacho, la cuenta) va aquí (Shell ya no la
// pone encima del núcleo). Instalada como aplicación (#993), sigue siendo la barra de título de la ventana (nucleo.css).

import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut } from 'lucide-react'
import { rutaAltaEmpresa, rutaConta } from '@/config/navegacion'
import { signOut } from '@/services/authService'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { fraseInactiva } from '@/modules/conta/services/empresasInactivasService'
import { useDesplegable } from '@/modules/conta/marco/nuevo/useDesplegable'
import { VariasEmpresas } from '@/modules/conta/marco/VariasEmpresas'
import { useMisEmpresas } from '@/modules/multitenancy/hooks/useMisEmpresas'
import { estadoDelEjercicio, type Ejercicio } from '@/modules/conta/marco/periodo'
import { NIVELES, NOMBRE_NIVEL, type Densidad, type Preferencias } from '@/modules/conta/esqueleto/preferencias'
import { favoritosDe } from '@/modules/conta/esqueleto/ordenes'
import type { Contexto } from '@/modules/conta/esqueleto/productos'
import { menuPersonaVisible } from './mapa'
import { ejerciciosEnOrden } from './ejercicio'
import { LogoHorizontal } from '@/marca/PiezasMarca'
import { CON_MARCA, MARCA } from '@/marca/marca'
import { PISTA_SAFARI, useInstalarAplicacion, usePantallaCompleta } from './aplicacion'
import { InterruptorAspecto } from '@/modules/conta/piel/Piel'
import { iniciales } from '@/modules/conta/piel/marco'

function EmpresaYEjercicio({ ejercicios, ejercicio, elegirEjercicio }: {
  ejercicios: readonly Ejercicio[]; ejercicio: Ejercicio | null; elegirEjercicio: (codigo: string) => void
}) {
  const { activa, empresas, inactivas = [], elegir, cargando } = useEmpresas()
  const [verInactivas, setVerInactivas] = useState(false)
  const { abierto, setAbierto, alternar, caja, boton } = useDesplegable()
  const cuentas = useMisEmpresas()
  const [busca, setBusca] = useState('')
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return q ? empresas.filter((e) => [e.nombre, e.razonSocial ?? '', e.nif ?? ''].some((x) => x.toLowerCase().includes(q))) : empresas
  }, [busca, empresas])
  if (cargando) return <span className="k-empresa" aria-hidden="true" />
  if (!activa) return <Link to={rutaAltaEmpresa()} className="k-empresa"><span className="k-empresa-nombre">Tu empresa · darla de alta</span></Link>
  const nombre = activa.razonSocial ?? activa.nombre
  return (
    <div className="k-desplegable" ref={caja}>
      <button type="button" ref={boton} className="k-empresa" aria-expanded={abierto} aria-haspopup="true"
        aria-label={`${nombre}${ejercicio ? `, ejercicio ${ejercicio.codigo}` : ''}. Cambiar de empresa o de ejercicio`}
        onClick={() => { setBusca(''); alternar() }}>
        <span className="k-empresa-nombre" title={nombre}>{nombre}</span>
        {ejercicio && <><span className="k-sep" aria-hidden="true">·</span><span className="k-empresa-ejercicio">Ejercicio {ejercicio.codigo}</span></>}
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      {abierto && (
        <div className="k-menu k-menu-empresa" role="group" aria-label="Empresa y ejercicio">
          <div className="k-menu-columna">
            <span className="k-menu-titulo">Empresa</span>
            {cuentas.length > 1
              ? <VariasEmpresas cuentas={cuentas} sociedadAbierta={activa.id} elegirEnEsta={elegir} cerrar={() => setAbierto(false)} />
              : (
                <>
                  {empresas.length > 1 && (
                    <input type="search" className="k-menu-buscar" value={busca} onChange={(e) => setBusca(e.target.value)}
                      placeholder="Buscar por nombre o NIF" aria-label="Buscar empresa" autoFocus />
                  )}
                  <ul className="k-menu-lista" aria-label="Tus empresas">
                    {lista.map((e) => (
                      <li key={e.id}>
                        <button type="button" className="k-menu-item" aria-current={e.id === activa.id ? 'true' : undefined}
                          onClick={() => { elegir(e.id); setAbierto(false) }}>
                          <span>{e.razonSocial ?? e.nombre}</span>
                          {e.nif && <span className="k-menu-nota">{e.nif}</span>}
                        </button>
                      </li>
                    ))}
                    {lista.length === 0 && <li className="k-menu-nota">Ninguna empresa se llama así.</li>}
                  </ul>
                  <Link to={rutaAltaEmpresa()} className="k-menu-item" onClick={() => setAbierto(false)}>+ Dar de alta otra empresa</Link>
                </>
              )}
            {/* A01b · Las inactivas (las traídas de ERP10, hasta activarlas): aparte, con cuántas son; se abren para mirarlas. */}
            {inactivas.length > 0 && (
              <div className="k-menu-inactivas" data-prueba="selector-inactivas">
                <button type="button" className="k-menu-item k-menu-inactivas-titulo" aria-expanded={verInactivas || activa.inactiva === true}
                  onClick={() => setVerInactivas((v) => !v)}>
                  <span>Inactivas</span><span className="k-menu-nota">{inactivas.length}</span>
                </button>
                {(verInactivas || activa.inactiva === true) && (
                  <ul className="k-menu-lista" aria-label="Empresas inactivas">
                    {inactivas.map((e) => (
                      <li key={e.id}>
                        <button type="button" className="k-menu-item" aria-current={e.id === activa.id ? 'true' : undefined}
                          onClick={() => { elegir(e.id); setAbierto(false) }}>
                          <span>{e.razonSocial ?? e.nombre}</span>
                          <span className="k-menu-nota">{fraseInactiva(e.importadaEl).replace('Empresa inactiva', 'Inactiva')}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          <div className="k-menu-columna">
            <span className="k-menu-titulo">Ejercicio</span>
            {ejercicios.length === 0
              ? <p className="k-menu-nota">Esta empresa no tiene ningún ejercicio dado de alta.</p>
              : (
                <ul className="k-menu-lista" aria-label="Ejercicios">
                  {ejerciciosEnOrden(ejercicios).map((x) => (
                    <li key={x.codigo}>
                      <button type="button" className="k-menu-item" aria-current={x.codigo === ejercicio?.codigo ? 'true' : undefined}
                        onClick={() => { elegirEjercicio(x.codigo); setAbierto(false) }}>
                        <span>Ejercicio {x.codigo}</span><span className="k-menu-nota">{estadoDelEjercicio(x)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </div>
        </div>
      )}
    </div>
  )
}

function Persona({ nombre, prefs, cambiar, solo, ctx, abrirBuscador }: {
  nombre: string; prefs: Preferencias; cambiar: (c: Partial<Preferencias>, dicho: string) => void; solo: boolean; ctx: Contexto; abrirBuscador: () => void
}) {
  const { abierto, setAbierto, alternar, caja, boton } = useDesplegable()
  const navegar = useNavigate()
  const [saliendo, setSaliendo] = useState(false)
  const [errorSalir, setErrorSalir] = useState<string | null>(null)
  const elegir = (c: Partial<Preferencias>, dicho: string) => { cambiar(c, dicho); setAbierto(false) }
  const salir = async () => {
    setSaliendo(true); setErrorSalir(null)
    const r = await signOut()
    if (!r.ok) { setSaliendo(false); setErrorSalir(`No se ha podido cerrar la sesión: ${r.error ?? 'sin respuesta'}. Vuelve a probar.`); return }
    setAbierto(false)
    navegar('/login')
  }
  const ajustes = menuPersonaVisible(ctx).filter((e) => e.id !== 'novedades')
  // Sumied como aplicación (05/12): instalarla en este ordenador, o pantalla completa en el navegador.
  const app = useInstalarAplicacion()
  const pantalla = usePantallaCompleta()
  const favoritos = favoritosDe(prefs.favoritos, ctx)
  return (
    <div className="k-desplegable" ref={caja}>
      {/* D3 · data-iniciales: el círculo con las iniciales que pinta el aspecto nuevo (piel.css); sin él, no se ve. */}
      <button ref={boton} type="button" className="k-persona" data-iniciales={iniciales(nombre)} aria-expanded={abierto} aria-haspopup="true"
        aria-label={`${nombre}. Ajustes, Novedades, Favoritos y tus preferencias`} onClick={alternar}>
        <span className="k-persona-nombre">{nombre}</span>
      </button>
      {abierto && (
        <div className="k-menu k-menu-persona k-menu-derecha">
          <div className="k-menu-columna">
            <span className="k-menu-titulo">Ajustes</span>
            <ul className="k-menu-lista" aria-label="Ajustes">
              {ajustes.map((e) => (
                <li key={e.id}><Link to={rutaConta(e.ruta)} className="k-menu-item" onClick={() => setAbierto(false)}>{e.etiqueta}</Link></li>
              ))}
            </ul>
          </div>
          <div className="k-menu-columna">
            <span className="k-menu-titulo">Favoritos</span>
            {favoritos.length === 0
              ? <p className="k-menu-nota">Aún no has fijado ninguna pantalla.</p>
              : (
                <ul className="k-menu-lista" aria-label="Favoritos">
                  {favoritos.map((f) => (
                    <li key={f.id}>
                      {f.orden && f.disponible
                        ? ('ruta' in f.orden.a
                          ? <Link to={rutaConta(f.orden.a.ruta)} className="k-menu-item" onClick={() => setAbierto(false)}>{f.orden.etiqueta}</Link>
                          : <button type="button" className="k-menu-item" onClick={() => { setAbierto(false); abrirBuscador() }}>{f.orden.etiqueta}</button>)
                        // Regla 7: el que no se puede abrir aquí sale, y dice por qué.
                        : <span className="k-menu-item" aria-disabled="true">{f.orden?.etiqueta ?? 'Ya no existe'}<span className="k-menu-nota">No se puede abrir en esta empresa</span></span>}
                    </li>
                  ))}
                </ul>
              )}
            <span className="k-menu-titulo">Ayuda</span>
            <Link to={rutaConta('ayuda/novedades')} className="k-menu-item" onClick={() => setAbierto(false)}>Novedades</Link>
            <span className="k-menu-titulo">Tu nivel</span>
            {NIVELES.map((n) => (
              <button key={n} type="button" className="k-menu-item" aria-pressed={prefs.nivel === n}
                onClick={() => elegir({ nivel: n }, `Nivel: ${NOMBRE_NIVEL[n].toLowerCase()}. Cambian las palabras; cada cosa sigue en su sitio.`)}>{NOMBRE_NIVEL[n]}</button>
            ))}
            <span className="k-menu-titulo">Densidad</span>
            {([['comoda', 'Cómoda', 'filas de 56 px'], ['compacta', 'Compacta', 'filas de 40 px']] as [Densidad, string, string][]).map(([v, t, nota]) => (
              <button key={v} type="button" className="k-menu-item" aria-pressed={prefs.densidad === v}
                onClick={() => elegir({ densidad: v }, `Densidad: ${t.toLowerCase()}, ${nota}.`)}>{t}<span className="k-menu-nota">{nota}</span></button>
            ))}
            {/* D1 · El aspecto nuevo, por persona: solo lo ven quien administra la plataforma y quien ya lo lleva. */}
            <InterruptorAspecto alCambiar={() => setAbierto(false)} />
            {CON_MARCA && app.estado === 'instalable' && (
              <button type="button" className="k-menu-item" onClick={() => { setAbierto(false); void app.instalar() }}>
                {`Instalar ${MARCA.nombre} en este ordenador`}<span className="k-menu-nota">Con su icono, en su propia ventana</span>
              </button>
            )}
            {CON_MARCA && app.estado === 'safari' && <p className="k-menu-nota">{PISTA_SAFARI}</p>}
            {pantalla.puede && app.estado !== 'instalada' && (
              <button type="button" className="k-menu-item" aria-pressed={pantalla.activa} onClick={() => { setAbierto(false); pantalla.alternar() }}>
                {pantalla.activa ? 'Salir de pantalla completa' : 'Pantalla completa'}
              </button>
            )}
            <div className="k-menu-separador" />
            {!solo && <Link to="/" className="k-menu-item">Volver a Folvy</Link>}
            <button type="button" className="k-menu-item" onClick={() => void salir()} disabled={saliendo}>
              <span>{saliendo ? 'Cerrando la sesión…' : 'Cerrar sesión'}</span><LogOut size={14} aria-hidden="true" />
            </button>
            {errorSalir && <p className="k-menu-nota" role="alert">{errorSalir}</p>}
          </div>
        </div>
      )}
    </div>
  )
}

export function Arriba({ marca, ejercicios, ejercicio, elegirEjercicio, abrirBuscador, nombre, prefs, cambiar, solo, ctx, centro, despacho }: {
  marca: string
  ejercicios: readonly Ejercicio[]
  ejercicio: Ejercicio | null
  elegirEjercicio: (codigo: string) => void
  abrirBuscador: () => void
  nombre: string
  prefs: Preferencias
  cambiar: (c: Partial<Preferencias>, dicho: string) => void
  solo: boolean
  ctx: Contexto
  /** E1 · La lista de las ventanas abiertas, entre la empresa y el buscador. */
  centro?: ReactNode
  /** 19s · La cuenta que se está llevando (lo que decía «Estás gestionando»): «Despacho: …» si lleva clientes; si no, «Cuenta: …». */
  despacho?: string | null
}) {
  const esDespacho = ctx.asesoria === true || ctx.gestoria === true
  return (
    <header className="k-arriba">
      <div className="k-arriba-izquierda">
        {/* K10 · El logo aprobado (el SVG de la marca, aquí en color sobre la franja clara), nunca el nombre escrito con una fuente (Julio, 21/11). */}
        <Link to={rutaConta('inicio')} className="k-marca" aria-label={`${marca}: al inicio`} data-prueba="logo-barra"><LogoHorizontal alto={14} /></Link>
        <span className="k-sep" aria-hidden="true">·</span>
        <EmpresaYEjercicio ejercicios={ejercicios} ejercicio={ejercicio} elegirEjercicio={elegirEjercicio} />
        {despacho && (
          <>
            <span className="k-sep" aria-hidden="true">·</span>
            <span className="k-despacho" data-prueba="despacho" title={despacho}>{esDespacho ? 'Despacho' : 'Cuenta'}: {despacho}</span>
          </>
        )}
      </div>
      {centro}
      <div className="k-arriba-derecha">
        <button type="button" className="k-buscador" onClick={abrirBuscador} aria-keyshortcuts="Control+K">
          <span>Buscar un proveedor, un número de factura, un importe…</span>
        </button>
        <Persona nombre={nombre} prefs={prefs} cambiar={cambiar} solo={solo} ctx={ctx} abrirBuscador={abrirBuscador} />
      </div>
    </header>
  )
}
