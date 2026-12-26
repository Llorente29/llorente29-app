// src/modules/conta/gestoria/ind/BandejaGc.tsx
//
// IND-C2 · «Sumied frente a GoCardless»: las diferencias entre las cuotas de Sumied y las suscripciones de GoCardless, por grupo y por cliente,
// con su arreglo (uno a uno, nada en bloque) o «correcto así» con su motivo. Solo pinta: lo que lee y hace entra por props (se prueba y se
// captura con datos inventados). Cada botón dice en pantalla lo que va a hacer ANTES de hacerlo y lo que hizo DESPUÉS (regla 8).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { conSigno, fraseDePropuesta, fraseImporte, type FilaBandeja, type Grupo, type ModeloBandeja, type Propuesta, type ParteGc } from './bandejaGc'
import type { ServicioElegible } from './datosBandejaGc'

export interface AccionesBandeja {
  correcto: (f: FilaBandeja, motivo: string) => Promise<string>
  quitarMarca: (f: FilaBandeja) => Promise<string>
  propuesta: (f: FilaBandeja) => Promise<Propuesta>
  ponerImporte: (f: FilaBandeja, baseCent: number) => Promise<string>
  darDeBaja: (f: FilaBandeja) => Promise<string>
  anadirComoCuota: (f: FilaBandeja, servicio: string, empleado: string | null) => Promise<string>
  noContar: (f: FilaBandeja, motivo: string) => Promise<string>
}

type Panel = 'correcto' | 'importe' | 'baja' | 'anadir' | 'nocontar'

function FilaDeBandeja({ f, mesTexto, rutaFicha, acciones, servicios, alHecho }: {
  f: FilaBandeja; mesTexto: string; rutaFicha: (id: string) => string; acciones: AccionesBandeja; servicios: ServicioElegible[]; alHecho: (frase: string) => void
}) {
  const [panel, setPanel] = useState<Panel | null>(null)
  const [motivo, setMotivo] = useState('')
  const [servicio, setServicio] = useState('')
  const [empleado, setEmpleado] = useState('')
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null)
  const [hecho, setHecho] = useState<{ ok: boolean; texto: string } | null>(null)
  const [trabajando, setTrabajando] = useState(false)

  const ejecutar = async (fn: () => Promise<string>) => {
    setTrabajando(true)
    try { const t = await fn(); setPanel(null); alHecho(t) }
    catch (e) { setHecho({ ok: false, texto: e instanceof Error ? e.message : String(e) }) }
    finally { setTrabajando(false) }
  }
  const abrir = async (p: Panel) => {
    setHecho(null); setPanel(p)
    if (p === 'importe') {
      setPropuesta(null)
      try { setPropuesta(await acciones.propuesta(f)) } catch (e) { setPropuesta({ hay: false, porque: e instanceof Error ? e.message : String(e) }) }
    }
  }
  const grupo: Grupo = f.grupo
  const servicioElegido = servicios.find((s) => s.id === servicio)
  const nombre = f.party_id ? <Link to={rutaFicha(f.party_id)}>{f.cliente ?? 'Sin nombre'}</Link> : (f.cliente ?? 'Sin ficha atada')
  const concepto = grupo === 'gc_sin_cuota' ? f.concepto_gc : [f.concepto_sumied, f.concepto_gc && `GoCardless: ${f.concepto_gc}`].filter(Boolean).join(' · ')
  const detalle = (() => {
    if (grupo === 'importe_distinto') return fraseImporte(f)
    if (grupo === 'gc_sin_cuota') return `GoCardless cobra ${euros(f.gc_cent ?? 0)}${f.datos.gc_estado === 'paused' ? ' (suscripción pausada)' : ''} y en ${mesTexto} Sumied no tiene esa cuota${f.datos.linea_acabada ? ' (la cuota existe pero ya había acabado)' : ''}.`
    if (grupo === 'cuota_sin_gc') return `Sumied cobraría ${f.sumied_cent == null ? 'una cuota sin precio' : euros(f.sumied_cent)} y no hay una suscripción en GoCardless que la cobre${f.datos.suscripcion_estado ? ` (la suya está «${String(f.datos.suscripcion_estado)}»)` : ' (la cuota no tiene suscripción: si la cobra Sumied, está bien así; dilo con «Correcto así»)'}.`
    if (grupo === 'cliente_distinto') return `Paga ${String(f.datos.paga_nombre ?? f.datos.gc_cliente ?? 'otra ficha')} en GoCardless y la cuota está en la ficha de ${f.cliente ?? 'otra persona'}.`
    if (grupo === 'periodicidad_distinta') return `En Sumied es ${f.datos.sumied === 'anio' ? 'anual' : 'mensual'} y en GoCardless es ${f.datos.gocardless === 'yearly' ? 'anual' : f.datos.gocardless === 'monthly' ? 'mensual' : String(f.datos.gocardless)}.`
    return 'El nombre que ve el cliente en el cargo no dice lo que Sumied tiene como servicio.'
  })()
  const puedeImporte = grupo === 'importe_distinto' && f.linea_id && !f.datos.sin_precio
  const motivoOk = motivo.trim().length >= 3

  return (
    <li className="ind-fila" data-grupo={grupo} data-correcto={f.correcto ? 'si' : 'no'}>
      <div className="ind-fila-cabeza">
        <strong>{nombre}</strong>
        {concepto && <span className="ind-concepto">{concepto}</span>}
        {(f.sumied_cent != null || f.gc_cent != null) && (
          <span className="ind-cifras">
            <span>Sumied {f.sumied_cent == null ? '—' : euros(f.sumied_cent)}</span> · <span>GoCardless {f.gc_cent == null ? '—' : euros(f.gc_cent)}</span>
            {f.sumied_cent != null && f.gc_cent != null && f.sumied_cent !== f.gc_cent && <b> · {conSigno(f.sumied_cent - f.gc_cent)}</b>}
          </span>
        )}
      </div>
      <p className="ind-detalle">{detalle}</p>
      {f.correcto && <p className="g5-frase" data-tono="bien">Dado por bueno{f.marca_quien ? ` por ${f.marca_quien}` : ''}: {f.marca_motivo}. <button type="button" className="g4-enlace" disabled={trabajando} onClick={() => void ejecutar(() => acciones.quitarMarca(f))}>Volver a mirarlo</button></p>}
      {hecho && <p className="g5-frase" data-tono={hecho.ok ? 'bien' : 'mal'} role={hecho.ok ? 'status' : 'alert'}>{hecho.texto}</p>}
      {!f.correcto && (
        <div className="ind-acciones">
          {puedeImporte && <button type="button" className="g4-boton" onClick={() => void abrir('importe')}>Poner el precio que cobra GoCardless</button>}
          {grupo === 'gc_sin_cuota' && f.suscripcion && <button type="button" className="g4-boton" onClick={() => void abrir('anadir')}>Añadir como cuota</button>}
          {grupo === 'gc_sin_cuota' && f.suscripcion && <button type="button" className="g4-boton" onClick={() => void abrir('nocontar')}>Es una baja: no contar</button>}
          {grupo === 'cuota_sin_gc' && f.linea_id && <button type="button" className="g4-boton" onClick={() => void abrir('baja')}>Dar de baja la cuota</button>}
          <button type="button" className="g4-boton" onClick={() => void abrir('correcto')}>Correcto así</button>
        </div>
      )}
      {panel === 'importe' && (
        <div className="ind-panel" role="group" aria-label="Poner el precio que cobra GoCardless">
          {!propuesta ? <p>Calculando el precio…</p> : (
            <>
              <p>{fraseDePropuesta(propuesta)}</p>
              <p className="ind-aviso">Cambia lo que Sumied cobra de esta cuota: el precio se guarda como precio propio, sin fecha (vale también si se recalculan meses pasados y deja de seguir los cambios de tarifa). Queda en su historial. No cambia nada en GoCardless.</p>
              {propuesta.hay && <button type="button" className="g4-boton g4-boton-principal" disabled={trabajando} onClick={() => void ejecutar(() => acciones.ponerImporte(f, propuesta.base_cent ?? 0))}>Poner {euros(propuesta.base_cent ?? 0)}</button>}
            </>
          )}
          <button type="button" className="g4-enlace" onClick={() => setPanel(null)}>Cancelar</button>
        </div>
      )}
      {panel === 'baja' && (
        <div className="ind-panel" role="group" aria-label="Dar de baja la cuota">
          <p>La cuota deja de cobrarse desde {mesTexto} (hasta el mes anterior; ese mes se cobra entero). Queda en su historial y se puede deshacer en la ficha.</p>
          <button type="button" className="g4-boton g4-boton-principal" disabled={trabajando} onClick={() => void ejecutar(() => acciones.darDeBaja(f))}>Dar de baja desde {mesTexto}</button>
          <button type="button" className="g4-enlace" onClick={() => setPanel(null)}>Cancelar</button>
        </div>
      )}
      {panel === 'anadir' && (
        <div className="ind-panel" role="group" aria-label="Añadir como cuota">
          <p>Se crea la cuota en la ficha del cliente de GoCardless (si ya está atado a una), con el servicio que elijas, desde el mes que empieza la suscripción o este. La cuota nace sin precio propio: si la tarifa no da lo que cobra GoCardless, la bandeja la mostrará como «importe distinto» y ahí lo igualas.</p>
          <label>Servicio <select value={servicio} onChange={(e) => setServicio(e.target.value)}><option value="">Elige un servicio</option>{servicios.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
          {servicioElegido?.forma === 'por_empleado' && <label>Trabajador <input value={empleado} onChange={(e) => setEmpleado(e.target.value)} /></label>}
          <button type="button" className="g4-boton g4-boton-principal" disabled={trabajando || !servicio || (servicioElegido?.forma === 'por_empleado' && !empleado.trim())} onClick={() => void ejecutar(() => acciones.anadirComoCuota(f, servicio, servicioElegido?.forma === 'por_empleado' ? empleado.trim() : null))}>Añadir la cuota</button>
          <button type="button" className="g4-enlace" onClick={() => setPanel(null)}>Cancelar</button>
        </div>
      )}
      {(panel === 'correcto' || panel === 'nocontar') && (
        <div className="ind-panel" role="group" aria-label={panel === 'correcto' ? 'Correcto así' : 'No contar'}>
          <p>{panel === 'correcto' ? 'No cambia ningún dato del cliente: solo apunta que alguien lo ha mirado y está bien así. Si cambian las cifras, vuelve a salir.' : 'Se apunta que esta suscripción es una baja y no se cuenta. GoCardless la seguirá cobrando hasta que la canceles allí.'}</p>
          <label>Motivo <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por qué" /></label>
          <button type="button" className="g4-boton g4-boton-principal" disabled={trabajando || !motivoOk} onClick={() => void ejecutar(() => (panel === 'correcto' ? acciones.correcto(f, motivo.trim()) : acciones.noContar(f, motivo.trim())))}>{panel === 'correcto' ? 'Dar por bueno' : 'No contar'}</button>
          <button type="button" className="g4-enlace" onClick={() => setPanel(null)}>Cancelar</button>
        </div>
      )}
    </li>
  )
}

export function BandejaGc({ modelo, mesTexto, empresa, rutaFicha, rutaCobro, acciones, servicios, alCambiar, alDescargar, reparto = [], errorReparto }: {
  modelo: ModeloBandeja; mesTexto: string; empresa: string
  rutaFicha: (id: string) => string; rutaCobro: string
  /** De qué se compone el total de GoCardless (repartoGc). */
  reparto?: ParteGc[]; errorReparto?: string | null
  acciones: AccionesBandeja; servicios: ServicioElegible[]; alCambiar: () => void; alDescargar?: () => string
}) {
  const [verCorrectas, setVerCorrectas] = useState(false)
  const [bajado, setBajado] = useState<string | null>(null)
  /** La frase de lo último que se hizo: arriba y fija, porque la fila arreglada desaparece al recargar (regla 8). */
  const [ultima, setUltima] = useState<string | null>(null)
  const distinto = modelo.totalSumiedCent !== modelo.totalGcCent
  return (
    <section className="g4-bloque ind-bandeja" aria-labelledby="ind-titulo" data-prueba="bandeja-gc">
      <div className="g4-bloque-cabecera">
        <h2 id="ind-titulo" className="g4-bloque-titulo">Sumied frente a GoCardless · {mesTexto} · {empresa}</h2>
        <div className="g4-cabecera-acciones">
          <span className="g5-estado" data-tono={modelo.pendientes ? 'aviso' : 'bien'}>
            {modelo.pendientes ? `${modelo.pendientes} ${modelo.pendientes === 1 ? 'diferencia por revisar' : 'diferencias por revisar'}` : '✓ Igual que GoCardless'}
          </span>
          {alDescargar && <button type="button" className="g4-boton" onClick={() => setBajado(alDescargar())}>Descargar en Excel</button>}
          <Link className="g4-boton" to={rutaCobro}>Revisar el cobro</Link>
        </div>
      </div>
      <p className="g5-apoyo">
        Las cuotas de Sumied suman {euros(modelo.totalSumiedCent)} y las suscripciones de GoCardless (activas o pausadas), {euros(modelo.totalGcCent)}, contando cada cuota por un cargo (una anual, entera)
        {distinto ? ` (${conSigno(modelo.totalSumiedCent - modelo.totalGcCent)})` : ' (igual)'}. La comparación es al céntimo, por cliente y por concepto; lo que se
        ve aquí no cambia nada en GoCardless.
      </p>
      {reparto.length > 0 && reparto.reduce((t, x) => t + x.cent, 0) === modelo.totalGcCent && (
        <p className="g5-apoyo" data-prueba="reparto-gc">
          Los {euros(modelo.totalGcCent)} de GoCardless son: {reparto.map((x) => `${euros(x.cent)} ${x.texto}`).join(' + ')}. Los cargos sueltos no entran aquí.
        </p>
      )}
      {errorReparto && <p className="g5-apoyo" role="alert">No se ha podido repartir el total de GoCardless: {errorReparto}</p>}
      {bajado && <p className="g5-frase" data-tono="bien" role="status">{bajado}</p>}
      {ultima && <p className="g5-frase" data-tono="bien" role="status" data-prueba="ultima-accion">{ultima}</p>}
      {modelo.fichasDistintas.length > 0 && (
        <details className="ind-totales">
          <summary>{modelo.fichasDistintas.length} {modelo.fichasDistintas.length === 1 ? 'cliente cuyo total no coincide' : 'clientes cuyo total no coincide'}</summary>
          <table className="g5-tabla" aria-label="Clientes con el total distinto">
            <thead><tr><th scope="col">Cliente</th><th scope="col" className="g5-num">Sumied</th><th scope="col" className="g5-num">GoCardless</th><th scope="col" className="g5-num">Diferencia</th></tr></thead>
            <tbody>{modelo.fichasDistintas.map((t, i) => (
              <tr key={t.party_id ?? `x${i}`}><td>{t.party_id ? <Link to={rutaFicha(t.party_id)}>{t.cliente ?? 'Sin nombre'}</Link> : (t.cliente ?? 'Sin ficha atada')}</td>
                <td className="g5-num">{euros(t.sumied_cent)}</td><td className="g5-num">{euros(t.gc_cent)}</td><td className="g5-num">{conSigno(t.dif_cent)}</td></tr>
            ))}</tbody>
          </table>
        </details>
      )}
      {modelo.grupos.map((g) => (
        <section key={g.grupo} className="ind-grupo" aria-labelledby={`ind-g-${g.grupo}`} data-grupo={g.grupo}>
          <h3 id={`ind-g-${g.grupo}`} className="ind-grupo-titulo">{g.titulo} <span className="g5-etiqueta" data-tono={g.pendientes.length ? 'aviso' : 'bien'}>{g.pendientes.length ? g.pendientes.length : '0'}</span></h3>
          <p className="g5-apoyo">{g.explica}</p>
          {g.pendientes.length === 0 && <p className="g5-apoyo">Nada por revisar aquí.</p>}
          {g.pendientes.length > 0 && <ul className="ind-lista">{g.pendientes.map((f) => <FilaDeBandeja key={`${f.grupo}:${f.clave}`} f={f} mesTexto={mesTexto} rutaFicha={rutaFicha} acciones={acciones} servicios={servicios} alHecho={(t) => { setUltima(t); alCambiar() }} />)}</ul>}
          {g.correctas.length > 0 && (
            <>
              <button type="button" className="g4-enlace" aria-expanded={verCorrectas} onClick={() => setVerCorrectas(!verCorrectas)}>{verCorrectas ? 'Ocultar' : 'Ver'} {g.correctas.length === 1 ? 'la dada por buena' : `las ${g.correctas.length} dadas por buenas`}</button>
              {verCorrectas && <ul className="ind-lista">{g.correctas.map((f) => <FilaDeBandeja key={`${f.grupo}:${f.clave}`} f={f} mesTexto={mesTexto} rutaFicha={rutaFicha} acciones={acciones} servicios={servicios} alHecho={(t) => { setUltima(t); alCambiar() }} />)}</ul>}
            </>
          )}
        </section>
      ))}
    </section>
  )
}
