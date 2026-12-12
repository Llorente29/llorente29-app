// src/modules/conta/gestoria/r21/FacturarMes.tsx
//
// R21 · «Facturar el mes», fiel a la maqueta aprobada (versión 1795798209-d437). Pinta, no lee nada: así se prueba y se
// captura con datos inventados. Los datos y los botones los pone pagina.tsx, con los servicios de hoy.
//   · Arriba, siempre: «Pendientes: N», que abre su lista (mes, cliente, importe, motivo y «Resolver»).
//   · Cinco pasos en orden. Uno solo activo, con un solo botón principal; los que faltan, en gris; los hechos, en verde
//     con su resultado en una línea.

import { useState, type ReactNode } from 'react'
import { avisoPasoDos, euros, mesLargo, type Caso, type Cuadre, type Pasos, type SerieCegid } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { buscarConceptos, type Accion } from './armar'
import { avisoErp10, MAX_TEXTO_FACTURA } from './textoFactura'
import { exportarTabla } from '@/modules/conta/ui/tabla/exportar'
import type { Cuenta555 } from '@/modules/conta/services/cegidService'
import { ElegirSuplido } from '../r23m/ElegirSuplido'
import { cuentaElegida } from '../r23m/cuentas555'
import { RepartirCobro } from './RepartirCobro'
import type { PropuestaPartir } from '../../../../../supabase/functions/_shared/factura/partirCobro'

export type Tono = 'trabajando' | 'bien' | 'mal'
export interface Frase { estado: Tono; frase: string }

export interface CasoVista extends Caso {
  acciones: Accion[]
  /** Lo que pasó al pulsar (verde) o por qué está en Pendientes (naranja). */
  hecho: string | null
  /** Resuelto en esta visita: ✓ con su frase, sin botones. */
  resuelto: boolean
  /** «Deshacer» solo donde se puede deshacer de verdad (lo dejado para después en esta pantalla). */
  deshacer: boolean
  /** Para «Otro concepto», «Buscar el cliente» y «Es otro cliente»: lo que se escribe a mano. */
  aMano: 'concepto' | 'cliente' | 'concepto_cliente' | null
}

export interface PendienteVista { clave: string; mes: string; cliente: string | null; importeCent: number; motivo: string }

export interface PropsFacturarMes {
  empresa: string
  mes: string
  meses: readonly { valor: string; texto: string }[]
  alCambiarMes: (m: string) => void
  pasos: Pasos
  /** Paso 1. */
  preparar: { frase: Frase | null; alPulsar: () => void }
  /** Paso 2. */
  casos: readonly CasoVista[]
  ocupado: string | null
  frases: Readonly<Record<string, Frase>>
  /** R23t · Los conceptos de QBO para «Otro concepto», los más usados primero (conceptosParaElegir). */
  conceptos: readonly { codigo: string; nombre: string; serie?: string; usos?: number }[]
  /** R21t · `textoFactura`: el «Texto en la factura» de un concepto elegido (vacío: el nombre del concepto). */
  alAccion: (clave: string, accion: Accion, aMano?: { concepto?: string; cliente?: number; titular?: string; cuenta?: string; texto?: string; nota?: string; textoFactura?: string }) => void
  /** R23m · Las 555 de la empresa y la siguiente libre, para «Es un suplido recibido». */
  cuentas555?: { cuentas: readonly Cuenta555[]; siguiente: string | null } | null
  alDeshacer: (clave: string) => void
  alDejarTodos: () => void
  /**
   * A09 · «Repartir» un cobro del banco que paga varios servicios del mismo cliente: la propuesta (su última factura de 2026 con
   * el mismo total), la retención de cada servicio y si la empresa retiene. Sin ella, no se ofrece.
   */
  repartir?: {
    retiene: boolean
    propuesta: (cliente: number, cobroCent: number) => PropuestaPartir | null
    retencionHabitual: (cliente: number, concepto: string) => boolean | null
    nuncaRetiene: (concepto: string) => boolean
  } | null
  /** Paso 3. */
  cuadre: Cuadre
  mandar: { cobros: number; frase: Frase | null; alPulsar: () => void }
  /** Paso 4. */
  serie1: SerieCegid | null
  vistoBueno: Frase | null
  alCoincide: () => void
  /** Paso 5. */
  serie3: SerieCegid | null
  contasimple: { cuotas: number; cent: number; frase: Frase | null; alPulsar: () => void }
  comprobar: { frase: Frase | null; faltan: readonly { cliente: number; nombre: string | null; serie: string; totalCent: number }[] | null; alPulsar: () => void }
  pendientes: readonly PendienteVista[]
  alResolverPendiente: (clave: string) => void
  /** R21e · El mes aún no tiene cobros: lo que GoCardless tiene previsto, en una frase. Con él, abre en el paso 1. */
  sinCobros?: string | null
  /** R22a · Paso 4: «Revisar las N facturas» (cómo quedarán, con el modelo de Sumied). Sin él, no sale el botón. */
  /** R23u · Con «Facturar con Sumied», las de todas las series, con su desglose («197 de la serie 1 · 11 de Contasimple · 4 simplificadas»). */
  revisar?: { facturas: number; desglose?: string | null; alAbrir: () => void } | null
  /** R22b · Las facturas marcadas con «Hay un error» en la revisión: salen en Pendientes, con «Ver la factura». */
  conError?: readonly { clave: string; cliente: string; importeCent: number; frase: string; quien: string | null }[]
  alVerFactura?: (clave: string) => void
  /** R23 · «Facturar con Sumied» encendido desde este mes: abre «Emitir las facturas» (pasos 4 y 5 de Sumied). */
  sumied?: { alEmitir: () => void } | null
  /** R23f · «Cobros y facturas del mes» (paso 3 de Sumied): cada cobro y dónde está, y la lista de facturas para QBO. */
  relacion?: { alAbrir: () => void } | null
  /** R23o · Con los pasos de Sumied (pasos.sumied): el visto bueno de QBO en una frase (dado, falta o era de otras cifras),
   *  lo emitido del mes y «Lo que se factura en <mes>» (el resumen del R23n), para el paso 3. */
  conSumied?: { vistoBueno: Frase; emitidas: number; sinPdf: number; resumen?: ReactNode } | null
  /** R23i · «Enviar las facturas» emitidas a los clientes, con el PDF guardado al emitir. */
  envio?: { alAbrir: () => void } | null
  /** F3 · Dentro del marco de 3 pasos: solo estos pasos (2, o 3 a 5), sin el título, la barra ni «Empezar desde el paso 1». */
  soloPasos?: readonly number[] | null
  /** F3 · Si las vías del paso 1 no cuadran, el porqué: «Emitir las facturas» no se puede pulsar y lo dice al lado. */
  bloqueoEmitir?: string | null
}

const TITULOS = ['Preparar el mes', 'Resolver lo pendiente', 'Mandar a Cegid', 'Precalcular en Cegid y pedir el visto bueno', 'Generar las facturas']
const EXPLICA = [
  'Sumied lo lee todo solo: lo cobrado por GoCardless, el banco y la tarjeta, y los clientes y facturas de Cegid. Lo hace cada noche; este botón es para tenerlo al minuto.',
  'Solo lo que Sumied no puede decidir solo, incluidas las fichas de Cegid a las que les falta algo para emitir. Cada caso tiene su botón. Si uno no se puede resolver ahora, «Dejar para después» lo guarda en Pendientes y se sigue facturando el resto.',
  'Escribe en Cegid una línea por cada cobro. Todavía no es una factura. Solo se puede mandar si el cuadre da 0 €.',
  'Cegid calcula las facturas sin hacerlas. Comprueba que su total es el de Sumied y manda el listado a QBO.',
  'Cuando QBO da el visto bueno, Cegid emite las facturas con Verifactu. Primero la serie 1 y después Contasimple, en la serie 3. Sumied comprueba después que están todas.',
]
// R23o · Con «Facturar con Sumied» encendido desde este mes: los pasos 3 a 5 no hablan de Cegid y no hay «Mandar a Cegid».
const TITULOS_SUMIED = ['Preparar el mes', 'Resolver lo pendiente', 'Revisar las facturas', 'Emitir las facturas', 'Comprobar las facturas emitidas']
// R23t · Con «Facturar con Sumied», ninguna explicación dice «Cegid»: los clientes y los conceptos son los de QBO.
const EXPLICA_SUMIED = [
  'Sumied lo lee todo solo: lo cobrado por GoCardless, el banco y la tarjeta, y las fichas de los clientes. Lo hace cada noche; este botón es para tenerlo al minuto.',
  'Solo lo que Sumied no puede decidir solo, incluidas las fichas de clientes a las que les falta algo para emitir. Cada caso tiene su botón. Si uno no se puede resolver ahora, «Dejar para después» lo guarda en Pendientes y se sigue facturando el resto.',
  'Mira cómo queda cada factura y manda a QBO el PDF y el Excel. Cuando QBO da el visto bueno y la diferencia es 0,00 €, se abre el paso 4.',
  'Sumied emite las facturas del mes de una vez, con la numeración de QBO: la serie 1 y Contasimple. Antes de emitir lo comprueba todo y te pregunta.',
  'Cada factura emitida, con su número, su fecha y su PDF. Emitir no manda nada al cliente.',
]
const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`
const mesCorto = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`
const linea = (f: Frase | null, prueba: string) => f && <p className="r21-frase" data-prueba={prueba} data-tono={f.estado === 'trabajando' ? undefined : f.estado} role="status">{f.frase}</p>

export function FacturarMes(p: PropsFacturarMes) {
  const [verPendientes, setVerPendientes] = useState(false)
  const [abiertoPaso2, setAbiertoPaso2] = useState(false)
  const [noCoincide, setNoCoincide] = useState(false)
  const [aMano, setAMano] = useState<Record<string, { concepto: string; cliente: string }>>({})
  // R23t · Lo escrito en el buscador de «Otro concepto», por caso.
  const [buscando, setBuscando] = useState<Record<string, string>>({})
  // Las casillas para escribir a mano salen al pulsar «Es otro cliente», «Buscar el cliente» u «Otro concepto», como en la maqueta.
  const [escribiendo, setEscribiendo] = useState<Set<string>>(new Set())
  // R23m · «Es un suplido recibido»: a nombre de quién y a qué 555, por caso.
  const [suplido, setSuplido] = useState<Record<string, { titular: string; cuenta: string }>>({})
  // R23n · «Factura simplificada»: el texto de su línea (sale en la factura) y la nota interna (no sale), por caso.
  const [simpl, setSimpl] = useState<Record<string, { texto: string; nota: string }>>({})
  // R21t · «Texto en la factura» de un concepto elegido, por caso (sin tocar: el propuesto).
  const [textos, setTextos] = useState<Record<string, string>>({})
  // A07 · «Está bien así, facturar»: antes de guardarlo se enseña cómo sale (base, IVA, retención y total), por caso.
  const [confirmar, setConfirmar] = useState<Set<string>>(new Set())
  // A09 · «Repartir en varias líneas», abierto a mano (sin propuesta), por caso.
  const [repartirAbierto, setRepartirAbierto] = useState<Set<string>>(new Set())
  // R21d · «Empezar desde el paso 1»: recorrer los pasos ya hechos, uno a uno, con sus cifras de verdad, hasta el paso en
  // el que está el mes. No deshace nada: lo hecho sigue hecho, y el paso de no retorno (generar en Cegid) no se repasa.
  const [repaso, setRepaso] = useState<number | null>(null)
  const real: typeof p.pasos = p.sinCobros
    ? { ...p.pasos, actual: 1, pasos: p.pasos.pasos.map((x) => ({ ...x, hecho: false, activo: x.numero === 1, resultado: null })) }
    : p.pasos
  const hastaDonde = Math.min(real.actual, 5)
  const enRepaso = repaso !== null && repaso < hastaDonde
  const pasos = enRepaso
    ? real.pasos.map((x) => ({ ...x, hecho: x.numero < repaso, activo: x.numero === repaso }))
    : real.pasos
  const actual = enRepaso ? (repaso as 1 | 2 | 3 | 4 | 5) : real.actual
  const hechos = pasos.filter((x) => x.hecho).length
  const nombreMes = mesLargo(p.mes).split(' de ')[0].toLowerCase()
  const mesNum = Number(p.mes.slice(5, 7))
  const anio = p.mes.slice(0, 4)
  const quedan = real.porResolver
  const avisoDos = avisoPasoDos(real.porResolver, real.nuevos)
  const conSumied = real.sumied
  const titulos = conSumied ? TITULOS_SUMIED : TITULOS
  const explica = conSumied ? EXPLICA_SUMIED : EXPLICA
  const ocupado = p.ocupado !== null

  /** R23t · Lo que hay que decidir: por resolver o nuevo (lo que Sumied guardó solo y nadie ha visto). */
  const porDecidir = (c: CasoVista) => !c.resuelto && (c.estado === 'por_resolver' || c.estado === 'nuevo')
  const tarjeta = (c: CasoVista) => {
    const f = p.frases[c.clave]
    const escrito = aMano[c.clave] ?? { concepto: '', cliente: '' }
    const abierto = !c.resuelto
    // A09 · Un cobro del banco o con tarjeta que se factura a mano: con su cliente (escrito o el suyo), se puede repartir en
    // varias líneas. Si su última factura de 2026 es del mismo total, Sumied lo propone (y ese es el botón principal).
    const facturarAMano = c.acciones.find((a) => a.efecto.que === 'facturar_a_mano')
    const clienteReparto = escrito.cliente ? Number(escrito.cliente) : facturarAMano?.efecto.que === 'facturar_a_mano' ? facturarAMano.efecto.cliente : null
    const puedeRepartir = !!p.repartir && !!facturarAMano && /^(mov|tpv):/.test(c.clave) && abierto && escribiendo.has(c.clave) && !!clienteReparto && clienteReparto > 0
    const propuestaReparto = puedeRepartir ? p.repartir!.propuesta(clienteReparto!, c.importeCent) : null
    const repartiendo = puedeRepartir && (!!propuestaReparto || repartirAbierto.has(c.clave))
    // A09 · El botón que guarda lo escrito a mano (ya abiertas sus casillas).
    const guardaAMano = (a: Accion) => escribiendo.has(c.clave) && ['atar_a_mano', 'facturar_a_mano', 'concepto_a_mano'].includes(a.efecto.que)
    const algunoGuarda = c.acciones.some(guardaAMano)
    // R21t · Un caso que se resuelve eligiendo concepto («Sí, con el …» u «Otro concepto»): lleva «Texto en la factura», ya
    // escrito con el de GoCardless legible. Con propuesta, se ve desde el principio; sin ella, al abrir «Otro concepto».
    const conTexto = c.acciones.find((a) => a.efecto.que === 'concepto' || a.efecto.que === 'concepto_a_mano')
    const textoPropuesto = conTexto && (conTexto.efecto.que === 'concepto' || conTexto.efecto.que === 'concepto_a_mano') ? conTexto.efecto.texto ?? '' : ''
    const texto = textos[c.clave] ?? textoPropuesto
    const verTexto = !!conTexto && abierto && porDecidir(c) && (c.acciones.some((a) => a.efecto.que === 'concepto') || escribiendo.has(c.clave))
    const aviso = verTexto && !conSumied ? avisoErp10(texto) : null
    const campoTexto = verTexto && (
      <label className="r21t-texto" data-prueba="texto-factura-campo">
        <span className="r21t-etiqueta">Texto en la factura</span>
        <input type="text" aria-label="Texto en la factura" data-prueba="texto-factura" maxLength={MAX_TEXTO_FACTURA} value={texto} disabled={ocupado}
          placeholder="Vacío: la línea lleva el nombre del concepto" onChange={(e) => setTextos((m) => ({ ...m, [c.clave]: e.target.value }))} />
        <span className="r21t-ayuda">Es lo que verá el cliente. El concepto decide la cuenta y la serie.</span>
        {aviso && <span className="r21t-aviso" data-prueba="texto-factura-erp10">{aviso}</span>}
      </label>
    )
    return (
      <div key={c.clave} id={`r21-caso-${c.clave}`} className="r21-caso" data-prueba="caso" data-clave={c.clave} data-tipo={c.tipo} data-estado={c.resuelto ? 'resuelto' : c.estado}>
        <div className="r21-tipo" data-antes={c.deMesAnterior ? 'si' : undefined}>
          {c.estado === 'nuevo' && <span className="r21-nuevo" data-prueba="nuevo">Nuevo</span>}
          {c.deMesAnterior && c.pendiente ? `De ${mesLargo(c.pendiente.mes).toLowerCase()} · ` : ''}{c.tipoTexto}</div>
        <div className="r21-caso-titulo">{c.frase}</div>
        {abierto && porDecidir(c) && c.propuesta && <div className="r21-propuesta" data-prueba="propuesta"><strong>Sumied propone:</strong> {c.propuesta}</div>}
        {abierto && porDecidir(c) && !c.propuesta && c.falta && <div className="r21-falta" data-prueba="falta">{c.falta}</div>}
        {/* R23t · Un pago con tarjeta sin abono del banco: aún no es cobrado. Se dice en gris, sin botones de decisión. */}
        {c.estado === 'esperando' && <div className="r21-esperando" data-prueba="esperando">{c.falta}</div>}
        {c.hecho && (
          <div className="r21-hecho" data-prueba="caso-hecho">{c.resuelto ? '✓' : '⏸'} {c.hecho}
            {c.deshacer && <button type="button" className="r21-deshacer" disabled={ocupado} onClick={() => p.alDeshacer(c.clave)}>Deshacer</button>}</div>
        )}
        {abierto && c.aMano && escribiendo.has(c.clave) && (
          <div className="r21-elegir">
            {(c.aMano === 'concepto' || c.aMano === 'concepto_cliente') && (() => {
              // R23t · Todos los conceptos de QBO, los más usados primero, con un buscador. El elegido sigue en la lista
              // aunque el buscador no lo encuentre (no se pierde lo elegido al seguir escribiendo).
              const q = buscando[c.clave] ?? ''
              const vistos = buscarConceptos(p.conceptos, q)
              const elegido = p.conceptos.find((o) => o.codigo === escrito.concepto)
              const lista = elegido && !vistos.includes(elegido) ? [elegido, ...vistos] : vistos
              return (
                <span className="r21-concepto" data-prueba="elegir-concepto">
                  <input type="search" aria-label="Buscar concepto" data-prueba="buscar-concepto" placeholder="Buscar concepto por nombre o código" value={q} disabled={ocupado}
                    onChange={(e) => setBuscando((m) => ({ ...m, [c.clave]: e.target.value }))} />
                  <select aria-label="Concepto" data-prueba="concepto" value={escrito.concepto} disabled={ocupado} onChange={(e) => setAMano((m) => ({ ...m, [c.clave]: { ...escrito, concepto: e.target.value } }))}>
                    <option value="">{lista.length ? `Concepto… (${lista.length})` : 'Ningún concepto con esas palabras'}</option>
                    {lista.map((o) => <option key={o.codigo} value={o.codigo}>{o.codigo} · {o.nombre}</option>)}
                  </select>
                  {/* R21t · Debajo del concepto y de su misma anchura. */}
                  {campoTexto}
                </span>
              )
            })()}
            {(c.aMano === 'cliente' || c.aMano === 'concepto_cliente') && (
              <input aria-label="Cliente (código)" inputMode="numeric" size={16} placeholder="Cliente (código)" value={escrito.cliente} disabled={ocupado}
                onChange={(e) => setAMano((m) => ({ ...m, [c.clave]: { ...escrito, cliente: e.target.value.replace(/\D/g, '') } }))} />
            )}
          </div>
        )}
        {/* R21t · Con propuesta y sin abrir «Otro concepto»: el texto, solo, con la misma anchura. */}
        {campoTexto && !(c.aMano && escribiendo.has(c.clave)) && <div className="r21-elegir"><span className="r21-concepto">{campoTexto}</span></div>}
        {puedeRepartir && !repartiendo && (
          <div className="r21-acciones">
            <button type="button" className="r21-accion" data-prueba="repartir-abrir" disabled={ocupado}
              onClick={() => setRepartirAbierto((x) => new Set(x).add(c.clave))}>Paga varios servicios: repartir en líneas</button>
          </div>
        )}
        {repartiendo && (
          <RepartirCobro key={`${c.clave}|${clienteReparto}`} cobroCent={c.importeCent} retiene={p.repartir!.retiene} conceptos={p.conceptos} propuesta={propuestaReparto}
            retencionHabitual={(k) => p.repartir!.retencionHabitual(clienteReparto!, k)} nuncaRetiene={p.repartir!.nuncaRetiene} ocupado={ocupado}
            alGuardar={(lineas, como) => p.alAccion(c.clave, { id: 'partir', texto: como === 'propuesta' ? 'Sí, como su factura' : 'Guardar el reparto', principal: true,
              efecto: { que: 'partir', clave: c.clave, cliente: clienteReparto!, lineas } })} />
        )}
        {abierto && suplido[c.clave] && (
          <div className="r21-elegir" data-prueba="elegir-suplido">
            <ElegirSuplido titular={suplido[c.clave].titular} cuenta={suplido[c.clave].cuenta} cuentas={p.cuentas555?.cuentas ?? null} siguiente={p.cuentas555?.siguiente ?? null}
              ocupado={ocupado} alCambiar={(x) => setSuplido((m) => ({ ...m, [c.clave]: { ...m[c.clave], ...x } }))} />
          </div>
        )}
        {abierto && simpl[c.clave] && (
          <div className="r21-elegir r23n-simplificada" data-prueba="elegir-simplificada">
            <label className="r22-suplido-campo">Qué se cobró (sale en la factura)
              <input type="text" data-prueba="simplificada-texto" maxLength={250} value={simpl[c.clave].texto} disabled={ocupado} placeholder="Por ejemplo: Cita online, consultas"
                onChange={(e) => setSimpl((m) => ({ ...m, [c.clave]: { ...m[c.clave], texto: e.target.value } }))} />
            </label>
            <label className="r22-suplido-campo">Nota interna: quién pagó y por qué va sin destinatario (no sale en la factura)
              <input type="text" data-prueba="simplificada-nota" maxLength={300} value={simpl[c.clave].nota} disabled={ocupado} placeholder="Por ejemplo: pagó con tarjeta el 16/11; no da su NIF"
                onChange={(e) => setSimpl((m) => ({ ...m, [c.clave]: { ...m[c.clave], nota: e.target.value } }))} />
            </label>
            <p className="r22-suplido-ayuda">Factura simplificada de la serie S, sin destinatario (hasta 400 €). La emite Sumied en «Emitir las facturas»{conSumied ? '' : '; no va a Cegid'}.</p>
          </div>
        )}
        {abierto && confirmar.has(c.clave) && (() => {
          const a = c.acciones.find((x) => x.efecto.que === 'aceptar_retencion')
          if (!a || a.efecto.que !== 'aceptar_retencion') return null
          const e = a.efecto
          return (
            <div className="r21-elegir a07-confirmar" data-prueba="confirmar-retencion" role="group" aria-label="Cómo se factura">
              <p className="a07-confirmar-titulo">Se factura así:</p>
              <dl className="a07-cifras">
                <div><dt>Base</dt><dd>{euros(e.baseCent)}</dd></div>
                <div><dt>IVA (21 %)</dt><dd>{euros(e.ivaCent)}</dd></div>
                <div><dt>Retención (15 %)</dt><dd>{e.con ? `− ${euros(e.retencionCent)}` : 'Sin retención'}</dd></div>
                <div className="a07-total"><dt>Total</dt><dd>{euros(e.totalCent)}</dd></div>
              </dl>
              <div className="r21-acciones">
                <button type="button" className="r21-accion" data-principal="si" data-prueba="confirmar-retencion-si" disabled={ocupado}
                  onClick={() => { setConfirmar((x) => { const y = new Set(x); y.delete(c.clave); return y }); p.alAccion(c.clave, a) }}>Sí, facturar así</button>
                <button type="button" className="r21-accion" disabled={ocupado}
                  onClick={() => setConfirmar((x) => { const y = new Set(x); y.delete(c.clave); return y })}>Volver</button>
              </div>
            </div>
          )
        })()}
        {abierto && c.estado !== 'esperando' && !confirmar.has(c.clave) && (
          <div className="r21-acciones">
            {c.acciones.filter((a) => !(c.estado === 'pendiente' && a.efecto.que === 'dejar')).map((a) => (
              <button key={a.id} type="button" className="r21-accion" disabled={ocupado}
                // A09 · Con las casillas de «Buscar el cliente» u «Otro concepto» abiertas, su botón es el que guarda: «Facturar a este
                // cliente», y es el principal (salvo que Sumied proponga repartirlo como su factura: entonces, ése).
                data-principal={(guardaAMano(a) ? !repartiendo : a.principal && !repartiendo && !algunoGuarda) ? 'si' : undefined}
                data-prueba={guardaAMano(a) ? 'facturar-a-este-cliente' : undefined}
                onClick={() => {
                  if (a.efecto.que === 'suplido_recibido') {
                    const s = suplido[c.clave]
                    if (!s) { setSuplido((m) => ({ ...m, [c.clave]: { titular: (a.efecto as { titular: string | null }).titular ?? '', cuenta: '' } })); return }
                    p.alAccion(c.clave, a, { titular: s.titular, cuenta: cuentaElegida(p.cuentas555?.cuentas ?? null, s.titular, s.cuenta) ?? undefined })
                    return
                  }
                  if (a.efecto.que === 'aceptar_retencion') { setConfirmar((x) => new Set(x).add(c.clave)); return }
                  if (a.efecto.que === 'simplificada') {
                    const x = simpl[c.clave]
                    if (!x) { setSimpl((m) => ({ ...m, [c.clave]: { texto: '', nota: '' } })); return }
                    p.alAccion(c.clave, a, { texto: x.texto, nota: x.nota })
                    return
                  }
                  const aManoEs = ['atar_a_mano', 'facturar_a_mano', 'concepto_a_mano'].includes(a.efecto.que)
                  if (aManoEs && !escribiendo.has(c.clave)) {
                    // R21t · «Otro concepto» se abre con el concepto por defecto ya elegido (el 0039, si no hay propuesta o es el 0039).
                    const porDefecto = a.efecto.que === 'concepto_a_mano' ? a.efecto.porDefecto ?? null : null
                    if (porDefecto && !escrito.concepto && p.conceptos.some((o) => o.codigo === porDefecto)) setAMano((m) => ({ ...m, [c.clave]: { ...escrito, concepto: porDefecto } }))
                    setEscribiendo((x) => new Set(x).add(c.clave)); return
                  }
                  p.alAccion(c.clave, a, { concepto: escrito.concepto || undefined, cliente: escrito.cliente ? Number(escrito.cliente) : undefined,
                    ...(a.efecto.que === 'concepto' || a.efecto.que === 'concepto_a_mano' ? { textoFactura: texto } : {}) })
                }}>{a.efecto.que === 'suplido_recibido' && suplido[c.clave] ? 'Guardar: es un suplido recibido' : a.efecto.que === 'simplificada' && simpl[c.clave] ? 'Guardar: factura simplificada'
                  : guardaAMano(a) ? (a.efecto.que === 'facturar_a_mano' ? (a.efecto.cliente == null ? 'Facturar a este cliente' : 'Facturar con este concepto') : a.efecto.que === 'atar_a_mano' ? 'Unir a este cliente' : 'Confirmar este concepto') : a.texto}</button>
            ))}
          </div>
        )}
        {linea(f ?? null, 'caso-frase')}
      </div>
    )
  }

  const grupos = [...p.casos.reduce((m, c) => {
    const g = m.get(c.tipoTexto) ?? { tipo: c.tipo, texto: c.tipoTexto, casos: [] as CasoVista[], totalCent: 0, porResolver: 0, esperando: 0, pendientes: 0 }
    g.casos.push(c); g.totalCent += c.importeCent
    if (porDecidir(c)) g.porResolver += 1
    else if (c.estado === 'esperando') g.esperando += 1
    else if (!c.resuelto && c.estado === 'pendiente') g.pendientes += 1
    return m.set(c.tipoTexto, g)
  }, new Map<string, { tipo: string; texto: string; casos: CasoVista[]; totalCent: number; porResolver: number; esperando: number; pendientes: number }>()).values()]
    .map((g) => ({ ...g, casos: [...g.casos].sort((a, b) => b.importeCent - a.importeCent) }))
    .sort((a, b) => (b.porResolver > 0 ? 1 : 0) - (a.porResolver > 0 ? 1 : 0) || b.totalCent - a.totalCent)
  const totalPendientes = p.pendientes.reduce((t, x) => t + x.importeCent, 0)
  const conError = p.conError ?? []
  // R21h · Lo de «Pendientes» de este mes que aún no está en lo cobrado (pagos con tarjeta sin abono del banco): se dice
  // en la fila del cuadre, para que «Pendientes: N · X €» y la fila no parezcan dos cifras que no cuadran.
  const sinAbonoCent = Math.max(0, p.pendientes.filter((x) => x.mes.slice(0, 7) === p.mes).reduce((t, x) => t + x.importeCent, 0) - p.cuadre.pendientesCent)
  const bajarPendientes = () => exportarTabla('xlsx', {
    nombre: `Pendientes ${p.empresa} ${p.mes}`, titulo: `Pendientes de facturar · ${p.empresa}`,
    subtitulo: `${n(p.pendientes.length, 'caso', 'casos')} · ${euros(totalPendientes)} · fuera de la factura hasta resolverlos`,
    columnas: [{ titulo: 'Mes' }, { titulo: 'Cliente' }, { titulo: 'Importe', cifra: true }, { titulo: 'Qué pasa' }],
    filas: p.pendientes.map((x) => [mesCorto(x.mes), x.cliente ?? '', x.importeCent / 100, x.motivo]),
  })

  // R23o · Los pasos 3 a 5 con «Facturar con Sumied»: un botón principal por paso, y ninguno habla de Cegid.
  const cs = p.conSumied ?? null
  const nFacturas = p.revisar?.facturas ?? p.serie1?.facturas ?? 0
  const pasoTresSumied = (
    <>
      {cs && linea(cs.vistoBueno, 'visto-bueno-qbo')}
      {linea(p.vistoBueno, 'visto-bueno')}
      {p.mandar.cobros > 0 ? (
        <div className="r21-botones" data-prueba="anadir-cobros">
          <button type="button" className="r21-boton" data-prueba="anadir" disabled={!p.pasos.puedeMandar || p.mandar.frase?.estado === 'trabajando'} onClick={p.mandar.alPulsar}>
            Añadir {n(p.mandar.cobros, 'cobro', 'cobros')} a las facturas</button>
          <span className="r21-nota">{p.mandar.cobros === 1 ? 'Es un cobro ya resuelto que aún no está en ninguna factura' : 'Son cobros ya resueltos que aún no están en ninguna factura'}. Después, «Revisar las facturas».</span>
          {/* A08 · Ningún botón apagado sin decir por qué. */}
          {!p.pasos.puedeMandar && p.pasos.porQueNoMandar && <span className="r21-por-que" data-prueba="por-que-no-anadir">{p.pasos.porQueNoMandar}</span>}
        </div>
      ) : (
        <div className="r21-botones" data-prueba="revisar">
          <button type="button" className="r21-boton" disabled={!p.revisar || nFacturas === 0} onClick={p.revisar?.alAbrir}>Revisar las {nFacturas.toLocaleString('es-ES')} {nFacturas === 1 ? 'factura' : 'facturas'}</button>
          <span className="r21-nota">{p.revisar?.desglose && <><strong data-prueba="desglose-revisar">{p.revisar.desglose}.</strong> </>}Cómo quedará cada una, con lo que hay que mirar marcado. Desde ahí, el PDF y el Excel para QBO, y «Todo correcto» cuando QBO da el visto bueno.</span>
        </div>
      )}
      {p.relacion && (
        <div className="r21-botones" data-prueba="abrir-relacion">
          <button type="button" className="r21-boton" data-tipo="otro" onClick={p.relacion.alAbrir}>Cobros y facturas del mes</button>
          <span className="r21-nota">Cada cobro y dónde está (en su factura, pagando una que ya existía o pendiente), y la lista de facturas para QBO.</span>
        </div>
      )}
    </>
  )
  const pasoCuatroSumied = (
    <>
      <div className="r21-cifra-caja">
        <div>Se emiten, con el visto bueno de QBO:</div>
        <div className="r21-cifra" data-prueba="cifra-emitir">{p.serie1 ? `${euros(p.serie1.totalCent)} · ${n(p.serie1.facturas, 'factura', 'facturas')}` : '—'}</div>
        <div className="r21-cifra-nota">De la serie 1. Las de Contasimple (serie 3) salen a la vez, con su número. Antes de emitir, Sumied lo comprueba todo y te pregunta.</div>
      </div>
      <div className="r21-botones" data-prueba="emitir-sumied">
        <button type="button" className="r21-boton" disabled={!p.sumied || !!p.bloqueoEmitir} onClick={p.sumied?.alEmitir}>Emitir las facturas</button>
        {p.bloqueoEmitir && <span className="r21-por-que" data-prueba="por-que-no-emitir">{p.bloqueoEmitir}</span>}
      </div>
    </>
  )
  const pasoCincoSumied = (
    <>
      {cs && cs.emitidas > 0 && (
        <p className="r21-frase" data-prueba="emitidas" data-tono={cs.sinPdf ? 'mal' : 'bien'} role="status">
          {n(cs.emitidas, 'factura emitida', 'facturas emitidas')}{cs.sinPdf ? `; ${n(cs.sinPdf, 'no tiene', 'no tienen')} su PDF: ábrelas y pulsa «Hacer los PDF que faltan».` : ', todas con su PDF.'}</p>
      )}
      <div className="r21-botones" data-prueba="ver-emitidas">
        <button type="button" className="r21-boton" disabled={!p.sumied} onClick={p.sumied?.alEmitir}>Ver las facturas emitidas</button>
        <span className="r21-nota">Con su número, su fecha y su PDF. Emitir no manda nada al cliente: el correo con el PDF es otro paso.</span>
      </div>
    </>
  )

  const cuerpo: Record<number, ReactNode> = {
    1: (
      <>
        {linea(p.preparar.frase, 'preparar-frase')}
        <div className="r21-botones"><button type="button" className="r21-boton" disabled={p.preparar.frase?.estado === 'trabajando'} onClick={p.preparar.alPulsar}>Preparar {nombreMes}</button></div>
      </>
    ),
    2: (
      <>
        <div className="r21-casos" data-prueba="casos">
          {/* R21g · Por tipo, con su total y ordenadas por importe. Un grupo se abre solo si tiene algo por resolver
              (o si hay pocos casos): así se ve primero lo que hay que hacer, no un muro de tarjetas. */}
          {grupos.map((g) => (
            <details key={g.tipo} className="r21-grupo" data-prueba="grupo" data-tipo={g.tipo} open={g.porResolver > 0 || p.casos.length <= 6}>
              <summary>
                <span className="r21-grupo-titulo">{g.texto}</span>
                <span className="r21-grupo-cuenta">{n(g.casos.length, 'caso', 'casos')}{[g.porResolver ? `${g.porResolver} por resolver` : '', g.pendientes ? `${g.pendientes} en Pendientes` : '',
                  g.esperando ? `${g.esperando} ${g.esperando === 1 ? 'espera' : 'esperan'} al banco` : ''].filter(Boolean).map((x) => ` · ${x}`).join('')}</span>
                <span className="r21-grupo-total">{euros(g.totalCent)}</span>
              </summary>
              <div className="r21-grupo-casos">{g.casos.map(tarjeta)}</div>
            </details>
          ))}
          <div className="r21-quedan" data-prueba="quedan" data-tono={quedan ? 'ambar' : undefined}>{quedan ? `Quedan ${n(quedan, 'caso', 'casos')} por resolver.` : 'No queda nada por resolver.'}
            {real.esperando > 0 && <span className="r21-nota" data-prueba="esperan-al-banco"> {real.esperando === 1 ? 'Un pago con tarjeta espera' : `${real.esperando} pagos con tarjeta esperan`} a que el banco {real.esperando === 1 ? 'lo abone' : 'los abone'}: aún no es cobrado y no hay que decidir nada.</span>}</div>
        </div>
        {quedan > 0 && (
          <div className="r21-botones">
            <button type="button" className="r21-boton" data-tipo="dejar" disabled={ocupado} onClick={p.alDejarTodos}>Dejar {quedan === 1 ? 'el 1' : `los ${quedan}`} para después y seguir</button>
            <span className="r21-nota">O resuélvelos uno a uno. Lo que se deja para después no entra en esta factura.</span>
          </div>
        )}
      </>
    ),
    3: (
      <>
        {/* R23p · Con «Facturar con Sumied», el cuadre del paso es el de la tarjeta «Lo que se factura en <mes>»: uno solo. */}
        {conSumied && cs?.resumen && <div className="r23o-resumen" data-prueba="resumen-del-mes">{cs.resumen}</div>}
        {!(conSumied && cs?.resumen) && <div className="r21-cuadre" data-prueba="cuadre">
          <div><span>Cobrado de clientes en el mes (GoCardless, banco y tarjeta)</span><strong>{euros(p.cuadre.cobradoCent)}</strong></div>
          <div><span>{conSumied ? '− En las facturas del mes (serie 1)' : p.mandar.cobros > 0 ? '− Se manda a Cegid' : '− Mandado a Cegid'}</span><span>{euros(p.cuadre.mandadoCent)}</span></div>
          <div><span>− Paga facturas que ya existían</span><span>{euros(p.cuadre.pagaFacturasCent)}</span></div>
          {p.cuadre.suplidoRecibidoCent > 0 && <div data-prueba="cuadre-suplido"><span>− Suplidos recibidos (a la 555, sin factura hasta que acabe el trámite)</span><span>{euros(p.cuadre.suplidoRecibidoCent)}</span></div>}
          {p.cuadre.simplificadaCent > 0 && <div data-prueba="cuadre-simplificadas"><span>{conSumied ? '− Facturas simplificadas (serie S, sin destinatario: se emiten aparte)' : '− Facturas simplificadas (serie S, sin destinatario: las emite Sumied, no van a Cegid)'}</span><span>{euros(p.cuadre.simplificadaCent)}</span></div>}
          {p.cuadre.despuesCent !== 0 && <div data-prueba="despues"><span>{conSumied ? '− Contasimple (serie 3): sus facturas se emiten a la vez, en el paso 4' : '− Contasimple (serie 3): se manda después de generar la serie 1'}</span><span>{euros(p.cuadre.despuesCent)}</span></div>}
          <div><span>− Pendientes: fuera de esta factura hasta resolverlos{sinAbonoCent > 0 ? ` (los otros ${euros(sinAbonoCent)} de «Pendientes» son pagos con tarjeta que el banco aún no ha abonado: todavía no son cobrado)` : ''}</span><span>{euros(p.cuadre.pendientesCent)}</span></div>
          <div className="r21-diferencia" data-cuadra={p.cuadre.cuadra ? 'si' : 'no'} data-prueba="diferencia"><span>Diferencia</span><span>{euros(p.cuadre.diferenciaCent)}</span></div>
          {p.cuadre.sinExplicar.map((x) => <div key={x.clave} data-prueba="sin-explicar"><span>{x.texto}</span><span>{euros(x.cent)}</span></div>)}
        </div>}
        {conSumied && cs?.resumen && p.cuadre.sinExplicar.length > 0 && <div className="r21-cuadre" data-prueba="cuadre-sin-explicar">
          {p.cuadre.sinExplicar.map((x) => <div key={x.clave} data-prueba="sin-explicar"><span>{x.texto}</span><span>{euros(x.cent)}</span></div>)}
        </div>}
        {!p.cuadre.cuadra && <p className="r21-frase" data-tono="mal">{conSumied ? 'Hasta que la diferencia sea 0,00 €, no se emite nada: resuelve o deja para después lo que falta en el paso 2.' : 'Hasta que la diferencia sea 0,00 €, no se manda nada: resuelve o deja para después lo que falta en el paso 2.'}</p>}
        {linea(p.mandar.frase, 'mandar-frase')}
        {conSumied && pasoTresSumied}
        {!conSumied && !(enRepaso && p.mandar.cobros === 0) && <div className="r21-botones">
          <button type="button" className="r21-boton" data-prueba="mandar" disabled={!p.pasos.puedeMandar || p.mandar.frase?.estado === 'trabajando'} onClick={p.mandar.alPulsar}>
            Mandar {n(p.mandar.cobros, 'cobro', 'cobros')} a Cegid</button>
          {!p.pasos.puedeMandar && p.pasos.porQueNoMandar && <span className="r21-por-que" data-prueba="por-que-no-mandar">{p.pasos.porQueNoMandar}</span>}
        </div>}
      </>
    ),
    4: conSumied ? pasoCuatroSumied : (
      <>
        <ol className="r21-instrucciones">
          <li>En Cegid, abre <strong>Facturación › Automática</strong>.</li>
          <li>Pon <strong>Mes {mesNum}</strong>, <strong>Año {anio}</strong> y <strong>Serie 1</strong>. Deja el cliente vacío.</li>
          <li>Pulsa <strong>Precalcular facturación</strong>. Tarda unos 4 minutos. <span className="r21-nunca">Nunca «Generar».</span></li>
          <li>Pulsa <strong>Listado precálculo</strong> y guárdalo en PDF.</li>
        </ol>
        <div className="r21-cifra-caja">
          <div>Arriba, en «Total facturación», Cegid tiene que darte exactamente:</div>
          <div className="r21-cifra" data-prueba="cifra-cegid">{p.serie1 ? `${euros(p.serie1.totalCent)} · ${n(p.serie1.facturas, 'factura', 'facturas')}` : '—'}</div>
          <div className="r21-cifra-nota">Si sale otra cifra, no sigas: pulsa «No coincide» y Sumied te enseña lo mandado cliente a cliente.</div>
        </div>
        {p.revisar && p.revisar.facturas > 0 && (
          <div className="r21-botones" data-prueba="revisar">
            <button type="button" className="r21-boton" data-tipo="otro" onClick={p.revisar.alAbrir}>Revisar las {p.revisar.facturas.toLocaleString('es-ES')} {p.revisar.facturas === 1 ? 'factura' : 'facturas'}</button>
            {p.revisar.desglose && <span className="r21-nota" data-prueba="desglose-revisar">{p.revisar.desglose}</span>}
            <span className="r21-nota">Cómo quedará cada una al generarla, con lo que hay que mirar marcado. Desde ahí, el PDF y el Excel para QBO.</span>
          </div>
        )}
        {noCoincide && p.serie1 && (
          <div className="r21-tabla-caja" data-prueba="no-coincide">
            <p className="r21-frase">Lo mandado a Cegid en la serie 1, cliente a cliente: busca en el listado de Cegid el que falta o da otra cifra. Lo que Sumied no ve de la ficha de Cegid (la provincia, el periodo de facturación y la forma de pago) puede dejar a un cliente fuera del precálculo.</p>
            <table className="r21-tabla" aria-label="Lo mandado a Cegid, cliente a cliente">
              <thead><tr><th>Cliente de Cegid</th><th>Nombre</th><th className="r21-num">Líneas</th><th className="r21-num">Total</th></tr></thead>
              <tbody>{p.serie1.porCliente.map((c) => <tr key={c.cliente}><td>{c.cliente}</td><td>{c.nombre ?? '—'}</td><td className="r21-num">{c.lineas}</td><td className="r21-num">{euros(c.totalCent)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        {linea(p.vistoBueno, 'visto-bueno')}
        <div className="r21-botones">
          <button type="button" className="r21-boton" data-prueba="coincide" disabled={!p.serie1} onClick={p.alCoincide}>Coincide con Cegid</button>
          <button type="button" className="r21-boton" data-tipo="otro" disabled={!p.serie1} onClick={() => setNoCoincide((x) => !x)}>No coincide</button>
        </div>
      </>
    ),
    5: conSumied ? pasoCincoSumied : (
      <>
        <div className="r21-aviso-rojo">Solo con el visto bueno de QBO.</div>
        <ol className="r21-instrucciones">
          <li>En Cegid, <strong>Facturación › Automática</strong>, mes {mesNum}, serie 1: <strong>Precalcular</strong> y después <strong>Generar facturación</strong>.</li>
          <li>Vuelve aquí y pulsa <strong>Mandar Contasimple</strong>: {n(p.contasimple.cuotas, 'cuota', 'cuotas')}, {euros(p.contasimple.cent)}.</li>
          <li>En Cegid, lo mismo con la <strong>serie 3</strong>: Precalcular y Generar.</li>
        </ol>
        {linea(p.contasimple.frase, 'contasimple-frase')}
        {linea(p.comprobar.frase, 'comprobar-frase')}
        {p.comprobar.faltan && p.comprobar.faltan.length > 0 && (
          <div className="r21-tabla-caja" data-prueba="faltan">
            <table className="r21-tabla" aria-label="Facturas que faltan en Cegid">
              <thead><tr><th>Serie</th><th>Cliente de Cegid</th><th>Nombre</th><th className="r21-num">Total</th></tr></thead>
              <tbody>{p.comprobar.faltan.map((c) => <tr key={`${c.serie}-${c.cliente}`}><td>{c.serie}</td><td>{c.cliente}</td><td>{c.nombre ?? '—'}</td><td className="r21-num">{euros(c.totalCent)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        <div className="r21-botones">
          <button type="button" className="r21-boton" data-prueba="comprobar" disabled={p.comprobar.frase?.estado === 'trabajando'} onClick={p.comprobar.alPulsar}>Hecho: facturas generadas</button>
          {p.contasimple.cuotas > 0 && (
            <button type="button" className="r21-boton" data-tipo="otro" disabled={p.contasimple.frase?.estado === 'trabajando'} onClick={p.contasimple.alPulsar}>Mandar Contasimple</button>
          )}
        </div>
      </>
    ),
  }

  return (
    <div className="r21" data-pantalla="facturar-mes">
      <div className="r21-arriba">
        <span>Clientes › Facturar el mes · {p.empresa}</span>
        <button type="button" className="r21-pendientes" data-prueba="pendientes" aria-expanded={verPendientes} onClick={() => setVerPendientes((x) => !x)}>Pendientes: {p.pendientes.length}{p.pendientes.length ? ` · ${euros(totalPendientes)}` : ''}{conError.length ? ` · ${n(conError.length, 'factura con error', 'facturas con error')}` : ''}</button>
      </div>
      {verPendientes && (
        <div className="r21-lista-pendientes" data-prueba="lista-pendientes">
          <div className="r21-lista-cabeza">
            <h2>Pendientes</h2>
            {p.pendientes.length > 0 && <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-pendientes" onClick={bajarPendientes}>Descargar en Excel para QBO</button>}
          </div>
          {conError.length > 0 && (
            <div className="r21-con-error" data-prueba="facturas-con-error">
              <h3>Facturas con error ({conError.length})</h3>
              <p className="r21-nota">Marcadas en «Revisar las facturas». Hasta corregirlas, QBO no puede dar el visto bueno.</p>
              <table>
                <thead><tr><th>Cliente</th><th className="r21-num">Importe</th><th>Qué está mal</th><th /></tr></thead>
                <tbody>
                  {conError.map((x) => (
                    <tr key={x.clave} data-prueba="factura-con-error"><td>{x.cliente}</td><td className="r21-num">{euros(x.importeCent)}</td><td>{x.frase}{x.quien ? ` (${x.quien})` : ''}</td>
                      <td>{p.alVerFactura && <button type="button" className="r21-accion" data-prueba="ver-factura" onClick={() => { setVerPendientes(false); p.alVerFactura!(x.clave) }}>Ver la factura</button>}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {p.pendientes.length === 0 ? <p className="r21-nota">{conError.length ? 'No hay ningún cobro pendiente.' : 'No hay nada pendiente.'}</p> : (
            <table>
              <thead><tr><th>Mes</th><th>Cliente</th><th className="r21-num">Importe</th><th>Motivo</th><th /></tr></thead>
              <tbody>
                {p.pendientes.map((x) => (
                  <tr key={x.clave}><td>{mesCorto(x.mes)}</td><td>{x.cliente ?? '—'}</td><td className="r21-num">{euros(x.importeCent)}</td><td>{x.motivo}</td>
                    <td><button type="button" className="r21-accion" onClick={() => { setAbiertoPaso2(true); setVerPendientes(false); p.alResolverPendiente(x.clave) }}>Resolver</button></td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {!p.soloPasos && <><div className="r21-titulo-fila">
        <h1 className="r21-titulo">Facturar {mesLargo(p.mes).toLowerCase()}</h1>
        <label className="r21-mes">Mes
          <select value={p.mes} onChange={(e) => p.alCambiarMes(e.target.value)}>{p.meses.map((m) => <option key={m.valor} value={m.valor}>{m.texto}</option>)}</select>
        </label>
      </div>
      <p className="r21-intro">Sigue los pasos en orden. Cada paso tiene un solo botón. Mientras un paso no esté hecho, el siguiente no se abre. <strong>Solo se factura lo cobrado.</strong></p></>}

      {p.sinCobros && <div className="r21-frase" data-tono="bien" data-prueba="sin-cobros">{p.sinCobros}</div>}

      {!p.soloPasos && hastaDonde > 1 && (
        <div className="r21-botones" data-prueba="empezar">
          {enRepaso
            ? <button type="button" className="r21-boton" data-tipo="otro" onClick={() => setRepaso(null)}>Volver al paso {hastaDonde}</button>
            : <button type="button" className="r21-boton" data-tipo="otro" onClick={() => { setRepaso(1); setAbiertoPaso2(false) }}>Empezar desde el paso 1</button>}
          <span className="r21-nota">{conSumied ? 'Recorre los pasos ya hechos, uno a uno. No deshace nada.' : 'Recorre los pasos ya hechos, uno a uno. No deshace nada: lo mandado a Cegid sigue mandado.'}</span>
        </div>
      )}

      {!p.soloPasos && <div className="r21-progreso">
        <div className="r21-progreso-textos"><span data-prueba="paso-visible">Paso {Math.min(actual, 5)} de 5</span><span>{hechos} {hechos === 1 ? 'hecho' : 'hechos'}</span></div>
        <div className="r21-barra"><div style={{ width: `${hechos * 20}%` }} /></div>
      </div>}

      <div className="r21-pasos">
        {pasos.map((x, i) => {
          if (p.soloPasos && !p.soloPasos.includes(x.numero)) return null
          const abierto = x.activo || (x.numero === 2 && (abiertoPaso2 || !!p.soloPasos))
          return (
            <section key={x.numero} className="r21-paso" data-prueba={`paso-${x.numero}`} data-activo={x.activo ? 'si' : undefined} data-hecho={x.hecho ? 'si' : undefined}
              data-falta={!x.hecho && !x.activo ? 'si' : undefined} data-ambar={x.numero === 2 && !x.hecho && avisoDos && real.pasos[0].hecho ? 'si' : undefined} aria-labelledby={`r21-paso-${x.numero}`}>
              <div className="r21-paso-fila">
                <div className="r21-circulo" aria-hidden="true">{x.hecho ? '✓' : x.numero}</div>
                <div className="r21-paso-cuerpo">
                  <h2 id={`r21-paso-${x.numero}`}>{titulos[i]}</h2>
                  <p className="r21-explica">{explica[i]}</p>
                  {x.hecho && x.resultado && <div className="r21-resultado" data-prueba="resultado">✓ {x.resultado}</div>}
                  {/* R23t · El paso 2 con algo por resolver: en ámbar, qué falta y su botón. Nunca una marca verde con algo dentro. */}
                  {x.numero === 2 && !x.hecho && avisoDos && !enRepaso && (
                    <div className="r21-aviso-ambar" data-prueba="aviso-paso-2" role="status">
                      <span>{avisoDos}</span>
                      <button type="button" className="r21-boton" data-prueba="ver-nuevo" onClick={() => {
                        setAbiertoPaso2(true)
                        const k = p.casos.find((c) => c.estado === 'nuevo' && !c.resuelto)?.clave ?? p.casos.find((c) => porDecidir(c))?.clave
                        if (k) setTimeout(() => document.getElementById(`r21-caso-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
                      }}>{real.nuevos === 1 && quedan === 1 ? 'Ver el caso nuevo' : real.nuevos ? 'Ver los casos nuevos' : 'Resolverlos'}</button>
                    </div>
                  )}
                  {enRepaso && x.activo && real.pasos[i].resultado && <div className="r21-resultado" data-prueba="resultado-repaso">✓ {real.pasos[i].resultado}</div>}
                  {x.hecho && x.numero === 2 && !abiertoPaso2 && p.casos.length > 0 && (
                    <div className="r21-botones"><button type="button" className="r21-boton" data-tipo="otro" onClick={() => setAbiertoPaso2(true)}>Ver los {p.casos.length} casos</button></div>
                  )}
                  {abierto && cuerpo[x.numero]}
                  {enRepaso && x.activo && (
                    <div className="r21-botones" data-prueba="repaso">
                      <span className="r21-nota">Ya está hecho: lo estás repasando.</span>
                      <button type="button" className="r21-boton" data-prueba="siguiente" onClick={() => setRepaso(x.numero + 1 >= hastaDonde ? null : x.numero + 1)}>
                        {x.numero + 1 >= hastaDonde ? `Seguir en el paso ${hastaDonde}` : `Siguiente: paso ${x.numero + 1}`}</button>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )
        })}
      </div>

      {/* R23i · «Enviar las facturas», siempre a mano con «Facturar con Sumied» (como «Cobros y facturas del mes» en el #889):
          la pantalla dice qué hay emitido y qué falta. Fuera de los pasos para no esperar al paso 5 si se reenvía una. */}
      {p.envio && (
        <div className="r21-botones" data-prueba="abrir-envio">
          <button type="button" className="r21-boton" data-tipo="otro" onClick={p.envio.alAbrir}>Enviar las facturas</button>
          <span className="r21-nota">Después de emitir: cada cliente recibe su factura en PDF en el correo de su ficha.</span>
        </div>
      )}
      {actual === 6 && (
        <div className="r21-fin" data-prueba="fin">
          <div>{mesLargo(p.mes).replace(/ de \d+$/, '')} facturado</div>
          <div>{conSumied ? `${n(cs?.emitidas ?? 0, 'factura emitida', 'facturas emitidas')} por Sumied, con la numeración de QBO. Lo no cobrado queda en «Te deben».` : p.serie1 && p.serie3 ? `${n(p.serie1.facturas + p.serie3.facturas, 'factura emitida', 'facturas emitidas')} con Verifactu: ${p.serie1.facturas} de la serie 1 y ${p.serie3.facturas} de Contasimple (serie 3). Lo no cobrado queda en «Te deben».` : ''}</div>
          <div>{p.pendientes.length ? `Quedan ${n(p.pendientes.length, 'pendiente', 'pendientes')}. Al preparar el mes siguiente salen los primeros.` : 'No queda nada pendiente.'}</div>
        </div>
      )}
    </div>
  )
}
