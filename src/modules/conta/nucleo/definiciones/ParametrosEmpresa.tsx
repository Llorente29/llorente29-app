// src/modules/conta/nucleo/definiciones/ParametrosEmpresa.tsx
//
// E5b · Definiciones › Parámetros: la ventana «Parámetros de empresa» de ERP10 (capturas de Julio del 07/12) en la piel de
// Sumied (maqueta E5, estados 1 a 3), con sus tres pestañas abajo, como ERP10: Facturas predefinidas, Asignación de
// cuentas y Parametrización. Las reglas que aprobó Julio el 07/12 están en lib/parametrosEmpresa.ts.
//
//   · Parametrización: lee y guarda lo que ya existe. El criterio de caja, el SII y la prorrata (company_tax_profile; la
//     prorrata, E5c: la casilla de ERP10 y, marcada, su %) y los niveles de la analítica (conta_eje_analitico: nombre,
//     nombre en el menú y encendido) se cambian aquí; el plan se enseña con de dónde sale; lo que Sumied hace siempre igual, en la franja «Siempre así en Sumied»; lo que ERP10
//     tiene y Sumied no, en su sitio y apagado.
//   · Facturas predefinidas (E5d): la lista de la empresa con nueva y borrar, su ficha y «Así queda el asiento»
//     (PredefinidasEmpresa.tsx, usePredefinidas.ts). Un solo F2 guarda lo de las dos pestañas.
//   · Asignación de cuentas (E5e2): el calco de ERP10 con lo que Sumied usa encendido y cada cosa guardada en su sitio
//     de siempre (AsignacionCuentas.tsx, useAsignacion.ts); lo que aún no usa, en su sitio y apagado. El mismo F2.
//
// La barra: guardar (F2) y deshacer (Esc). «Revisar» y «Cambios» (de la maqueta) salen apagados: aún no están. Guardar
// dice lo que ha pasado (regla 8); salir con cambios pregunta (avisoSalir).
//
// E5b2 · Valores del despacho (regla 3 de Julio): si la cuenta es un despacho, arriba «Esta empresa | Valores del
// despacho». En «Esta empresa», cada heredable (criterio de caja, prorrata, SII) lleva la etiqueta gris «despacho» si lo
// hereda o la marca turquesa «esta empresa ↺» si es suyo (↺ vuelve al del despacho), y la barra dice «N distintos del
// despacho» con «ver solo esos». En «Valores del despacho», la misma ventana con los valores comunes, sin marcas. Sin
// despacho, nada de esto sale.

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, History, Save, Undo2 } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useAvisoSalir } from '@/modules/conta/diseno/plantillas/avisoSalir'
import { useConPropias } from '@/modules/conta/marco/nuevo/contexto'
import { refrescarContextoEsqueleto } from '@/modules/conta/esqueleto/useEsqueleto'
import { BarraHerramientas, BarraTeclas, BotonBarra, SeparadorBarra } from '@/modules/conta/piel/piezas'
import {
  ANALITICA_FIJA, AUN_NO, NIVELES, OPCIONES_ACTIVAS, OPCIONES_FUNCIONAMIENTO, borradorDe, borradorDespachoDe, cuantosCambios,
  distintosDelDespacho, hayCambios, hayCambiosDespacho, leerPctProrrata, PESTANAS_PARAMETROS, ponerPropio, porQueNoSeGuarda,
  porQueNoSeGuardaDespacho, siempreAsi, textoGuardado, volverAlDespacho, type Borrador, type BorradorDespacho, type DatosParametros,
  type Heredable, type NivelBorrador, type PestanaParametros, type ValoresDespacho,
} from '@/modules/conta/lib/parametrosEmpresa'
import { guardarDespacho, guardarParametros, leerParametros } from '@/modules/conta/services/parametrosEmpresaService'
import { usePredefinidas, type EstadoPredefinidas } from './usePredefinidas'
import { VistaPredefinidas } from './PredefinidasEmpresa'
import { useAsignacion, type EstadoAsignacion } from './useAsignacion'
import { VistaAsignacion } from './AsignacionCuentas'
import './parametrosEmpresa.css'

const DE_LA_DIRECCION: Record<string, PestanaParametros> = { predefinidas: 'Facturas predefinidas', asignacion: 'Asignación de cuentas', parametrizacion: 'Parametrización' }

type Aviso = { tono: 'bien' | 'mal'; texto: string }
type Modo = 'empresa' | 'despacho'

export default function ParametrosEmpresa() {
  const { accountId, userId, userName: quienSoy } = useCuentaConta()
  const { activa } = useEmpresas()
  // Pinta su propia barra: el marco no pone encima el «Ver» de Definiciones.
  useConPropias()
  const [params] = useSearchParams()
  // Abre en Parametrización, la única que ya hace algo (?pestana=predefinidas|asignacion abre las otras).
  const [pestana, setPestana] = useState<PestanaParametros>(DE_LA_DIRECCION[params.get('pestana') ?? ''] ?? 'Parametrización')
  const [datos, setDatos] = useState<{ clave: string; d: DatosParametros } | null>(null)
  const [borrador, setBorrador] = useState<{ clave: string; b: Borrador } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [vuelta, setVuelta] = useState(0)
  // E5b2: qué valores se miran (los de esta empresa o los comunes del despacho) y «ver solo esos».
  const [modo, setModo] = useState<Modo>('empresa')
  const [soloDistintos, setSoloDistintos] = useState(false)
  const [borradorDesp, setBorradorDesp] = useState<{ clave: string; b: BorradorDespacho } | null>(null)

  const clave = `${accountId ?? ''}:${activa?.id ?? ''}`
  useEffect(() => {
    if (!accountId || !activa) return
    let vivo = true
    leerParametros(accountId, activa.id)
      // Después de guardar, la ventana sigue «guardando» (todo quieto) hasta tener lo que hay en la base: así lo que se
      // escribe mientras tanto no lo borra la lectura que llega detrás.
      .then((d) => {
        if (!vivo) return
        setDatos({ clave, d }); setBorrador({ clave, b: borradorDe(d) })
        setBorradorDesp(d.despacho ? { clave, b: borradorDespachoDe(d.despacho) } : null)
        if (!d.despacho) setModo('empresa')
        setError(null); setGuardando(false)
      })
      .catch((e: unknown) => { if (vivo) { setError(e instanceof Error ? e.message : String(e)); setGuardando(false) } })
    return () => { vivo = false }
  }, [accountId, activa, clave, vuelta])

  const d = datos?.clave === clave ? datos.d : null
  const b = borrador?.clave === clave ? borrador.b : null
  const cambia = useCallback((f: (x: Borrador) => Borrador) => { setBorrador((x) => (x ? { ...x, b: f(x.b) } : x)); setAviso(null) }, [])
  const cambiaDesp = useCallback((f: (x: BorradorDespacho) => BorradorDespacho) => { setBorradorDesp((x) => (x ? { ...x, b: f(x.b) } : x)); setAviso(null) }, [])
  const bd = borradorDesp?.clave === clave ? borradorDesp.b : null
  const hayEmpresa = !!d && !!b && hayCambios(d, b)
  const hayDesp = !!d?.despacho && !!bd && hayCambiosDespacho(d.despacho, bd)
  const hayParam = hayEmpresa || hayDesp
  // E5d · Las predefinidas: su lista, la elegida y lo escrito en su ficha. Un solo F2 guarda lo de las dos pestañas.
  const pred = usePredefinidas(accountId ?? null, activa?.id ?? null, quienSoy ?? null)
  // E5e2 · La asignación de cuentas: lo mismo, con el mismo F2.
  const asig = useAsignacion(accountId ?? null, activa?.id ?? null, quienSoy ?? null)
  const hay = hayParam || pred.hay || asig.hay
  const noSeParam = modo === 'despacho' ? (bd && hayDesp ? porQueNoSeGuardaDespacho(bd) : null) : (b && hayEmpresa ? porQueNoSeGuarda(b) : null)
  const noSe = noSeParam ?? pred.noSeGuarda ?? asig.noSeGuarda

  const guardarParam = useCallback(async (): Promise<boolean> => {
    if (!accountId || !activa || !d || !b || guardando || !(hayEmpresa || hayDesp)) return false
    const motivo = (hayEmpresa ? porQueNoSeGuarda(b) : null) ?? (hayDesp && bd ? porQueNoSeGuardaDespacho(bd) : null)
    if (motivo) { setAviso({ tono: 'mal', texto: motivo }); return false }
    setGuardando(true)
    try {
      // Los dos, si hay cambios en los dos: primero los del despacho (los que hereda la empresa) y después los suyos.
      const textos: string[] = []
      if (hayDesp && d.despacho && bd) textos.push(await guardarDespacho(accountId, d.despacho, bd))
      if (hayEmpresa) { await guardarParametros(accountId, activa.id, userId ?? null, d, b); textos.push(textoGuardado(d, b)) }
      setAviso({ tono: 'bien', texto: textos.join(' ') })
      refrescarContextoEsqueleto()
      return true
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido guardar.' })
      return false
    } finally {
      // Vuelve a leer; «guardando» se apaga cuando llega lo leído (arriba).
      setVuelta((n) => n + 1)
    }
  }, [accountId, activa, b, bd, d, guardando, hayDesp, hayEmpresa, userId])

  // F2: lo de la Parametrización (de la empresa y del despacho) y lo de la predefinida, si hay. Cada uno dice lo suyo.
  const { hay: hayPred, guardar: guardarPred, deshacer: deshacerPred } = pred
  const { hay: hayAsig, guardar: guardarAsig, deshacer: deshacerAsig, cambios: cambiosAsig } = asig
  const guardar = useCallback(async (): Promise<boolean> => {
    let bien = true
    if (hayParam) bien = await guardarParam()
    if (bien && hayPred) bien = await guardarPred()
    if (bien && hayAsig) bien = await guardarAsig()
    return bien
  }, [guardarAsig, guardarParam, guardarPred, hayAsig, hayParam, hayPred])
  const deshacer = useCallback(() => {
    if (d) {
      setBorrador({ clave, b: borradorDe(d) })
      setBorradorDesp(d.despacho ? { clave, b: borradorDespachoDe(d.despacho) } : null)
      setAviso(null)
    }
    deshacerPred()
    deshacerAsig()
  }, [clave, d, deshacerAsig, deshacerPred])
  const cambios = useMemo(() => [
    ...(d && b && hayEmpresa ? [{ campo: 'parametros', etiqueta: 'Parámetros de la empresa', antes: '', ahora: `${cuantosCambios(d, b)} sin guardar` }] : []),
    ...(hayDesp ? [{ campo: 'despacho', etiqueta: 'Valores del despacho', antes: '', ahora: 'sin guardar' }] : []),
    ...(hayPred ? [{ campo: 'predefinida', etiqueta: 'Factura predefinida', antes: '', ahora: 'sin guardar' }] : []),
    ...(hayAsig ? [{ campo: 'asignacion', etiqueta: 'Asignación de cuentas', antes: '', ahora: `${Math.max(cambiosAsig.length, 1)} sin guardar` }] : []),
  ], [b, cambiosAsig.length, d, hayAsig, hayDesp, hayEmpresa, hayPred])
  const { aviso: avisoSalir } = useAvisoSalir({ hay, cambios, donde: 'Parámetros de empresa', onGuardar: guardar, onDescartar: deshacer })

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'F2') { e.preventDefault(); void guardar(); return }
    if (e.key === 'Escape' && hay) { e.preventDefault(); e.stopPropagation(); deshacer() }
  }

  return (
    <>
      <VistaParametros empresa={activa?.nombre ?? null} pestana={pestana} alPestana={setPestana} datos={d} borrador={b} error={error}
        aviso={pestana === 'Facturas predefinidas' ? (pred.aviso ?? aviso) : pestana === 'Asignación de cuentas' ? (asig.aviso ?? aviso) : aviso} hay={hay} noSeGuarda={noSe}
        guardando={guardando || pred.guardando || asig.guardando} alCambiar={cambia} predefinidas={pred} asignacion={asig}
        alGuardar={() => { void guardar() }} alDeshacer={deshacer} alTecla={teclas}
        modo={modo} alModo={(m) => { setModo(m); setAviso(null) }} soloDistintos={soloDistintos} alSoloDistintos={setSoloDistintos}
        borradorDespacho={bd} alCambiarDespacho={cambiaDesp} />
      {avisoSalir}
    </>
  )
}

/** Lo que se ve (sin leer ni guardar nada): la barra, la pestaña elegida, las pestañas abajo y la línea de las teclas. */
export function VistaParametros({ empresa, pestana, alPestana, datos, borrador, error, aviso, hay, noSeGuarda, guardando, alCambiar, alGuardar, alDeshacer, alTecla, predefinidas, asignacion,
  modo = 'empresa', alModo, soloDistintos = false, alSoloDistintos, borradorDespacho = null, alCambiarDespacho }: {
  empresa: string | null; pestana: PestanaParametros; alPestana: (p: PestanaParametros) => void
  datos: DatosParametros | null; borrador: Borrador | null; error: string | null; aviso: Aviso | null
  hay: boolean; noSeGuarda: string | null; guardando: boolean
  alCambiar: (f: (b: Borrador) => Borrador) => void; alGuardar: () => void; alDeshacer: () => void
  alTecla?: (e: KeyboardEvent<HTMLDivElement>) => void
  /** E5d · La pestaña de las predefinidas: su estado y lo que hace (usePredefinidas). */
  predefinidas?: EstadoPredefinidas
  /** E5e2 · La pestaña de la asignación de cuentas: su estado y lo que hace (useAsignacion). */
  asignacion?: EstadoAsignacion
  modo?: Modo; alModo?: (m: Modo) => void; soloDistintos?: boolean; alSoloDistintos?: (v: boolean) => void
  borradorDespacho?: BorradorDespacho | null; alCambiarDespacho?: (f: (b: BorradorDespacho) => BorradorDespacho) => void
}) {
  const puedeGuardar = hay && !noSeGuarda && !guardando
  const despacho = datos?.despacho ?? null
  const distintos = despacho && borrador ? distintosDelDespacho(borrador, despacho) : []
  const enDespacho = modo === 'despacho' && !!despacho
  return (
    <div className="e5p" data-pantalla="parametros-empresa" onKeyDown={alTecla}>
      <BarraHerramientas etiqueta="Parámetros de empresa" derecha={<>
        {aviso && <span className="e5p-aviso" data-tono={aviso.tono} role={aviso.tono === 'mal' ? 'alert' : 'status'}>{aviso.texto}</span>}
        {!aviso && hay && <span className="e5p-aviso" data-tono={noSeGuarda ? 'mal' : 'pendiente'}>{noSeGuarda ?? 'Cambios sin guardar: F2 guarda, Esc deshace.'}</span>}
        <button type="button" className="e5p-btn" data-tono="ambar" disabled title={`Revisar: ${AUN_NO}.`}><AlertTriangle size={14} aria-hidden="true" />Revisar</button>
        <button type="button" className="e5p-btn" disabled title={`Cambios (quién cambió qué y cuándo): ${AUN_NO}.`}><History size={14} aria-hidden="true" />Cambios</button>
      </>}>
        <BotonBarra icono={<Save />} etiqueta="Guardar" tecla="F2" destacado={puedeGuardar} disabled={!puedeGuardar} data-boton="guardar" onClick={alGuardar} />
        <BotonBarra icono={<Undo2 />} etiqueta="Deshacer los cambios" tecla="Esc" disabled={!hay || guardando} data-boton="deshacer" onClick={alDeshacer} />
        <SeparadorBarra />
        {despacho && <>
          <div className="e5p-seg" role="group" aria-label="Qué valores miras">
            <button type="button" data-on={!enDespacho ? 'si' : undefined} aria-pressed={!enDespacho} onClick={() => alModo?.('empresa')}>Esta empresa</button>
            <button type="button" data-on={enDespacho ? 'si' : undefined} aria-pressed={enDespacho} onClick={() => alModo?.('despacho')}
              title="Los valores comunes del despacho: los heredan las empresas que no tienen uno propio.">Valores del despacho</button>
          </div>
          {!enDespacho && (
            <span className="e5p-difs" data-ninguno={distintos.length ? undefined : 'si'} aria-live="polite">
              <b>{distintos.length}</b>{distintos.length === 1 ? ' distinto del despacho' : ' distintos del despacho'}
              <label><input type="checkbox" checked={soloDistintos} disabled={!distintos.length && !soloDistintos}
                onChange={(e) => alSoloDistintos?.(e.target.checked)} /> ver solo esos</label>
            </span>
          )}
        </>}
      </BarraHerramientas>

      <div className="e5p-cuerpo" role="tabpanel" aria-label={pestana}>
        {error && <p className="e5p-error" role="alert">{error}</p>}
        {pestana === 'Parametrización' && enDespacho && despacho && <ParametrizacionDespacho borrador={borradorDespacho} guardando={guardando} alCambiar={alCambiarDespacho} />}
        {pestana === 'Parametrización' && !enDespacho && <Parametrizacion datos={datos} borrador={borrador} guardando={guardando} alCambiar={alCambiar}
          soloDistintos={soloDistintos && !!despacho} distintos={distintos} />}
        {pestana === 'Facturas predefinidas' && (predefinidas ? <VistaPredefinidas e={predefinidas} /> : <p className="e5p-leyendo" aria-busy="true">Leyendo las facturas predefinidas…</p>)}
        {pestana === 'Asignación de cuentas' && asignacion?.error && <p className="e5p-error" role="alert">{asignacion.error}</p>}
        {pestana === 'Asignación de cuentas' && (asignacion ? <VistaAsignacion e={asignacion} /> : <p className="e5p-leyendo" aria-busy="true">Leyendo la asignación de cuentas…</p>)}
      </div>

      <nav className="e5p-pestanas" role="tablist" aria-label="Partes de los parámetros">
        {PESTANAS_PARAMETROS.map((p) => (
          <button key={p} type="button" role="tab" aria-selected={p === pestana} data-on={p === pestana ? 'si' : undefined}
            onClick={() => alPestana(p)}>{p}</button>
        ))}
      </nav>
      <BarraTeclas teclas={[['F2', 'guarda'], ['Esc', 'deshace']]} derecha={enDespacho ? 'Definiciones › Parámetros · Valores del despacho' : `Definiciones › Parámetros${empresa ? ` · ${empresa}` : ''}`} />
    </div>
  )
}

// ── Las piezas de la ventana ─────────────────────────────────────────────────────────────────────────────────────────

function Caja({ titulo, nota, children }: { titulo: string; nota?: string; children: ReactNode }) {
  return (
    <section className="e5p-caja" aria-label={titulo}>
      <h3>{titulo}{nota && <small>{nota}</small>}</h3>
      <div className="e5p-dentro">{children}</div>
    </section>
  )
}

/** El interruptor de ERP10 (Opciones activas, niveles). Apagado del todo (`aunNo`): ni encendido ni apagado, gris. */
function Interruptor({ etiqueta, encendido, alCambiar, aunNo, deshabilitado }: {
  etiqueta: string; encendido: boolean; alCambiar?: (v: boolean) => void; aunNo?: boolean; deshabilitado?: boolean
}) {
  return (
    <button type="button" role="switch" className="e5p-sw" aria-checked={aunNo ? false : encendido} aria-label={etiqueta}
      data-on={!aunNo && encendido ? 'si' : undefined} data-aun-no={aunNo ? 'si' : undefined}
      disabled={aunNo || deshabilitado || !alCambiar} title={aunNo ? `${etiqueta}: ${AUN_NO}.` : undefined}
      onClick={() => alCambiar?.(!encendido)} />
  )
}

/** Lo que falla en el % de prorrata escrito; null si vale. */
function porQueNoProrrata(texto: string): string | null {
  const r = leerPctProrrata(texto)
  return 'fallo' in r ? r.fallo : null
}

/** E5b2 · De dónde sale un heredable: «despacho» (gris, lo hereda) o «esta empresa ↺» (turquesa, suyo; ↺ vuelve al del despacho). */
function DeDonde({ que, b, despacho, guardando, alCambiar }: {
  que: Heredable; b: Borrador; despacho: ValoresDespacho | null; guardando: boolean; alCambiar: (f: (b: Borrador) => Borrador) => void
}) {
  if (!despacho) return null
  if (!b.propios[que]) return <span className="e5p-de" data-de="despacho" title="Lo hereda de los valores del despacho">despacho</span>
  return (
    <span className="e5p-de" data-de="empresa" title="Valor propio de esta empresa">esta empresa
      <button type="button" className="e5p-volver" disabled={guardando} aria-label={`Volver al valor del despacho (${que === 'criterioCaja' ? 'criterio de caja' : que === 'sii' ? 'SII' : 'prorrata'})`}
        title="Volver al valor del despacho" onClick={(e) => { e.preventDefault(); alCambiar((x) => volverAlDespacho(x, que, despacho)) }}>↺</button>
    </span>
  )
}

function Parametrizacion({ datos, borrador: b, guardando, alCambiar, soloDistintos = false, distintos = [] }: {
  datos: DatosParametros | null; borrador: Borrador | null; guardando: boolean; alCambiar: (f: (b: Borrador) => Borrador) => void
  soloDistintos?: boolean; distintos?: readonly Heredable[]
}) {
  if (!datos || !b) return <p className="e5p-leyendo" aria-busy="true">Leyendo los parámetros de la empresa…</p>
  if (soloDistintos) return <SoloDistintos datos={datos} b={b} distintos={distintos} guardando={guardando} alCambiar={alCambiar} />
  const ponNivel = (eje: NivelBorrador['eje'], cambio: Partial<NivelBorrador>) =>
    alCambiar((x) => ({ ...x, niveles: x.niveles.map((n) => (n.eje === eje ? { ...n, ...cambio } : n)) }))
  return (
    <div className="e5p-param">
      <Caja titulo="Opciones de funcionamiento del programa">
        <div className="e5p-opc">
          {OPCIONES_FUNCIONAMIENTO.map((o) => {
            if (o.como === 'aqui' && o.id === 'prorrata') {
              // E5c · «Aplicar prorrata I.V.A.» de ERP10; al marcarla, Sumied pide su % (ERP10 no lo pide aquí).
              const fallo = b.prorrata ? porQueNoProrrata(b.prorrataPct) : null
              return (
                <div key={o.id} className="e5p-prorrata" data-on={b.prorrata ? 'si' : undefined}>
                  <label className="e5p-ck">
                    <span>{o.etiqueta} <small>· {o.nota}</small><DeDonde que="prorrata" b={b} despacho={datos.despacho} guardando={guardando} alCambiar={alCambiar} /></span>
                    <input type="checkbox" checked={b.prorrata} disabled={guardando}
                      onChange={(e) => { const v = e.target.checked; alCambiar((x) => ponerPropio(x, 'prorrata', { prorrata: v })) }} />
                  </label>
                  {b.prorrata && (
                    <div className="e5p-prorrata-pct" role="group" aria-label="% de prorrata">
                      <label htmlFor="e5p-prorrata-pct">% de prorrata</label>
                      <span className="pl-caja e5p-pct-caja" data-fallo={fallo ? 'si' : undefined}>
                        <input id="e5p-prorrata-pct" inputMode="decimal" value={b.prorrataPct} maxLength={6} disabled={guardando} placeholder="80"
                          aria-invalid={fallo ? true : undefined} aria-describedby="e5p-prorrata-ayuda"
                          onChange={(e) => { const v = e.target.value; alCambiar((x) => ponerPropio(x, 'prorrata', { prorrataPct: v })) }} />
                        <span className="e5p-pct-signo" aria-hidden="true">%</span>
                      </span>
                      <span className="e5p-sumied" title="ERP10 no pide el % en Parámetros: Sumied lo pide para aplicarlo en las recibidas.">lo añade Sumied</span>
                      <span id="e5p-prorrata-ayuda" className="e5p-nota" data-tono={fallo ? 'mal' : undefined}>
                        {fallo ?? 'El % que deduces este año. Lo aplican las recibidas con «Prorrata I.V.A.» marcada; lo demás va a su cuenta de gasto.'}
                      </span>
                    </div>
                  )}
                </div>
              )
            }
            if (o.como === 'aqui') {
              return (
                <label key={o.id} className="e5p-ck">
                  <span>{o.etiqueta} <small>· {o.nota}</small><DeDonde que="criterioCaja" b={b} despacho={datos.despacho} guardando={guardando} alCambiar={alCambiar} /></span>
                  <input type="checkbox" checked={b.criterioCaja} disabled={guardando}
                    onChange={(e) => { const v = e.target.checked; alCambiar((x) => ponerPropio(x, 'criterioCaja', { criterioCaja: v })) }} />
                </label>
              )
            }
            return (
              <label key={o.id} className="e5p-ck" data-aun-no="si" title={`${o.etiqueta}: ${AUN_NO}.`}>
                <span>{o.etiqueta}</span>
                <input type="checkbox" checked={false} disabled readOnly />
              </label>
            )
          })}
        </div>
      </Caja>

      <Caja titulo="Opciones activas" nota="lo que se enseña en las pantallas de esta empresa">
        <div className="e5p-act">
          {OPCIONES_ACTIVAS.map((o) => {
            if (!o.aqui) return <div key={o.id} className="e5p-act-fila" data-aun-no="si" title={`${o.etiqueta}: ${AUN_NO}.`}><Interruptor etiqueta={o.etiqueta} encendido={false} aunNo /><span>{o.etiqueta}</span></div>
            const sii = o.id === 'sii'
            const on = sii ? b.sii : b.analitica
            const poner = (v: boolean) => alCambiar((x) => (sii ? ponerPropio(x, 'sii', { sii: v }) : { ...x, analitica: v }))
            const sinTabla = !sii && datos.niveles === null
            return (
              <div key={o.id} className="e5p-act-fila">
                <Interruptor etiqueta={o.etiqueta} encendido={on} alCambiar={poner} deshabilitado={guardando || sinTabla} />
                <span>{o.id === 'analitica' ? <b>{o.etiqueta}</b> : o.etiqueta}{o.nota && <small> · {o.nota}</small>}
                  {sii && <DeDonde que="sii" b={b} despacho={datos.despacho} guardando={guardando} alCambiar={alCambiar} />}</span>
              </div>
            )
          })}
        </div>
        {datos.niveles === null && <p className="e5p-nota">La analítica aún no está en esta base.</p>}
        {datos.niveles !== null && b.analitica && (
          <div className="e5p-ana" role="group" aria-label="Parametrización de la contabilidad analítica">
            <h4>Parametrización de la contabilidad analítica <small>· las opciones de ERP10, como las hace Sumied (no se configuran)</small></h4>
            <div className="e5p-opc e5p-opc-ana">
              {ANALITICA_FIJA.map((o) => (
                <label key={o.etiqueta} className="e5p-ck" title={o.como}>
                  <span>{o.etiqueta}</span>
                  <input type="checkbox" checked={o.si} disabled readOnly />
                </label>
              ))}
            </div>
            <div className="e5p-nivel e5p-nivel-cab" aria-hidden="true"><span /><span /><span>Nombre</span><span>En el menú</span><span /></div>
            {NIVELES.map((def) => {
              const n = b.niveles.find((x) => x.eje === def.eje)!
              return (
                <div key={def.eje} className="e5p-nivel" data-on={n.activo ? 'si' : undefined} role="group" aria-label={`Nivel ${def.nivel}`}>
                  <Interruptor etiqueta={`Nivel ${def.nivel}: ${n.nombre || def.deSerie}`} encendido={n.activo} alCambiar={(v) => ponNivel(def.eje, { activo: v })} deshabilitado={guardando} />
                  <b>Nivel {def.nivel}</b>
                  <span className="pl-caja e5p-nivel-caja"><input aria-label={`Nombre del nivel ${def.nivel}`} value={n.nombre} maxLength={40} disabled={guardando}
                    onChange={(e) => ponNivel(def.eje, { nombre: e.target.value })} /></span>
                  <span className="pl-caja e5p-nivel-caja"><input aria-label={`Nombre en el menú del nivel ${def.nivel}`} value={n.plural} maxLength={40} disabled={guardando}
                    placeholder={def.plural} onChange={(e) => ponNivel(def.eje, { plural: e.target.value })} /></span>
                  <span className="e5p-nota">{n.activo ? def.nota : 'Apagado: no se pide ni se enseña; lo guardado se queda.'}</span>
                </div>
              )
            })}
          </div>
        )}
      </Caja>

      <Caja titulo="Formato de cuentas">
        <div className="e5p-formato">
          <label className="pl-campo">
            <span className="pl-rotulo">Tipo de formato <span className="e5p-de" title="Viene del plan contable de la empresa">del plan contable</span></span>
            <span className="pl-caja" data-solo-lectura="si"><input readOnly tabIndex={-1} value={datos.planPymes ? 'Plan de pymes' : 'Plan general'} /></span>
          </label>
          <label className="pl-campo" data-aun-no="si" title={`Ruta legalización libros oficiales: ${AUN_NO}.`}>
            <span className="pl-rotulo e5p-rotulo-gris">Ruta legalización libros oficiales</span>
            <span className="pl-caja" data-solo-lectura="si"><input readOnly disabled tabIndex={-1} value="" placeholder={AUN_NO} /></span>
          </label>
        </div>
      </Caja>

      <div className="e5p-siempre" role="note" aria-label="Siempre así en Sumied">
        <b>Siempre así en Sumied, no se configura:</b>
        {siempreAsi(datos.digitos).map((s) => <i key={s}>{s}</i>)}
      </div>
    </div>
  )
}

// ── E5b2 · «ver solo esos» y «Valores del despacho» ──────────────────────────────────────────────────────────────────

const ETIQUETA: Record<Heredable, string> = { criterioCaja: 'Empresa acogida al criterio de caja', sii: 'S.I.I. (Suministro Inmediato)', prorrata: 'Aplicar prorrata I.V.A.' }

/** El valor del despacho, dicho en palabras. */
function valorDespacho(que: Heredable, v: ValoresDespacho): string {
  if (que === 'prorrata') return v.prorrata === null ? 'sin prorrata' : `${textoPctUi(v.prorrata)} %`
  return v[que] ? 'sí' : 'no'
}
const textoPctUi = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 })

/** Solo los parámetros de esta empresa distintos del despacho: el suyo, el del despacho y ↺. */
function SoloDistintos({ datos, b, distintos, guardando, alCambiar }: {
  datos: DatosParametros; b: Borrador; distintos: readonly Heredable[]; guardando: boolean; alCambiar: (f: (b: Borrador) => Borrador) => void
}) {
  const desp = datos.despacho
  if (!desp) return null
  return (
    <div className="e5p-param">
      <Caja titulo="Distintos del despacho" nota="los que esta empresa tiene con un valor propio, distinto del común">
        {!distintos.length && <p className="e5p-nota" role="status">Ninguno: esta empresa usa los valores del despacho.</p>}
        {!!distintos.length && (
          <div className="e5p-distintos" role="table" aria-label="Distintos del despacho">
            <span className="e5p-h" role="columnheader">Parámetro</span><span className="e5p-h" role="columnheader">Esta empresa</span><span className="e5p-h" role="columnheader">Despacho</span><span />
            {distintos.map((q) => {
              const suyo = q === 'prorrata' ? (b.prorrata ? `${b.prorrataPct} %` : 'sin prorrata') : (b[q] ? 'sí' : 'no')
              return (
                <span key={q} className="e5p-distintos-fila" role="row">
                  <span role="cell">{ETIQUETA[q]}</span>
                  <span role="cell"><b className="e5p-suyo">{suyo}</b></span>
                  <span role="cell" className="e5p-gris">{valorDespacho(q, desp)}</span>
                  <span role="cell"><DeDonde que={q} b={b} despacho={desp} guardando={guardando} alCambiar={alCambiar} /></span>
                </span>
              )
            })}
          </div>
        )}
      </Caja>
    </div>
  )
}

/** «Valores del despacho»: los comunes que heredan las empresas, en la misma ventana y sin marcas. */
function ParametrizacionDespacho({ borrador: b, guardando, alCambiar }: {
  borrador: BorradorDespacho | null; guardando: boolean; alCambiar?: (f: (b: BorradorDespacho) => BorradorDespacho) => void
}) {
  if (!b || !alCambiar) return <p className="e5p-leyendo" aria-busy="true">Leyendo los valores del despacho…</p>
  const fallo = b.prorrata ? porQueNoProrrata(b.prorrataPct) : null
  return (
    <div className="e5p-param" data-modo="despacho">
      <p className="e5p-desp-nota" role="note">Estos valores los heredan todas las empresas del despacho que no tienen uno propio. Cambiarlos aquí cambia esas empresas; las que tienen el suyo, no.</p>
      <Caja titulo="Opciones de funcionamiento del programa">
        <div className="e5p-opc">
          <div className="e5p-prorrata" data-on={b.prorrata ? 'si' : undefined}>
            <label className="e5p-ck">
              <span>Aplicar prorrata I.V.A.</span>
              <input type="checkbox" checked={b.prorrata} disabled={guardando} onChange={(e) => { const v = e.target.checked; alCambiar((x) => ({ ...x, prorrata: v })) }} />
            </label>
            {b.prorrata && (
              <div className="e5p-prorrata-pct" role="group" aria-label="% de prorrata del despacho">
                <label htmlFor="e5p-desp-prorrata-pct">% de prorrata</label>
                <span className="pl-caja e5p-pct-caja" data-fallo={fallo ? 'si' : undefined}>
                  <input id="e5p-desp-prorrata-pct" inputMode="decimal" value={b.prorrataPct} maxLength={6} disabled={guardando} placeholder="80"
                    aria-invalid={fallo ? true : undefined} onChange={(e) => { const v = e.target.value; alCambiar((x) => ({ ...x, prorrataPct: v })) }} />
                  <span className="e5p-pct-signo" aria-hidden="true">%</span>
                </span>
                <span className="e5p-nota" data-tono={fallo ? 'mal' : undefined}>{fallo ?? 'El % que heredan las empresas sin prorrata propia.'}</span>
              </div>
            )}
          </div>
          <label className="e5p-ck">
            <span>Empresa acogida al criterio de caja</span>
            <input type="checkbox" checked={b.criterioCaja} disabled={guardando} onChange={(e) => { const v = e.target.checked; alCambiar((x) => ({ ...x, criterioCaja: v })) }} />
          </label>
        </div>
      </Caja>
      <Caja titulo="Opciones activas" nota="lo que heredan las empresas">
        <div className="e5p-act">
          <div className="e5p-act-fila">
            <Interruptor etiqueta="S.I.I. (Suministro Inmediato)" encendido={b.sii} alCambiar={(v) => alCambiar((x) => ({ ...x, sii: v }))} deshabilitado={guardando} />
            <span>S.I.I. (Suministro Inmediato)</span>
          </div>
        </div>
      </Caja>
      <p className="e5p-nota">La contabilidad analítica y el formato de cuentas son de cada empresa: se cambian en «Esta empresa».</p>
    </div>
  )
}
