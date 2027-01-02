// src/modules/conta/estimacion/FacturasEstimacionPage.tsx
//
// AUT1b · Contabilidad › Ingresos / Gastos › «Introducción de facturas expedidas» y «… recibidas» de un autónomo en
// estimación, fiel a la maqueta aprobada (autónomos, 12/12: #expedidas y #recibidas). Rehecha entera (Julio, 13/12 10:04:
// «quiero esto o algo parecido, pero no el pegote entregado»).
//
// Cómo es, de arriba abajo y de izquierda a derecha, como la maqueta:
//   · la barra de ERP10: Guardar, Borrar, Nueva · anterior / siguiente · «Ficha cliente» («Ficha proveedor»);
//   · a la izquierda, la ficha: el aviso «Propuesta por Sumied» (de qué factura viene y por qué esa actividad y ese grupo)
//     con «Ver en Facturación» y «Guardar»; cabecera (Año, Empresa, Actividad, Número, [Fecha introducción], Fecha
//     factura; Cliente/Proveedor con «Movimientos», N.I.F., N.º factura, Tipo de operación); I.V.A. en 4 líneas, Recargo,
//     Retención (tipo, «Incluir en 347», base, %, cuota), Suplidos y Total; Grupo, Concepto e Importe; y «Cobro factura» /
//     «Pago factura» con lo que Sumied ya sabe (el cobro casado con la factura; el pago de Compras);
//   · debajo, «Últimas facturas» con su Estado; en recibidas, «Todas / Propuestas por Sumied (N)» y el trabajo en bloque
//     (marcar, resumen antes de confirmar, guardar y deshacer). A 1366 la ficha se ve entera y la lista coge el resto;
//   · a la derecha, el PDF de la factura (el que emitió Sumied; el de la recibida, el que llegó a Compras).
//
// Julio (13/12 11:08): una EXPEDIDA de Facturación es una venta ya emitida: entra sola en el libro, con la actividad y el
// grupo de su serie, y solo se corrige si se quiere (queda quién y cuándo). Una RECIBIDA (gasto) es una propuesta —lo que
// pone Sumied va marcado en verde agua con la esquina— y no entra en los libros hasta Guardar, que le da su número
// (conta_estimacion_guardar) y confirma con la frase de la base (regla 8). Borrar quita lo guardado.
//
// REC1 (13/12) · De dónde vino cada recibida, dicho en llano: «Leída del PDF» (subida en Documentos, con lo que Sumied leyó
// ya puesto), «Traída de ERP10» (ya guardada: la aprobó el despacho allí) o «De Compras». El grupo propuesto es el de las
// últimas facturas guardadas de ese proveedor (si las hay) y, si no, el de la actividad. El pago, el cargo del banco del
// mismo importe (casado al guardar). Un papel leído sin número o sin N.I.F. avisa de que quizá no es una factura (un
// extracto, un recibo, un justificante) y no se guarda en bloque; lo subido que no es factura se dice encima de la lista.
// «Traer de ERP10» trae las recibidas y los otros gastos del año: primero dice lo que entraría y no trae nada hasta «Traer».
//
// GRP1 (14/12) · Varios grupos por factura, como ERP10 (Julio, 13/12 14:18): el «+» de Importe añade otra línea con su
// grupo, su concepto y su importe (la base de esa línea); «×» la quita. Las líneas tienen que sumar la base de la factura:
// mientras no, se dice cuánto falta y Guardar no se enciende. El I.V.A., el recargo y la retención de cada línea los
// reparte la base en proporción, y el total de la factura no cambia. Como en ERP10, cinco grupos como mucho. En la lista,
// una factura repartida dice «Varios grupos» y, al pasar el ratón, cada grupo con su importe.

import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { CheckSquare, ChevronLeft, ChevronRight, Download, FilePlus2, Save, Undo2, Upload, UserRoundPlus, X } from 'lucide-react'
import { rutaConta, rutaRecibidaAMano, CONTA } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { urlDelPdf } from '@/modules/conta/services/ventasService'
import { getReceiptFileUrl } from '@/modules/supply/services/goodsReceiptService'
import {
  contarPapelesSueltos, guardarFactura, guardarVarias, importeParaLaBase, leerCargosBanco, leerEmitidas, leerExtrasEmitidas, leerGruposPuestos, leerNoFacturas, leerRecibidas, quitarDeLosLibros, quitarVarias,
  type CobroAGuardar, type ExtraEmitida, type LineaAGuardar, type NoFactura,
} from '@/modules/conta/services/estimacionService'
import { guardarProrrataRecibida, leerProrrataDelAnio } from '@/modules/conta/services/prorrataService'
import { traerEstimacionDeErp10, type TraidoDeErp10 } from '@/modules/conta/services/erp10ApiService'
import { cargoQuePaga, datosDelCargo, gruposPorProveedor, medioDelCargo, nifClave, operacionRecibida, pareceFactura, CORTO_ORIGEN, TEXTO_ORIGEN, type CargoBanco } from './recibidas'
import { actividadParaGrupo, actividadPropuesta, contextoDe, eur, fechaEs, grupoDeFactura, historialDeFacturas, repartida, type FacturaParaLibro, type GrupoPuesto, type TipoLibro } from './libro'
import { POR_ASIGNAR, type ResolucionActividad } from './actividad'
import { esEstimacion } from './regimen'
import { SelectorEjercicio } from './SelectorEjercicio'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import VentanaTraer from './VentanaTraer'
import { PdfDeLaFactura } from './PdfDeLaFactura'
import { fraseSinPdfErp10, leerPdfDeErp10 } from './pdfDeErp10'
import { useEspera } from '@/modules/conta/documentos/useEspera'
import { EsperaDeLaFactura } from '@/modules/conta/documentos/EsperaDeLaFactura'
import { faltaContestarIva, faltanEuros } from '@/modules/conta/lib/esperaFactura'
import { ivaDudosoDe } from '@/modules/conta/services/esperaFacturaService'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { subirFacturas } from '@/modules/conta/services/documentosService'
import { anioDe, desdeDeLasRecibidas, rutaCorregirRecibida, rutaPapelesSueltos, type LlegadaAlLibro } from './unaSolaPantalla'
import './estimacion.css'

type Estado = 'propuesta' | 'guardada'
/** SOL1 · Quién firma lo que Sumied guarda sola en los libros (conta_estimacion_grupo.cambiado_por_nombre). */
const QUIEN_GUARDADA_SOLA = 'Sumied (guardada sola)'

const MEDIOS = ['Transferencia', 'Domiciliación', 'Tarjeta', 'Bizum', 'Efectivo', 'Cheque', 'Cargo en cuenta', 'Abono en cuenta']
const importeTxt = (c: number | null | undefined) => (c == null ? '' : eur(c).replace(/\./g, ''))
/** GRP1 · Un importe de una línea, para escribirlo y para la base: «-40,00» con el menos de siempre (eur pone «−»). */
const importeLinea = (c: number) => `${c < 0 ? '-' : ''}${importeTxt(Math.abs(c))}`
/** «60,5» / «-40,00» → céntimos; lo que no es un importe → null. */
const centimos = (x: string): number | null => { const t = importeParaLaBase(x); return /^-?\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null }
/** GRP1 · Como ERP10 (GrupoGastos..GrupoGastos5): cinco grupos por factura como mucho. */
const MAX_LINEAS = 5

/** Un campo de la ficha con su etiqueta encima. `prop`: lo ha puesto Sumied (marcado como en la maqueta). */
/** GRP1 · De lo que entra de ERP10, lo que va repartido en varios grupos (con todas sus líneas), en una frase. */
function fraseRepartidas(r: TraidoDeErp10): string {
  const n = r.recibidas.repartidas, o = r.otros.repartidos
  if (!n && !o) return ''
  const partes = [n ? `${n} ${n === 1 ? 'factura' : 'facturas'}` : '', o ? `${o} ${o === 1 ? 'otro gasto' : 'otros gastos'}` : ''].filter(Boolean)
  const genero = o ? 'repartido' : 'repartida'
  return ` De ${r.ensayo ? 'ello' : 'lo traído'}, ${partes.join(' y ')} ${n + o === 1 ? `va ${genero}` : `van ${genero}s`} en varios grupos, con todas sus líneas.`
}

function Campo({ etiqueta, ancho, flex, prop, children, num, gris, titulo }: {
  etiqueta: string; ancho?: number; flex?: string; prop?: boolean; children: ReactNode; num?: boolean; gris?: boolean; titulo?: string
}) {
  return (
    <div className="au-campo" style={{ width: ancho, flex }}>
      <span>{etiqueta}</span>
      <div className="au-cc" data-prop={prop ? 'si' : undefined} data-num={num ? 'si' : undefined} data-gris={gris ? 'si' : undefined} title={titulo}>{children}</div>
    </div>
  )
}

export default function FacturasEstimacionPage({ tipo }: { tipo: TipoLibro }) {
  const e = useEstimacion(tipo)
  const navegar = useNavigate()
  const emitidas = tipo === 'ingresos'
  const documento = emitidas ? 'emitida' : 'recibida'
  const titulo = emitidas ? 'Introducción de facturas expedidas' : 'Introducción de facturas recibidas'
  const [consulta, setConsulta] = useSearchParams()
  // AUT2 · Se llega también desde Hoy, el buscador o un enlace de antes: con su factura, su año o «lo que falta por guardar» ya puestos.
  const { key: llegadaDeAhora, state: alLlegar } = useLocation()
  const llega = alLlegar as LlegadaAlLibro | null
  const avisoDeAntes = llega?.aviso ?? null
  const anioDeHoy = hoyTrimestre(hoyEnMadrid()).anio
  const anio = anioDe(consulta, anioDeHoy)
  // El ejercicio va en la dirección (?anio=): al cambiarlo se suelta la factura abierta, que era de otro año.
  const elegirAnio = (a: number) => {
    const q = new URLSearchParams(consulta); q.set('anio', String(a)); q.delete('factura')
    setElegida(null); setDeTercero(null); setConsulta(q, { replace: true })
  }
  const [vuelta, setVuelta] = useState(0)
  const [elegida, setElegida] = useState<string | null>(emitidas ? null : consulta.get('factura'))
  const [pestana, setPestana] = useState<'todas' | 'propuestas'>(!emitidas && consulta.get('ver') === 'propuestas' ? 'propuestas' : 'todas')
  const [deTercero, setDeTercero] = useState<string | null>(null)
  const [edicion, setEdicion] = useState<{ id: string; lineas: LineaAGuardar[]; actividad: string; cobro: CobroAGuardar } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string; deshacer?: string[] } | null>(avisoDeAntes ? { tono: 'ok', texto: avisoDeAntes } : null)
  // AUT2 · Ya abierta y se llega otra vez desde fuera (se corrigió una factura, o el buscador lleva a otra): abre lo que pide y se relee.
  const [llegada, setLlegada] = useState(llegadaDeAhora)
  if (llegada !== llegadaDeAhora) {
    setLlegada(llegadaDeAhora)
    if (!emitidas && (llega?.abrir || llega?.aviso)) {
      setElegida(consulta.get('factura')); setPestana(consulta.get('ver') === 'propuestas' ? 'propuestas' : 'todas'); setDeTercero(null)
      setEdicion(null); setAviso(avisoDeAntes ? { tono: 'ok', texto: avisoDeAntes } : null); setVuelta((v) => v + 1)
    }
  }
  // AUT1b · Trabajo en bloque en «Últimas facturas» (como el banco: nada uno a uno): las marcadas, y el resumen antes de guardar.
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [confirmando, setConfirmando] = useState(false)
  // Compactar sin perder nada: las líneas de I.V.A. que se ven (las usadas + 1) y el recargo, plegado si está vacío.
  const [masIva, setMasIva] = useState(0)
  const [conRecargo, setConRecargo] = useState(false)
  // REC1 · «Traer de ERP10»: primero lo que entraría (ensayo), después traer.
  // Con «?traer=1» (el botón «Traer de ERP10» de Importaciones) la ventana sale ya abierta.
  // AUT2 · «Subir factura», aquí mismo.
  const ficheros = useRef<HTMLInputElement>(null)
  const [subiendo, setSubiendo] = useState<{ i: number; de: number } | null>(null)
  const [traer, setTraer] = useState<{ fase: 'pedir' | 'mirando' | 'visto' | 'trayendo'; res?: TraidoDeErp10; error?: string } | null>(consulta.get('traer') === '1' ? { fase: 'pedir' } : null)

  // Las facturas del año, las guardadas y lo que Sumied sabe de cada una (las emitidas: su cobro, su vencimiento, su PDF).
  const r = useLeer(e.accountId && e.companyId ? async () => {
    const a = e.accountId!, c = e.companyId!
    const desde = emitidas ? `${anio - 1}-12-01` : desdeDeLasRecibidas(anio, hoyEnMadrid()), hasta = `${anio}-12-31`
    // Lo guardado, solo de las facturas del periodo (por sus ids): sin ellos leía las 21.117 emitidas de ERP10 desde 2018 de
    // una autónoma y la base cortaba la lectura (18/12: «Leyendo las facturas…» sin fin).
    const facturasDelPeriodo = emitidas ? leerEmitidas(a, c, desde, hasta) : leerRecibidas(a, c, desde, hasta)
    const [facturas, puestos, noFacturas, cargos, papeles] = await Promise.all([
      facturasDelPeriodo,
      facturasDelPeriodo.then((fs) => leerGruposPuestos(a, c, documento, fs.map((x) => x.id))),
      emitidas ? Promise.resolve([] as NoFactura[]) : leerNoFacturas(a, c),
      // REC1 · Los cargos del banco del año (y los días de después en que se puede pagar una factura de diciembre).
      emitidas ? Promise.resolve([] as CargoBanco[]) : leerCargosBanco(a, c, desde, `${anio + 1}-03-01`),
      // AUT2 · Lo que llegó y aún no es una factura. Es un aviso: si no se puede contar, la pantalla sale igual.
      emitidas ? Promise.resolve(0) : contarPapelesSueltos(a, c).catch(() => 0),
    ])
    const extras = emitidas ? await leerExtrasEmitidas(a, c, facturas.map((f) => f.id)) : new Map<string, ExtraEmitida>()
    return { facturas, puestos, extras, noFacturas, cargos, papeles }
  } : null, `${e.companyId}:facturas:${tipo}:${anio}:${vuelta}`)

  const todas = useMemo(() => [...(r.datos?.facturas ?? [])].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero.localeCompare(a.numero, 'es', { numeric: true })), [r.datos])
  // Julio (13/12 11:08): una EXPEDIDA de Facturación es una venta ya emitida (documento legal): entra sola en el libro, guardada,
  // con la actividad y el grupo de su serie; la persona solo corrige si quiere. Las RECIBIDAS (gastos) quedan propuestas hasta Guardar.
  const estadoDe = (x: FacturaParaLibro): Estado => (emitidas || r.datos?.puestos.has(x.id) ? 'guardada' : 'propuesta')
  // El «Número» de una expedida: su orden en el libro del año (como el N.º del libro); el de una recibida, el que cogió al guardarla.
  const ordenEmitidas = useMemo(() => {
    const m = new Map<string, number>()
    const porAnio = new Map<string, number>()
    for (const x of [...(r.datos?.facturas ?? [])].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero, 'es', { numeric: true }))) {
      const a = x.fecha.slice(0, 4); const n = (porAnio.get(a) ?? 0) + 1; porAnio.set(a, n); m.set(x.id, n)
    }
    return m
  }, [r.datos])
  const numeroDe = (x: FacturaParaLibro) => (emitidas ? ordenEmitidas.get(x.id) ?? null : r.datos?.puestos.get(x.id)?.numero ?? null)
  const nPropuestas = todas.filter((x) => estadoDe(x) === 'propuesta').length
  const lista = todas.filter((x) => (pestana === 'todas' || estadoDe(x) === 'propuesta') && (!deTercero || x.tercero === deTercero))
  // Al abrir, la primera propuesta (lo que hay que revisar); si no hay, la última.
  const f: FacturaParaLibro | null = todas.find((x) => x.id === elegida) ?? todas.find((x) => estadoDe(x) === 'propuesta') ?? todas[0] ?? null
  const puesto: GrupoPuesto | undefined = f ? r.datos?.puestos.get(f.id) : undefined
  const extra = f && emitidas ? r.datos?.extras.get(f.id) : undefined
  const estado: Estado = f ? estadoDe(f) : 'propuesta'
  const prop = !!f && estado === 'propuesta'

  const porId = useMemo(() => new Map((e.datos?.actividades ?? []).map((a) => [a.id, a])), [e.datos])
  // ACT1 · La actividad de una factura sin actividad guardada: la de los criterios de Julio (actividad.ts); si nada decide, por
  // asignar (nunca «la principal»).
  const actDe = (id: string | null | undefined) => (id ? porId.get(id) : undefined) ?? null
  const resoluciones = useMemo(() => {
    const m = new Map<string, ResolucionActividad>()
    if (!e.datos || !r.datos) return m
    const ctx = contextoDe(e.datos.reglas, e.datos.actividades)
    const h = historialDeFacturas(r.datos.facturas, r.datos.puestos)
    for (const x of r.datos.facturas) if (!r.datos.puestos.get(x.id)?.actividadId) m.set(x.id, actividadPropuesta(tipo, x, ctx, h))
    return m
  }, [e.datos, r.datos, tipo])
  const actPropuesta = (x: FacturaParaLibro) => actDe(resoluciones.get(x.id)?.actividadId)
  const numAct = (a: { id: string; numero: number | null } | null) => (a ? (a.id === e.datos?.reglas.actividadPorDefecto?.id ? e.datos.reglas.actividadPorDefecto.numero : a.numero) : null)
  // REC1 · El grupo propuesto de una recibida: el de las últimas guardadas de su proveedor; si no hay, el de la actividad.
  const historial = useMemo(() => (emitidas ? new Map<string, string>() : gruposPorProveedor(r.datos?.facturas ?? [], r.datos?.puestos ?? new Map())), [r.datos, emitidas])
  const propuestoDe = (x: FacturaParaLibro): { grupo: string | null; deProveedor: boolean } => {
    const h = !emitidas ? historial.get(nifClave(x.nif)) : undefined
    if (h) return { grupo: h, deProveedor: true }
    return { grupo: e.datos ? grupoDeFactura(tipo, x, undefined, actPropuesta(x) ?? actividadParaGrupo(tipo, x.fecha, e.datos.actividades), e.datos.reglas).grupo : null, deProveedor: false }
  }
  const propuesto = f ? propuestoDe(f) : { grupo: null, deProveedor: false }
  // REC1 · El cargo del banco que paga cada propuesta: el mismo importe, cerca de su fecha, y uno por factura (en orden de fecha).
  const cargoDe = useMemo(() => {
    const m = new Map<string, CargoBanco>()
    if (emitidas || !r.datos) return m
    const usados = new Set<string>([...r.datos.puestos.values()].map((p) => p.cobro?.movimiento).filter((x): x is string => !!x))
    for (const x of [...r.datos.facturas].filter((y) => !r.datos?.puestos.has(y.id) && !y.recibida?.pagada).sort((a, b) => a.fecha.localeCompare(b.fecha))) {
      const c = cargoQuePaga(x, r.datos.cargos, usados)
      if (c) { m.set(x.id, c); usados.add(c.id) }
    }
    return m
  }, [r.datos, emitidas])

  // El cobro (pago) que Sumied ya sabe: el guardado; si no, el casado con la factura (emitidas) o el de Compras (recibidas).
  const cobroSabido = (f: FacturaParaLibro | null): { c: CobroAGuardar; de: string | null } => {
    if (!f) return { c: { vence: '', fecha: '', medio: '', datos: '', importe: '' }, de: null }
    const puesto = r.datos?.puestos.get(f.id)
    const extra = emitidas ? r.datos?.extras.get(f.id) : undefined
    if (puesto?.cobro && (puesto.cobro.fecha || puesto.cobro.medio || puesto.cobro.importe != null || puesto.cobro.vence)) {
      const g = puesto.cobro
      return { c: { vence: g.vence ?? '', fecha: g.fecha ?? '', medio: g.medio ?? '', datos: g.datos ?? '', importe: importeTxt(g.importe) }, de: null }
    }
    if (emitidas) {
      const cs = extra?.cobros ?? []
      if (cs.length) {
        const u = cs[cs.length - 1]
        const total = cs.reduce((s, x) => s + x.importe, 0)
        return { c: { vence: extra?.vence ?? '', fecha: u.fecha, medio: u.medio ?? '', datos: u.nota ?? (u.medio ? `Cobro apuntado en Sumied · ${u.medio}` : 'Cobro apuntado en Sumied'), importe: importeTxt(total) }, de: 'cobro' }
      }
      return { c: { vence: extra?.vence ?? '', fecha: '', medio: '', datos: '', importe: '' }, de: extra?.vence ? 'vence' : null }
    }
    const rc = f.recibida
    if (rc?.pagada) return { c: { vence: rc.vence ?? '', fecha: rc.pagada, medio: rc.medio ?? '', datos: 'Pagada en Compras', importe: importeTxt(f.total) }, de: 'cobro' }
    const cargo = cargoDe.get(f.id)
    if (cargo) return { c: { vence: rc?.vence ?? '', fecha: cargo.fecha, medio: medioDelCargo(cargo), datos: datosDelCargo(cargo), importe: importeTxt(-cargo.importe), movimiento: cargo.id }, de: 'banco' }
    return { c: { vence: rc?.vence ?? '', fecha: '', medio: '', datos: '', importe: '' }, de: rc?.vence ? 'vence' : null }
  }
  const sabido = cobroSabido(f)
  const enEdicion = edicion && f && edicion.id === f.id ? edicion : null
  // GRP1 · Las líneas: las que se están escribiendo; si no, las guardadas (repartida); si no, una, la factura entera.
  const lineas: LineaAGuardar[] = enEdicion?.lineas
    ?? (puesto && repartida(puesto) ? (puesto.lineas ?? []).map((l) => ({ grupo: l.grupo, concepto: l.concepto ?? '', importe: importeLinea(l.base) }))
      : f ? [{ grupo: puesto?.grupo ?? propuesto.grupo ?? '', concepto: '', importe: importeLinea(f.base) }] : [])
  const grupo = lineas[0]?.grupo ?? ''
  const resolucion = f && !puesto?.actividadId ? resoluciones.get(f.id) ?? null : null
  const actividadId = enEdicion?.actividad ?? puesto?.actividadId ?? resolucion?.actividadId ?? ''
  const actPropuestaSi = !enEdicion && !!resolucion?.actividadId
  const cobro = enEdicion?.cobro ?? sabido.c
  const editar = (c: Partial<{ lineas: LineaAGuardar[]; actividad: string; cobro: Partial<CobroAGuardar> }>) => f && setEdicion({
    id: f.id, lineas: c.lineas ?? lineas, actividad: c.actividad ?? actividadId, cobro: { ...cobro, ...(c.cobro ?? {}) },
  })
  const editarLinea = (k: number, c: Partial<LineaAGuardar>) => editar({ lineas: lineas.map((l, j) => (j === k ? { ...l, ...c } : l)) })
  const masLinea = () => editar({ lineas: [...lineas, { grupo: '', concepto: '', importe: '' }] })
  const menosLinea = (k: number) => editar({ lineas: lineas.filter((_, j) => j !== k) })
  // Lo que suman las líneas contra la base de la factura (en céntimos, sin signo: un abono va igual).
  const sumaLineas = lineas.reduce((s, l) => s + (centimos(l.importe) ?? 0), 0)
  const variasLineas = lineas.length > 1
  const faltaPorRepartir = f && variasLineas ? Math.abs(f.base) - Math.abs(sumaLineas) : 0
  const lineasBien = lineas.length > 0 && lineas.every((l) => !!l.grupo && centimos(l.importe) !== null && (!variasLineas || centimos(l.importe) !== 0)) && faltaPorRepartir === 0
  const cobroProp = (k: keyof CobroAGuardar) => !emitidas && !enEdicion && !puesto && sabido.de !== null && !!sabido.c[k]

  // El PDF de la factura: el que emitió Sumied (Facturación) o el que llegó a Compras.
  const rutaPropia = emitidas ? extra?.pdf ?? null : f?.recibida?.documento ?? null
  // ALT4b · Sin PDF propio, el que el documento tiene en ERP10 (lo baja conta-erp10-pdf y queda en conta-documentos).
  const colaPdf = useLeer(f && !rutaPropia && e.accountId && e.companyId ? () => leerPdfDeErp10(e.accountId!, e.companyId!, f.id) : null, `pdf10:${f?.id}`)
  const rutaErp10 = !rutaPropia && colaPdf.datos?.estado === 'guardado' ? colaPdf.datos.ruta : null
  const rutaPdf = rutaPropia ?? rutaErp10
  const pdf = useLeer(rutaPdf ? async () => {
    const url = emitidas || rutaErp10 ? await urlDelPdf(rutaPdf) : await getReceiptFileUrl(rutaPdf)
    return url ? { url, foto: !emitidas && !rutaErp10 && !/\.pdf($|\?)/i.test(rutaPdf) } : null
  } : null, `pdf:${rutaPdf}`)

  // PRO1 · Con prorrata ESPECIAL, cada recibida dice si la lleva (en la general la llevan todas; en las traídas manda la marca de ERP10).
  const prorrata = useLeer(!emitidas && f && e.companyId ? () => leerProrrataDelAnio(e.companyId!, Number(f.fecha.slice(0, 4))) : null, `prorrata:${e.companyId}:${emitidas}:${f?.fecha.slice(0, 4)}`)
  const conCasillaProrrata = !!f?.recibida && f.recibida.origen !== 'erp10' && prorrata.datos?.tipo === 'E'
  const marcarProrrata = async (si: boolean) => {
    if (!f) return
    setGuardando(true)
    try {
      await guardarProrrataRecibida(f.id, si, null)
      setAviso({ tono: 'ok', texto: si ? `Guardado: la ${f.numero} lleva prorrata; en el 303 se deduce el % del año de su I.V.A.` : `Guardado: la ${f.numero}, sin prorrata; en el 303 se deduce todo su I.V.A.` })
      setVuelta((v) => v + 1)
    } catch (err) { setAviso({ tono: 'mal', texto: `No se ha guardado la prorrata: ${err instanceof Error ? err.message : String(err)}` }) } finally { setGuardando(false) }
  }

  // IVA1 · Por qué espera la que se mira, con su arreglo; y, de las demás, las que tienen la pregunta del IVA sin contestar.
  const { userName } = useCuentaConta()
  const espera = useEspera({
    invoiceId: f && prop && !emitidas ? f.id : null, accountId: e.accountId ?? null, companyId: e.companyId ?? null,
    proveedor: f?.recibida?.proveedorId ? { id: f.recibida.proveedorId, nombre: f.tercero } : null, cuenta: null, quien: userName ?? null, vuelta,
    alHacer: (texto, bien, que) => { setAviso({ tono: bien ? 'ok' : 'mal', texto }); if (bien && que === 'euros') setEdicion(null); if (bien) setVuelta((v) => v + 1) },
  })
  const idsPropuestas = emitidas ? [] : todas.filter((x) => estadoDe(x) === 'propuesta').map((x) => x.id)
  const conPregunta = useLeer(e.companyId && idsPropuestas.length ? () => ivaDudosoDe(e.companyId!, idsPropuestas) : null, `${e.companyId}:iva-dudoso:${vuelta}:${idsPropuestas.join(',')}`).datos
  /** Los consumos de explotación (01 a 03) son género del negocio: ahí no se pregunta, como en la base. */
  const preguntaIva = lineas.every((l) => ['01', '02', '03'].includes(l.grupo)) ? null : faltaContestarIva(espera.datos)

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que={titulo} />

  const nombreGrupo = (c: string | null | undefined) => (c ? e.datos?.grupos.find((g) => g.codigo === c)?.descripcion ?? `Grupo ${c}` : '')
  const i = f ? lista.findIndex((x) => x.id === f.id) : -1
  const elegir = (id: string) => { if (id !== f?.id) { setAviso(null); setMasIva(0); setConRecargo(false) } setElegida(id) }
  const ir = (d: -1 | 1) => { const x = lista[i + d]; if (x) elegir(x.id) }
  // Una expedida ya está en el libro: Guardar es corregirla, y solo hay algo que guardar si se ha cambiado.
  // IMP2 · Una emitida traída de ERP10 se ve como allí quedó: no se corrige aquí (no es factura de Sumied).
  const deErp10 = !!f?.emitida
  const listo = !!f && !!grupo && lineasBien && !guardando && (!emitidas || !!enEdicion) && !f.recibida?.sinFecha && !deErp10
  const actF = actDe(actividadId || null)
  const ivas = f?.ivas?.length ? f.ivas : f && f.base ? [{ pct: Math.round((f.iva / f.base) * 100), base: f.base, cuota: f.iva }] : []
  const recargo = emitidas ? extra?.recargo ?? 0 : f?.recibida?.recargo ?? 0
  // GRP1 · Repartida en varios grupos, se pliega la línea vacía de I.V.A. (como el recargo del AUT1b): a 1366 la ficha sigue
  // entera con las líneas de los grupos. «+ otra línea» la vuelve a abrir.
  const filasIva = Math.min(4, Math.max(1, ivas.length) + (variasLineas ? 0 : 1) + masIva)
  const verRecargo = conRecargo || recargo !== 0
  const suplidos = emitidas ? extra?.suplidos ?? 0 : 0
  const retPct = f && f.retencion ? (f.retencionPct ?? Math.round((f.retencion / f.base) * 100)) : null
  const fichaTercero = () => {
    if (!f) return
    if (emitidas && extra?.partyId) navegar(rutaConta(CONTA.rutas.tercero.replace(':partyId', extra.partyId)))
    else if (!emitidas && f.recibida?.proveedorId) navegar(rutaConta(CONTA.rutas.fichaProveedor.replace(':supplierId', f.recibida.proveedorId)))
  }
  const hayFicha = emitidas ? !!extra?.partyId : !!f?.recibida?.proveedorId

  /** AUT2 · Se vuelve a leer, y con ello la cuenta del menú: lo guardado deja de esperar. */
  const releer = () => { setVuelta((v) => v + 1); refrescarCuentasMenu() }
  async function subir(elegidos: FileList | null) {
    const fs = elegidos ? [...elegidos] : []
    if (!fs.length || !e.accountId || !e.companyId) return
    setAviso(null); setSubiendo({ i: 0, de: fs.length })
    try {
      const hechas = await subirFacturas(e.accountId, e.companyId, fs, userName ?? null, (k) => setSubiendo({ i: k, de: fs.length }))
      setAviso({ tono: hechas.every((x) => x.bien) ? 'ok' : 'mal', texto: hechas.map((x) => x.texto).join(' ') })
      const primera = hechas.find((x) => x.factura)?.factura
      if (primera) setElegida(primera)
      releer()
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha subido: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setSubiendo(null); if (ficheros.current) ficheros.current.value = '' }
  }
  async function guardar() {
    if (!f || !e.companyId || !grupo) return
    const euros = emitidas ? null : faltanEuros(espera.datos)
    if (euros) { setAviso({ tono: 'mal', texto: `${euros} No he guardado nada.` }); return }
    if (preguntaIva) { setAviso({ tono: 'mal', texto: 'Di antes si su IVA se deduce: te lo pregunto arriba. No he guardado nada.' }); return }
    setGuardando(true); setAviso(null)
    try {
      const x = await guardarFactura(e.companyId, documento, f.id, lineas, actividadId || null, cobro)
      setAviso({ tono: 'ok', texto: x.texto })
      setEdicion(null); setElegida(f.id); releer()
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha guardado: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }
  async function borrar() {
    if (!f || !e.companyId || !puesto) return
    if (!window.confirm(emitidas ? `¿Quitar la corrección de la factura ${f.numero}? Vuelve al grupo y la actividad de su serie; sigue en el libro.` : `¿Quitar la factura ${f.numero} de los libros? Vuelve a ser una propuesta de Sumied; la factura no se borra.`)) return
    setGuardando(true); setAviso(null)
    try {
      const texto = await quitarDeLosLibros(e.companyId, documento, f.id)
      setAviso({ tono: 'ok', texto }); setEdicion(null); releer()
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha quitado: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }

  // ── En bloque ──
  const propuestas = todas.filter((x) => estadoDe(x) === 'propuesta')
  const grupoPropuesto = (x: FacturaParaLibro) => propuestoDe(x).grupo
  // REC1 · En bloque no va lo que quizá no es una factura, ni lo que no tiene fecha: eso se mira una a una.
  const marcables = propuestas.filter((x) => !!grupoPropuesto(x) && pareceFactura(x).si && !x.recibida?.sinFecha && !(conPregunta?.has(x.id) && !['01', '02', '03'].includes(grupoPropuesto(x) ?? '')))
  const lasMarcadas = marcables.filter((x) => marcadas.has(x.id))
  const marcar = (id: string, si: boolean) => { setConfirmando(false); setMarcadas((m) => { const n = new Set(m); if (si) n.add(id); else n.delete(id); return n }) }
  const resumen = (() => {
    const porGrupo = new Map<string, number>()
    for (const x of lasMarcadas) { const g = grupoPropuesto(x) ?? ''; porGrupo.set(g, (porGrupo.get(g) ?? 0) + 1) }
    return { base: lasMarcadas.reduce((s, x) => s + x.base, 0), grupos: [...porGrupo].sort((a, b) => a[0].localeCompare(b[0])) }
  })()
  async function guardarMarcadas() {
    if (!e.companyId || !lasMarcadas.length) return
    setGuardando(true); setAviso(null)
    try {
      const x = await guardarVarias(e.companyId, documento, lasMarcadas.map((y) => ({ id: y.id, grupo: grupoPropuesto(y) ?? '', actividad: resoluciones.get(y.id)?.actividadId ?? null, cobro: cobroSabido(y).c })))
      setAviso({ tono: 'ok', texto: x.texto, deshacer: x.ids })
      setMarcadas(new Set()); setConfirmando(false); releer()
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha guardado ninguna: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }
  async function deshacer(ids: string[]) {
    if (!e.companyId) return
    setGuardando(true)
    try {
      const texto = await quitarVarias(e.companyId, documento, ids)
      setAviso({ tono: 'ok', texto }); releer()
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha deshecho: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }

  // ── REC1 · Traer de ERP10 ──
  async function mirarErp10(ensayo: boolean) {
    if (!e.companyId) return
    setTraer({ fase: ensayo ? 'mirando' : 'trayendo', res: traer?.res })
    try {
      const res = await traerEstimacionDeErp10(e.companyId, ensayo)
      if (ensayo) setTraer({ fase: 'visto', res })
      else {
        setTraer(null)
        setAviso({ tono: 'ok', texto: `${res.texto}${fraseRepartidas(res)}${res.avisos.length ? ` ${res.avisos.length} ${res.avisos.length === 1 ? 'aviso' : 'avisos'}: ${res.avisos.slice(0, 3).join(' ')}` : ''}` })
        setVuelta((v) => v + 1)
      }
    } catch (err) {
      setTraer({ fase: ensayo ? 'pedir' : 'visto', res: ensayo ? undefined : traer?.res, error: `${ensayo ? 'No se ha podido mirar ERP10' : 'No se ha traído nada'}: ${err instanceof Error ? err.message : String(err)}` })
    }
  }
  const nTraer = traer?.res ? traer.res.recibidas.nuevas + traer.res.recibidas.casadas + traer.res.otros.nuevos + traer.res.otros.casados : 0
  // ALT8 · Las ya traídas que entraron distintas de ERP10 (tipo, signo, retención) se corrigen al traer: también cuentan para el botón (20/12).
  const nCorregir = traer?.res ? traer.res.recibidas.corregidas : 0

  const tercero = emitidas ? 'Cliente' : 'Proveedor'
  const deDonde = f ? (emitidas
    ? <>desde la factura <b>{f.numero}</b> de Facturación ({fechaEs(extra?.emitidaEl?.slice(0, 10) ?? f.fecha)}).</>
    : f.recibida?.origen === 'pdf'
      // El día que llegó ya está en «Fecha introducción»: el aviso cabe en dos líneas a 1366.
      ? <>leída del PDF{f.recibida.archivo ? <> <b>{f.recibida.archivo}</b></> : null}.{propuesto.deProveedor ? ' Grupo: el de sus últimas facturas.' : ''}</>
      : <>desde la factura <b>{f.numero || 'sin número'}</b> {f.recibida?.aprobada ? `aprobada en Compras el ${fechaEs(f.recibida.aprobada)}` : 'que está en Compras'}.{propuesto.deProveedor ? ' Grupo: el de sus últimas facturas.' : ''}</>) : null
  const pareceF = f && !emitidas ? pareceFactura(f) : { si: true, porque: null }

  const noFacturas = r.datos?.noFacturas ?? []
  const papeles = r.datos?.papeles ?? 0
  const sueltos = noFacturas.length + papeles

  return (
    <div className="au au-in" data-llena="si" data-prueba={`facturas-${tipo}`}>
      <header className="au-cab au-in-cab">
        <h1>{titulo}</h1>
        <SelectorEjercicio anio={anio} anioDeHoy={anioDeHoy} alCambiar={elegirAnio} />
        <span className="au-sepv" />
        <button type="button" className="au-ib" title="Guardar" aria-label="Guardar la factura" onClick={() => void guardar()} disabled={!listo}><Save aria-hidden /></button>
        <button type="button" className="au-ib" title={emitidas ? (puesto ? 'Quitar la corrección: vuelve al grupo y la actividad de su serie' : 'Una factura emitida se anula en Facturación, no aquí') : puesto ? 'Borrar: quitarla de los libros (vuelve a propuesta)' : 'Una propuesta que no es una factura se descarta en «Corregir los datos»'}
          aria-label="Borrar" onClick={() => void borrar()} disabled={!puesto || guardando || deErp10}><X aria-hidden /></button>
        <button type="button" className="au-ib" title={emitidas ? 'Nueva: las facturas se emiten en Facturación' : 'Nueva: escribir una factura recibida a mano, sin PDF'} aria-label="Nueva"
          onClick={() => navegar(emitidas ? rutaConta(CONTA.rutas.nuevaFacturaVenta) : rutaRecibidaAMano())}><FilePlus2 aria-hidden /></button>
        <span className="au-sepv" />
        <button type="button" className="au-ib" title="Anterior" aria-label="Anterior" disabled={i <= 0} onClick={() => ir(-1)}><ChevronLeft aria-hidden /></button>
        <button type="button" className="au-ib" title="Siguiente" aria-label="Siguiente" disabled={i < 0 || i >= lista.length - 1} onClick={() => ir(1)}><ChevronRight aria-hidden /></button>
        <span className="au-sepv" />
        <button type="button" className="au-hb" disabled={!hayFicha} title={hayFicha ? undefined : `Esta factura no tiene ficha de ${tercero.toLowerCase()} en Sumied`} onClick={fichaTercero}>
          <UserRoundPlus aria-hidden /> Ficha {tercero.toLowerCase()}
        </button>
        {!emitidas && <>
          <input ref={ficheros} type="file" multiple hidden accept="application/pdf,image/jpeg,image/png,image/webp" aria-label="Elegir facturas para subir" data-prueba="subir-ficheros"
            onChange={(x) => void subir(x.target.files)} />
          <button type="button" className="au-hb" disabled={!!subiendo} title="Subir el PDF o la foto de una o varias facturas: Sumied las lee y quedan propuestas aquí"
            onClick={() => ficheros.current?.click()}><Upload aria-hidden /> {subiendo ? `Leyendo ${subiendo.i + 1} de ${subiendo.de}…` : 'Subir factura'}</button>
        </>}
        {!emitidas && (
          <button type="button" className="au-hb" disabled={!!traer && traer.fase !== 'pedir'} title="Traer las facturas recibidas y los otros gastos que ya están en el ERP10 del despacho"
            onClick={() => setTraer({ fase: 'pedir' })}><Download aria-hidden /> Traer de ERP10</button>
        )}
      </header>
      <div className="au-in-cuerpo">
        <div className="au-in-izq">
          <div className="au-in-ficha" aria-label="Ficha de la factura">
            {aviso && (
              <div className="au-caja" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div>
                {aviso.deshacer && aviso.deshacer.length > 0 && <button type="button" className="au-hb au-caja-boton" disabled={guardando} onClick={() => void deshacer(aviso.deshacer ?? [])}><Undo2 aria-hidden /> Deshacer</button>}
              </div>
            )}
            {r.error && <div className="au-caja" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
            {!f && r.datos && <div className="au-caja" data-tono="info"><span className="au-ic">i</span><div>Sin facturas {emitidas ? 'expedidas' : 'recibidas'} en {anio}. {emitidas ? 'Las facturas se emiten en Facturación y llegan aquí como propuesta.' : 'Sube los PDF con «Subir factura» y quedan aquí como propuesta, con lo leído ya puesto; lo que ya está en el ERP10 del despacho, con «Traer de ERP10».'}</div></div>}
            {f && emitidas && (
              <div className="au-caja au-emitida" data-tono="info" data-prueba="aviso-emitida"><span className="au-ic">i</span>
                <div>Emitida en Facturación el {fechaEs(extra?.emitidaEl?.slice(0, 10) ?? f.fecha)} · entra sola en el libro de ingresos{puesto ? <>, corregida{puesto.quien ? ` por ${puesto.quien}` : ''}{puesto.cuando ? ` el ${fechaEs(puesto.cuando.slice(0, 10))}` : ''}</> : null}{resolucion?.actividadId ? <>, en la actividad {[numAct(actPropuesta(f)), actPropuesta(f)?.descripcion].filter((x) => x != null && x !== '').join(' · ')} ({resolucion.porque})</> : null}.{' '}
                  <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.facturaVenta.replace(':facturaId', f.id)))}>Ver en Facturación</button></div>
              </div>
            )}
            {f && prop && (
              <div className="au-caja au-propuesta" data-tono="prop" data-prueba="aviso-propuesta">
                <span className="au-ic">S</span>
                <div><b>Propuesta por Sumied</b> {deDonde} Hasta <b>Guardar</b> no entra en los libros.{' '}
                  {emitidas
                    ? <button type="button" className="au-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.facturaVenta.replace(':facturaId', f.id)))}>Ver en Facturación</button>
                    : <button type="button" className="au-enlace" onClick={() => navegar(rutaCorregirRecibida(f.id))}>Corregir los datos</button>}</div>
                <div className="au-propuesta-botones">
                  <button type="button" className="au-hb" data-tipo="pri" onClick={() => void guardar()} disabled={!listo}><Save aria-hidden /> {guardando ? 'Guardando…' : 'Guardar'}</button>
                </div>
              </div>
            )}
            {f && prop && !emitidas && <EsperaDeLaFactura espera={espera} />}
            {f && !deErp10 && !actividadId && resolucion && (
              <div className="au-caja" data-tono="rev" data-prueba="aviso-por-asignar"><span className="au-ic">!</span>
                <div><b>{POR_ASIGNAR}:</b> {resolucion.porque}. Elígela y pulsa <b>Guardar</b>; mientras, cuenta en el 130 pero el 130 avisa.{emitidas && f.serie && !f.emitida ? <> Si todas las de la serie {f.serie} son de la misma actividad, pónsela a la serie en «Numeración de facturas» y Sumied la pondrá sola.</> : null}</div>
              </div>
            )}
            {f && resolucion?.aviso && actividadId === resolucion.actividadId && (
              <div className="au-caja" data-tono="rev" data-prueba="aviso-retencion"><span className="au-ic">!</span><div>{resolucion.aviso}</div></div>
            )}
            {f && prop && !pareceF.si && (
              <div className="au-caja" data-tono="rev" data-prueba="aviso-no-factura"><span className="au-ic">?</span>
                <div><b>¿Es una factura?</b> Sumied la ha leído del PDF, pero {pareceF.porque}. Si es un extracto de la tarjeta, un recibo del banco o un justificante (el de la cuota de autónomos, por ejemplo), no es un gasto con factura: márcalo «No es una factura» en «Corregir los datos»; la cuota de autónomos se apunta en «Otros gastos».{' '}
                  <button type="button" className="au-enlace" onClick={() => navegar(rutaCorregirRecibida(f.id))}>Corregir los datos</button></div>
              </div>
            )}
            {f && prop && f.recibida?.sinFecha && (
              <div className="au-caja" data-tono="rev"><span className="au-ic">!</span><div>Sumied no leyó la <b>fecha de la factura</b> (la de arriba es la del día que llegó): sin fecha no se puede guardar. <button type="button" className="au-enlace" onClick={() => navegar(rutaCorregirRecibida(f.id))}>Ponerla</button></div></div>
            )}
            {f && (
              <>
                <div className="au-fila">
                  <Campo etiqueta="Año" ancho={60}>{f.fecha.slice(0, 4)}</Campo>
                  <Campo etiqueta="Empresa" flex="1 1 200px" gris><span className="au-nombre">{e.empresa?.razonSocial ?? e.empresa?.nombre}</span></Campo>
                  <label className="au-campo" style={{ flex: '1 1 200px' }}><span>Actividad</span>
                    <select className="au-control" data-prop={actPropuestaSi ? 'si' : undefined} title={actPropuestaSi && resolucion ? `Propuesto por Sumied · ${resolucion.porque}` : undefined}
                      data-falta={!actividadId ? 'si' : undefined} value={actividadId} onChange={(x) => editar({ actividad: x.target.value })} aria-label="Actividad">
                      {!actividadId && <option value="">{POR_ASIGNAR}</option>}
                      {(e.datos?.actividades ?? []).map((a) => <option key={a.id} value={a.id}>{numAct(a) ?? ''}{numAct(a) ? '  ' : ''}{a.descripcion}</option>)}
                    </select>
                  </label>
                  <Campo etiqueta="Número" ancho={70} gris num>{f ? numeroDe(f) ?? '' : ''}</Campo>
                  {!emitidas && <Campo etiqueta="Fecha introducción" ancho={112}>{fechaEs(f.recibida?.introducida ?? '')}</Campo>}
                  <Campo etiqueta="Fecha factura" ancho={110} prop={prop}>{fechaEs(f.fecha)}</Campo>
                </div>
                <div className="au-fila">
                  <Campo etiqueta={tercero} flex="1 1 220px" prop={prop}><span className="au-nombre">{f.tercero || '—'}</span></Campo>
                  <div className="au-campo"><span>&nbsp;</span>
                    <button type="button" className="au-hb au-hb-campo" aria-pressed={deTercero === f.tercero} disabled={!f.tercero}
                      title={`Ver abajo solo las facturas de ${f.tercero}`} onClick={() => setDeTercero(deTercero === f.tercero ? null : f.tercero)}>Movimientos</button>
                  </div>
                  <Campo etiqueta="N.I.F." ancho={112} prop={prop}>{f.nif || ''}</Campo>
                  <Campo etiqueta="N.º factura" ancho={120} prop={prop}>{f.numero}</Campo>
                  <Campo etiqueta="Tipo de operación" ancho={emitidas ? 160 : 250}>{emitidas ? (extra?.pais && extra.pais.toUpperCase() !== 'ES' ? 'Operaciones con el extranjero' : 'Operaciones interiores') : operacionRecibida(f)}</Campo>
                </div>
                <div className="au-bloques">
                  <div className="au-bloque au-b-iva">
                    <div className="au-bloque-cab"><h3>I.V.A.</h3>
                      <span className="au-bloque-pie">
                        {conCasillaProrrata && <label className="au-check" title="Prorrata especial: esta factura deduce el % del año"><input type="checkbox" checked={f.recibida?.prorrata === true} disabled={guardando} onChange={(x) => void marcarProrrata(x.target.checked)} /> Prorrata I.V.A.</label>}
                        {filasIva < 4 && <button type="button" className="au-enlace" onClick={() => setMasIva((n) => n + 1)}>+ otra línea</button>}
                        {!verRecargo && <button type="button" className="au-enlace" onClick={() => setConRecargo(true)}>+ Recargo eq.</button>}
                      </span>
                    </div>
                    <div className="au-rej au-rej3"><span>Bases</span><span>%</span><span>Cuotas</span>
                      {Array.from({ length: filasIva }, (_, k) => (
                        <div key={k} className="au-rej-fila">
                          <div className="au-cc" data-num="si" data-prop={prop && ivas[k] ? 'si' : undefined}>{ivas[k] ? eur(ivas[k].base) : ''}</div>
                          <div className="au-cc" data-num="si" data-prop={prop && ivas[k] ? 'si' : undefined}>{ivas[k] ? ivas[k].pct : ''}</div>
                          <div className="au-cc" data-num="si" data-prop={prop && ivas[k] ? 'si' : undefined}>{ivas[k] ? eur(ivas[k].cuota) : ''}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  {verRecargo && (
                    <div className="au-bloque au-b-rec"><h3>Recargo eq.</h3>
                      <div className="au-rej au-rej2"><span>%</span><span>Cuotas</span>
                        {Array.from({ length: filasIva }, (_, k) => (
                          <div key={k} className="au-rej-fila"><div className="au-cc" data-num="si" /><div className="au-cc" data-num="si" data-prop={prop && k === 0 && recargo ? 'si' : undefined}>{k === 0 && recargo ? eur(recargo) : ''}</div></div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="au-bloque au-b-ret">
                    <div className="au-bloque-cab"><h3>Retención</h3>
                      <label className="au-check" title="Una factura con retención no va al 347"><input type="checkbox" checked={false} disabled readOnly /> Incluir en 347</label>
                    </div>
                    <div className="au-rej au-rej-ret"><span>Tipo de retención</span><span>Base</span><span>%</span><span>Cuota</span>
                      <div className="au-rej-fila">
                        <div className="au-cc" data-prop={prop && f.retencion ? 'si' : undefined}>{f.retencion ? (emitidas ? 'Profesionales' : 'Con retención') : ''}</div>
                        <div className="au-cc" data-num="si" data-prop={prop && f.retencion ? 'si' : undefined}>{f.retencion ? eur(f.base) : ''}</div>
                        <div className="au-cc" data-num="si" data-prop={prop && f.retencion ? 'si' : undefined}>{retPct ?? ''}</div>
                        <div className="au-cc" data-num="si" data-prop={prop && f.retencion ? 'si' : undefined} data-prueba="retencion-cuota">{f.retencion ? eur(f.retencion) : ''}</div>
                      </div>
                    </div>
                  </div>
                  <div className="au-bloque au-b-tot">
                    {/* GRP1 · Repartida en varios grupos y sin suplidos, se pliega (como el recargo): la ficha sigue entera a 1366. */}
                    {(!variasLineas || suplidos !== 0) && <><h3>Suplidos</h3><div className="au-cc" data-num="si">{suplidos ? eur(suplidos) : ''}</div></>}
                    <h3>Total factura</h3><div className="au-cc au-total" data-num="si" data-prop={prop ? 'si' : undefined} data-prueba="total-factura">{eur(f.total)}</div>
                  </div>
                </div>
                {lineas.map((l, k) => {
                  const nombreLinea = k === 0 ? (emitidas ? 'Grupo de ingresos' : 'Grupo de gastos') : `${emitidas ? 'Grupo de ingresos' : 'Grupo de gastos'} de la línea ${k + 1}`
                  const ultima = k === lineas.length - 1
                  return (
                    <div className="au-fila au-linea" key={k} data-prueba={`linea-${k + 1}`} data-sin-etiqueta={k > 0 ? 'si' : undefined}>
                      <label className="au-campo" style={{ flex: '1 1 260px' }}>{k === 0 && <span>{emitidas ? 'Grupo de ingresos' : 'Grupo de gastos'}</span>}
                        <select className="au-control" data-prop={prop && !enEdicion && k === 0 ? 'si' : undefined} value={l.grupo} disabled={deErp10}
                          onChange={(x) => editarLinea(k, { grupo: x.target.value })} aria-label={nombreLinea}>
                          {!l.grupo && <option value="">Elige el grupo</option>}
                          {(e.datos?.grupos ?? []).map((g) => <option key={g.codigo} value={g.codigo}>{g.codigo}  {g.descripcion}</option>)}
                        </select>
                      </label>
                      {variasLineas ? (
                        <label className="au-campo" style={{ flex: '2 1 260px' }}>{k === 0 && <span>Concepto</span>}
                          <input className="au-control" maxLength={40} value={l.concepto} placeholder={k === 0 ? (f.concepto || (emitidas ? '' : f.tercero)) : 'Concepto de esta línea'}
                            disabled={deErp10} onChange={(x) => editarLinea(k, { concepto: x.target.value })} aria-label={`Concepto de la línea ${k + 1}`} />
                        </label>
                      ) : <Campo etiqueta="Concepto" flex="2 1 260px" prop={prop} titulo={f.concepto}>{f.concepto || (emitidas ? '' : f.tercero)}</Campo>}
                      {variasLineas ? (
                        <label className="au-campo" style={{ width: 110 }}>{k === 0 && <span>Importe</span>}
                          <input className="au-control au-num" inputMode="decimal" value={l.importe} disabled={deErp10} onChange={(x) => editarLinea(k, { importe: x.target.value })}
                            aria-label={`Importe de la línea ${k + 1}`} data-mal={centimos(l.importe) === null ? 'si' : undefined} />
                        </label>
                      ) : <Campo etiqueta="Importe" ancho={110} num prop={prop}>{eur(f.base)}</Campo>}
                      <div className="au-campo">{k === 0 && <span>&nbsp;</span>}
                        <div className="au-linea-botones">
                          {ultima && lineas.length < MAX_LINEAS
                            ? <button type="button" className="au-ib au-ib-campo" disabled={deErp10 || guardando} aria-label="Repartir en otro grupo"
                                title={deErp10 ? 'Traída de ERP10: se ve como allí quedó' : 'Repartir en otro grupo: otra línea con su grupo y su importe'} onClick={masLinea}>+</button>
                            : <span className="au-ib-campo" aria-hidden />}
                          {variasLineas && (k > 0 && !deErp10
                            ? <button type="button" className="au-ib au-ib-campo" aria-label={`Quitar la línea ${k + 1}`} title="Quitar esta línea" onClick={() => menosLinea(k)}>×</button>
                            : <span className="au-ib-campo" aria-hidden />)}
                        </div>
                      </div>
                    </div>
                  )
                })}
                {variasLineas && f && (
                  <p className="au-nota au-reparto" data-prueba="reparto" data-tono={lineasBien ? 'ok' : 'mal'}>
                    {lineas.some((l) => !l.grupo || centimos(l.importe) === null || centimos(l.importe) === 0)
                      ? <>Pon el grupo y el importe de cada línea: entre todas suman {eur(Math.abs(f.base))} €, la base de la factura.</>
                      : faltaPorRepartir === 0
                        ? <>Repartida en {lineas.length} grupos: suman {eur(Math.abs(f.base))} €, la base. I.V.A.{f.retencion ? ' y retención' : ''}, en proporción; el total no cambia.</>
                        : <>Las líneas suman {eur(Math.abs(sumaLineas))} € y la base es {eur(Math.abs(f.base))} €: {faltaPorRepartir > 0 ? `faltan ${eur(faltaPorRepartir)} €` : `sobran ${eur(-faltaPorRepartir)} €`} por repartir.</>}
                  </p>
                )}
                <div className="au-bloque au-b-cobro" aria-label={emitidas ? 'Cobro factura' : 'Pago factura'}>
                  <h3 className="au-leyenda-bloque">{emitidas ? 'Cobro factura' : 'Pago factura'}</h3>
                  <div className="au-fila au-fila-justa">
                    <label className="au-campo" style={{ width: 116 }}><span>Vencimiento</span>
                      <input className="au-control" type="date" data-prop={cobroProp('vence') ? 'si' : undefined} value={cobro.vence} onChange={(x) => editar({ cobro: { vence: x.target.value } })} aria-label="Vencimiento" /></label>
                    <label className="au-campo" style={{ width: 116 }}><span>{emitidas ? 'Fecha cobro' : 'Fecha pago'}</span>
                      <input className="au-control" type="date" data-prop={cobroProp('fecha') ? 'si' : undefined} value={cobro.fecha} onChange={(x) => editar({ cobro: { fecha: x.target.value } })} aria-label={emitidas ? 'Fecha cobro' : 'Fecha pago'} /></label>
                    <label className="au-campo" style={{ width: 136 }}><span>{emitidas ? 'Medio de cobro' : 'Medio de pago'}</span>
                      <select className="au-control" data-prop={cobroProp('medio') ? 'si' : undefined} value={cobro.medio} onChange={(x) => editar({ cobro: { medio: x.target.value } })} aria-label={emitidas ? 'Medio de cobro' : 'Medio de pago'}>
                        <option value="" />
                        {[...MEDIOS, ...(cobro.medio && !MEDIOS.includes(cobro.medio) ? [cobro.medio] : [])].map((m) => <option key={m} value={m}>{m}</option>)}
                      </select></label>
                    <label className="au-campo" style={{ flex: '1 1 160px' }}><span>{emitidas ? 'Datos del cobro / N.º de cheque' : 'Datos del pago'}</span>
                      <input className="au-control" maxLength={60} data-prop={cobroProp('datos') ? 'si' : undefined} value={cobro.datos} onChange={(x) => editar({ cobro: { datos: x.target.value } })} aria-label={emitidas ? 'Datos del cobro' : 'Datos del pago'} /></label>
                    <label className="au-campo" style={{ width: 96 }}><span>Importe</span>
                      <input className="au-control au-num" inputMode="decimal" data-prop={cobroProp('importe') ? 'si' : undefined} value={cobro.importe} onChange={(x) => editar({ cobro: { importe: x.target.value } })} aria-label={emitidas ? 'Importe cobrado' : 'Importe pagado'} /></label>
                  </div>
                </div>
                {emitidas && f.emitida && (
                  <p className="au-nota au-guardada" data-prueba="emitida-erp10">Traída de ERP10 (n.º {f.emitida.erp10.numero} del {f.emitida.erp10.ejercicio}, actividad {f.emitida.erp10.actividad}): ya la había guardado el despacho allí, con su grupo y su cobro. No es una factura de Sumied: no cambia su numeración ni va a Verifactu, y no se corrige aquí.</p>
                )}
                {estado === 'guardada' && !emitidas && f.recibida?.origen === 'erp10' && (
                  <p className="au-nota au-guardada" data-prueba="traida-erp10">Traída de ERP10{f.recibida.erp10 ? ` (n.º ${f.recibida.erp10.numero} del ${f.recibida.erp10.ejercicio}, actividad ${f.recibida.erp10.actividad})` : ''}: ya la había guardado el despacho allí, con su grupo y su pago.</p>
                )}
                {emitidas && !!f.ivaIngreso && (
                  <p className="au-nota au-guardada" data-prueba="iva-al-ingreso">Su I.V.A. ({eur(f.ivaIngreso)} €) cuenta también como ingreso, como en ERP10 (grupo 06): suma en el 130 y la Renta, y se declara en el 303 como siempre.</p>
                )}
                {!emitidas && !!f.ivaGasto && (
                  <p className="au-nota au-guardada" data-prueba="iva-al-gasto">Su I.V.A. ({eur(f.ivaGasto)} €) va al gasto: suma en el libro, el 130 y la Renta, y no se deduce en el 303.{f.recibida?.origen === 'erp10' ? '' : ' Si no sube sola a Cegid, apúntala allí con la base en su grupo y el I.V.A. en el 19.'}</p>
                )}
                {estado === 'guardada' && !emitidas && (
                  <p className="au-nota au-guardada">Guardada con el número {puesto?.numero ?? '(sin número: guárdala otra vez para dárselo)'}{puesto?.quien ? ` por ${puesto.quien}` : ''}{puesto?.cuando ? ` el ${fechaEs(puesto.cuando.slice(0, 10))}` : ''}: está en el libro de {tipo}, {repartida(puesto) ? `repartida en ${puesto?.lineas?.length} grupos` : `en el grupo ${grupo} ${nombreGrupo(grupo)}`}{actF ? `, actividad ${numAct(actF) ?? ''} ${actF.descripcion}` : ''}.</p>
                )}
              </>
            )}
          </div>
          <section className="au-in-lista" aria-label={emitidas ? 'Últimas facturas expedidas' : 'Últimas facturas recibidas'}>
            <div className="au-in-lista-cab">
              <b>Últimas facturas</b>
              {!emitidas && (
                <div className="au-seg" role="group" aria-label="Qué facturas">
                  <button type="button" aria-pressed={pestana === 'todas'} onClick={() => setPestana('todas')}>Todas</button>
                  <button type="button" aria-pressed={pestana === 'propuestas'} onClick={() => setPestana('propuestas')}>Propuestas por Sumied ({nPropuestas})</button>
                </div>
              )}
              {deTercero && <span className="au-chip" data-tono="az">De {deTercero} <button type="button" className="au-chip-x" aria-label="Ver todas" onClick={() => setDeTercero(null)}>×</button></span>}
              <span className="au-esp" />
              {marcables.length > 0 && (
                <button type="button" className="au-hb" disabled={guardando} onClick={() => { setConfirmando(false); setMarcadas(lasMarcadas.length === marcables.length ? new Set() : new Set(marcables.map((x) => x.id))) }}>
                  <CheckSquare aria-hidden /> {lasMarcadas.length === marcables.length ? 'Desmarcar todas' : 'Marcar todas las propuestas'}
                </button>
              )}
              {lasMarcadas.length > 0 && <button type="button" className="au-hb" data-tipo="pri" disabled={guardando} onClick={() => setConfirmando(true)}><Save aria-hidden /> Guardar {lasMarcadas.length} {lasMarcadas.length === 1 ? 'marcada' : 'marcadas'}</button>}
              {/* REC1 y AUT2 · Lo que llegó y no es factura, o aún no se sabe, en la misma línea (no quita filas a la lista) y en un solo
                  aviso: con dos, en un portátil no cabía «Propuestas por Sumied». Los nombres, al pasar el ratón. */}
              {sueltos > 0 && (
                <button type="button" className="au-chip au-no-facturas" data-tono="az" data-prueba="no-son-facturas"
                  title={[
                    papeles > 0 && `Por aclarar: ${papeles}. ${papeles === 1 ? 'Llegó' : 'Llegaron'} y aún no ${papeles === 1 ? 'es' : 'son'} una factura: un correo sin PDF o un documento que no se ha podido leer.`,
                    noFacturas.length > 0 && `No entran como gasto: ${noFacturas.map((x) => x.nombre).join(', ')}. La cuota de autónomos o un seguro se apuntan en «Otros gastos».`,
                    'Pulsa para verlos.',
                  ].filter(Boolean).join(' ')}
                  onClick={() => navegar(rutaPapelesSueltos(noFacturas.length === 0))}>
                  {sueltos} sin factura · Ver
                </button>
              )}
              {!lasMarcadas.length && !emitidas && !sueltos && <span className="au-leyenda"><i aria-hidden /> Propuesto por Sumied</span>}
            </div>
            {traer && (
              <VentanaTraer ocupada={traer.fase === 'mirando' || traer.fase === 'trayendo'} alCerrar={() => setTraer(null)} botones={<>
                  <button type="button" className="au-hb" disabled={traer.fase === 'mirando' || traer.fase === 'trayendo'} onClick={() => setTraer(null)}>Cancelar</button>
                  {(traer.fase === 'pedir' || traer.fase === 'mirando')
                    ? <button type="button" className="au-hb" data-tipo="pri" disabled={traer.fase === 'mirando'} onClick={() => void mirarErp10(true)}>{traer.fase === 'mirando' ? 'Mirando ERP10…' : 'Mirar qué entraría'}</button>
                    : <button type="button" className="au-hb" data-tipo="pri" disabled={traer.fase === 'trayendo' || nTraer + nCorregir === 0} onClick={() => void mirarErp10(false)}>{traer.fase === 'trayendo' ? 'Trayendo…' : nTraer + nCorregir === 0 ? 'Nada que traer' : nTraer === 0 ? `Corregir ${nCorregir}` : nCorregir === 0 ? `Traer ${nTraer}` : `Traer ${nTraer} y corregir ${nCorregir}`}</button>}
                </>}>
                  {traer.fase === 'pedir' || traer.fase === 'mirando' ? (
                    <>Traer de ERP10 las facturas recibidas y los otros gastos de <b>todo el histórico</b> (todos los ejercicios). Entran <b>guardadas</b>, con su grupo y su número de ERP10 (ya las aprobó el despacho allí), una sola vez, y cada una en la actividad de Sumied con su mismo epígrafe. Primero miro qué entraría: no entra nada hasta que pulses «Traer».</>
                  ) : traer.res ? (
                    <><b>{traer.res.texto}</b>{fraseRepartidas(traer.res)}
                      {traer.res.porEjercicio.length > 0 && (
                        <table className="au-tabla-ejercicios" aria-label="Por ejercicio"><thead><tr><th>Ejercicio</th><th className="au-num">Recibidas</th><th className="au-num">Ya estaban</th><th className="au-num">Otros gastos</th><th className="au-num">No entran</th></tr></thead>
                          <tbody>{traer.res.porEjercicio.map((y) => (
                            <tr key={y.ejercicio}><td>{y.ejercicio}</td><td className="au-num">{y.recibidas.nuevas + y.recibidas.casadas}</td><td className="au-num">{y.recibidas.ya + y.otros.ya}</td>
                              <td className="au-num">{y.otros.nuevos + y.otros.casados}</td><td className="au-num">{y.recibidas.no_entran + y.recibidas.sin_actividad + y.otros.no_entran + y.otros.sin_actividad}</td></tr>
                          ))}</tbody>
                        </table>
                      )}
                      {traer.res.actividades.length > 0 && <ul className="au-lista-avisos au-actividades" aria-label="Actividades de ERP10">{traer.res.actividades.map((x) => <li key={x.numero} data-atada={x.atada ? 'si' : 'no'}>{x.texto}</li>)}</ul>}
                      {traer.res.avisos.length > 0 && <ul className="au-lista-avisos">{traer.res.avisos.map((x) => <li key={x}>{x}</li>)}</ul>}</>
                  ) : null}
                  {traer.error && <div className="au-error-linea" role="alert">{traer.error}</div>}
              </VentanaTraer>
            )}
            {confirmando && lasMarcadas.length > 0 && (
              <div className="au-caja au-confirmar" data-tono="prop" role="alertdialog" aria-label="Guardar las marcadas" data-prueba="confirmar-bloque">
                <span className="au-ic">S</span>
                <div>Vas a guardar <b>{lasMarcadas.length} {lasMarcadas.length === 1 ? 'factura' : 'facturas'}</b> en el libro de {tipo}: <b>{eur(resumen.base)} €</b> de base
                  ({resumen.grupos.map(([g, n]) => `grupo ${g} ${nombreGrupo(g)}: ${n}`).join(' · ')}). Cada una con su grupo, su actividad y el {emitidas ? 'cobro' : 'pago'} que Sumied ya sabe.</div>
                <div className="au-propuesta-botones">
                  <button type="button" className="au-hb" onClick={() => setConfirmando(false)}>Cancelar</button>
                  <button type="button" className="au-hb" data-tipo="pri" disabled={guardando} onClick={() => void guardarMarcadas()}>{guardando ? 'Guardando…' : `Guardar ${lasMarcadas.length}`}</button>
                </div>
              </div>
            )}
            <div className="au-tabla-scroll">
              <table className="au-in-tabla">
                <thead><tr>
                  {!emitidas && <th className="au-marca"><span className="au-oculto">Marcar</span></th>}<th className="au-num">Número</th><th>Fecha</th>{!emitidas && <th>Introducida</th>}<th>N.º factura</th><th>{tercero}</th>
                  <th>{emitidas ? 'Grupo de ingreso' : 'Grupo de gasto'}</th><th className="au-num">Total factura</th>{!emitidas && <th>De dónde</th>}<th>Estado</th>
                </tr></thead>
                <tbody>
                  {!r.datos && !r.error && <tr><td colSpan={emitidas ? 7 : 10} className="au-vacia">Leyendo las facturas…</td></tr>}
                  {r.datos && lista.length === 0 && <tr><td colSpan={emitidas ? 7 : 10} className="au-vacia">{pestana === 'propuestas' ? 'Ninguna propuesta por guardar.' : `Sin facturas ${emitidas ? 'expedidas' : 'recibidas'}.`}</td></tr>}
                  {lista.map((x) => {
                    const p = r.datos?.puestos.get(x.id)
                    const g = p?.grupo ?? propuestoDe(x).grupo
                    return (
                      <tr key={x.id} data-clic="si" aria-selected={x.id === f?.id} tabIndex={0} onClick={() => elegir(x.id)} onKeyDown={(k) => { if (k.key === 'Enter') elegir(x.id) }}>
                        {!emitidas && <td className="au-marca" onClick={(k) => k.stopPropagation()}>{estadoDe(x) === 'propuesta' && g && (
                          <input type="checkbox" aria-label={`Marcar la ${x.numero}`} checked={marcadas.has(x.id)} onChange={(k) => marcar(x.id, k.target.checked)} />
                        )}</td>}
                        <td className="au-num">{numeroDe(x) ?? ''}</td><td>{fechaEs(x.fecha)}</td>{!emitidas && <td>{fechaEs(x.recibida?.introducida ?? '')}</td>}
                        <td>{x.numero}</td><td className="au-corta">{x.tercero}</td>
                        {repartida(p)
                          ? <td className="au-corta" data-prueba="varios-grupos" title={(p?.lineas ?? []).map((l) => `${l.grupo} ${nombreGrupo(l.grupo)}: ${eur(Math.abs(l.base))} €`).join('\n')}>
                              <span className="au-varios">Varios grupos</span></td>
                          : <td className="au-corta">{g ? nombreGrupo(g) : <span className="au-chip" data-tono="mal">Sin grupo</span>}</td>}
                        <td className="au-num">{eur(x.total)}</td>
                        {/* REC1 · Lo traído de ERP10 lleva al lado su número de allí (el de Sumied está en «Número»): se busca por los dos. */}
                        {!emitidas && <td>{x.recibida?.origen ? <span className="au-chip" data-tono={x.recibida.origen === 'erp10' ? 'az' : 'gris'}
                          title={`${TEXTO_ORIGEN[x.recibida.origen]}${x.recibida.archivo ? `: ${x.recibida.archivo}` : ''}${x.recibida.erp10 ? `: n.º ${x.recibida.erp10.numero} del ${x.recibida.erp10.ejercicio}, actividad ${x.recibida.erp10.actividad}` : ''}`}>
                          {CORTO_ORIGEN[x.recibida.origen]}{x.recibida.erp10 ? ` ${x.recibida.erp10.numero}` : ''}</span> : null}</td>}
                        <td>{estadoDe(x) === 'guardada'
                          ? <span className="au-chip" data-tono="gris" title={p ? `${emitidas ? 'Corregida' : 'Guardada'}${p.quien ? ` por ${p.quien}` : ''}${p.cuando ? ` el ${fechaEs(p.cuando.slice(0, 10))}` : ''}` : 'Emitida en Facturación: entra sola en el libro'}>{!emitidas && p?.quien === QUIEN_GUARDADA_SOLA ? 'Guardada sola' : 'Guardada'}</span>
                          : !emitidas && !pareceFactura(x).si ? <span className="au-chip" data-tono="rev" title={`Propuesta, y quizá no es una factura: ${pareceFactura(x).porque}`}>¿Factura?</span>
                          : <span className="au-chip" data-tono="prop">Propuesta</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <PdfDeLaFactura nombre={f ? `Factura ${f.numero}.pdf` : ''} documento={f && rutaPdf ? pdf.datos ?? null : null} cargando={!!f && !!rutaPdf && pdf.datos === undefined && !pdf.error}
          sinPdf={emitidas ? (colaPdf.datos ? fraseSinPdfErp10(colaPdf.datos) : 'Esta factura no tiene el PDF de Facturación (llegó de otro programa o es anterior).') : f?.recibida?.origen === 'erp10' ? fraseSinPdfErp10(colaPdf.datos) : 'Esta factura llegó a Compras sin documento: adjúntalo allí.'}
          adjuntarTitulo={emitidas ? 'El PDF es el que emitió Sumied en Facturación' : 'El documento se adjunta en Compras'} />
      </div>
    </div>
  )
}
