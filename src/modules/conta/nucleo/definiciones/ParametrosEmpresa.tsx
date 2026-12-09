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
// La barra: guardar (F2) y deshacer (Esc). «Valores del despacho», «Revisar» y «Cambios» (de la maqueta) salen apagados:
// aún no están. Guardar dice lo que ha pasado (regla 8); salir con cambios pregunta (avisoSalir).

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
  ANALITICA_FIJA, AUN_NO, NIVELES, OPCIONES_ACTIVAS, OPCIONES_FUNCIONAMIENTO, borradorDe, cuantosCambios, hayCambios,
  leerPctProrrata, PESTANAS_PARAMETROS, porQueNoSeGuarda, siempreAsi, textoGuardado, type Borrador, type DatosParametros, type NivelBorrador,
  type PestanaParametros,
} from '@/modules/conta/lib/parametrosEmpresa'
import { guardarParametros, leerParametros } from '@/modules/conta/services/parametrosEmpresaService'
import { usePredefinidas, type EstadoPredefinidas } from './usePredefinidas'
import { VistaPredefinidas } from './PredefinidasEmpresa'
import { useAsignacion, type EstadoAsignacion } from './useAsignacion'
import { VistaAsignacion } from './AsignacionCuentas'
import './parametrosEmpresa.css'

const DE_LA_DIRECCION: Record<string, PestanaParametros> = { predefinidas: 'Facturas predefinidas', asignacion: 'Asignación de cuentas', parametrizacion: 'Parametrización' }

type Aviso = { tono: 'bien' | 'mal'; texto: string }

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

  const clave = `${accountId ?? ''}:${activa?.id ?? ''}`
  useEffect(() => {
    if (!accountId || !activa) return
    let vivo = true
    leerParametros(accountId, activa.id)
      // Después de guardar, la ventana sigue «guardando» (todo quieto) hasta tener lo que hay en la base: así lo que se
      // escribe mientras tanto no lo borra la lectura que llega detrás.
      .then((d) => { if (vivo) { setDatos({ clave, d }); setBorrador({ clave, b: borradorDe(d) }); setError(null); setGuardando(false) } })
      .catch((e: unknown) => { if (vivo) { setError(e instanceof Error ? e.message : String(e)); setGuardando(false) } })
    return () => { vivo = false }
  }, [accountId, activa, clave, vuelta])

  const d = datos?.clave === clave ? datos.d : null
  const b = borrador?.clave === clave ? borrador.b : null
  const cambia = useCallback((f: (x: Borrador) => Borrador) => { setBorrador((x) => (x ? { ...x, b: f(x.b) } : x)); setAviso(null) }, [])
  const hayParam = !!d && !!b && hayCambios(d, b)
  // E5d · Las predefinidas: su lista, la elegida y lo escrito en su ficha. Un solo F2 guarda lo de las dos pestañas.
  const pred = usePredefinidas(accountId ?? null, activa?.id ?? null, quienSoy ?? null)
  // E5e2 · La asignación de cuentas: lo mismo, con el mismo F2.
  const asig = useAsignacion(accountId ?? null, activa?.id ?? null, quienSoy ?? null)
  const hay = hayParam || pred.hay || asig.hay
  const noSe = (b && hayParam ? porQueNoSeGuarda(b) : null) ?? pred.noSeGuarda ?? asig.noSeGuarda

  const guardarParam = useCallback(async (): Promise<boolean> => {
    if (!accountId || !activa || !d || !b || !hayCambios(d, b) || guardando) return false
    const motivo = porQueNoSeGuarda(b)
    if (motivo) { setAviso({ tono: 'mal', texto: motivo }); return false }
    setGuardando(true)
    try {
      await guardarParametros(accountId, activa.id, userId ?? null, d, b)
      setAviso({ tono: 'bien', texto: textoGuardado(d, b) })
      refrescarContextoEsqueleto()
      return true
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido guardar.' })
      return false
    } finally {
      // Vuelve a leer; «guardando» se apaga cuando llega lo leído (arriba).
      setVuelta((n) => n + 1)
    }
  }, [accountId, activa, b, d, guardando, userId])

  // F2: lo de la Parametrización y lo de la predefinida, si hay. Cada uno dice lo suyo.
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
    if (d) { setBorrador({ clave, b: borradorDe(d) }); setAviso(null) }
    deshacerPred()
    deshacerAsig()
  }, [clave, d, deshacerAsig, deshacerPred])
  const cambios = useMemo(() => [
    ...(d && b && hayParam ? [{ campo: 'parametros', etiqueta: 'Parámetros', antes: '', ahora: `${cuantosCambios(d, b)} sin guardar` }] : []),
    ...(hayPred ? [{ campo: 'predefinida', etiqueta: 'Factura predefinida', antes: '', ahora: 'sin guardar' }] : []),
    ...(hayAsig ? [{ campo: 'asignacion', etiqueta: 'Asignación de cuentas', antes: '', ahora: `${Math.max(cambiosAsig.length, 1)} sin guardar` }] : []),
  ], [b, cambiosAsig.length, d, hayAsig, hayParam, hayPred])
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
        alGuardar={() => { void guardar() }} alDeshacer={deshacer} alTecla={teclas} />
      {avisoSalir}
    </>
  )
}

/** Lo que se ve (sin leer ni guardar nada): la barra, la pestaña elegida, las pestañas abajo y la línea de las teclas. */
export function VistaParametros({ empresa, pestana, alPestana, datos, borrador, error, aviso, hay, noSeGuarda, guardando, alCambiar, alGuardar, alDeshacer, alTecla, predefinidas, asignacion }: {
  empresa: string | null; pestana: PestanaParametros; alPestana: (p: PestanaParametros) => void
  datos: DatosParametros | null; borrador: Borrador | null; error: string | null; aviso: Aviso | null
  hay: boolean; noSeGuarda: string | null; guardando: boolean
  alCambiar: (f: (b: Borrador) => Borrador) => void; alGuardar: () => void; alDeshacer: () => void
  alTecla?: (e: KeyboardEvent<HTMLDivElement>) => void
  /** E5d · La pestaña de las predefinidas: su estado y lo que hace (usePredefinidas). */
  predefinidas?: EstadoPredefinidas
  /** E5e2 · La pestaña de la asignación de cuentas: su estado y lo que hace (useAsignacion). */
  asignacion?: EstadoAsignacion
}) {
  const puedeGuardar = hay && !noSeGuarda && !guardando
  const despacho = `Valores del despacho: ${AUN_NO}.`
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
        <div className="e5p-seg" role="group" aria-label="Qué valores miras">
          <button type="button" data-on="si" aria-pressed="true">Esta empresa</button>
          <button type="button" disabled aria-pressed="false" title={despacho}>Valores del despacho</button>
        </div>
      </BarraHerramientas>

      <div className="e5p-cuerpo" role="tabpanel" aria-label={pestana}>
        {error && <p className="e5p-error" role="alert">{error}</p>}
        {pestana === 'Parametrización' && <Parametrizacion datos={datos} borrador={borrador} guardando={guardando} alCambiar={alCambiar} />}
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
      <BarraTeclas teclas={[['F2', 'guarda'], ['Esc', 'deshace']]} derecha={`Definiciones › Parámetros${empresa ? ` · ${empresa}` : ''}`} />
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

function Parametrizacion({ datos, borrador: b, guardando, alCambiar }: {
  datos: DatosParametros | null; borrador: Borrador | null; guardando: boolean; alCambiar: (f: (b: Borrador) => Borrador) => void
}) {
  if (!datos || !b) return <p className="e5p-leyendo" aria-busy="true">Leyendo los parámetros de la empresa…</p>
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
                    <span>{o.etiqueta} <small>· {o.nota}</small></span>
                    <input type="checkbox" checked={b.prorrata} disabled={guardando}
                      onChange={(e) => { const v = e.target.checked; alCambiar((x) => ({ ...x, prorrata: v })) }} />
                  </label>
                  {b.prorrata && (
                    <div className="e5p-prorrata-pct" role="group" aria-label="% de prorrata">
                      <label htmlFor="e5p-prorrata-pct">% de prorrata</label>
                      <span className="pl-caja e5p-pct-caja" data-fallo={fallo ? 'si' : undefined}>
                        <input id="e5p-prorrata-pct" inputMode="decimal" value={b.prorrataPct} maxLength={6} disabled={guardando} placeholder="80"
                          aria-invalid={fallo ? true : undefined} aria-describedby="e5p-prorrata-ayuda"
                          onChange={(e) => { const v = e.target.value; alCambiar((x) => ({ ...x, prorrataPct: v })) }} />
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
                  <span>{o.etiqueta} <small>· {o.nota}</small></span>
                  <input type="checkbox" checked={b.criterioCaja} disabled={guardando}
                    onChange={(e) => { const v = e.target.checked; alCambiar((x) => ({ ...x, criterioCaja: v })) }} />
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
            const poner = (v: boolean) => alCambiar((x) => (sii ? { ...x, sii: v } : { ...x, analitica: v }))
            const sinTabla = !sii && datos.niveles === null
            return (
              <div key={o.id} className="e5p-act-fila">
                <Interruptor etiqueta={o.etiqueta} encendido={on} alCambiar={poner} deshabilitado={guardando || sinTabla} />
                <span>{o.id === 'analitica' ? <b>{o.etiqueta}</b> : o.etiqueta}{o.nota && <small> · {o.nota}</small>}</span>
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
