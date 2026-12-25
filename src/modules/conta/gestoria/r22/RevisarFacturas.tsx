// src/modules/conta/gestoria/r22/RevisarFacturas.tsx
//
// R22 · «Revisar las N facturas» (paso 4 de «Facturar el mes»). Pinta, no lee nada: así se prueba y se captura con
// datos inventados. Los datos los pone r21/pagina.tsx (borradores.ts, revision.ts y datos.ts) y las descargas, pdf.ts.
//   · Arriba: el total y el número de facturas (los del paso 4), «Con avisos (N)» (R23r; antes «Para mirar»), que abre la
//     lista de avisos de las que faltan por revisar (cada aviso lleva a su factura), y el avance: «Revisadas X de N».
//   · R22c · Cada factura, la de la maqueta aprobada de QBO (FacturaQbo.tsx, gemela del PDF _shared/facturaQboPdf.ts):
//     solo lo que ve el cliente. Lo del revisor (el concepto de Cegid, la serie, el texto de GoCardless de cada línea,
//     lo que hay que mirar y lo de los meses de antes) va FUERA, en el panel de al lado. El PDF de verdad, en
//     «Descargar para QBO». El logo, el de la empresa (Ajustes).
//   · R22b · En cada factura, «Está bien» (B) y «Hay un error» (E, pide una frase). Lo marcado como error sale en
//     Pendientes. Con todas revisadas y ninguna con error, «Todo correcto: QBO da el visto bueno», que escribe el visto
//     bueno del paso 4.
//   · Anterior/Siguiente (y las flechas del teclado), el buscador por cliente y el filtro (R23r: «Ver: Todas · Sin revisar ·
//     Con avisos»).
//   · R22e · En el panel, en cada línea (menos la gestión laboral), «Es suplido (sin IVA)»: una caja pequeña pide cuánto
//     es suplido (por defecto, lo cobrado en la línea) y qué es, y enseña cómo quedará la factura antes de guardar. Una
//     línea con suplido dice cuánto y qué es, con «Cambiar» y «Quitar el suplido».
//   · R22f · PR 1 · «Corregir» en cada línea sustituye a «Hay un error» (maqueta aprobada, pantalla 1, 28/11): arriba,
//     «Está bien» «o corrige la línea que esté mal»; en «Las líneas de esta factura», «Corregir» abre un menú con «El
//     servicio o el mes» (pantalla 2: el servicio, el mes y, en la laboral, los trabajadores), «Es suplido (sin IVA)» (el
//     del R22e) y «No se factura» (ya facturado, con la factura; o no es de un cliente). Cada corrección cambia la
//     factura al momento y se deshace con «Deshacer». Arriba a la derecha, «Correcciones este mes». Lo marcado antes con
//     «Hay un error» se sigue viendo. «A quién se factura» y «Que Sumied lo recuerde», en los PR siguientes.
//   · R23k · «Cambiar el cliente» en cada factura (debajo de «Está bien»): se elige el cliente nuevo y pregunta «Vas a pasar
//     esta factura de X a Y: se quita de Cegid la de X y se manda a Cegid la de Y. ¿Cambiar?». Y en el menú de cada línea,
//     «Repartir entre dos clientes»: a quién va la otra parte y cuánto (propone la mitad), con lo que se queda y lo que se
//     va antes de confirmar. Lo hace conta-cegid-mandar (cambiar.ts); aquí solo se pide y se dice lo que contestó.
//   · R23r (30/11) · Lo único pendiente es lo que falta por revisar: «Sin revisar (N)», al lado de «Revisadas X de N», y
//     el filtro «Ver: Todas · Sin revisar · Con avisos». Una factura con «Está bien» sobre su importe actual no vuelve a
//     pedir que se mire: sus avisos salen en gris en su panel («Visto por … el …») y no cuentan en «Con avisos (N)», que
//     antes era «Para mirar» y contaba los avisos de todas (revision.ts: sinRevisar, conAvisosSinRevisar, filtrarFacturas).
//   · R23u (01/12) · Se revisan TODAS las facturas del mes: detrás de las de la serie 1 van las de Contasimple (serie 3) y
//     las simplificadas (serie S) (`otras`, r23u/otrasSeries.ts), cada una con su vista y su «Está bien». Se corrigen donde
//     se deciden (Contasimple, en «Clientes y cuotas»; la simplificada, en Pendientes): aquí no llevan «Corregir» ni
//     «Cambiar el cliente». La simplificada sale sin destinatario y con su nota interna en el panel; la decidió una persona,
//     así que está «Revisada al decidir». «Todo correcto» y el avance cuentan las de todas las series.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as TeclaReact, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { euros, mesLargo } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { TITULO_AVISO, type Aviso, type Borrador, type Revision, type TipoAviso } from './borradores'
import { fraseNoSeFactura, MAX_TEXTO, mesesParaElegir, serviciosParaElegir, sumaTrabajadores, type CorreccionServicio, type NoSeFactura, type TipoCorreccion } from './correcciones'
import { CONCEPTO_LABORAL, mesDelServicio, mesDelTexto, SERVICIOS_QBO, textoPropuesto } from './lineas'
import { FacturaQbo } from './FacturaQbo'
import { MARCA_BORRADOR } from './pdf'
import { avance, conAvisosSinRevisar, estadoDe, filtrarFacturas, fraseAvance, siguienteSinRevisar, sinRevisar, type EstadoRevision, type FiltroFacturas, type Revisiones } from './revision'
import { centDeTexto, MAX_FRASE_SUPLIDO, repartirConSuplidos, type SuplidoDeLinea } from './suplidos'
import { esReparto, mitad, repartoDeLinea } from '../../../../../supabase/functions/_shared/repartoCobro'
import type { Cuenta555 } from '@/modules/conta/services/cegidService'
import { ElegirSuplido } from '../r23m/ElegirSuplido'
import { datosDeLaVista } from '../r23u/otrasSeries'
import { cuentaElegida } from '../r23m/cuentas555'
import { diaYHora } from '@/lib/fechas'

export interface PropsRevisarFacturas {
  empresa: string
  mes: string
  emisor: DatosFacturaQbo['emisor']
  /** R22c · La dirección de cada cliente (por su código de Cegid), de su ficha en Sumied, si la tiene. */
  direcciones?: ReadonlyMap<number, string[]>
  revision: Revision
  /** R23m · Las 555 de la empresa y la siguiente libre, para «No se factura › Es un suplido recibido». */
  cuentas555?: { cuentas: readonly Cuenta555[]; siguiente: string | null } | null
  /** Lo del paso 4: lo que Cegid tiene que dar. */
  paso4: { totalCent: number; facturas: number }
  alVolver: () => void
  /** Devuelven la frase de lo que ha pasado (regla 8). */
  alBajarPdf: () => Promise<string>
  alBajarExcel: () => string | Promise<string>
  /** R22b · Lo revisado de cada factura (R23u: por la clave de la factura, «<serie>|<cliente>»). */
  revisiones: Revisiones
  /** R22b · «Está bien» / «Hay un error». Devuelve la frase de la base; si falla, lanza. */
  alRevisar: (f: Borrador, estado: EstadoRevision, frase: string | null) => Promise<string>
  /** R22b · «Todo correcto: QBO da el visto bueno». Devuelve la frase de la base; si falla, lanza. */
  alTodoCorrecto: () => Promise<string>
  /** R22b · El visto bueno vivo del mes, si ya está dado. */
  vistoBueno?: { quien: string | null; at: string } | null
  /** R22b · La factura con la que se abre (la clave de un error de Pendientes). */
  inicial?: string | null
  /** R22e · «Es suplido (sin IVA)» en una línea: cuánto y qué es. Devuelve la frase de la base; si falla, lanza. */
  alSuplido?: (f: Borrador, clave: string, cent: number, frase: string) => Promise<string>
  /** R22e · «Quitar el suplido» de una línea. Devuelve la frase de la base; si falla, lanza. */
  alQuitarSuplido?: (f: Borrador, clave: string) => Promise<string>
  /** R22f · «Guardar la corrección» de una línea. Devuelve la frase de la base; si falla, lanza. */
  alCorregir?: (f: Borrador, clave: string, c: { tipo: 'servicio'; datos: CorreccionServicio } | { tipo: 'no_se_factura'; datos: NoSeFactura }) => Promise<string>
  /** R22f · «Deshacer» una corrección de una línea. Devuelve la frase de la base; si falla, lanza. */
  alDeshacer?: (f: Borrador, clave: string, tipo: TipoCorreccion) => Promise<string>
  /** R22f · Los trabajadores que Sumied ya tiene de cada cliente (por su código de Cegid), para proponerlos. */
  trabajadores?: ReadonlyMap<number, readonly string[]>
  /** R22f · «Correcciones este mes» (las de este mes y, si las hay, las del mes de antes). */
  correccionesMes?: { este: number; antes: number | null }
  /** R23k · Los clientes de Cegid, para elegir a quién se pasa una factura o una parte de un cobro. */
  clientes?: readonly { codigo: number; nombre: string | null }[]
  /** R23k · «Cambiar el cliente» de la factura. Devuelve la frase de lo hecho; si falla, lanza. */
  alCambiarCliente?: (f: Borrador, a: number) => Promise<string>
  /** R23k · «Repartir entre dos clientes» una línea: `cent` van al cliente `a`. Devuelve la frase; si falla, lanza. */
  alRepartir?: (f: Borrador, clave: string, a: number, cent: number) => Promise<string>
  /** R23n · «Lo que se factura en <mes>»: los cuatro apartados y el cuadre, arriba (con su PDF y su Excel para QBO). */
  resumen?: ReactNode
  /**
   * R23u · Las facturas de las otras series del mes, detrás de las de la serie 1: Contasimple (serie 3) y las simplificadas
   * (serie S), con la nota interna de cada simplificada y el desglose («197 de la serie 1 · 11 de Contasimple · 4 simplificadas»).
   */
  otras?: { facturas: readonly Borrador[]; notas?: ReadonlyMap<string, string>; desglose?: string } | null
}

const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`
const TIPOS: TipoAviso[] = ['suplido_no_cuadra', 'suplidos', 'sin_servicio', 'sin_trabajador', 'dos_trabajadores', 'iguales', 'iva', 'importe', 'sin_anteriores']
const pct = (x: number) => `${x.toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`
/** R23r · «Lo decidió X el 30/11 13:36.»; si X ya lleva «(decisión del …)» (una tanda), sin repetir la fecha. */
const quienDecidio = (quien: string | null, at: string) => (quien && /\(decisión del /.test(quien) ? `Lo decidió ${quien}.` : `Lo decidió ${quien ?? 'alguien'} el ${diaYHora(at)}.`)
const diaCorto = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit' }).format(new Date(iso))
type FraseVista = { tono: 'bien' | 'mal' | 'trabajando'; texto: string }

export function RevisarFacturas(p: PropsRevisarFacturas) {
  const r = p.revision
  // R23u · Todas las facturas que se revisan: las de la serie 1 y, detrás, las de las otras series.
  const otras = p.otras?.facturas
  const todas = useMemo(() => (otras?.length ? [...r.facturas, ...otras] : r.facturas), [r.facturas, otras])
  const otrasCent = (otras ?? []).reduce((t, x) => t + x.totalCent, 0)
  // A01 · La retención del IRPF del mes (persona física): la suma de la de cada factura. Sin retención no sale.
  const retencionMes = [...r.facturas, ...(otras ?? [])].reduce((t, x) => t + (x.retencion?.cent ?? 0), 0)
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FiltroFacturas>('todas')
  const [verMirar, setVerMirar] = useState(false)
  const [actual, setActual] = useState<string | null>((p.inicial && todas.some((x) => x.clave === p.inicial) ? p.inicial : null) ?? todas[0]?.clave ?? null)
  const [frase, setFrase] = useState<FraseVista | null>(null)
  // R22b · Lo que contestó la base al revisar y si está guardando. R22f · «Hay un error» ya no se escribe: se corrige.
  const [verFuera, setVerFuera] = useState(false)
  // RET1 · «Suscripciones a bajar en GoCardless»: abierta o no, y lo que bajan en total.
  const [verBajar, setVerBajar] = useState(false)
  const aBajar = r.aBajar ?? []
  const bajanCent = aBajar.reduce((t, x) => t + x.cobradoCent - x.netoCent, 0)
  const [fraseRevision, setFraseRevision] = useState<FraseVista | null>(null)
  const [fraseVisto, setFraseVisto] = useState<FraseVista | null>(null)
  // R23k · «Cambiar el cliente»: la caja abierta y lo que contestó.
  const [cambiando, setCambiando] = useState(false)
  const [fraseCambio, setFraseCambio] = useState<FraseVista | null>(null)
  const ocupado = fraseRevision?.tono === 'trabajando' || fraseVisto?.tono === 'trabajando' || fraseCambio?.tono === 'trabajando'
  const vistas = useMemo(() => filtrarFacturas(todas, p.revisiones, filtro, busqueda), [todas, p.revisiones, filtro, busqueda])
  const i = Math.max(0, vistas.findIndex((f) => f.clave === actual))
  const f: Borrador | null = vistas[i] ?? null
  const av = avance(todas, p.revisiones)
  // R23r · Lo pendiente: las que faltan por revisar y, de ellas, las que tienen avisos (las revisadas ya no cuentan).
  const pendientes = sinRevisar(todas, p.revisiones)
  const conAvisos = conAvisosSinRevisar(todas, p.revisiones)
  const avisosPendientes = conAvisos.flatMap((x) => x.avisos)
  const estado = f ? estadoDe(f, p.revisiones) : null
  const ir = (k: number) => {
    const x = vistas[Math.min(vistas.length - 1, Math.max(0, k))]
    if (x && x.clave !== actual) { setActual(x.clave); setFraseRevision(null) }
  }
  // Después de «Está bien», a la siguiente que falta por revisar entre las que se ven (detrás y, si no, delante). Si no
  // queda ninguna: con «Sin revisar» o «Con avisos», la lista se queda vacía y lo dice; con «Todas», a la siguiente.
  const irSiguienteSinRevisar = (desde: Borrador) => {
    const k = siguienteSinRevisar(vistas, p.revisiones, desde.clave)
    if (k) { setActual(k); return }
    if (filtro === 'todas') { const j = vistas.findIndex((x) => x.clave === desde.clave); ir(j + 1) }
    else setActual(null)
  }
  const verFiltro = (x: FiltroFacturas) => { setFiltro(x); setFraseRevision(null); if (x !== 'todas') setActual(null) }

  const cambiarCliente = async (a: number) => {
    if (!f || !p.alCambiarCliente || ocupado) return
    const de = f
    setFraseCambio({ tono: 'trabajando', texto: 'Cambiando el cliente: quitando de Cegid la de antes y mandando la nueva…' })
    try {
      const dicho = await p.alCambiarCliente(de, a)
      setCambiando(false); setBusqueda(''); setFiltro('todas'); setActual(`${de.serie}|${a}`); setFraseRevision(null)
      setFraseCambio({ tono: 'bien', texto: dicho })
    } catch (e) { setFraseCambio({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
  }
  const revisar = async (que: EstadoRevision) => {
    if (!f || ocupado) return
    setFraseRevision({ tono: 'trabajando', texto: 'Apuntando…' })
    try {
      const dicho = await p.alRevisar(f, que, null)
      if (que === 'bien') irSiguienteSinRevisar(f)
      setFraseRevision({ tono: 'bien', texto: `${f.cliente.nombre}: ${dicho.replace(/^Apuntado: /, '')}` })
    } catch (e) { setFraseRevision({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
  }
  const darVistoBueno = async () => {
    if (!puedeVisto || ocupado) return
    setFraseVisto({ tono: 'trabajando', texto: 'Apuntando el visto bueno de QBO…' })
    try { setFraseVisto({ tono: 'bien', texto: await p.alTodoCorrecto() }) }
    catch (e) { setFraseVisto({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
  }

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowRight') { e.preventDefault(); ir(i + 1) }
      if (e.key === 'ArrowLeft') { e.preventDefault(); ir(i - 1) }
      if (e.key === 'b' || e.key === 'B') { e.preventDefault(); void revisar('bien') }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const cuadra = r.totalCent === p.paso4.totalCent && r.numero === p.paso4.facturas
  // «Todo correcto» solo con todas revisadas y bien, y lo revisado igual a lo del paso 4 (sin ninguna que no cuadre).
  const puedeVisto = av.todasBien && cuadra && !r.noCuadran.length
  const porTipo = (t: TipoAviso) => avisosPendientes.filter((a) => a.tipo === t)
  const nombreDe = (clave: string) => todas.find((x) => x.clave === clave)?.cliente
  // R23u · La serie 1 se corrige aquí; Contasimple y las simplificadas, donde se deciden.
  const deLaSerie1 = f?.serie === '1'
  const abrir = (a: Pick<Aviso, 'factura'>) => { setFiltro('todas'); setBusqueda(''); setActual(a.factura); setVerMirar(false); setVerFuera(false); setVerBajar(false); setFraseRevision(null) }
  const bajar = async (que: 'pdf' | 'excel') => {
    setFrase({ tono: 'trabajando', texto: que === 'pdf' ? `Preparando el PDF de las ${r.facturas.length} facturas…` : 'Preparando el Excel…' })
    try { setFrase({ tono: 'bien', texto: que === 'pdf' ? await p.alBajarPdf() : await p.alBajarExcel() }) }
    catch (e) { setFrase({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
  }

  return (
    <div className="r22" data-pantalla="revisar-facturas">
      <div className="r21-arriba">
        <span>Clientes › Facturar el mes · {p.empresa}</span>
        <button type="button" className="r22-volver" data-prueba="volver" onClick={p.alVolver}>← Volver al paso 4</button>
      </div>
      <div className="r22-cabecera">
        <h1 className="r21-titulo r22-titulo">Revisar las facturas de {mesLargo(p.mes).toLowerCase()}</h1>
        {p.correccionesMes && (
          <div className="r22-contador" data-prueba="correcciones-mes">
            <span>Correcciones este mes</span>
            <strong data-prueba="correcciones-este">{p.correccionesMes.este.toLocaleString('es-ES')}</strong>
            {p.correccionesMes.antes != null && p.correccionesMes.antes > 0 && <span className="r22-contador-antes" data-prueba="correcciones-antes">{mesLargo(mesDelServicio(p.mes)).split(' de ')[0].toLowerCase()}: {p.correccionesMes.antes.toLocaleString('es-ES')}</span>}
          </div>
        )}
      </div>
      {p.resumen}
      <p className="r21-intro">Así quedarán las facturas cuando Sumied las emita. Si una línea está mal, pulsa «Corregir» a su lado: la factura cambia al momento. Los avisos para QBO van en ámbar, en el panel de al lado: no salen en la factura del cliente. Cuando una factura está bien, sus avisos quedan vistos.</p>

      <div className="r22-barra" data-prueba="barra">
        <div className="r22-cifras">
          <div><span>Total</span><strong data-prueba="total">{euros(p.paso4.totalCent + otrasCent)}</strong></div>
          {retencionMes > 0 && <div data-prueba="retencion-mes"><span>Retención IRPF 15 %</span><strong>−{euros(retencionMes)}</strong></div>}
          <div><span>Facturas</span><strong data-prueba="numero">{(p.paso4.facturas + (otras?.length ?? 0)).toLocaleString('es-ES')}</strong>
            {p.otras?.desglose && otras?.length ? <span className="r23u-desglose" data-prueba="desglose">{p.otras.desglose}</span> : null}</div>
          {r.fuera.length > 0 && (
            <button type="button" className="r22-fuera-boton" data-prueba="no-se-factura" aria-expanded={verFuera} onClick={() => setVerFuera((x) => !x)}>
              <span>No se factura</span><strong>{euros(r.fueraCent)}</strong><span>{n(r.fuera.length, 'línea', 'líneas')} · se factura {euros(p.paso4.totalCent + otrasCent - r.fueraCent)}</span>
            </button>
          )}
          {aBajar.length > 0 && (
            <button type="button" className="r22-fuera-boton" data-prueba="a-bajar" aria-expanded={verBajar} title="Clientes que en su ficha llevan la retención del 15 % y se les cobró sin ella"
              onClick={() => setVerBajar((x) => !x)}>
              <span>A bajar en GoCardless</span><strong>−{euros(bajanCent)}</strong><span>{n(aBajar.length, 'suscripción', 'suscripciones')} sin su retención</span>
            </button>
          )}
          {conAvisos.length > 0 && (
            <button type="button" className="r22-mirar" data-prueba="con-avisos" aria-expanded={verMirar} data-hay="si" title="Avisos para QBO; no salen en la factura del cliente"
              onClick={() => setVerMirar((x) => !x)}>Con avisos ({conAvisos.length.toLocaleString('es-ES')})</button>
          )}
        </div>
        <div className="r22-descargas">
          <button type="button" className="r21-boton" data-prueba="bajar-pdf" disabled={frase?.tono === 'trabajando' || !r.facturas.length} onClick={() => void bajar('pdf')}>Descargar para QBO (PDF)</button>
          <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-excel" disabled={frase?.tono === 'trabajando' || !r.facturas.length} onClick={() => void bajar('excel')}>Excel</button>
        </div>
        <div className="r22-avance" data-prueba="avance" data-estado={av.todasBien ? 'bien' : av.conError ? 'error' : undefined}>
          <div className="r22-avance-fila">
            <strong data-prueba="avance-texto">{fraseAvance(av)}</strong>
            <button type="button" className="r22-sin-revisar" data-prueba="sin-revisar" data-quedan={pendientes.length ? 'si' : 'no'} aria-pressed={filtro === 'sin_revisar'}
              onClick={() => verFiltro(filtro === 'sin_revisar' ? 'todas' : 'sin_revisar')}>
              {pendientes.length ? `Sin revisar (${pendientes.length.toLocaleString('es-ES')})` : 'No queda ninguna sin revisar'}</button>
            <div className="r22-avance-barra" role="progressbar" aria-label="Facturas revisadas" aria-valuemin={0} aria-valuemax={av.total} aria-valuenow={av.revisadas}>
              <span style={{ width: `${av.total ? (100 * av.revisadas) / av.total : 0}%` }} />
            </div>
          </div>
          {av.conError > 0 && <p className="r22-avance-nota" data-prueba="hay-errores">Marcadas con «Hay un error» antes de poder corregir: {av.conError === 1 ? 'La factura con error sale' : `Las ${av.conError} facturas con error salen`} en Pendientes. Hasta que se corrijan, QBO no puede dar el visto bueno.</p>}
          {puedeVisto && (
            <div className="r22-todo-correcto" data-prueba="todo-correcto">
              <span>Las {n(av.total, 'factura está bien', 'facturas están bien')}.{p.vistoBueno ? ` El visto bueno ya está dado: ${p.vistoBueno.quien ? `${p.vistoBueno.quien}, ` : ''}el ${diaYHora(p.vistoBueno.at)}.` : ''}</span>
              <button type="button" className="r21-boton" data-tipo="bien" data-prueba="dar-visto-bueno" disabled={ocupado} onClick={() => void darVistoBueno()}>
                Todo correcto: QBO da el visto bueno</button>
            </div>
          )}
          {fraseVisto && <p className="r21-frase" role="status" data-prueba="frase-visto-bueno" data-tono={fraseVisto.tono === 'trabajando' ? undefined : fraseVisto.tono}>{fraseVisto.texto}</p>}
        </div>
        {!cuadra && <p className="r21-frase" data-tono="mal" data-prueba="no-cuadra-paso4">Lo que se revisa aquí ({euros(r.totalCent)} en {n(r.numero, 'factura', 'facturas')}) no es lo del paso 4: vuelve a abrir la pantalla.</p>}
        {r.noCuadran.length > 0 && (
          <div className="r22-no-cuadran" data-prueba="no-cuadran" role="alert">
            <strong>{n(r.noCuadran.length, 'factura no se enseña', 'facturas no se enseñan')} porque no cuadra{r.noCuadran.length === 1 ? '' : 'n'} al céntimo con lo mandado a Cegid:</strong>
            <ul>{r.noCuadran.map((x) => <li key={x.clave}>{x.nombre ?? `Cliente ${x.cliente}`} ({x.cliente}), {euros(x.mandadoCent)}: {x.porque}</li>)}</ul>
          </div>
        )}
        {frase && <p className="r21-frase" role="status" data-prueba="frase-bajar" data-tono={frase.tono === 'trabajando' ? undefined : frase.tono}>{frase.texto}</p>}
      </div>

      {verFuera && r.fuera.length > 0 && (
        <div className="r22-lista r22-lista-fuera" data-prueba="lista-no-se-factura">
          <p className="r22-lista-nota">{n(r.fuera.length, 'línea no se factura', 'líneas no se facturan')}: salen de la factura y del total facturado, cada una con su motivo. Pulsa una para ir a su factura y deshacerlo.</p>
          <ul>{r.fuera.map((x) => {
            const c = nombreDe(x.factura)
            return <li key={x.linea.gcCobroId}><button type="button" className="r22-aviso" data-prueba="fuera" onClick={() => abrir(x)}>
              <strong>{c?.nombre} ({c?.codigo})</strong> {euros(x.linea.totalCent)} · «{x.linea.texto}» · {fraseNoSeFactura(x.linea.noSeFactura)}</button></li>
          })}</ul>
        </div>
      )}

      {verBajar && aBajar.length > 0 && (
        <div className="r22-lista r22-lista-fuera" data-prueba="lista-a-bajar">
          <p className="r22-lista-nota">Suscripciones a bajar en GoCardless: {n(aBajar.length, 'línea se cobró', 'líneas se cobraron')} sin la retención del 15 % que el cliente lleva en su ficha. Este mes se facturan como se cobraron; baja cada suscripción al neto para que el mes que viene se cobre bien. Pulsa una para ir a su factura.</p>
          <ul>{aBajar.map((x) => (
            <li key={x.gcCobroId}><button type="button" className="r22-aviso" data-prueba="a-bajar-linea" onClick={() => abrir(x)}>
              <strong>{x.cliente.nombre} ({x.cliente.codigo})</strong> «{x.texto}» · se cobró {euros(x.cobradoCent)} → <strong>{euros(x.netoCent)}</strong>{x.origen ? ` · ${x.origen.startsWith('tpv:') ? 'con tarjeta' : 'por el banco'}` : ''}</button></li>
          ))}</ul>
        </div>
      )}

      {verMirar && conAvisos.length > 0 && (
        <div className="r22-lista" data-prueba="lista-mirar">
          <p className="r22-lista-nota">{n(avisosPendientes.length, 'aviso', 'avisos')} en {n(conAvisos.length, 'factura sin revisar', 'facturas sin revisar')}. Pulsa uno para ir a su factura. Los de las facturas que ya están bien no salen aquí.</p>
          {TIPOS.filter((t) => porTipo(t).length).map((t) => (
            <details key={t} className="r22-grupo" data-tipo={t} open>
              <summary><span>{TITULO_AVISO[t]}</span><span className="r22-cuenta">{porTipo(t).length}</span></summary>
              <ul>{porTipo(t).map((a, k) => {
                const c = nombreDe(a.factura)
                return <li key={`${a.factura}-${k}`}><button type="button" className="r22-aviso" data-prueba="aviso" data-tipo={t} onClick={() => abrir(a)}>
                  <strong>{c?.nombre} ({c?.codigo})</strong> {a.texto}</button></li>
              })}</ul>
            </details>
          ))}
        </div>
      )}

      <div className="r22-navegar" data-prueba="navegar">
        <button type="button" className="r21-accion" data-prueba="anterior" disabled={i <= 0 || !f} onClick={() => ir(i - 1)} aria-label="Factura anterior">← Anterior</button>
        <span className="r22-cual" data-prueba="cual">{f ? `Factura ${i + 1} de ${vistas.length}` : 'Ninguna factura'}</span>
        <button type="button" className="r21-accion" data-prueba="siguiente" disabled={i >= vistas.length - 1 || !f} onClick={() => ir(i + 1)} aria-label="Factura siguiente">Siguiente →</button>
        <input className="r22-buscar" type="search" aria-label="Buscar cliente" placeholder="Buscar cliente: nombre, código o NIF" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        <div className="r22-filtro" role="group" aria-label="Qué facturas ver" data-prueba="filtro">
          <span>Ver:</span>
          <button type="button" aria-pressed={filtro === 'todas'} data-prueba="filtro-todas" onClick={() => verFiltro('todas')}>Todas ({todas.length.toLocaleString('es-ES')})</button>
          <button type="button" aria-pressed={filtro === 'sin_revisar'} data-prueba="filtro-sin-revisar" onClick={() => verFiltro('sin_revisar')}>Sin revisar ({pendientes.length.toLocaleString('es-ES')})</button>
          <button type="button" aria-pressed={filtro === 'con_avisos'} data-prueba="filtro-con-avisos" title="Avisos para QBO; no salen en la factura del cliente" onClick={() => verFiltro('con_avisos')}>Con avisos ({conAvisos.length.toLocaleString('es-ES')})</button>
        </div>
      </div>
      <p className="r22-teclas">Con el teclado: ← y → para cambiar de factura y <kbd>B</kbd> si está bien.</p>

      {f ? (
        <div className="r22-trabajo">
          {f.lineas.length > 0
            ? <FacturaQbo d={datosDeLaVista(f, p.emisor, p.direcciones?.get(f.cliente.codigo) ?? [])} etiqueta={f.serie === 'S' ? 'Factura simplificada borrador, sin destinatario' : `Factura borrador de ${f.cliente.nombre}`} />
            : <div className="r22-no-se-emite" data-prueba="no-se-emite"><strong>Esta factura no se emite.</strong> Ninguna de sus líneas se factura: lo dice cada una en el panel de al lado. Para que vuelva, pulsa «Deshacer» en la línea.</div>}
          <aside className="r22-panel" data-prueba="panel-revisor" aria-label="Para el revisor">
          {estado && (
            <div className="r22-revisar" data-prueba="revisar-factura" data-estado={estado.que}>
              <div className="r22-revisar-estado" data-prueba="estado-factura">
                {estado.que === 'sin_revisar' && <span>Sin revisar.</span>}
                {estado.que === 'bien' && !estado.porDecision && <span><strong>Está bien.</strong> Lo dijo {estado.quien ?? 'alguien'} el {diaYHora(estado.at)}.</span>}
                {estado.que === 'bien' && estado.porDecision && <span data-prueba="revisada-al-decidir"><strong>Revisada al decidir:</strong> {estado.porDecision.replace(/^Revisada al decidir:\s*/, '')}. {quienDecidio(estado.quien, estado.at)}</span>}
                {estado.que === 'error' && <span><strong>Hay un error:</strong> «{estado.frase}». Lo dijo {estado.quien ?? 'alguien'} el {diaYHora(estado.at)}. Está en Pendientes.</span>}
                {estado.que === 'cambiada' && (estado.porSuplido
                  ? <span><strong>Ha cambiado:</strong> después de revisarla se marcó o se quitó un suplido. Vuelve a mirarla.</span>
                  : estado.porCorreccion ? <span><strong>Ha cambiado:</strong> después de revisarla se corrigió una línea. Vuelve a mirarla.</span>
                  : <span><strong>Ha cambiado:</strong> se revisó con {euros(estado.antesCent)} y ahora es {euros(f.totalCent)}. Vuelve a mirarla.</span>)}
              </div>
              {f.serie !== '1' && <p className="r23u-serie" data-prueba="serie-factura">{f.serie === 'S'
                ? 'Factura simplificada (serie S), sin destinatario. Se decide en Pendientes, con «Factura simplificada»; se emite aparte, en el paso 4.'
                : 'Factura de Contasimple (serie 3). Se emite con las demás en el paso 4. Si es de otro cliente, se cambia en «Clientes y cuotas».'}</p>}
              {f.serie === 'S' && p.otras?.notas?.get(f.clave) && (
                <p className="r23u-nota" data-prueba="nota-simplificada"><strong>Nota interna de QBO</strong> (no sale en la factura): {p.otras.notas.get(f.clave)}</p>
              )}
              {!(f.serie === 'S' && estado.que === 'bien') && (
                <div className="r22-revisar-botones">
                  <button type="button" className="r21-boton" data-tipo="bien" data-prueba="esta-bien" disabled={ocupado} onClick={() => void revisar('bien')}>Está bien <kbd>B</kbd></button>
                  {deLaSerie1 && <span className="r22-o-corrige">o corrige la línea que esté mal</span>}
                </div>
              )}
              {fraseRevision && <p className="r21-frase" role="status" data-prueba="frase-revision" data-tono={fraseRevision.tono === 'trabajando' ? undefined : fraseRevision.tono}>{fraseRevision.texto}</p>}
              {p.alCambiarCliente && deLaSerie1 && (
                <div className="r22-cambiar-cliente">
                  <button type="button" className="r21-accion" data-prueba="cambiar-cliente" disabled={ocupado} onClick={() => { setCambiando(true); setFraseCambio(null) }}>Cambiar el cliente</button>
                  <span className="r22-o-corrige">si esta factura es de otro cliente</span>
                </div>
              )}
              {fraseCambio && !cambiando && <p className="r21-frase" role="status" data-prueba="frase-cambio" data-tono={fraseCambio.tono === 'trabajando' ? undefined : fraseCambio.tono}>{fraseCambio.texto}</p>}
            </div>
          )}
          {cambiando && f && (
            <CajaCambiarCliente f={f} clientes={p.clientes ?? []} ocupado={ocupado} frase={fraseCambio}
              cerrar={() => { if (!ocupado) { setCambiando(false); setFraseCambio(null) } }} cambiar={(a) => void cambiarCliente(a)} />
          )}
            <Revisor key={f.clave} f={f} mes={p.mes} cuentas555={p.cuentas555} trabajadores={p.trabajadores?.get(f.cliente.codigo) ?? []}
              alSuplido={deLaSerie1 ? p.alSuplido : undefined} alQuitarSuplido={deLaSerie1 ? p.alQuitarSuplido : undefined}
              alCorregir={deLaSerie1 ? p.alCorregir : undefined} alDeshacer={deLaSerie1 ? p.alDeshacer : undefined}
              clientes={p.clientes ?? []} alRepartir={deLaSerie1 ? p.alRepartir : undefined} visto={estado?.que === 'bien' ? { quien: estado.quien, at: estado.at } : null} />
          </aside>
        </div>
      ) : <div className="r22-vacia" data-prueba="sin-resultados">
          <p className="r21-frase" data-tono={!busqueda && filtro !== 'todas' ? 'bien' : undefined}>{busqueda
            ? `Ningún cliente con «${busqueda}»${filtro === 'sin_revisar' ? ' entre las que faltan por revisar' : filtro === 'con_avisos' ? ' entre las que tienen avisos' : ''}.`
            : filtro === 'sin_revisar' ? 'No queda ninguna sin revisar.' : filtro === 'con_avisos' ? 'No queda ninguna con avisos sin revisar.' : 'No hay facturas.'}</p>
          {fraseRevision && fraseRevision.tono !== 'trabajando' && <p className="r21-frase" role="status" data-prueba="frase-revision" data-tono={fraseRevision.tono}>{fraseRevision.texto}</p>}
          {filtro !== 'todas' && <button type="button" className="r21-accion" data-prueba="ver-todas" onClick={() => verFiltro('todas')}>Ver todas las facturas</button>}
        </div>}
    </div>
  )
}

const ORIGEN = (o: string | null) => (o == null ? 'GoCardless' : o.startsWith('tpv:') ? 'Con tarjeta' : 'Por el banco')
const COBRO = (o: string | null) => (o == null ? 'cobro por GoCardless' : o.startsWith('tpv:') ? 'cobro con tarjeta' : 'cobro por el banco')
const VIENE = (o: string | null) => (o == null ? 'Así viene de GoCardless' : o.startsWith('tpv:') ? 'Así viene del cobro con tarjeta' : 'Así viene del banco')
type Linea = Borrador['lineas'][number]
type Correccion = Parameters<NonNullable<PropsRevisarFacturas['alCorregir']>>[2]
/** Qué caja está abierta y de qué línea. */
type Abierta = { clave: string; que: 'menu' | 'servicio' | 'texto' | 'suplido' | 'no_se_factura' | 'repartir' } | null

/**
 * R22c · Lo que mira el revisor de QBO y NO sale en la factura: lo que hay que mirar y, de cada línea, cómo sale en la
 * factura, su concepto de Cegid, la serie y el texto original de GoCardless (o del banco).
 * R22f · «Las líneas de esta factura», como la maqueta aprobada (pantalla 1): cada línea con «Corregir», que abre el menú
 * («El servicio o el mes», «Es suplido (sin IVA)», «No se factura»); lo corregido, con «Deshacer». Las que no se facturan,
 * al final, con su motivo.
 */
function Revisor({ f, mes, trabajadores, alSuplido, alQuitarSuplido, alCorregir, alDeshacer, clientes, alRepartir, cuentas555, visto }: {
  f: Borrador; mes: string; trabajadores: readonly string[]
  alSuplido?: PropsRevisarFacturas['alSuplido']; alQuitarSuplido?: PropsRevisarFacturas['alQuitarSuplido']
  alCorregir?: PropsRevisarFacturas['alCorregir']; alDeshacer?: PropsRevisarFacturas['alDeshacer']
  clientes: readonly { codigo: number; nombre: string | null }[]; alRepartir?: PropsRevisarFacturas['alRepartir']
  cuentas555?: PropsRevisarFacturas['cuentas555']
  /** R23r · La factura está bien con su importe actual: sus avisos ya están vistos (en gris, sin contar). */
  visto?: { quien: string | null; at: string } | null
}) {
  const [abierta, setAbierta] = useState<Abierta>(null)
  // Lo que contestó la base, en la línea que lo pidió.
  const [frase, setFrase] = useState<{ clave: string } & FraseVista | null>(null)
  const ocupado = frase?.tono === 'trabajando'
  const comoSale = new Map<string, string>()
  const deTrabajadores = new Map<string, { nombre: string; cent: number }[]>()
  for (const x of f.filas) {
    const t = `${x.fila.nombre}${x.fila.mes ? ` · ${x.fila.mes}` : ''}`
    if (x.fila.tipo === 'linea') comoSale.set(x.claves[0], t)
    else {
      // R22d · Una línea partida en N trabajadores: los N nombres, en el orden de la factura.
      const ts = x.fila.trabajadores
      const nombres = new Map<string, string[]>()
      x.claves.forEach((k, j) => {
        nombres.set(k, [...(nombres.get(k) ?? []), ts[j]?.nombre ?? ''])
        deTrabajadores.set(k, [...(deTrabajadores.get(k) ?? []), { nombre: ts[j]?.nombre ?? '', cent: ts[j]?.importeCent ?? 0 }])
      })
      for (const [k, ns] of nombres) comoSale.set(k, `${t} › ${ns.join(' · ')}`)
    }
  }
  const partidas = Object.assign({}, ...f.filas.map((x) => x.partidas ?? {})) as Record<string, number>
  const deLinea = (i: number) => f.avisos.filter((a) => a.linea === i)
  // En el orden de la factura.
  const orden = [...new Set(f.filas.flatMap((x) => x.claves))]
  const lineas = f.lineas.map((l, i) => ({ l, i })).sort((a, b) => orden.indexOf(a.l.gcCobroId) - orden.indexOf(b.l.gcCobroId))
  const hacer = async (clave: string, trabajando: string, que: () => Promise<string>) => {
    setFrase({ clave, tono: 'trabajando', texto: trabajando })
    try { const dicho = await que(); setAbierta(null); setFrase({ clave, tono: 'bien', texto: dicho }) }
    catch (e) { setFrase({ clave, tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
  }
  const corregir = (clave: string, c: Correccion) => (alCorregir ? hacer(clave, 'Apuntando la corrección…', () => alCorregir(f, clave, c)) : Promise.resolve())
  const deshacer = (clave: string, tipo: TipoCorreccion) => (alDeshacer ? hacer(clave, 'Deshaciendo…', () => alDeshacer(f, clave, tipo)) : Promise.resolve())
  const fraseDe = (clave: string) => (frase?.clave === clave ? <p className="r21-frase" role="status" data-prueba="frase-correccion" data-tono={frase.tono === 'trabajando' ? undefined : frase.tono}>{frase.texto}</p> : null)
  const puedeCorregir = !!alCorregir && !!alDeshacer
  return (
    <>
      {f.avisos.length > 0 && (
        <div className="r22-panel-caja r22-avisos" data-prueba="avisos-factura" data-visto={visto ? 'si' : undefined}>
          <h2>{visto ? 'Avisos ya vistos' : 'Avisos para QBO en esta factura'}</h2>
          {visto && <p className="r22-panel-nota" data-prueba="avisos-vistos">Visto por {visto.quien && /\(decisión del /.test(visto.quien) ? visto.quien : `${visto.quien ?? 'alguien'} el ${diaCorto(visto.at)}`}. No hace falta volver a mirarlos.</p>}
          <ul>{f.avisos.map((a, k) => <li key={k}><span className="r22-chip">{TITULO_AVISO[a.tipo]}</span> {a.texto}</li>)}</ul>
          {f.avisos.some((a) => a.tipo === 'importe') && <p className="r22-panel-nota" data-prueba="antes">Antes: {f.anteriores.map((a) => `${mesLargo(a.mes).split(' de ')[0].toLowerCase()} ${euros(a.totalCent)}`).join(' · ')}</p>}
        </div>
      )}
      <div className="r22-panel-caja" data-prueba="revisor">
        <h2>Las líneas de esta factura</h2>
        <p className="r22-panel-nota">{MARCA_BORRADOR}. Esto no sale en la factura del cliente.</p>
        <ul className="r22-origen">
          {lineas.map(({ l, i }) => {
            const avisos = deLinea(i)
            const menu = abierta?.clave === l.gcCobroId && abierta.que === 'menu'
            return (
              <li key={l.gcCobroId} data-prueba="origen-linea" data-marca={avisos.length && !visto ? 'si' : undefined}>
                <div className="r22-linea-cabeza">
                  <div className="r22-linea-que">
                    <div className="r22-origen-nombre">{comoSale.get(l.gcCobroId) ?? l.texto}</div>
                    {avisos.length > 0 && <div className="r22-origen-aviso" data-prueba="aviso-linea" data-visto={visto ? 'si' : undefined}>{TITULO_AVISO[avisos[0].tipo]} · {COBRO(l.origen)} de {euros(l.totalCent)}</div>}
                    <div className="r22-origen-dato">{ORIGEN(l.origen)}: «<span className="r22-origen-texto" data-prueba="texto">{l.texto}</span>»</div>
                    <div className="r22-origen-dato r22-origen-cegid" data-prueba="concepto">Concepto de Cegid {l.concepto.codigo}{l.concepto.nombre ? ` · ${l.concepto.nombre}` : ''} · serie {f.serie}{l.ivaPct !== 21 ? ` · IVA ${pct(l.ivaPct)}` : ''}</div>
                  </div>
                  {puedeCorregir && (
                    <button type="button" className="r22-corregir" data-prueba="corregir" data-abierto={menu ? 'si' : undefined} aria-expanded={menu} aria-haspopup="menu" disabled={ocupado}
                      onClick={() => { setAbierta(menu ? null : { clave: l.gcCobroId, que: 'menu' }); setFrase(null) }}>{menu ? 'Corregir ▾' : 'Corregir'}</button>
                  )}
                </div>
                {partidas[l.gcCobroId] > 1 && <div className="r22-partida" data-prueba="partida">Partida en {partidas[l.gcCobroId]} trabajadores</div>}
                {menu && (
                  <div className="r22-menu" role="menu" data-prueba="menu-corregir" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setAbierta(null) } }}>
                    <button type="button" role="menuitem" data-prueba="corregir-servicio" onClick={() => setAbierta({ clave: l.gcCobroId, que: 'servicio' })}>
                      <strong>El servicio o el mes</strong><span>Otro nombre, otro mes o partir por trabajadores</span></button>
                    {!l.laboral && (
                      <button type="button" role="menuitem" data-prueba="anadir-texto" onClick={() => setAbierta({ clave: l.gcCobroId, que: 'texto' })}>
                        <strong>Añadir un texto</strong><span>Sale en la factura del cliente, junto al servicio</span></button>
                    )}
                    {alSuplido && alQuitarSuplido && !l.laboral && (
                      <button type="button" role="menuitem" data-prueba="es-suplido" onClick={() => setAbierta({ clave: l.gcCobroId, que: 'suplido' })}>
                        <strong>Es suplido (sin IVA)</strong><span>Notaría, registro, tasas… todo o una parte</span></button>
                    )}
                    <button type="button" role="menuitem" data-prueba="corregir-no-se-factura" onClick={() => setAbierta({ clave: l.gcCobroId, que: 'no_se_factura' })}>
                      <strong>No se factura</strong><span>Ya estaba facturado o no es de un cliente</span></button>
                    {alRepartir && !esReparto(l.gcCobroId) && (
                      <button type="button" role="menuitem" data-prueba="repartir" onClick={() => setAbierta({ clave: l.gcCobroId, que: 'repartir' })}>
                        <strong>Repartir entre dos clientes</strong><span>Un solo cobro que pagan dos clientes: una parte va a la factura del otro</span></button>
                    )}
                  </div>
                )}
                {esReparto(l.gcCobroId) && <div className="r22-partida" data-prueba="parte-repartida">Parte de un cobro repartido con otro cliente</div>}
                {abierta?.clave === l.gcCobroId && abierta.que === 'repartir' && alRepartir && (
                  <CajaRepartir f={f} l={l} clientes={clientes} ocupado={ocupado} frase={frase?.clave === l.gcCobroId && frase.tono === 'mal' ? frase.texto : null}
                    cerrar={() => setAbierta(null)} repartir={(a, cent) => hacer(l.gcCobroId, 'Repartiendo: cambiando la línea en Cegid y mandando la del otro cliente…', () => alRepartir(f, l.gcCobroId, a, cent))} />
                )}
                {l.correccion?.texto && (
                  <div className="r22-corregido" data-prueba="texto-de-la-linea">
                    <span><strong>{l.correccion.enLugarDelNombre ? 'La línea dice:' : 'Texto en la factura:'}</strong> «{l.correccion.texto}»</span>
                    <span className="r22-suplido-botones">
                      <button type="button" className="r21-accion" data-prueba="cambiar-texto" disabled={ocupado} onClick={() => setAbierta({ clave: l.gcCobroId, que: 'texto' })}>Cambiar</button>
                    </span>
                  </div>
                )}
                {l.correccion && (
                  <div className="r22-corregido" data-prueba="servicio-corregido">
                    <span><strong>Corregido:</strong> {fraseServicio(l, comoSale.get(l.gcCobroId))}</span>
                    <span className="r22-suplido-botones">
                      {!soloTexto(l.correccion) && <button type="button" className="r21-accion" data-prueba="cambiar-servicio" disabled={ocupado} onClick={() => setAbierta({ clave: l.gcCobroId, que: 'servicio' })}>Cambiar</button>}
                      <button type="button" className="r21-accion" data-prueba="deshacer-servicio" disabled={ocupado} onClick={() => void deshacer(l.gcCobroId, 'servicio')}>Deshacer</button>
                    </span>
                  </div>
                )}
                {alSuplido && alQuitarSuplido && !l.laboral && (
                  <Suplido f={f} l={l} abierto={abierta?.clave === l.gcCobroId && abierta.que === 'suplido'} ocupado={ocupado}
                    abrir={() => { setAbierta({ clave: l.gcCobroId, que: 'suplido' }); setFrase(null) }} cerrar={() => setAbierta(null)}
                    guardar={(cent, texto) => hacer(l.gcCobroId, 'Apuntando el suplido…', () => alSuplido(f, l.gcCobroId, cent, texto))}
                    quitar={() => hacer(l.gcCobroId, 'Quitando el suplido…', () => alQuitarSuplido(f, l.gcCobroId))} />
                )}
                {abierta?.clave === l.gcCobroId && abierta.que === 'servicio' && (
                  <CajaServicio f={f} l={l} mes={mes} actuales={deTrabajadores.get(l.gcCobroId) ?? null} propuestos={trabajadores} ocupado={ocupado}
                    frase={frase?.clave === l.gcCobroId && frase.tono === 'mal' ? frase.texto : null}
                    cerrar={() => setAbierta(null)} guardar={(datos) => corregir(l.gcCobroId, { tipo: 'servicio', datos })} />
                )}
                {abierta?.clave === l.gcCobroId && abierta.que === 'texto' && (
                  <CajaTexto f={f} l={l} servicio={(comoSale.get(l.gcCobroId) ?? '').split(' · ')[0]} ocupado={ocupado}
                    frase={frase?.clave === l.gcCobroId && frase.tono === 'mal' ? frase.texto : null} cerrar={() => setAbierta(null)}
                    guardar={(datos) => (datos ? corregir(l.gcCobroId, { tipo: 'servicio', datos }) : deshacer(l.gcCobroId, 'servicio'))} />
                )}
                {abierta?.clave === l.gcCobroId && abierta.que === 'no_se_factura' && (
                  <CajaNoSeFactura f={f} l={l} ocupado={ocupado} frase={frase?.clave === l.gcCobroId && frase.tono === 'mal' ? frase.texto : null} cuentas555={cuentas555 ?? null}
                    cerrar={() => setAbierta(null)} guardar={(datos) => corregir(l.gcCobroId, { tipo: 'no_se_factura', datos })} />
                )}
                {fraseDe(l.gcCobroId)}
              </li>
            )
          })}
          {f.fuera.map((l) => (
            <li key={l.gcCobroId} data-prueba="origen-linea" data-fuera="si">
              <div className="r22-linea-cabeza">
                <div className="r22-linea-que">
                  <div className="r22-origen-nombre">{l.concepto.nombre ? fraseCorta(l.concepto.nombre) : l.texto}</div>
                  <div className="r22-origen-dato">{ORIGEN(l.origen)}: «<span className="r22-origen-texto" data-prueba="texto">{l.texto}</span>» · {euros(l.totalCent)}</div>
                </div>
              </div>
              <div className="r22-fuera" data-prueba="no-se-factura-marcado">
                <span><strong>No se factura:</strong> {fraseNoSeFactura(l.noSeFactura)}.</span>
                {puedeCorregir && <button type="button" className="r21-accion" data-prueba="deshacer-no-se-factura" disabled={ocupado} onClick={() => void deshacer(l.gcCobroId, 'no_se_factura')}>Deshacer</button>}
              </div>
              {fraseDe(l.gcCobroId)}
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

/** R22g · Una corrección que solo añade un texto (sin servicio, mes ni trabajadores). */
const soloTexto = (c: CorreccionServicio) => !c.concepto && !c.mes && !c.trabajadores?.length && !!c.texto
/** R22f · Lo corregido de una línea, en palabras: «Gestión laboral · septiembre 2026 · 2 trabajadores». */
function fraseServicio(l: Linea, comoSale: string | undefined): string {
  const c = l.correccion!
  const partes = [comoSale?.split(' › ')[0] ?? '']
  // R22g · Solo un texto añadido: lo dice su línea de arriba («Texto en la factura»).
  if (soloTexto(c)) return 'el texto en la factura'
  if (c.trabajadores?.length) partes.push(c.trabajadores.length === 1 ? '1 trabajador' : `${c.trabajadores.length} trabajadores`)
  return partes.filter(Boolean).join(' · ')
}

/** El mes con el que sale hoy una línea (AAAA-MM), o null si no lleva mes. */
function mesDeHoy(l: Linea, mes: string): string | null {
  const c = l.concepto.codigo.trim()
  return SERVICIOS_QBO[c] ? mesDelTexto(l.texto, mes) ?? mesDelServicio(mes) : null
}
const SIN_NOMBRE = new Set(['Trabajador sin nombre', 'Sin nombre de trabajador'])

/**
 * R22f · «El servicio o el mes», como la pantalla 2 de la maqueta aprobada (28/11): un panel a la derecha con «Así viene
 * de GoCardless», «Servicio» y «Mes del servicio» y, en la gestión laboral, «Trabajadores de esta línea» (nombre e
 * importe sin IVA; «+ Añadir trabajador»; los que Sumied ya tiene del cliente, para elegir; la suma, igual que la línea).
 * «Que Sumied lo recuerde», en el PR siguiente.
 */
function CajaServicio({ f, l, mes, actuales, propuestos, ocupado, frase, cerrar, guardar }: {
  f: Borrador; l: Linea; mes: string; actuales: { nombre: string; cent: number }[] | null; propuestos: readonly string[]; ocupado: boolean; frase: string | null
  cerrar: () => void; guardar: (d: CorreccionServicio) => Promise<void>
}) {
  const original = { concepto: l.concepto.codigo.trim(), mes: mesDeHoy(l, mes) }
  // SBE1 · Los trabajadores suman la base guardada del cobro (la que comprueba la base de datos), no la ajustada al armar la factura.
  const baseGuardada = l.baseMandadaCent ?? l.baseCent
  const servicios = useMemo(() => {
    const xs = serviciosParaElegir()
    return xs.some((x) => x.codigo === original.concepto) ? xs : [{ codigo: original.concepto, nombre: l.concepto.nombre ? fraseCorta(l.concepto.nombre) : `Concepto ${original.concepto}` }, ...xs]
  }, [original.concepto, l.concepto.nombre])
  const meses = useMemo(() => mesesParaElegir(mes), [mes])
  const [concepto, setConcepto] = useState(l.correccion?.concepto ?? original.concepto)
  const [mesV, setMesV] = useState(l.correccion?.mes ?? original.mes ?? '')
  const inicial = () => {
    if (l.correccion?.trabajadores?.length) return l.correccion.trabajadores.map((t) => ({ nombre: t.nombre, importe: textoDeCent(t.cent) }))
    // El último lleva lo que falte o sobre hasta la base guardada (el ajuste de la factura).
    const dif = baseGuardada - l.baseCent
    if (actuales?.length) return actuales.map((t, k) => ({ nombre: SIN_NOMBRE.has(t.nombre) || /^\d+ trabajadores sin nombre$/.test(t.nombre) ? '' : t.nombre, importe: textoDeCent(t.cent + (k === actuales.length - 1 && !l.suplido ? dif : 0)) }))
    return [{ nombre: '', importe: textoDeCent(baseGuardada) }]
  }
  const [ts, setTs] = useState(inicial)
  const [falta, setFalta] = useState<string | null>(null)
  const primero = useRef<HTMLSelectElement | null>(null)
  useEffect(() => { primero.current?.focus() }, [])
  const laboral = concepto === CONCEPTO_LABORAL
  const suma = sumaTrabajadores(ts.map((t) => ({ cent: centDeTexto(t.importe) })), baseGuardada)
  const elegibles = propuestos.filter((p) => !ts.some((t) => t.nombre.trim().toLowerCase() === p.toLowerCase()))
  const poner = (k: number, x: Partial<{ nombre: string; importe: string }>) => { setTs((v) => v.map((t, j) => (j === k ? { ...t, ...x } : t))); setFalta(null) }
  const repartir = (n: number, nombres: string[]) => {
    const precio = Math.floor(baseGuardada / n)
    return Array.from({ length: n }, (_, k) => ({ nombre: nombres[k] ?? '', importe: textoDeCent(k === n - 1 ? baseGuardada - precio * (n - 1) : precio) }))
  }
  const anadir = (nombre = '') => setTs((v) => {
    // Un trabajador sin nombre que se queda vacío se rellena antes de añadir otro.
    const vacio = nombre ? v.findIndex((t) => !t.nombre.trim()) : -1
    if (vacio >= 0) return v.map((t, j) => (j === vacio ? { ...t, nombre } : t))
    return repartir(v.length + 1, [...v.map((t) => t.nombre), nombre])
  })
  const enviar = () => {
    if (ocupado) return
    const d: CorreccionServicio = {}
    if (concepto !== original.concepto) d.concepto = concepto
    if ((mesV || null) !== original.mes && mesV) d.mes = mesV
    if (laboral) {
      if (ts.some((t) => !t.nombre.trim())) { setFalta('Escribe el nombre de cada trabajador, o quita el que sobre.'); return }
      if (!suma.ok) { setFalta(suma.texto); return }
      const lista = ts.map((t) => ({ nombre: t.nombre.replace(/\s+/g, ' ').trim(), cent: centDeTexto(t.importe)! }))
      const igual = actuales && actuales.length === lista.length && actuales.every((a, k) => a.nombre === lista[k].nombre && a.cent === lista[k].cent) && !l.correccion?.trabajadores
      if (!igual) d.trabajadores = lista
    }
    if (!Object.keys(d).length) { setFalta(l.correccion ? 'Es como viene: para volver a como viene, pulsa «Deshacer».' : 'No has cambiado nada: elige el servicio, el mes o los trabajadores.'); return }
    setFalta(null)
    // R22g · El texto añadido se queda (es la misma corrección).
    void guardar(l.correccion?.texto ? { ...d, texto: l.correccion.texto } : d)
  }
  const aviso = falta ?? frase
  return createPortal(
    <div className="cx-colores r22-suplido-fondo" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cerrar() } }}>
      <div className="r22-suplido-caja" role="dialog" aria-modal="true" aria-labelledby="r22-servicio-titulo" data-prueba="caja-servicio">
        <div className="r22-suplido-cabeza">
          <div>
            <div className="r22-suplido-que">Corregir · {f.cliente.nombre}</div>
            <h2 id="r22-servicio-titulo">El servicio o el mes</h2>
          </div>
          <button type="button" className="r22-suplido-cerrar" aria-label="Cerrar" data-prueba="cerrar-servicio" onClick={cerrar}>×</button>
        </div>
        <div className="r22-suplido-cuerpo">
          <div className="r22-viene">
            <div>{VIENE(l.origen)}</div>
            <div className="r22-viene-texto" data-prueba="viene">{l.texto} · {euros(l.totalCent)}</div>
          </div>
          <div className="r22-dos">
            <label className="r22-suplido-campo">Servicio
              <select ref={primero} data-prueba="elegir-servicio" value={concepto} onChange={(e) => {
                setConcepto(e.target.value); setFalta(null)
                if (e.target.value === CONCEPTO_LABORAL && !mesV) setMesV(mesDelServicio(mes))
              }}>
                {servicios.map((x) => <option key={x.codigo} value={x.codigo}>{x.nombre}</option>)}
              </select>
            </label>
            <label className="r22-suplido-campo">Mes del servicio
              <select data-prueba="mes-servicio" value={mesV} onChange={(e) => { setMesV(e.target.value); setFalta(null) }}>
                {!SERVICIOS_QBO[concepto] && <option value="">Sin mes</option>}
                {meses.map((x) => <option key={x.mes} value={x.mes}>{x.texto}</option>)}
              </select>
            </label>
          </div>
          {laboral && (
            <div className="r22-trabajadores" data-prueba="trabajadores">
              <div className="r22-trabajadores-titulo">Trabajadores de esta línea</div>
              <div className="r22-trabajadores-filas">
                {ts.map((t, k) => (
                  <div key={k} className="r22-trabajador" data-prueba="trabajador">
                    <input aria-label={`Trabajador ${k + 1}`} data-prueba="nombre-trabajador" value={t.nombre} placeholder="Nombre y apellidos" maxLength={80}
                      list={propuestos.length ? 'r22-propuestos' : undefined} onChange={(e) => poner(k, { nombre: e.target.value })} />
                    <input aria-label={`Importe ${k + 1}`} data-prueba="importe-trabajador" inputMode="decimal" value={t.importe} onChange={(e) => poner(k, { importe: e.target.value })} />
                    {ts.length > 1 && <button type="button" className="r22-quitar" aria-label={`Quitar el trabajador ${k + 1}`} data-prueba="quitar-trabajador"
                      onClick={() => setTs((v) => repartir(v.length - 1, v.filter((_, j) => j !== k).map((x) => x.nombre)))}>×</button>}
                  </div>
                ))}
              </div>
              {propuestos.length > 0 && <datalist id="r22-propuestos">{propuestos.map((x) => <option key={x} value={x} />)}</datalist>}
              <div className="r22-trabajadores-acciones">
                <button type="button" className="r22-enlace" data-prueba="anadir-trabajador" onClick={() => anadir()}>+ Añadir trabajador</button>
                {ts.length > 1 && <button type="button" className="r22-enlace" data-prueba="repartir" onClick={() => setTs((v) => repartir(v.length, v.map((x) => x.nombre)))}>Repartir a partes iguales</button>}
              </div>
              {elegibles.length > 0 && (
                <div className="r22-propuestos" data-prueba="propuestos">
                  <span>Trabajadores de este cliente en Sumied:</span>
                  {elegibles.map((x) => <button type="button" key={x} className="r22-chip-boton" data-prueba="propuesto" onClick={() => anadir(x)}>{x}</button>)}
                </div>
              )}
              <div className="r22-suma" data-prueba="suma-trabajadores" data-tono={suma.ok ? 'bien' : 'mal'}>{suma.texto}</div>
            </div>
          )}
          {aviso && <p className="r21-frase" data-tono="mal" data-prueba="falta-servicio">{aviso}</p>}
        </div>
        <div className="r22-suplido-pie">
          <button type="button" className="r21-boton" data-tipo="otro" data-prueba="cancelar-servicio" disabled={ocupado} onClick={cerrar}>Cancelar</button>
          <button type="button" className="r21-boton" data-prueba="guardar-servicio" disabled={ocupado} onClick={enviar}>Guardar la corrección</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/**
 * R22f · «No se factura» (no tiene pantalla propia en la maqueta: el mismo panel de la derecha que las otras): ya estaba
 * facturado (en qué factura) o no es de un cliente (qué es). Sale de la factura y del total facturado, con su motivo.
 */
function CajaNoSeFactura({ f, l, ocupado, frase, cerrar, guardar, cuentas555 }: {
  f: Borrador; l: Linea; ocupado: boolean; frase: string | null; cerrar: () => void; guardar: (d: NoSeFactura) => Promise<void>
  cuentas555: { cuentas: readonly Cuenta555[]; siguiente: string | null } | null
}) {
  const [motivo, setMotivo] = useState<NoSeFactura['motivo']>('ya_facturado')
  const [factura, setFactura] = useState('')
  const [que, setQue] = useState('')
  // R23m · Suplido recibido: a nombre del cliente de la factura, salvo que se diga otro (la sociedad del trámite).
  const [suplido, setSuplido] = useState({ titular: f.cliente.nombre, cuenta: '' })
  const [falta, setFalta] = useState<string | null>(null)
  const cajaFactura = useRef<HTMLInputElement | null>(null)
  const cajaQue = useRef<HTMLInputElement | null>(null)
  useEffect(() => { cajaFactura.current?.focus() }, [])
  const enviar = () => {
    if (ocupado) return
    if (motivo === 'ya_facturado' && !factura.trim()) { setFalta('Escribe en qué factura está ya (por ejemplo 2026/1/0412).'); cajaFactura.current?.focus(); return }
    if (motivo === 'no_es_cliente' && !que.trim()) { setFalta('Escribe en una frase qué es este cobro (por ejemplo: devolución de una fianza).'); cajaQue.current?.focus(); return }
    if (motivo === 'suplido_recibido' && !suplido.titular.trim()) { setFalta('Escribe a nombre de quién es el suplido: el cliente o la sociedad para la que es el trámite.'); return }
    setFalta(null)
    void guardar(motivo === 'ya_facturado' ? { motivo, factura: factura.trim() }
      : motivo === 'suplido_recibido' ? { motivo, titular: suplido.titular.trim(), cuenta_id: cuentaElegida(cuentas555?.cuentas ?? null, suplido.titular, suplido.cuenta) }
      : { motivo, frase: que.trim() })
  }
  const aviso = falta ?? frase
  return createPortal(
    <div className="cx-colores r22-suplido-fondo" onKeyDown={(e) => {
      if (e.key === 'Escape') { e.preventDefault(); cerrar() }
      if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type === 'text') { e.preventDefault(); enviar() }
    }}>
      <div className="r22-suplido-caja" role="dialog" aria-modal="true" aria-labelledby="r22-fuera-titulo" data-prueba="caja-no-se-factura">
        <div className="r22-suplido-cabeza">
          <div>
            <div className="r22-suplido-que">Corregir · {f.cliente.nombre}</div>
            <h2 id="r22-fuera-titulo">No se factura</h2>
          </div>
          <button type="button" className="r22-suplido-cerrar" aria-label="Cerrar" data-prueba="cerrar-no-se-factura" onClick={cerrar}>×</button>
        </div>
        <div className="r22-suplido-cuerpo">
          <div className="r22-viene">
            <div>{VIENE(l.origen)}</div>
            <div className="r22-viene-texto">{l.texto} · {euros(l.totalCent)}</div>
          </div>
          <fieldset className="r22-suplido-cuanto">
            <legend>¿Por qué no se factura?</legend>
            <div className="r22-suplido-opcion" data-elegida={motivo === 'ya_facturado' ? 'si' : undefined}>
              <label className="r22-suplido-radio">
                <input type="radio" name="r22-fuera-motivo" data-prueba="motivo-ya-facturado" checked={motivo === 'ya_facturado'} onChange={() => { setMotivo('ya_facturado'); setFalta(null); setTimeout(() => cajaFactura.current?.focus(), 0) }} />
                <strong>Ya estaba facturado</strong>
              </label>
              {motivo === 'ya_facturado' && (
                <label className="r22-suplido-campo">En qué factura
                  <input ref={cajaFactura} type="text" data-prueba="factura-ya" maxLength={30} value={factura} placeholder="2026/1/0412" onChange={(e) => { setFactura(e.target.value); setFalta(null) }} />
                </label>
              )}
            </div>
            <div className="r22-suplido-opcion" data-elegida={motivo === 'no_es_cliente' ? 'si' : undefined}>
              <label className="r22-suplido-radio">
                <input type="radio" name="r22-fuera-motivo" data-prueba="motivo-no-es-cliente" checked={motivo === 'no_es_cliente'} onChange={() => { setMotivo('no_es_cliente'); setFalta(null); setTimeout(() => cajaQue.current?.focus(), 0) }} />
                <strong>No es de un cliente</strong>
              </label>
              {motivo === 'no_es_cliente' && (
                <label className="r22-suplido-campo">Qué es
                  <input ref={cajaQue} type="text" data-prueba="que-es-fuera" maxLength={200} value={que} placeholder="Devolución de una fianza" onChange={(e) => { setQue(e.target.value); setFalta(null) }} />
                </label>
              )}
            </div>
            <div className="r22-suplido-opcion" data-elegida={motivo === 'suplido_recibido' ? 'si' : undefined}>
              <label className="r22-suplido-radio">
                <input type="radio" name="r22-fuera-motivo" data-prueba="motivo-suplido-recibido" checked={motivo === 'suplido_recibido'} onChange={() => { setMotivo('suplido_recibido'); setFalta(null) }} />
                <strong>Es un suplido recibido</strong>
              </label>
              {motivo === 'suplido_recibido' && (
                <ElegirSuplido titular={suplido.titular} cuenta={suplido.cuenta} cuentas={cuentas555?.cuentas ?? null} siguiente={cuentas555?.siguiente ?? null}
                  ocupado={ocupado} prueba="suplido-recibido" alCambiar={(x) => setSuplido((s) => ({ ...s, ...x }))} />
              )}
            </div>
          </fieldset>
          <p className="r22-suplido-ayuda">La línea sale de esta factura y del total facturado, y queda apuntada aparte con su motivo. Se puede deshacer.</p>
          {aviso && <p className="r21-frase" data-tono="mal" data-prueba="falta-no-se-factura">{aviso}</p>}
        </div>
        <div className="r22-suplido-pie">
          <button type="button" className="r21-boton" data-tipo="otro" data-prueba="cancelar-no-se-factura" disabled={ocupado} onClick={cerrar}>Cancelar</button>
          <button type="button" className="r21-boton" data-prueba="guardar-no-se-factura" disabled={ocupado} onClick={enviar}>Guardar la corrección</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

// Con el punto de los miles también en 1.000 (es-ES no lo pone con 4 cifras).
const textoDeCent = (c: number) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(c / 100)

/**
 * R22e · El suplido de una línea, en el panel del revisor: el botón «Es suplido (sin IVA)» o, si ya tiene, cuánto y
 * qué es con «Cambiar» y «Quitar el suplido». La caja pide cuánto (por defecto, lo cobrado en la línea) y qué es, y
 * enseña cómo quedará la factura (base, IVA, suplidos y total, que sigue siendo lo cobrado) antes de guardar.
 */
function Suplido({ f, l, abierto, ocupado, abrir, cerrar, guardar, quitar }: {
  f: Borrador; l: Borrador['lineas'][number]; abierto: boolean; ocupado: boolean
  abrir: () => void; cerrar: () => void; guardar: (cent: number, frase: string) => Promise<void>; quitar: () => Promise<void>
}) {
  if (!l.suplido && !abierto) return null
  return (
    <div className="r22-suplido" data-prueba="suplido-linea">
      {l.suplido && !abierto && (
        <div className="r22-suplido-hay" data-prueba="suplido-marcado">
          <span><strong>Suplido:</strong> {euros(l.suplido.cent)} · {l.suplido.frase}{l.suplido.cent < l.totalCent ? ` (el resto, ${euros(l.totalCent - l.suplido.cent)}, con IVA)` : ''}</span>
          <span className="r22-suplido-botones">
            <button type="button" className="r21-accion" data-prueba="cambiar-suplido" disabled={ocupado} onClick={abrir}>Cambiar</button>
            <button type="button" className="r21-accion" data-prueba="quitar-suplido" disabled={ocupado} onClick={() => void quitar()}>Quitar el suplido</button>
          </span>
        </div>
      )}
      {abierto && <CajaSuplido f={f} l={l} ocupado={ocupado} cerrar={cerrar} guardar={guardar} />}
    </div>
  )
}

/**
 * R22e · «Es suplido (sin IVA)», como la pantalla 4 de la maqueta aprobada (28/11): un panel a la derecha con «Todo» o
 * «Una parte» (con su importe y, debajo, cuánto queda de honorarios: «El resto, 242,00 €, son honorarios: 200,00 € +
 * IVA»), «Qué es (sale en la factura)», «Cancelar» y «Guardar la corrección». Se abre con lo que ya tenga la línea.
 * El justificante (subir el PDF de la notaría) y «Que Sumied lo recuerde» no son de este PR.
 */
function CajaSuplido({ f, l, ocupado, cerrar, guardar }: {
  f: Borrador; l: Borrador['lineas'][number]; ocupado: boolean; cerrar: () => void; guardar: (cent: number, frase: string) => Promise<void>
}) {
  const [modo, setModo] = useState<'todo' | 'parte'>(() => (l.suplido && l.suplido.cent < l.totalCent ? 'parte' : 'todo'))
  const [importe, setImporte] = useState(() => textoDeCent(l.suplido?.cent ?? l.totalCent))
  const [que, setQue] = useState(l.suplido?.frase ?? '')
  const [falta, setFalta] = useState<string | null>(null)
  const cajaImporte = useRef<HTMLInputElement | null>(null)
  const cajaQue = useRef<HTMLInputElement | null>(null)
  useEffect(() => { cajaQue.current?.focus() }, [])
  const cent = modo === 'todo' ? l.totalCent : centDeTexto(importe)
  // Cómo queda la factura: con los suplidos que ya tiene y éste, sobre las bases mandadas.
  const vista = useMemo(() => {
    if (cent == null || cent <= 0 || cent > l.totalCent) return null
    const m = new Map<string, SuplidoDeLinea>(f.lineas.filter((x) => x.suplido && x.gcCobroId !== l.gcCobroId).map((x) => [x.gcCobroId, x.suplido!]))
    m.set(l.gcCobroId, { cent, frase: que })
    return repartirConSuplidos(f.lineas.map((x) => ({ clave: x.gcCobroId, baseCent: x.baseMandadaCent ?? x.baseCent, totalCent: x.totalCent, ivaPct: x.ivaPct })), m)
  }, [cent, que, f.lineas, l.gcCobroId, l.totalCent])
  const enviar = () => {
    if (ocupado) return
    if (cent == null || cent <= 0) { setFalta('Escribe cuánto es suplido, en euros (por ejemplo 758,00).'); cajaImporte.current?.focus(); return }
    if (cent > l.totalCent) { setFalta(`No puede ser más que lo cobrado en esta línea (${euros(l.totalCent)}).`); return }
    if (!que.trim()) { setFalta('Escribe qué es: sale en la factura (por ejemplo: Notaría y registro).'); cajaQue.current?.focus(); return }
    if (vista && !vista.ok) { setFalta(vista.porque); return }
    setFalta(null)
    void guardar(cent, que.trim())
  }
  const teclas = (e: TeclaReact) => {
    if (e.key === 'Escape') { e.preventDefault(); cerrar() }
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); enviar() }
  }
  const resto = cent != null && cent > 0 && cent <= l.totalCent ? l.totalCent - cent : null
  const baseResto = vista?.ok ? vista.bases.get(l.gcCobroId) ?? 0 : null
  const aviso = falta ?? (vista && !vista.ok ? vista.porque : null)
  // En el body: dentro del panel (sticky) el fondo quedaba debajo de otras capas de la pantalla.
  return createPortal(
    <div className="cx-colores r22-suplido-fondo" onKeyDown={teclas}>
      <div className="r22-suplido-caja" role="dialog" aria-modal="true" aria-labelledby="r22-suplido-titulo" data-prueba="caja-suplido">
        <div className="r22-suplido-cabeza">
          <div>
            <div className="r22-suplido-que">Corregir · {l.concepto.nombre ? fraseCorta(l.concepto.nombre) : 'Línea'} · {euros(l.totalCent)} cobrados</div>
            <h2 id="r22-suplido-titulo">Es suplido (sin IVA)</h2>
          </div>
          <button type="button" className="r22-suplido-cerrar" aria-label="Cerrar" data-prueba="cerrar-suplido" onClick={cerrar}>×</button>
        </div>
        <div className="r22-suplido-cuerpo">
          <p className="r22-suplido-ayuda">Un suplido es dinero que pagas por el cliente a otro (notaría, registro, tasas). Va sin IVA y aparte.</p>
          <fieldset className="r22-suplido-cuanto">
            <legend>¿Cuánto es suplido?</legend>
            <label className="r22-suplido-opcion" data-elegida={modo === 'todo' ? 'si' : undefined}>
              <input type="radio" name="r22-suplido-modo" data-prueba="suplido-todo" checked={modo === 'todo'} onChange={() => { setModo('todo'); setFalta(null) }} />
              Todo: {euros(l.totalCent)}
            </label>
            <div className="r22-suplido-opcion" data-elegida={modo === 'parte' ? 'si' : undefined}>
              <label className="r22-suplido-radio">
                <input type="radio" name="r22-suplido-modo" data-prueba="suplido-parte" checked={modo === 'parte'} onChange={() => { setModo('parte'); setFalta(null); setTimeout(() => cajaImporte.current?.select(), 0) }} />
                <strong>Una parte</strong>
              </label>
              {modo === 'parte' && (
                <span className="r22-suplido-importe">
                  <input ref={cajaImporte} data-prueba="importe-suplido" aria-label="Importe del suplido" inputMode="decimal" value={importe} onChange={(e) => { setImporte(e.target.value); setFalta(null) }} />
                  <span data-prueba="resto-suplido">{resto == null ? `Hasta ${euros(l.totalCent)}.`
                    : resto === 0 ? 'Todo es suplido: no quedan honorarios.'
                    : baseResto != null ? `El resto, ${euros(resto)}, son honorarios: ${euros(baseResto)} + IVA` : `El resto, ${euros(resto)}, son honorarios con IVA.`}</span>
                </span>
              )}
            </div>
          </fieldset>
          <label className="r22-suplido-campo">Qué es (sale en la factura)
            <input ref={cajaQue} data-prueba="frase-suplido" maxLength={MAX_FRASE_SUPLIDO} value={que} placeholder="Notaría y registro" onChange={(e) => { setQue(e.target.value); setFalta(null) }} />
          </label>
          {aviso && <p className="r21-frase" data-tono="mal" data-prueba="falta-suplido">{aviso}</p>}
        </div>
        <div className="r22-suplido-pie">
          <button type="button" className="r21-boton" data-tipo="otro" data-prueba="cancelar-suplido" disabled={ocupado} onClick={cerrar}>Cancelar</button>
          <button type="button" className="r21-boton" data-prueba="guardar-suplido" disabled={ocupado} onClick={enviar}>Guardar la corrección</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
/** R23k · Elegir un cliente de Cegid por su nombre o su código (los 8 primeros que casan). */
function ElegirCliente({ clientes, quitar, elegido, elegir, etiqueta }: {
  clientes: readonly { codigo: number; nombre: string | null }[]; quitar: number; elegido: number | null; elegir: (c: number | null) => void; etiqueta: string
}) {
  const [busca, setBusca] = useState('')
  const caja = useRef<HTMLInputElement | null>(null)
  useEffect(() => { caja.current?.focus() }, [])
  const q = busca.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const casan = q ? clientes.filter((c) => c.codigo !== quitar && (String(c.codigo) === q || (c.nombre ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q))).slice(0, 8) : []
  const uno = elegido != null ? clientes.find((c) => c.codigo === elegido) : null
  if (uno) return (
    <div className="r22-elegido" data-prueba="cliente-elegido">
      <span><strong>{uno.nombre ?? 'Sin nombre'}</strong> · cliente {uno.codigo}</span>
      <button type="button" className="r21-accion" data-prueba="otro-cliente" onClick={() => { elegir(null); setBusca(''); setTimeout(() => caja.current?.focus(), 0) }}>Elegir otro</button>
    </div>
  )
  return (
    <div className="r22-elegir-cliente">
      <label className="r22-suplido-campo">{etiqueta}
        <input ref={caja} type="search" data-prueba="buscar-cliente" value={busca} placeholder="Escribe el nombre o el código del cliente" onChange={(e) => setBusca(e.target.value)} />
      </label>
      {q && (casan.length
        ? <ul className="r22-clientes" role="listbox" aria-label="Clientes">{casan.map((c) => (
            <li key={c.codigo}><button type="button" role="option" aria-selected={false} data-prueba="opcion-cliente" onClick={() => elegir(c.codigo)}>
              <strong>{c.nombre ?? 'Sin nombre'}</strong><span>cliente {c.codigo}</span></button></li>))}</ul>
        : <p className="r22-suplido-ayuda" data-prueba="ningun-cliente">Ningún cliente con «{busca.trim()}».</p>)}
    </div>
  )
}

/** R23k · «Cambiar el cliente»: elegir el nuevo y confirmar con la frase de lo que va a pasar. */
function CajaCambiarCliente({ f, clientes, ocupado, frase, cerrar, cambiar }: {
  f: Borrador; clientes: readonly { codigo: number; nombre: string | null }[]; ocupado: boolean; frase: FraseVista | null; cerrar: () => void; cambiar: (a: number) => void
}) {
  const [a, setA] = useState<number | null>(null)
  const nuevo = a != null ? clientes.find((c) => c.codigo === a) : null
  const de = f.cliente.nombre
  const y = nuevo?.nombre ?? (a != null ? `el cliente ${a}` : '')
  return createPortal(
    <div className="cx-colores r22-suplido-fondo" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cerrar() } }}>
      <div className="r22-suplido-caja" role="dialog" aria-modal="true" aria-labelledby="r22-cambiar-titulo" data-prueba="caja-cambiar-cliente">
        <div className="r22-suplido-cabeza">
          <div>
            <div className="r22-suplido-que">Factura de {de} · {euros(f.mandadoCent)}</div>
            <h2 id="r22-cambiar-titulo">Cambiar el cliente</h2>
          </div>
          <button type="button" className="r22-suplido-cerrar" aria-label="Cerrar" data-prueba="cerrar-cambiar-cliente" disabled={ocupado} onClick={cerrar}>×</button>
        </div>
        <div className="r22-suplido-cuerpo">
          <ElegirCliente clientes={clientes} quitar={f.cliente.codigo} elegido={a} elegir={setA} etiqueta="¿A qué cliente pasa esta factura?" />
          {a != null && (
            <p className="r22-confirmar" data-prueba="frase-confirmar-cambio">Vas a pasar esta factura de <strong>{de}</strong> a <strong>{y}</strong>: se quita de Cegid la de {de} y se manda a Cegid la de {y.replace(/\.$/, '')}. ¿Cambiar?</p>
          )}
          {frase && <p className="r21-frase" role="status" data-prueba="frase-cambio-caja" data-tono={frase.tono === 'trabajando' ? undefined : frase.tono}>{frase.texto}</p>}
        </div>
        <div className="r22-suplido-pie">
          <button type="button" className="r21-boton" data-tipo="otro" data-prueba="no-cambiar" disabled={ocupado} onClick={cerrar}>No</button>
          <button type="button" className="r21-boton" data-prueba="si-cambiar" disabled={ocupado || a == null} onClick={() => a != null && cambiar(a)}>Sí, cambiar</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** R23k · «Repartir entre dos clientes» una línea: a quién va la otra parte y cuánto (propone la mitad). */
function CajaRepartir({ f, l, clientes, ocupado, frase, cerrar, repartir }: {
  f: Borrador; l: Linea; clientes: readonly { codigo: number; nombre: string | null }[]; ocupado: boolean; frase: string | null
  cerrar: () => void; repartir: (a: number, cent: number) => Promise<void>
}) {
  const base = l.baseMandadaCent ?? l.baseCent
  const [a, setA] = useState<number | null>(null)
  const [importe, setImporte] = useState(() => { const m = mitad(l.totalCent, base); return m == null ? '' : textoDeCent(m) })
  const cent = centDeTexto(importe)
  const r = repartoDeLinea(l.totalCent, base, cent)
  const nuevo = a != null ? clientes.find((c) => c.codigo === a) : null
  const y = nuevo?.nombre ?? (a != null ? `el cliente ${a}` : 'el otro cliente')
  const enviar = () => { if (!ocupado && a != null && r.ok) void repartir(a, r.otra.cent) }
  return createPortal(
    <div className="cx-colores r22-suplido-fondo" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cerrar() } }}>
      <div className="r22-suplido-caja" role="dialog" aria-modal="true" aria-labelledby="r22-repartir-titulo" data-prueba="caja-repartir">
        <div className="r22-suplido-cabeza">
          <div>
            <div className="r22-suplido-que">{f.cliente.nombre} · {euros(l.totalCent)} cobrados</div>
            <h2 id="r22-repartir-titulo">Repartir entre dos clientes</h2>
          </div>
          <button type="button" className="r22-suplido-cerrar" aria-label="Cerrar" data-prueba="cerrar-repartir" disabled={ocupado} onClick={cerrar}>×</button>
        </div>
        <div className="r22-suplido-cuerpo">
          <div className="r22-viene">
            <div>{VIENE(l.origen)}</div>
            <div className="r22-viene-texto">{l.texto} · {euros(l.totalCent)}</div>
          </div>
          <p className="r22-suplido-ayuda">Para un cobro que pagan dos clientes juntos: una parte se queda en esta factura y la otra va a la factura del otro cliente.</p>
          <ElegirCliente clientes={clientes} quitar={f.cliente.codigo} elegido={a} elegir={setA} etiqueta="¿A qué cliente va la otra parte?" />
          <label className="r22-suplido-campo">¿Cuánto va a {y}? (con IVA)
            <input data-prueba="importe-repartir" inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} />
          </label>
          {r.ok
            ? <p className="r22-confirmar" data-prueba="como-queda-reparto">Se quedan <strong>{euros(r.queda.cent)}</strong> en la factura de {f.cliente.nombre} y van <strong>{euros(r.otra.cent)}</strong> a la de {y}. En Cegid se cambia esta línea y se manda la del otro cliente.</p>
            : importe.trim() ? <p className="r21-frase" data-tono="mal" data-prueba="falta-repartir">{r.porque}</p> : null}
          {frase && <p className="r21-frase" data-tono="mal" data-prueba="frase-repartir">{frase}</p>}
        </div>
        <div className="r22-suplido-pie">
          <button type="button" className="r21-boton" data-tipo="otro" data-prueba="cancelar-repartir" disabled={ocupado} onClick={cerrar}>Cancelar</button>
          <button type="button" className="r21-boton" data-prueba="si-repartir" disabled={ocupado || a == null || !r.ok} onClick={enviar}>Sí, repartir</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
/** «OTROS TRAMITES Y GESTIONES» → «Otros trámites y gestiones», para la cabecera del panel. */
const fraseCorta = (t: string) => { const x = t.trim().toLowerCase().replace(/\btramites\b/g, 'trámites').replace(/\bgestion\b/g, 'gestión'); return x.charAt(0).toUpperCase() + x.slice(1) }

/**
 * R22g · «Añadir un texto» (Julio, 29/11): lo que sale en la factura del cliente detrás del mes, en la misma línea
 * («Vigilancia de notificaciones · octubre 2026 · <texto>»). Se propone lo que el texto de GoCardless añade al
 * servicio, limpio, y se puede cambiar o borrar. Como mucho 80 letras. Solo para esta factura. Es la misma corrección
 * que «El servicio o el mes»: guardar el texto conserva lo demás, y vaciarlo lo quita.
 */
function CajaTexto({ f, l, servicio, ocupado, frase, cerrar, guardar }: {
  f: Borrador; l: Linea; servicio: string; ocupado: boolean; frase: string | null; cerrar: () => void; guardar: (d: CorreccionServicio | null) => Promise<void>
}) {
  const [texto, setTexto] = useState(() => l.correccion?.texto ?? textoPropuesto(l.texto, servicio))
  // A05 · «En lugar del nombre»: la línea dice el texto y no el nombre del servicio.
  const [enLugar, setEnLugar] = useState(() => !!l.correccion?.enLugarDelNombre)
  const [falta, setFalta] = useState<string | null>(null)
  const caja = useRef<HTMLInputElement | null>(null)
  // El texto propuesto, escrito y seleccionado: se cambia con solo escribir.
  useEffect(() => { caja.current?.focus(); caja.current?.select() }, [])
  const resto: CorreccionServicio = {
    ...(l.correccion?.concepto ? { concepto: l.correccion.concepto } : {}), ...(l.correccion?.mes ? { mes: l.correccion.mes } : {}),
    ...(l.correccion?.trabajadores?.length ? { trabajadores: l.correccion.trabajadores } : {}),
  }
  const enviar = () => {
    if (ocupado) return
    const t = texto.replace(/\s+/g, ' ').trim()
    if (t.length > MAX_TEXTO) { setFalta(`Como mucho ${MAX_TEXTO} letras: sobran ${t.length - MAX_TEXTO}.`); return }
    if (t && t === (l.correccion?.texto ?? '') && enLugar === !!l.correccion?.enLugarDelNombre) { cerrar(); return }
    if (!t) {
      // Vacío: se quita el texto. Si no había nada más corregido, la corrección se deshace entera.
      if (!l.correccion?.texto) { setFalta('Escribe el texto que sale en la factura, o pulsa «Cancelar».'); return }
      setFalta(null)
      void guardar(Object.keys(resto).length ? resto : null)
      return
    }
    setFalta(null)
    void guardar({ ...resto, texto: t, ...(enLugar ? { enLugarDelNombre: true } : {}) })
  }
  const aviso = falta ?? frase
  return createPortal(
    <div className="cx-colores r22-suplido-fondo" onKeyDown={(e) => {
      if (e.key === 'Escape') { e.preventDefault(); cerrar() }
      if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); enviar() }
    }}>
      <div className="r22-suplido-caja" role="dialog" aria-modal="true" aria-labelledby="r22-texto-titulo" data-prueba="caja-texto">
        <div className="r22-suplido-cabeza">
          <div>
            <div className="r22-suplido-que">Corregir · {f.cliente.nombre}</div>
            <h2 id="r22-texto-titulo">Añadir un texto</h2>
          </div>
          <button type="button" className="r22-suplido-cerrar" aria-label="Cerrar" data-prueba="cerrar-texto" onClick={cerrar}>×</button>
        </div>
        <div className="r22-suplido-cuerpo">
          <div className="r22-viene">
            <div>{VIENE(l.origen)}</div>
            <div className="r22-viene-texto" data-prueba="viene">{l.texto} · {euros(l.totalCent)}</div>
          </div>
          <label className="r22-suplido-campo">Texto en la factura
            <input ref={caja} type="text" data-prueba="texto-linea" maxLength={MAX_TEXTO} value={texto} placeholder="Empresa de Ejemplo, S.L."
              onChange={(e) => { setTexto(e.target.value); setFalta(null) }} />
          </label>
          <label className="r22-suplido-marca" data-prueba="en-lugar-del-nombre">
            <input type="checkbox" checked={enLugar} onChange={(e) => { setEnLugar(e.target.checked); setFalta(null) }} />
            En lugar del nombre del servicio
          </label>
          <p className="r22-suplido-ayuda" data-prueba="texto-como-sale">
            {enLugar
              ? <>La línea de la factura dice: «{texto.replace(/\s+/g, ' ').trim() || '…'}». Solo en esta factura. {texto.length} de {MAX_TEXTO} letras.</>
              : <>Sale en la factura del cliente, junto al servicio: «{servicio}{texto.trim() ? ` · … · ${texto.replace(/\s+/g, ' ').trim()}` : ''}». Solo en esta factura. {texto.length} de {MAX_TEXTO} letras.</>}
          </p>
          {aviso && <p className="r21-frase" data-tono="mal" data-prueba="falta-texto">{aviso}</p>}
        </div>
        <div className="r22-suplido-pie">
          <button type="button" className="r21-boton" data-tipo="otro" data-prueba="cancelar-texto" disabled={ocupado} onClick={cerrar}>Cancelar</button>
          <button type="button" className="r21-boton" data-prueba="guardar-texto" disabled={ocupado} onClick={enviar}>Guardar</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
