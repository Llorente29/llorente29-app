// src/modules/conta/administracion/ConfiguracionDespacho.tsx
//
// Administración › Configuración, con el menú a la izquierda (maqueta E6, estado 1, aprobada por Julio el 07/12 a las
// 23:50; propuesta claude/propuesta_configuracion_y_analitica_07-12.md). Sustituye a la ventana larga calcada de ERP10:
// los tres bloques de ERP10 pasan a ser apartados de un menú —Despacho (lo que en ERP10 es «Instalación»), Mi usuario y
// la Puesta en marcha que añade Sumied— y lo que aquella ventana ya hacía sigue haciéndose, cada cosa en su sitio:
//   · la dirección del despacho (<dirección>.sumied.com) y la empresa del despacho → Despacho › Datos e imagen;
//   · los datos del presentador del depósito de cuentas → Despacho › Modelos y depósito.
// Primera parte: funcionan «Datos e imagen» y «Modelos y depósito» (lo de antes); los demás apartados se ven en el menú
// y están apagados con «Aún no está en Sumied», como el resto de la aplicación.
//
// Lo que no es pantalla (el menú, leer y guardar, el logotipo y sus colores) está en ./despacho.ts.

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ImageUp, Save, Search, Undo2, X } from 'lucide-react'
import { useActiveAccount } from '@/modules/multitenancy/hooks/useActiveAccount'
import { BarraHerramientas, BarraTeclas, BotonBarra, Campo, Casilla, SeparadorBarra } from '@/modules/conta/piel/piezas'
import { urlDelLogo } from '@/modules/conta/services/esqueletoService'
import { normalizarDireccion, porQueNoValeLaDireccion } from '../../../../supabase/functions/_shared/despacho.ts'
import { AUN_NO } from './dibujos'
import ConexionIa from './ConexionIa'
import { AutomatizacionDespacho } from '@/modules/conta/automatizacion/AutomatizacionDespacho'
import FestivosDelDespacho from './FestivosDelDespacho'
import {
  COLOR_ACENTO, COLOR_PRINCIPAL, MENU, apartadoQueSeAbre, coloresDeLaImagen, datosDeLaFila, guardarConfiguracion, hayCambios,
  leerConfiguracion, lineaDelListado, motivoLogoNoValido, pixelesDeLaImagen, porQueNoSeGuarda, presentadorDeLaFila,
  quitarLogoDespacho, subirLogoDespacho, type Configuracion, type DatosDespacho, type EmpresaDeLaCuenta, type IdApartado,
} from './despacho'
import '@/modules/conta/piel/piel.css'
import './configuracion.css'

type Aviso = { tono: 'bien' | 'mal'; texto: string } | null

const PROPUESTO = 'Propuesto: el de cobro de la cuenta. Al guardar queda como el de contacto del despacho; el de cobro no cambia.'
const NOTA_BARRA = 'Lo del despacho es para todo el despacho; lo de cada empresa va en su ficha.'

export default function ConfiguracionDespacho() {
  const { activeAccountId } = useActiveAccount() as { activeAccountId: string | null }
  const [conf, setConf] = useState<Configuracion | null>(null)
  const [datos, setDatos] = useState<DatosDespacho>(() => datosDeLaFila(null))
  const [apartado, setApartado] = useState<IdApartado>(() => {
    // AUT1 · ?apartado=automatico abre «Automatización»; y ahí se vuelve de Google al conectar Drive (?drive=…).
    const q = new URLSearchParams(window.location.search)
    return apartadoQueSeAbre(q.get('apartado') ?? (q.has('drive') ? 'automatico' : null))
  })
  const [aviso, setAviso] = useState<Aviso>(null)
  const [ocupado, setOcupado] = useState(false)

  const leer = useCallback(async (cuenta: string) => {
    const c = await leerConfiguracion(cuenta)
    setConf(c); setDatos(c.inicial)
    return c
  }, [])

  useEffect(() => {
    let vivo = true
    if (activeAccountId) {
      leerConfiguracion(activeAccountId).then((c) => { if (vivo) { setConf(c); setDatos(c.inicial) } })
        .catch(() => { if (vivo) setAviso({ tono: 'mal', texto: 'No se ha podido leer la configuración.' }) })
    }
    return () => { vivo = false }
  }, [activeAccountId])


  const esAdmin = conf?.esAdmin === true
  const cambiado = !!conf && hayCambios(datos, conf.datos)

  async function guardar() {
    if (!activeAccountId || !conf || !esAdmin || !cambiado || ocupado) return
    const d: DatosDespacho = { ...datos, direccion: normalizarDireccion(datos.direccion) }
    const porque = porQueNoSeGuarda(d) ?? (d.direccion ? porQueNoValeLaDireccion(d.direccion) : null)
    if (porque) { setAviso({ tono: 'mal', texto: porque }); return }
    setOcupado(true)
    try {
      const texto = await guardarConfiguracion(activeAccountId, d, conf.datos.direccion)
      await leer(activeAccountId)
      setAviso({ tono: 'bien', texto })
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message.replace(/^[a-z_]+: /, '') : 'No se ha podido guardar.' })
    } finally { setOcupado(false) }
  }

  function deshacer() {
    if (!conf) return
    setDatos(conf.inicial); setAviso(null)
  }

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'F2') { e.preventDefault(); void guardar() }
    else if (e.key === 'Escape' && conf && hayCambios(datos, conf.inicial) && !e.defaultPrevented) { e.preventDefault(); deshacer() }
  }

  const grupo = MENU.find((g) => g.apartados.some((a) => a.id === apartado))?.nombre ?? 'Despacho'

  return (
    <div className="acg" data-pantalla="configuracion" onKeyDown={teclas}>
      <BarraHerramientas etiqueta="Configuración">
        <BotonBarra icono={<Save aria-hidden="true" />} etiqueta="Guardar" tecla="F2" destacado disabled={!esAdmin || !cambiado || ocupado} onClick={() => { void guardar() }} />
        <BotonBarra icono={<Undo2 aria-hidden="true" />} etiqueta="Deshacer los cambios" tecla="Esc" destacado disabled={!conf || !hayCambios(datos, conf.inicial) || ocupado} onClick={deshacer} />
        <SeparadorBarra />
        {aviso
          ? <span className={`acg-nota acg-${aviso.tono}`} role={aviso.tono === 'mal' ? 'alert' : 'status'}>{aviso.texto}</span>
          : <span className="acg-nota">{conf && !esAdmin ? 'Los datos del despacho los cambia su administrador.' : NOTA_BARRA}</span>}
      </BarraHerramientas>

      <div className="acg-cuerpo">
        <nav className="acg-menu" aria-label="Apartados de la configuración">
          {MENU.map((g) => (
            <div key={g.nombre} role="group" aria-label={g.nombre}>
              <h4>{g.nombre}</h4>
              {g.apartados.map((a) => (
                <button key={a.id} type="button" className="acg-apartado" aria-current={a.id === apartado ? 'page' : undefined}
                  disabled={!a.listo} data-apagado={a.listo ? undefined : 'si'} title={a.listo ? undefined : AUN_NO}
                  onClick={() => setApartado(a.id)}>
                  {a.nombre}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="acg-contenido">
          {apartado === 'modelos'
            ? <ModelosYDeposito conf={conf} />
            : apartado === 'ia' && activeAccountId
            ? <ConexionIa key={activeAccountId} cuenta={activeAccountId} />
            : apartado === 'automatico' && activeAccountId
            ? <AutomatizacionDespacho key={activeAccountId} cuenta={activeAccountId} />
            : <DatosEImagen cuenta={activeAccountId} conf={conf} datos={datos} setDatos={setDatos} esAdmin={esAdmin}
                alAviso={setAviso} alCambiarLogo={async () => { if (activeAccountId) await leer(activeAccountId) }} />}
        </div>
      </div>

      <BarraTeclas teclas={[['F2', 'guarda'], ['Esc', 'deshace']]} derecha={`Administración › Configuración · ${grupo}`} />
    </div>
  )
}

// ── Despacho › Datos e imagen ───────────────────────────────────────────────────────────────────────────────────────

function Tarjeta({ titulo, nota, children, apagada = false, className }: { titulo: string; nota?: string; children: ReactNode; apagada?: boolean; className?: string }) {
  return (
    <section className={`acg-tarjeta${className ? ` ${className}` : ''}`} aria-label={titulo} data-apagado={apagada ? 'si' : undefined} title={apagada ? AUN_NO : undefined}>
      <h3>{titulo}{nota && <small>{nota}</small>}</h3>
      <div className="acg-dentro">{children}</div>
    </section>
  )
}

function DatosEImagen({ cuenta, conf, datos, setDatos, esAdmin, alAviso, alCambiarLogo }: {
  cuenta: string | null; conf: Configuracion | null; datos: DatosDespacho; setDatos: (f: (d: DatosDespacho) => DatosDespacho) => void
  esAdmin: boolean; alAviso: (a: Aviso) => void; alCambiarLogo: () => Promise<void>
}) {
  const poner = <K extends keyof DatosDespacho>(k: K, v: DatosDespacho[K]) => setDatos((d) => ({ ...d, [k]: v }))
  const solo = !esAdmin
  // El correo y el teléfono de cobro, propuestos mientras sigan como se propusieron (al guardar van a los de contacto).
  const propuesto = (k: 'correo' | 'telefono') => !!conf?.propuestos[k] && datos[k] === conf.inicial[k]
  const empresas = conf?.empresas ?? []
  const empresa = empresas.find((e) => e.id === datos.empresaId) ?? null
  const principal = datos.colorPrincipal || COLOR_PRINCIPAL
  const acento = datos.colorAcento || COLOR_ACENTO

  // El logotipo que se ve: el del despacho; si no tiene, el de la empresa elegida (firmado, es de un bucket privado).
  const [firmado, setFirmado] = useState<{ ruta: string; url: string | null } | null>(null)
  const rutaEmpresa = conf?.logoDespacho ? null : empresa?.logoPath ?? null
  useEffect(() => {
    let vivo = true
    if (rutaEmpresa) urlDelLogo(rutaEmpresa).then((url) => { if (vivo) setFirmado({ ruta: rutaEmpresa, url }) }).catch(() => undefined)
    return () => { vivo = false }
  }, [rutaEmpresa])
  const logoEmpresa = rutaEmpresa && firmado?.ruta === rutaEmpresa ? firmado.url : null
  const logo = conf?.logoDespacho ?? logoEmpresa
  const origen = conf?.logoDespacho ? 'despacho' : logoEmpresa ? 'empresa' : null

  const fichero = useRef<HTMLInputElement | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  async function alElegirFichero(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f || !cuenta || !conf) return
    const motivo = motivoLogoNoValido(f)
    if (motivo) { alAviso({ tono: 'mal', texto: motivo }); return }
    setSubiendo(true)
    try {
      await subirLogoDespacho(cuenta, f, conf.logoDespacho)
      await alCambiarLogo()
      alAviso({ tono: 'bien', texto: 'Puesto el logotipo del despacho.' })
    } catch (x) { alAviso({ tono: 'mal', texto: x instanceof Error ? x.message.replace(/^[a-z_]+: /, '') : 'No se ha podido subir el logotipo.' }) }
    finally { setSubiendo(false) }
  }
  async function quitar() {
    if (!cuenta || !conf?.logoDespacho) return
    setSubiendo(true)
    try { await quitarLogoDespacho(cuenta, conf.logoDespacho); await alCambiarLogo(); alAviso({ tono: 'bien', texto: 'Quitado el logotipo del despacho.' }) }
    catch (x) { alAviso({ tono: 'mal', texto: x instanceof Error ? x.message.replace(/^[a-z_]+: /, '') : 'No se ha podido quitar el logotipo.' }) }
    finally { setSubiendo(false) }
  }

  async function sacarColores() {
    if (!logo) return
    try {
      const c = coloresDeLaImagen(await pixelesDeLaImagen(logo))
      if (!c) { alAviso({ tono: 'mal', texto: 'El logotipo no tiene colores que sacar (es blanco o transparente).' }); return }
      setDatos((d) => ({ ...d, colorPrincipal: c.principal, colorAcento: c.acento ?? d.colorAcento }))
      alAviso({ tono: 'bien', texto: c.acento ? 'Sacados los dos colores del logotipo. Guarda con F2.' : 'El logotipo tiene un solo color: es el principal. Guarda con F2.' })
    } catch (x) { alAviso({ tono: 'mal', texto: x instanceof Error ? x.message : 'No se ha podido leer el logotipo.' }) }
  }

  const nombreCab = datos.nombre.trim() || 'Tu despacho'
  const pieCorto = datos.pie.trim() || nombreCab

  return (
    <>
      <h2 className="acg-titulo">Datos e imagen del despacho<small>Así saldrá el despacho en listados, facturas, correos y en lo que ve el cliente.</small></h2>
      <div className="acg-fila2">
        <Tarjeta titulo="El despacho">
          <div className="acg-dos">
            <Campo rotulo="Nombre comercial"><Casilla value={datos.nombre} readOnly={solo} onChange={(e) => poner('nombre', e.target.value)} /></Campo>
            <Campo rotulo="Razón social"><Casilla value={datos.razonSocial} readOnly={solo} onChange={(e) => poner('razonSocial', e.target.value)} /></Campo>
          </div>
          <div className="acg-dos">
            <Campo rotulo="NIF"><Casilla codigo value={datos.nif} readOnly={solo} spellCheck={false} onChange={(e) => poner('nif', e.target.value.toUpperCase())} /></Campo>
            <Campo rotulo="Dirección de Sumied">
              <Casilla value={datos.direccion} readOnly={solo} unidad=".sumied.com" placeholder="qbo" autoCapitalize="off" spellCheck={false}
                title="Sus usuarios entran en esa dirección con su código o su nombre y su clave." onChange={(e) => poner('direccion', e.target.value)} />
            </Campo>
          </div>
          <div className="acg-dos">
            <Campo rotulo="Correo de contacto">
              <Casilla type="email" value={datos.correo} readOnly={solo} viene={propuesto('correo') ? 'propuesto' : undefined}
                title={propuesto('correo') ? PROPUESTO : undefined} onChange={(e) => poner('correo', e.target.value)} />
            </Campo>
            <Campo rotulo="Teléfono">
              <Casilla codigo type="tel" value={datos.telefono} readOnly={solo} viene={propuesto('telefono') ? 'propuesto' : undefined}
                title={propuesto('telefono') ? PROPUESTO : undefined} onChange={(e) => poner('telefono', e.target.value)} />
            </Campo>
          </div>
          <EmpresaDelDespacho empresas={empresas} empresa={empresa} solo={solo} elegir={(id) => poner('empresaId', id)} alAviso={alAviso} />
        </Tarjeta>

        <Tarjeta titulo="La imagen" nota="logotipo, colores y pie">
          <div className="acg-marca">
            <div className="acg-logo-caja">
              <button type="button" className="acg-logo" disabled={solo || subiendo} onClick={() => fichero.current?.click()}
                aria-label={logo ? 'Cambiar el logotipo del despacho' : 'Subir el logotipo del despacho'}>
                {logo
                  ? <img src={logo} alt={`Logotipo de ${nombreCab}`} />
                  : <ImageUp aria-hidden="true" />}
                <small>{subiendo ? 'Subiendo…' : origen === 'empresa' && empresa ? `El de ${empresa.nombre}` : logo ? 'Cambiar logotipo' : 'Subir logotipo'}</small>
              </button>
              <input ref={fichero} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void alElegirFichero(e) }} aria-label="Fichero del logotipo" />
              {origen === 'despacho' && !solo && (
                <button type="button" className="acg-logo-quitar" onClick={() => { void quitar() }} disabled={subiendo}
                  aria-label="Quitar el logotipo del despacho" title="Quitar el logotipo del despacho"><X size={12} aria-hidden="true" /></button>
              )}
            </div>
            <div className="acg-marca-der">
              <div className="acg-colores">
                <span className="acg-rotulo-colores">Colores</span>
                <ColorDelDespacho nombre="Color principal" valor={principal} solo={solo} alCambiar={(c) => poner('colorPrincipal', c)} />
                <ColorDelDespacho nombre="Segundo color" valor={acento} solo={solo} alCambiar={(c) => poner('colorAcento', c)} />
                <button type="button" className="pl-boton acg-sacar" data-tipo="secundario" disabled={solo || !logo} onClick={() => { void sacarColores() }}
                  title={logo ? 'Sacar los dos colores del logotipo' : 'Primero, el logotipo'}>Sacar del logotipo</button>
              </div>
              <Campo rotulo="Texto al pie"><Casilla value={datos.pie} readOnly={solo} maxLength={200} onChange={(e) => poner('pie', e.target.value)} /></Campo>
            </div>
          </div>

          <div className="acg-previa" aria-label="Cómo sale un listado" role="img" style={{ ['--acg-c1' as string]: principal }}>
            <div className="acg-previa-cab">
              <b>{logo ? <img src={logo} alt="" /> : null}{nombreCab}</b>
              <span>Balance de sumas y saldos · EMPRESA DE EJEMPLO S.L.</span>
            </div>
            <div className="acg-previa-pie"><span>{lineaDelListado(datos)}</span><span>Pie: {pieCorto}</span></div>
          </div>

          <div className="acg-casillas">
            <Marca rotulo="Fecha en los listados" valor={datos.listadoFecha} solo={solo} alCambiar={(v) => poner('listadoFecha', v)} />
            <Marca rotulo="Hora" valor={datos.listadoHora} solo={solo} alCambiar={(v) => poner('listadoHora', v)} />
            <Marca rotulo="Usuario" valor={datos.listadoUsuario} solo={solo} alCambiar={(v) => poner('listadoUsuario', v)} />
            <Marca rotulo="Filas alternas («papel pijama»)" valor={datos.listadoFilasAlternas} solo={solo} alCambiar={(v) => poner('listadoFilasAlternas', v)} />
          </div>
        </Tarjeta>
      </div>

      {cuenta && <FestivosDelDespacho cuenta={cuenta} esAdmin={esAdmin} />}

      <Tarjeta titulo="Puesta en marcha" nota="lo que falta para que el despacho trabaje sin tocar nada más" apagada className="acg-puesta">
        <div className="acg-pasos">
          {['Datos del despacho', 'Logotipo y colores', 'Certificado digital', 'Valores para las empresas', 'Empresas traídas de ERP10', 'Usuarios y permisos'].map((p, i) => (
            <span key={p} className="acg-paso"><b>{i + 1}</b>{p}</span>
          ))}
        </div>
      </Tarjeta>
    </>
  )
}

function Marca({ rotulo, valor, solo, alCambiar }: { rotulo: string; valor: boolean; solo: boolean; alCambiar: (v: boolean) => void }) {
  return (
    <label className="acg-marca-casilla">
      <span>{rotulo}</span>
      <input type="checkbox" checked={valor} disabled={solo} onChange={(e) => alCambiar(e.target.checked)} />
    </label>
  )
}

function ColorDelDespacho({ nombre, valor, solo, alCambiar }: { nombre: string; valor: string; solo: boolean; alCambiar: (c: string) => void }) {
  return (
    <label className="acg-color" title={`${nombre}: ${valor}`} style={{ background: valor }}>
      <input type="color" value={valor} disabled={solo} aria-label={nombre} onChange={(e) => alCambiar(e.target.value.toLowerCase())} />
    </label>
  )
}

/** «Empresa del despacho en Sumied»: su código de ERP10, la lupa con las empresas de la cuenta y el nombre. */
function EmpresaDelDespacho({ empresas, empresa, solo, elegir, alAviso }: {
  empresas: EmpresaDeLaCuenta[]; empresa: EmpresaDeLaCuenta | null; solo: boolean; elegir: (id: string | null) => void; alAviso: (a: Aviso) => void
}) {
  // Lo que se está tecleando en el código; null: el de la empresa elegida.
  const [tecleado, setTecleado] = useState<string | null>(null)
  const [abierta, setAbierta] = useState(false)
  const codigo = tecleado ?? empresa?.codigo ?? ''

  function porCodigo() {
    const c = codigo.trim()
    setTecleado(null)
    if (c === (empresa?.codigo ?? '')) return
    if (!c) { elegir(null); return }
    const e = empresas.find((x) => x.codigo === c)
    if (e) elegir(e.id)
    else alAviso({ tono: 'mal', texto: `Ninguna empresa del despacho tiene el código ${c}. Búscala con la lupa (F4).` })
  }

  const lista = useMemo(() => [...empresas].sort((a, z) => (a.codigo ?? '~').localeCompare(z.codigo ?? '~', 'es', { numeric: true }) || a.nombre.localeCompare(z.nombre, 'es')), [empresas])

  return (
    <div className="acg-empresa">
      <span className="pl-rotulo">Empresa del despacho en Sumied <span className="acg-pista">(la contabilidad del propio despacho)</span></span>
      <span className="pl-caja acg-empresa-caja" data-solo-lectura={solo ? 'si' : undefined}>
        <input className="pl-codigo acg-empresa-codigo" aria-label="Código de la empresa del despacho" value={codigo} readOnly={solo} placeholder="—"
          onChange={(e) => setTecleado(e.target.value)} onBlur={porCodigo}
          onKeyDown={(e) => { if (e.key === 'Enter') porCodigo(); if (e.key === 'F4' && !solo) { e.preventDefault(); setAbierta(true) } }} />
        <button type="button" className="pl-lupa acg-empresa-lupa" aria-label="Buscar la empresa del despacho (F4)" title="Buscar (F4)" disabled={solo}
          aria-expanded={abierta} onClick={() => setAbierta((x) => !x)}><Search size={13} aria-hidden="true" /></button>
        <input className="acg-empresa-nombre" aria-label="Empresa del despacho" value={empresa?.nombre ?? ''} placeholder={solo ? '' : 'Elige con la lupa la empresa del propio despacho'} readOnly tabIndex={-1} />
      </span>
      {abierta && (
        <ul className="acg-empresa-lista" role="listbox" aria-label="Empresas del despacho" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setAbierta(false) } }}>
          {lista.length === 0 && <li className="acg-empresa-vacia">El despacho aún no tiene empresas en Sumied.</li>}
          {lista.map((e) => (
            <li key={e.id} role="option" aria-selected={e.id === empresa?.id}>
              <button type="button" onClick={() => { elegir(e.id); setAbierta(false) }} autoFocus={e.id === empresa?.id}>
                <span className="acg-empresa-cod">{e.codigo ?? ''}</span><span>{e.nombre}</span>{e.id === empresa?.id && <Check size={13} aria-hidden="true" />}
              </button>
            </li>
          ))}
          {empresa && <li><button type="button" className="acg-empresa-ninguna" onClick={() => { elegir(null); setAbierta(false) }}>Ninguna</button></li>}
        </ul>
      )}
    </div>
  )
}

// ── Despacho › Modelos y depósito ───────────────────────────────────────────────────────────────────────────────────

/** Lo de la ventana de antes: los datos del presentador del depósito (los de la cuenta del despacho), solo para ver. */
function ModelosYDeposito({ conf }: { conf: Configuracion | null }) {
  const p = conf?.presentador ?? presentadorDeLaFila(null)
  const ver = (rotulo: string, valor: string | null, codigo = false) => (
    <Campo rotulo={rotulo}><Casilla value={valor ?? ''} readOnly codigo={codigo} aria-label={`${rotulo} del presentador`} /></Campo>
  )
  return (
    <>
      <h2 className="acg-titulo">Modelos y depósito de cuentas<small>Quién presenta los modelos y el depósito de cuentas en nombre del despacho.</small></h2>
      <Tarjeta titulo="Presentador del depósito de cuentas" nota="los datos del despacho; se cambian en Datos e imagen">
        <div className="acg-rejilla" style={{ gridTemplateColumns: '130px minmax(0,2fr) minmax(0,2fr)' }}>
          {ver('NIF', p.nif, true)}{ver('Nombre', p.nombre)}{ver('Domicilio', p.domicilio)}
        </div>
        <div className="acg-rejilla" style={{ gridTemplateColumns: '90px minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1.4fr)' }}>
          {ver('Código postal', p.codigoPostal, true)}{ver('Población', p.poblacion)}{ver('Provincia', p.provincia)}{ver('Teléfono', p.telefono, true)}{ver('Correo electrónico', p.correo)}
        </div>
        {conf?.administrador && <p className="acg-nota-dentro">Administrador del despacho: <b>{conf.administrador}</b> (se cambia en Administración › Usuarios).</p>}
      </Tarjeta>
      <Tarjeta titulo="Persona de contacto para los modelos" apagada>
        <div className="acg-rejilla" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr) minmax(0,2fr)' }}>
          <Campo rotulo="Nombre"><Casilla disabled aria-label="Nombre de la persona de contacto" /></Campo>
          <Campo rotulo="Teléfono"><Casilla disabled aria-label="Teléfono de la persona de contacto" /></Campo>
          <Campo rotulo="Correo electrónico"><Casilla disabled aria-label="Correo de la persona de contacto" /></Campo>
        </div>
      </Tarjeta>
    </>
  )
}
