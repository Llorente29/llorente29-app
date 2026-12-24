// src/modules/conta/crm/embudos/clientes/documento.ts
//
// EMB9 · Las plantillas de documento: un texto del despacho con huecos («{nombre}», «{nif}», «{presupuesto}»…) que se rellena con lo que ya
// sabe la ficha. «# » es el título, «## » un apartado, «- » un punto, «| a | b |» una fila de tabla y «**x**» va en negrita. Sale con la hoja
// de la empresa (Julio, 24/12: «en el formato, colores, logos y firmas de QBO»): su logo, su color, sus datos, el recuadro del cliente y el
// cuadro de firmas. El PDF lo hace documentoPdf.ts y la vista, VistaDocumento.tsx, con lo mismo.
// Núcleo puro: tests/unit/modules/conta/crm/embudos/documento.test.ts.
import { alPeriodo, centDeLinea, cuantas, fraseDespues, type LineaPresupuesto } from './lineas'
import { contrasteConBlanco, eur, opcionesDe, type Campo, type TarjetaCliente } from './modelo'
import { MOTIVO } from './pide'

export interface Plantilla { id: string; nombre: string; cuerpo: string; cambiado_at: string }
export interface EmpresaDoc { id: string; legal_name: string; trade_name: string | null; tax_id: string | null; fiscal_street_type: string | null; fiscal_street: string | null; fiscal_number: string | null; fiscal_extra: string | null; fiscal_postal_code: string | null; fiscal_city: string | null; phone: string | null; email: string | null; logo_path: string | null; color: string | null }
export interface PresupuestoDoc { concepto: string; importe_cent: number; lineas: LineaPresupuesto[] }

/** Quién firma por la empresa (conta_crm_documento_firma). `imagen`: su firma, en data:image/…;base64. */
export interface FirmaEmpresa { nombre: string; documento: string | null; cargo: string | null; imagen: string | null }
/** La hoja de la empresa: lo de Ajustes, y quién firma. `color`: #rrggbb. */
export interface Membrete { nombre: string; nif: string; direccion: string[]; contacto: string | null; logo: { base64: string; formato: 'PNG' | 'JPEG' } | null; color: string; firma: FirmaEmpresa | null }
export interface ClienteDoc { nombre: string; nif: string | null; lineas: string[] }
export interface HojaDoc { membrete: Membrete; cliente: ClienteDoc; presupuesto: PresupuestoDoc | null; fecha: string; /** El pie, tras el nombre de la empresa. */ pie: string }

/** El verde de la hoja y de la factura de QBO (_shared/facturaQboPdf.ts); el de cualquier empresa sin color suyo que se lea bien en blanco. */
export const VERDE_QBO = '#0e6f6b'
export const colorDeHoja = (suyo: string | null | undefined, conModeloQbo: boolean): string => (!conModeloQbo && /^#[0-9a-f]{6}$/i.test(suyo ?? '') && contrasteConBlanco(suyo!) >= 4.5 ? suyo! : VERDE_QBO)

export const PRESUPUESTO = 'presupuesto'
/** Los que van solos en su línea y no son un texto, sino una pieza. */
const PIEZAS = ['trabajos', PRESUPUESTO, 'firmas'] as const
type Pieza = (typeof PIEZAS)[number]
/** Los huecos que se pueden poner, con su nombre. */
export const huecosDe = (campos: readonly Campo[]): { clave: string; nombre: string; de: 'cliente' | 'despacho' }[] => [
  { clave: 'nombre', nombre: 'Nombre del cliente', de: 'cliente' }, { clave: 'nif', nombre: 'NIF', de: 'cliente' }, { clave: 'correo', nombre: 'Correo', de: 'cliente' }, { clave: 'telefono', nombre: 'Teléfono', de: 'cliente' },
  { clave: 'importe', nombre: 'Importe de la ficha', de: 'cliente' }, { clave: 'trabajos', nombre: 'Tabla de sus servicios', de: 'cliente' }, { clave: PRESUPUESTO, nombre: 'Tabla del precio, con IVA y total', de: 'cliente' },
  ...campos.filter((c) => `datos.${c.clave}` !== MOTIVO && !c.clave.startsWith('proximo_paso')).map((c) => ({ clave: `datos.${c.clave}`, nombre: c.nombre, de: 'cliente' as const })),
  { clave: 'hoy', nombre: 'La fecha de hoy', de: 'despacho' }, { clave: 'empresa', nombre: 'Tu empresa', de: 'despacho' }, { clave: 'empresa_nif', nombre: 'NIF de tu empresa', de: 'despacho' },
  { clave: 'empresa_direccion', nombre: 'Dirección de tu empresa', de: 'despacho' }, { clave: 'responsable', nombre: 'Quien lleva la ficha', de: 'despacho' }, { clave: 'firmas', nombre: 'Cuadro de las firmas', de: 'despacho' },
]

const fechaLarga = (d: Date) => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' })
const direccion = (e: EmpresaDoc) => [[e.fiscal_street_type, e.fiscal_street, e.fiscal_number, e.fiscal_extra].filter(Boolean).join(' '), [e.fiscal_postal_code, e.fiscal_city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
function dato(c: Campo, v: unknown): string {
  if (v == null || v === '') return ''
  const lista = opcionesDe([c], c.clave), uno = (x: unknown) => lista.find((o) => o.clave === x)?.nombre ?? String(x)
  if (Array.isArray(v)) return v.map(uno).join(', ')
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  return c.tipo === 'fecha' && /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? fechaLarga(new Date(`${String(v).slice(0, 10)}T12:00:00Z`)) : uno(v)
}
/** Lo que vale cada hueco en esta ficha. Vacío: falta. */
export function valoresDe(x: { t: Pick<TarjetaCliente, 'nombre' | 'correo' | 'telefono' | 'importeCent' | 'ficha'>; campos: readonly Campo[]; empresa: EmpresaDoc | null; responsable: string; presupuesto: PresupuestoDoc | null; hoy: Date }): Record<string, string> {
  const { t, campos, empresa: e } = x
  return {
    nombre: t.nombre, nif: t.ficha.nif ?? '', correo: t.correo ?? '', telefono: t.telefono ?? '', importe: t.importeCent ? eur(t.importeCent) : '', [PRESUPUESTO]: x.presupuesto?.concepto ?? '', trabajos: x.presupuesto?.concepto ?? '', firmas: 'firmas',
    ...Object.fromEntries(campos.map((c) => [`datos.${c.clave}`, dato(c, t.ficha.datos?.[c.clave])])),
    hoy: fechaLarga(x.hoy), empresa: e?.legal_name ?? '', empresa_nif: e?.tax_id ?? '', empresa_direccion: e ? direccion(e) : '', responsable: x.responsable,
  }
}

const HUECO = /\{([a-z0-9_.]+)\}/gi
const SOLA = new RegExp(`^\\s*\\{(${PIEZAS.join('|')})\\}\\s*$`, 'i')
export const RAYA = '__________'
/** Los huecos escritos que no existen: se avisa al guardar la plantilla. */
export const huecosMal = (cuerpo: string, campos: readonly Campo[]): string[] => {
  const hay = new Set(huecosDe(campos).map((h) => h.clave))
  return [...new Set([...cuerpo.matchAll(HUECO)].map((m) => m[1].toLowerCase()).filter((k) => !hay.has(k)))]
}
/** El texto relleno y lo que le falta a la ficha. Lo que falta sale con una raya. Las piezas, solas en su línea, se quedan. */
export function rellenar(cuerpo: string, valores: Readonly<Record<string, string>>, campos: readonly Campo[]): { texto: string; faltan: string[] } {
  const nombres = new Map(huecosDe(campos).map((h) => [h.clave, h.nombre])), faltan = new Set<string>()
  const texto = cuerpo.split(/\r?\n/).map((l) => {
    const pieza = SOLA.exec(l)?.[1].toLowerCase()
    if (pieza && valores[pieza]) return `{${pieza}}`
    return l.replace(HUECO, (todo, clave: string) => {
      const k = clave.toLowerCase(), nombre = nombres.get(k)
      if (!nombre) return todo
      if (!valores[k]) { faltan.add(nombre); return RAYA }
      return valores[k]
    })
  }).join('\n')
  return { texto, faltan: [...faltan] }
}

export type Bloque = { tipo: 'titulo' | 'subtitulo' | 'apartado' | 'parrafo' | 'punto'; texto: string } | { tipo: 'tabla'; cabeza: string[]; filas: string[][] } | { tipo: Pieza }
/** El texto, en bloques. Una línea en blanco separa párrafos; un salto suelto se respeta. Lo que va justo debajo del título es su subtítulo. */
export function bloquesDe(texto: string): Bloque[] {
  const r: Bloque[] = []
  let parrafo: string[] = [], tabla: string[][] = [], trasTitulo = false
  const cerrar = () => {
    if (parrafo.length) r.push({ tipo: 'parrafo', texto: parrafo.join('\n') })
    if (tabla.length) r.push({ tipo: 'tabla', cabeza: tabla[0], filas: tabla.slice(1) })
    parrafo = []; tabla = []
  }
  for (const cruda of texto.split(/\r?\n/)) {
    const l = cruda.trim(), m = /^(##?|[-•*])\s+(.+)$/.exec(l), pieza = SOLA.exec(l)?.[1].toLowerCase() as Pieza | undefined, debajo = trasTitulo
    trasTitulo = false
    if (!l) cerrar()
    else if (pieza) { cerrar(); r.push({ tipo: pieza }) }
    else if (m) { cerrar(); trasTitulo = m[1] === '#'; r.push({ tipo: m[1] === '#' ? 'titulo' : m[1] === '##' ? 'apartado' : 'punto', texto: m[2] }) }
    else if (/^\|.+\|$/.test(l)) {
      if (parrafo.length) cerrar()
      const celdas = l.slice(1, -1).split('|').map((x) => x.trim())
      // «|---|---|», como en otros editores, no es una fila.
      if (!celdas.every((x) => /^:?-+:?$/.test(x))) tabla.push(celdas)
    } else if (debajo) r.push({ tipo: 'subtitulo', texto: l })
    else { if (tabla.length) cerrar(); parrafo.push(l) }
  }
  cerrar()
  return r
}
/** «Al terminar, **se entrega** el balance» → trozos, con los que van en negrita. */
export const trozosDe = (texto: string): { texto: string; fuerte: boolean }[] => texto.split(/\*\*(.+?)\*\*/s).map((t, i) => ({ texto: t, fuerte: i % 2 === 1 })).filter((t) => t.texto)

const base = (l: LineaPresupuesto) => Math.round(centDeLinea(l) / (1 + l.iva / 100))
/** La tabla del precio, como en la hoja de QBO: cada concepto sin IVA, el IVA de cada tipo y el total, que es el del presupuesto. */
export function tablaDe(p: PresupuestoDoc): { filas: { que: string; mas: string; importe: string }[]; iva: { que: string; importe: string }[]; total: string; despues: string | null } {
  // Uno de antes, sin líneas: su importe ya llevaba el IVA y no se sabe cuál, así que no se desglosa.
  if (!p.lineas.length) return { filas: [{ que: p.concepto, mas: '', importe: eur2(p.importe_cent) }], iva: [], total: eur2(p.importe_cent), despues: null }
  const tipos = [...new Set(p.lineas.map((l) => l.iva))].filter((t) => t > 0).sort((a, b) => b - a)
  return {
    filas: p.lineas.map((l) => ({ que: l.nombre, mas: cuantas({ ...l, con_iva: true, precio_cent: l.con_iva ? Math.round(l.precio_cent / (1 + l.iva / 100)) : l.precio_cent }, eur2), importe: `${eur2(base(l))}${alPeriodo(l.periodo)}` })),
    iva: tipos.map((t) => ({ que: `IVA (${t} %)`, importe: eur2(p.lineas.filter((l) => l.iva === t).reduce((n, l) => n + centDeLinea(l) - base(l), 0)) })),
    total: eur2(p.importe_cent), despues: fraseDespues(p.lineas, eur),
  }
}
/** Los trabajos: cada servicio y en qué consiste. */
export const trabajosDe = (p: PresupuestoDoc): { cabeza: string[]; filas: string[][] } => ({
  cabeza: ['Trabajo', 'En qué consiste'], filas: (p.lineas.length ? p.lineas : [{ nombre: p.concepto, detalle: null }]).map((l) => [l.nombre, l.detalle ?? 'Según lo acordado con el cliente']),
})
/** Siempre con céntimos, como en la hoja. */
const eur2 = (cent: number) => `${(cent / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`
export const nombreArchivo = (plantilla: string, cliente: string): string => `${`${plantilla} - ${cliente}`.replace(/[\\/:*?"<>|\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)}.pdf`

/** Para empezar: se cambian a gusto del despacho. */
export const DE_SERIE: readonly { nombre: string; que: string; cuerpo: string }[] = [
  { nombre: 'Hoja de encargo', que: 'Trabajos, qué no incluye, plazo, precio, responsabilidades y el cuadro de firmas.', cuerpo: `# Hoja de encargo
Servicios contratados

{nombre} (el cliente) encarga a {empresa} los servicios de esta hoja, con estas condiciones.

## 1. Trabajos que se van a realizar

{trabajos}

## 2. Qué no incluye

- La presentación de declaraciones complementarias o rectificativas, que se presupuestaría aparte.
- Los impuestos, recargos, intereses o sanciones, la defensa ante una inspección y la auditoría de cuentas.

Cualquier trabajo que no esté en el punto 1 necesita un acuerdo previo por escrito.

## 3. Qué aporta el cliente

- Extractos de todos los bancos.
- Facturas de ventas, de compras y de gastos, y los tickets pagados en efectivo.
- Los contratos y documentos que hagan falta para los trabajos del punto 1.

## 4. Plazo

{empresa} hará los trabajos dentro de los plazos de cada impuesto. Para cumplirlos, el cliente entregará la documentación del punto 3 a tiempo. Lo que llegue más tarde alarga el plazo los mismos días.

## 5. Precio y forma de pago

{presupuesto}

**Forma de pago:** la que figura en el presupuesto aceptado por el cliente.

## 6. Responsabilidad de cada parte

El cliente responde de que la documentación y los datos que entrega son completos y ciertos. {empresa} responde de hacer el trabajo con diligencia y según la normativa. Lo que no tenga justificante no se registrará como gasto deducible.

## 7. Confidencialidad y datos personales

{empresa} guardará secreto sobre la información que reciba. Tratará los datos personales solo para este encargo y siguiendo las instrucciones del cliente, como encargado del tratamiento. Si las partes no tienen ya firmado el contrato que exige el artículo 28 del Reglamento (UE) 2016/679, lo firmarán junto con este documento.

**Las dos partes aceptan estas condiciones y firman a {hoy}.**

{firmas}` },
  { nombre: 'Carta de presupuesto', que: 'El presupuesto en un PDF, para quien lo prefiere impreso.', cuerpo: `# Presupuesto

Este es el presupuesto de lo que nos has pedido.

{presupuesto}

El presupuesto vale 30 días. Si tienes cualquier duda, pregunta por {responsable}.` },
]
