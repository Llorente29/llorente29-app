// src/modules/conta/administracion/ConfiguracionDespacho.tsx
//
// Administración › Configuración: calco de «Configuración de la aplicación» de ERP10 (Julio, 06/12 08:49, sobre la
// ventanita de antes: «nada, que no se parece en nada»; norma del 06/12: ninguna pantalla se aparta de ERP10, solo el
// color). La misma ventana grande (1193 × 842, la de ERP10 a 1920), el disquete en su barra y los mismos recuadros en el
// mismo sitio y con las mismas medidas, sacadas de la captura de ERP10 de Julio:
//   · CONFIGURACIÓN DE LA INSTALACIÓN: Datos de la instalación · Empresa del despacho · Datos administrador ·
//     Parametrización de informes · Parametrización de enlaces entre módulos · Configuración de la agenda · Otras
//     configuraciones · Datos generales del presentante del depósito de cuentas · Presentación Internet · Persona de
//     contacto para modelos tributarios.
//   · CONFIGURACIÓN DEL PUESTO DE TRABAJO: Impresora · Escaner · Exportación de listados · Certificado digital.
//   · CONFIGURACIÓN DEL USUARIO <nombre>: Opciones de usuario · Comprobar notificaciones · Parámetros e-mail ·
//     Favoritos · Estilo aplicación · Zoom automático.
//
// Lleva lo que Sumied ya tiene: la dirección del despacho (lo único de Sumied que no está en ERP10, como un campo más de
// «Datos de la instalación»: «Dirección» + «.sumied.com»; la guarda el administrador, como antes), el nombre de la
// empresa del despacho, el administrador y los datos de la cuenta del despacho en el presentante. Lo demás, en su sitio,
// apagado al 38 % con el aviso «Aún no está en Sumied» (como la cinta, 19s). Solo se guarda la dirección.
//
// Las posiciones van en píxeles de la captura de ERP10 (la ventana recortada, con su barra de título): `en()` las pasa
// a la zona de la ventana. Si la zona es más pequeña (1366), la ventana no se estira: se desplaza por dentro.

import { Fragment, useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useActiveAccount } from '@/modules/multitenancy/hooks/useActiveAccount'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useVentanaDeTrabajo } from '@/modules/conta/nucleo/ventanas/contexto'
import { rpc } from '@/modules/conta/services/bd'
import { leerConfiguracion, type DatosConfiguracion } from './usuarios'
import { AUN_NO, Dibujo, type NombreDibujo } from './dibujos'
import { normalizarDireccion, porQueNoValeLaDireccion } from '../../../../supabase/functions/_shared/despacho.ts'
import './usuarios.css'
import './configuracion.css'

/** La ventana de ERP10 a 1920: fija; centrada en la zona de trabajo. */
const TAMANO_CONFIGURACION = { w: 1193, h: 842 } as const
/** Lo que mide por dentro (sin la barra de título): el lienzo donde va todo. */
const LIENZO = { w: 1191, h: 815 } as const
/** Desde dónde empieza la zona de la ventana en la captura de ERP10 (borde y barra de título). */
const OX = 2
const OY = 26

/** De la captura de ERP10 (x1, y1, x2, y2, bordes incluidos) a la zona de la ventana. */
function en(x1: number, y1: number, x2?: number, y2?: number): CSSProperties {
  const s: CSSProperties = { left: x1 - OX, top: y1 - OY }
  if (x2 !== undefined) s.width = x2 - x1 + 1
  if (y2 !== undefined) s.height = y2 - y1 + 1
  return s
}

const vacio: DatosConfiguracion = {
  empresaDespacho: null, administrador: null,
  presentante: { nif: null, nombre: null, domicilio: null, codigoPostal: null, poblacion: null, provincia: null, telefono: null, correo: null },
}

// ── Piezas, como las de ERP10 ───────────────────────────────────────────────────────────────────────────────────────

/** Un bloque grande (CONFIGURACIÓN DE …): marco y su cabecera clara de lado a lado. */
function Seccion({ y1, y2, titulo }: { y1: number; y2: number; titulo: string }) {
  return (
    <section className="acf-seccion" style={en(9, y1, 1186, y2)} aria-label={titulo}>
      <h3 className="acf-cabecera acf-cabecera-seccion">{titulo}</h3>
    </section>
  )
}

/** Un recuadro: bordes a los lados y abajo, y su nombre en la cabecera clara de arriba. */
function Caja({ x1, y1, x2, y2, titulo, apagada = false, dentro = false }: { x1: number; y1: number; x2: number; y2: number; titulo: string; apagada?: boolean; dentro?: boolean }) {
  return (
    <div className={dentro ? 'acf-caja acf-caja-dentro' : 'acf-caja'} style={en(x1, y1, x2, y2)} data-apagada={apagada ? 'si' : undefined}
      title={apagada ? AUN_NO : undefined} role="group" aria-label={titulo}>
      <span className="acf-cabecera">{titulo}</span>
    </div>
  )
}

/** Un rótulo; `y` es el centro de la línea de texto en la captura. */
function R({ x, y, children, apagado = false, ancho, centro = false, gris = false }: { x: number; y: number; children: ReactNode; apagado?: boolean; ancho?: number; centro?: boolean; gris?: boolean }) {
  const s = { ...en(x, y - 7), ...(ancho ? { width: ancho } : {}) }
  return <span className="acf-rotulo" style={s} data-apagado={apagado ? 'si' : undefined} data-centro={centro ? 'si' : undefined}
    data-dos={ancho && !centro ? 'si' : undefined} data-gris={gris ? 'si' : undefined} title={apagado ? AUN_NO : undefined}>{children}</span>
}

/** Un campo de 19 px; apagado, vacío y con el aviso. */
function C({ x1, x2, y, valor, nombre, apagado = false, gris = false }: { x1: number; x2: number; y: number; valor?: string | null; nombre: string; apagado?: boolean; gris?: boolean }) {
  return <input className="acf-campo" style={en(x1, y, x2, y + 18)} aria-label={nombre} value={apagado ? '' : (valor ?? '')} readOnly
    disabled={apagado} data-apagado={apagado ? 'si' : undefined} data-gris={gris ? 'si' : undefined} title={apagado ? AUN_NO : (valor ?? undefined)} />
}

/** El desplegable de ERP10 (caja y su flecha), apagado. */
function D({ x1, x2, y, nombre }: { x1: number; x2: number; y: number; nombre: string }) {
  return (
    <span className="acf-combo" style={en(x1, y, x2, y + 17)} data-apagado="si" title={AUN_NO} role="combobox" aria-label={nombre} aria-disabled="true" aria-expanded={false}>
      <span className="acf-combo-flecha" aria-hidden="true"><svg viewBox="0 0 8 5" width="7" height="5"><path d="M0 0h8L4 5z" fill="currentColor" /></svg></span>
    </span>
  )
}

/** La casilla cuadrada de ERP10 (12 px), apagada. */
function K({ x, y, nombre }: { x: number; y: number; nombre: string }) {
  return <input type="checkbox" className="acf-casilla" style={en(x, y - 6)} aria-label={nombre} disabled data-apagado="si" title={AUN_NO} />
}

/** El interruptor de ERP10 (redondeado, 24 × 12), apagado. */
function T({ x, y, nombre }: { x: number; y: number; nombre: string }) {
  return <span className="acf-interruptor" style={en(x - 12, y - 6)} role="switch" aria-checked={false} aria-disabled="true" aria-label={nombre} data-apagado="si" title={AUN_NO} />
}

/** Un icono de ERP10 en su sitio (x, y: el centro), apagado. */
function I({ x, y, d, tam = 18, nombre }: { x: number; y: number; d: NombreDibujo; tam?: number; nombre: string }) {
  return (
    <span className="acf-icono" style={{ ...en(x - tam / 2, y - tam / 2), width: tam, height: tam }} role="button" aria-label={nombre} aria-disabled="true" data-apagado="si" title={AUN_NO}>
      <Dibujo d={d} tam={tam} />
    </span>
  )
}

/** El botón redondo de radio de ERP10 (24 px), apagado. */
function O({ x, y, nombre }: { x: number; y: number; nombre: string }) {
  return <span className="acf-radio" style={en(x - 12, y - 12)} role="radio" aria-checked={false} aria-disabled="true" aria-label={nombre} data-apagado="si" title={AUN_NO} />
}

// ── La ventana ───────────────────────────────────────────────────────────────────────────────────────────────────────

export default function ConfiguracionDespacho() {
  const { activeAccountId } = useActiveAccount() as { activeAccountId: string | null }
  const { userName } = useCuentaConta()
  const ventana = useVentanaDeTrabajo()
  const tamano = ventana?.tamano
  useLayoutEffect(() => tamano?.(TAMANO_CONFIGURACION), [tamano])
  const [direccion, setDireccion] = useState('')
  const [guardada, setGuardada] = useState<string | null>(null)
  const [esAdmin, setEsAdmin] = useState(false)
  const [datos, setDatos] = useState<DatosConfiguracion>(vacio)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)

  useEffect(() => {
    let vivo = true
    if (activeAccountId) {
      leerConfiguracion(activeAccountId).then((r) => {
        if (!vivo) return
        setEsAdmin(r.esAdmin); setGuardada(r.direccion); setDireccion(r.direccion ?? ''); setDatos(r.datos)
      }).catch(() => { if (vivo) setAviso({ tono: 'mal', texto: 'No se ha podido leer la configuración.' }) })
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
  const p = datos.presentante
  const usuario = (userName ?? '').toUpperCase()

  const cuerpo = (
    <div className="acf" data-pantalla="configuracion">
      <div className="acf-lienzo" style={{ width: LIENZO.w, height: LIENZO.h }}>
        {/* La barra: el disquete de ERP10 y, a su derecha, lo que acaba de pasar. */}
        <div className="acf-barra" role="toolbar" aria-label="Configuración de la aplicación" style={en(2, 26, 1192, 64)}>
          <button type="button" className="adu-icono" title="Guardar" aria-label="Guardar" disabled={!esAdmin || sinCambios} onClick={() => { void guardar() }}><Dibujo d="guardar" tam={24} /></button>
          {aviso
            ? <span className={`adu-aviso adu-${aviso.tono}`} role={aviso.tono === 'mal' ? 'alert' : 'status'}>{aviso.texto}</span>
            : !esAdmin && <span className="adu-aviso">La dirección la cambia el administrador del despacho.</span>}
        </div>

        {/* ── CONFIGURACIÓN DE LA INSTALACIÓN ── */}
        <Seccion y1={72} y2={423} titulo="CONFIGURACIÓN DE LA INSTALACIÓN" />
        <Caja x1={17} y1={94} x2={400} y2={155} titulo="Datos de la instalación" />
        <R x={24} y={120} apagado>Tipo de instalación</R>
        <C x1={24} x2={175} y={127} nombre="Tipo de instalación" apagado />
        <R x={179} y={120} apagado>Usuario</R>
        <C x1={179} x2={238} y={127} nombre="Usuario de la instalación" apagado />
        <R x={242} y={120}>Dirección</R>
        <input className="acf-campo acf-dir" style={en(242, 127, 323, 145)} aria-label="Dirección del despacho" value={direccion} disabled={!esAdmin}
          placeholder="qbo" autoCapitalize="off" spellCheck={false} title="Sus usuarios entran en esa dirección con su código o su nombre y su clave."
          onChange={(e) => setDireccion(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void guardar() }} />
        <R x={326} y={136}>.sumied.com</R>

        <Caja x1={404} y1={94} x2={799} y2={155} titulo="Empresa del despacho" />
        <R x={412} y={120} apagado><u>Código</u></R>
        <C x1={412} x2={471} y={127} nombre="Código de la empresa del despacho" apagado />
        <I x={487} y={136} d="lupa" tam={16} nombre="Buscar la empresa del despacho" />
        <C x1={503} x2={793} y={127} nombre="Empresa del despacho" valor={datos.empresaDespacho} gris />

        <Caja x1={803} y1={94} x2={1180} y2={155} titulo="Datos administrador" />
        <R x={810} y={120}>Nombre</R>
        <C x1={810} x2={1008} y={127} nombre="Nombre del administrador" valor={datos.administrador} />
        <R x={1012} y={120} ancho={58} centro apagado>Clave</R>
        <C x1={1012} x2={1070} y={127} nombre="Clave del administrador" apagado />
        <R x={1075} y={120} apagado>Días cambio de clave</R>
        <C x1={1108} x2={1147} y={127} nombre="Días cambio de clave" apagado />

        <Caja x1={17} y1={163} x2={462} y2={250} titulo="Parametrización de informes" apagada />
        <R x={24} y={192} apagado>Visualizar fecha</R><K x={111} y={192} nombre="Visualizar fecha" />
        <R x={24} y={213} apagado>Visualizar hora</R><K x={111} y={213} nombre="Visualizar hora" />
        <R x={24} y={234} apagado>Visualizar usuario</R><K x={111} y={234} nombre="Visualizar usuario" />
        <R x={136} y={192} apagado>Efecto papel pijama</R><K x={239} y={192} nombre="Efecto papel pijama" />
        <R x={136} y={212} apagado>Visualizar logotipo</R><D x1={238} x2={351} y={203} nombre="Visualizar logotipo" />
        <R x={136} y={234} apagado>Texto pie listados</R><C x1={237} x2={452} y={224} nombre="Texto pie listados" apagado />

        <Caja x1={468} y1={163} x2={821} y2={250} titulo="Parametrización de enlaces entre módulos" apagada />
        <Caja x1={475} y1={184} x2={653} y2={244} titulo="Contabilización" apagada dentro />
        <R x={483} y={208} apagado>Facturas</R><R x={565} y={208} apagado>Cobros / pagos</R>
        <D x1={484} x2={561} y={216} nombre="Contabilización de facturas" /><D x1={566} x2={643} y={216} nombre="Contabilización de cobros y pagos" />
        <Caja x1={659} y1={184} x2={812} y2={244} titulo="Modelo 111 / 190" apagada dentro />
        <R x={669} y={208} apagado>Retención de profesionales</R>
        <D x1={670} x2={803} y={216} nombre="Retención de profesionales" />

        <Caja x1={826} y1={163} x2={1044} y2={250} titulo="Configuración de la agenda" apagada />
        <Caja x1={833} y1={184} x2={947} y2={240} titulo="Intervalo de horas" apagada dentro />
        <R x={853} y={208} apagado>Inicio</R><R x={906} y={208} apagado>Fin</R>
        <C x1={842} x2={888} y={216} nombre="Inicio de la agenda" apagado /><C x1={891} x2={935} y={216} nombre="Fin de la agenda" apagado />
        <R x={955} y={199} ancho={82} centro apagado>Ver por defecto sólo mis notas</R>
        <T x={997} y={225} nombre="Ver por defecto sólo mis notas" />

        <Caja x1={1052} y1={163} x2={1180} y2={250} titulo="Otras Configuraciones" apagada />
        <I x={1116} y={210} d="mas" tam={26} nombre="Otras configuraciones" />

        <Caja x1={17} y1={256} x2={1180} y2={351} titulo="Datos generales del presentante del depósito de cuentas" />
        <R x={53} y={281}>N.I.F.</R><R x={116} y={281}>Nombre</R><R x={503} y={281}>Domicilio</R><R x={806} y={281}>C.Postal</R><R x={857} y={281}>Población</R>
        <C x1={24} x2={113} y={288} nombre="N.I.F. del presentante" valor={p.nif} />
        <C x1={116} x2={500} y={288} nombre="Nombre del presentante" valor={p.nombre} />
        <C x1={503} x2={802} y={288} nombre="Domicilio del presentante" valor={p.domicilio} />
        <C x1={805} x2={854} y={288} nombre="Código postal del presentante" valor={p.codigoPostal} />
        <C x1={857} x2={1176} y={288} nombre="Población del presentante" valor={p.poblacion} />
        <R x={24} y={317}>Provincia</R><R x={326} y={317}>Teléfono</R><R x={618} y={317} apagado>Fax</R><R x={740} y={317}>Correo electrónico</R>
        <C x1={24} x2={323} y={324} nombre="Provincia del presentante" valor={p.provincia} />
        <C x1={326} x2={615} y={324} nombre="Teléfono del presentante" valor={p.telefono} />
        <C x1={618} x2={737} y={324} nombre="Fax del presentante" apagado />
        <C x1={740} x2={1142} y={324} nombre="Correo electrónico del presentante" valor={p.correo} />
        <I x={1159} y={334} d="sobre" tam={18} nombre="Escribir al presentante" />

        <Caja x1={17} y1={356} x2={409} y2={416} titulo="Presentación Internet" apagada />
        <R x={24} y={382} apagado>Ruta de grabación de ficheros AEAT</R>
        <C x1={24} x2={368} y={389} nombre="Ruta de grabación de ficheros AEAT" apagado />
        <I x={385} y={399} d="carpeta" tam={18} nombre="Elegir la carpeta de los ficheros AEAT" />

        <Caja x1={415} y1={356} x2={1180} y2={416} titulo="Persona de contacto para modelos tributarios" apagada />
        <R x={421} y={381} apagado>Nombre</R><R x={703} y={381} apagado>Teléfono</R><R x={813} y={381} apagado>Correo electrónico</R>
        <C x1={421} x2={700} y={389} nombre="Nombre de la persona de contacto" apagado />
        <C x1={703} x2={810} y={389} nombre="Teléfono de la persona de contacto" apagado />
        <C x1={813} x2={1043} y={389} nombre="Correo electrónico de la persona de contacto" apagado />
        <I x={1060} y={398} d="sobre" tam={18} nombre="Escribir a la persona de contacto" />
        <I x={1094} y={397} d="mas" tam={24} nombre="Datos presentador" />
        <R x={1111} y={387} ancho={64} apagado>Datos presentador</R>

        {/* ── CONFIGURACIÓN DEL PUESTO DE TRABAJO ── */}
        <Seccion y1={430} y2={602} titulo="CONFIGURACIÓN DEL PUESTO DE TRABAJO" />
        <Caja x1={17} y1={454} x2={415} y2={594} titulo="Impresora" apagada />
        <R x={24} y={483} apagado>Impresora gráfica (para formularios, certificados, etc.)</R>
        <I x={39} y={499} d="lupa" tam={15} nombre="Elegir la impresora gráfica" /><C x1={56} x2={405} y={490} nombre="Impresora gráfica" apagado />
        <R x={24} y={521} apagado>Impresora de listados (para informes de la aplicación)</R>
        <I x={39} y={537} d="lupa" tam={15} nombre="Elegir la impresora de listados" /><C x1={56} x2={305} y={528} nombre="Impresora de listados" apagado />
        <R x={311} y={530} ancho={80} apagado>Impresión en blanco y negro</R><K x={393} y={535} nombre="Impresión en blanco y negro" />
        <R x={24} y={559} apagado>Impresora matricial</R>
        <I x={39} y={575} d="lupa" tam={15} nombre="Elegir la impresora matricial" /><C x1={56} x2={405} y={566} nombre="Impresora matricial" apagado />

        <Caja x1={420} y1={456} x2={797} y2={523} titulo="Escaner" apagada />
        <I x={441} y={489} d="lupa" tam={15} nombre="Elegir el escáner" /><C x1={459} x2={788} y={480} nombre="Escáner" apagado />
        <R x={429} y={514} apagado>Visualizar ventana de configuración al realizar el escaneo</R><K x={731} y={514} nombre="Visualizar ventana de configuración al realizar el escaneo" />

        <Caja x1={803} y1={454} x2={1180} y2={523} titulo="Exportación de listados" apagada />
        <R x={810} y={483} apagado>Suite exportación</R><R x={903} y={483} apagado>Tipo funcionamiento</R><R x={1011} y={483} apagado gris>Ruta por defecto</R>
        <D x1={810} x2={898} y={491} nombre="Suite exportación" /><D x1={903} x2={1006} y={491} nombre="Tipo funcionamiento" />
        <C x1={1011} x2={1145} y={490} nombre="Ruta por defecto" apagado />
        <I x={1162} y={500} d="carpeta" tam={18} nombre="Elegir la ruta por defecto" />

        <Caja x1={420} y1={533} x2={1180} y2={594} titulo="Certificado digital" apagada />
        <R x={426} y={559} apagado>Nombre</R>
        <C x1={426} x2={1135} y={566} nombre="Certificado digital" apagado />
        <I x={1160} y={574} d="masCuadro" tam={18} nombre="Añadir certificado digital" />

        {/* ── CONFIGURACIÓN DEL USUARIO ── */}
        <Seccion y1={609} y2={832} titulo={`CONFIGURACIÓN DEL USUARIO${usuario ? ` ${usuario}` : ''}`} />
        <Caja x1={17} y1={628} x2={239} y2={761} titulo="Opciones de usuario" apagada />
        <R x={29} y={662} apagado>Abrir PDFs con lector externo</R><T x={203} y={662} nombre="Abrir PDFs con lector externo" />
        <R x={29} y={683} apagado>Visualizar menú clásico</R><T x={203} y={683} nombre="Visualizar menú clásico" />
        <R x={29} y={704} apagado>Fijar pestaña favoritos al inicio</R><T x={203} y={704} nombre="Fijar pestaña favoritos al inicio" />
        <R x={29} y={724} apagado>Mostrar agenda al inicio</R><D x1={153} x2={220} y={715} nombre="Mostrar agenda al inicio" />
        <R x={29} y={746} apagado>Mostrar agenda diaria al inicio</R><T x={203} y={746} nombre="Mostrar agenda diaria al inicio" />

        <Caja x1={244} y1={628} x2={455} y2={761} titulo="Comprobar notificaciones" apagada />
        {['Creación de trabajadores', 'Portal del empleado', 'Documentos DiezScan', 'Facturas en Gestupla', 'Gestión documental web', 'Certificados digitales'].map((n, i) => (
          <Fragment key={n}><R x={254} y={655 + i * 19} apagado>{n}</R><T x={418} y={655 + i * 19} nombre={n} /></Fragment>
        ))}

        <Caja x1={463} y1={628} x2={1178} y2={761} titulo="Parámetros e-mail" apagada />
        <R x={468} y={662} apagado>Servidor de correo</R><D x1={566} x2={685} y={653} nombre="Servidor de correo" />
        <I x={713} y={660} d="masCuadro" tam={18} nombre="Añadir servidor de correo" />
        <R x={566} y={683} apagado>Dirección de correo origen</R><C x1={566} x2={825} y={690} nombre="Dirección de correo origen" apagado />
        <R x={830} y={683} ancho={179} centro apagado>Contraseña</R><C x1={830} x2={1008} y={690} nombre="Contraseña del correo" apagado />
        <I x={1033} y={697} d="firma" tam={22} nombre="Firma" /><R x={1053} y={698} apagado>Firma</R>
        <I x={1110} y={697} d="sobre" tam={22} nombre="Prueba e-mail" /><R x={1132} y={692} ancho={42} apagado>Prueba e-mail</R>
        <R x={468} y={730} ancho={52} apagado>Correo con copia</R><K x={536} y={737} nombre="Correo con copia" />
        <R x={566} y={723} apagado>Dirección de correo de la copia</R><C x1={566} x2={825} y={730} nombre="Dirección de correo de la copia" apagado />
        <R x={829} y={723} apagado>Prefijo asunto copia</R><C x1={829} x2={1169} y={730} nombre="Prefijo asunto copia" apagado />

        <Caja x1={16} y1={767} x2={577} y2={825} titulo="Favoritos" apagada />
        {([['Laboral', 24, 79], ['Contabilidad', 120, 199], ['Estimaciones', 240, 321], ['Facturación', 362, 438]] as const).map(([n, x, b]) => (
          <Fragment key={n}><R x={x} y={804} apagado>{n}</R><I x={b} y={803} d="masLleno" tam={24} nombre={`Favoritos de ${n}`} /></Fragment>
        ))}

        <Caja x1={584} y1={767} x2={836} y2={825} titulo="Estilo aplicación" apagada />
        <R x={600} y={804} apagado>Tema oscuro</R><O x={680} y={803} nombre="Tema oscuro" />
        <R x={728} y={804} apagado>Tema claro</R><O x={800} y={803} nombre="Tema claro" />

        <Caja x1={844} y1={767} x2={1178} y2={825} titulo="Zoom automático" apagada />
        <I x={870} y={806} d="menos" tam={24} nombre="Menos zoom" />
        <span className="acf-regla" style={en(896, 792, 1130, 797)} data-apagado="si" title={AUN_NO} role="slider" aria-label="Zoom automático" aria-valuemin={100} aria-valuemax={150} aria-valuenow={100} aria-disabled="true">
          {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className="acf-marca" style={{ left: 2 + i * 45.2 }} />)}
          <span className="acf-tirador" />
        </span>
        {[100, 110, 120, 130, 140, 150].map((n, i) => <R key={n} x={890 + i * 45.4} y={811} ancho={18} centro apagado>{n}</R>)}
        <I x={1153} y={806} d="mas" tam={24} nombre="Más zoom" />
      </div>
    </div>
  )
  if (ventana) return cuerpo
  return (
    <div className="adu-fondo">
      <div className="adu-ventana" role="dialog" aria-label="Configuración de la aplicación" style={{ width: TAMANO_CONFIGURACION.w, height: TAMANO_CONFIGURACION.h }}>
        <div className="adu-titulo"><span className="adu-logo">S</span>Configuración de la aplicación</div>
        {cuerpo}
      </div>
    </div>
  )
}
