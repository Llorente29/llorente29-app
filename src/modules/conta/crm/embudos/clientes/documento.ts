// src/modules/conta/crm/embudos/clientes/documento.ts
//
// EMB9 · Las plantillas de documento: un texto del despacho con huecos («{nombre}», «{nif}», «{presupuesto}»…) que se rellena con lo que ya
// sabe la ficha. «# » es un título, «## » un apartado y «- » un punto. El PDF lo hace documentoPdf.ts.
// Núcleo puro: tests/unit/modules/conta/crm/embudos/documento.test.ts.
import { alPeriodo, centDeLinea, cuantas, fraseDespues, type LineaPresupuesto } from './lineas'
import { eur, opcionesDe, type Campo, type TarjetaCliente } from './modelo'
import { MOTIVO } from './pide'

export interface Plantilla { id: string; nombre: string; cuerpo: string; cambiado_at: string }
export interface EmpresaDoc { id: string; legal_name: string; trade_name: string | null; tax_id: string | null; fiscal_street_type: string | null; fiscal_street: string | null; fiscal_number: string | null; fiscal_extra: string | null; fiscal_postal_code: string | null; fiscal_city: string | null }
export interface PresupuestoDoc { concepto: string; importe_cent: number; lineas: LineaPresupuesto[] }

export const PRESUPUESTO = 'presupuesto'
/** Los huecos que se pueden poner, con su nombre. */
export const huecosDe = (campos: readonly Campo[]): { clave: string; nombre: string; de: 'cliente' | 'despacho' }[] => [
  { clave: 'nombre', nombre: 'Nombre del cliente', de: 'cliente' }, { clave: 'nif', nombre: 'NIF', de: 'cliente' }, { clave: 'correo', nombre: 'Correo', de: 'cliente' }, { clave: 'telefono', nombre: 'Teléfono', de: 'cliente' },
  { clave: 'importe', nombre: 'Importe de la ficha', de: 'cliente' }, { clave: PRESUPUESTO, nombre: 'Su presupuesto, con el detalle', de: 'cliente' },
  ...campos.filter((c) => `datos.${c.clave}` !== MOTIVO && !c.clave.startsWith('proximo_paso')).map((c) => ({ clave: `datos.${c.clave}`, nombre: c.nombre, de: 'cliente' as const })),
  { clave: 'hoy', nombre: 'La fecha de hoy', de: 'despacho' }, { clave: 'empresa', nombre: 'Tu empresa', de: 'despacho' }, { clave: 'empresa_nif', nombre: 'NIF de tu empresa', de: 'despacho' },
  { clave: 'empresa_direccion', nombre: 'Dirección de tu empresa', de: 'despacho' }, { clave: 'responsable', nombre: 'Quien lleva la ficha', de: 'despacho' },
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
    nombre: t.nombre, nif: t.ficha.nif ?? '', correo: t.correo ?? '', telefono: t.telefono ?? '', importe: t.importeCent ? eur(t.importeCent) : '', [PRESUPUESTO]: x.presupuesto?.concepto ?? '',
    ...Object.fromEntries(campos.map((c) => [`datos.${c.clave}`, dato(c, t.ficha.datos?.[c.clave])])),
    hoy: fechaLarga(x.hoy), empresa: e?.legal_name ?? '', empresa_nif: e?.tax_id ?? '', empresa_direccion: e ? direccion(e) : '', responsable: x.responsable,
  }
}

const HUECO = /\{([a-z0-9_.]+)\}/gi
const SOLA = new RegExp(`^\\s*\\{${PRESUPUESTO}\\}\\s*$`, 'i')
export const RAYA = '__________'
/** Los huecos escritos que no existen: se avisa al guardar la plantilla. */
export const huecosMal = (cuerpo: string, campos: readonly Campo[]): string[] => {
  const hay = new Set(huecosDe(campos).map((h) => h.clave))
  return [...new Set([...cuerpo.matchAll(HUECO)].map((m) => m[1].toLowerCase()).filter((k) => !hay.has(k)))]
}
/** El texto relleno y lo que le falta a la ficha. Lo que falta sale con una raya. El presupuesto, solo en su línea, se queda: es una tabla. */
export function rellenar(cuerpo: string, valores: Readonly<Record<string, string>>, campos: readonly Campo[]): { texto: string; faltan: string[] } {
  const nombres = new Map(huecosDe(campos).map((h) => [h.clave, h.nombre])), faltan = new Set<string>()
  const texto = cuerpo.split(/\r?\n/).map((l) => {
    if (SOLA.test(l) && valores[PRESUPUESTO]) return `{${PRESUPUESTO}}`
    return l.replace(HUECO, (todo, clave: string) => {
      const k = clave.toLowerCase(), nombre = nombres.get(k)
      if (!nombre) return todo
      if (!valores[k]) { faltan.add(nombre); return RAYA }
      return valores[k]
    })
  }).join('\n')
  return { texto, faltan: [...faltan] }
}

export type Bloque = { tipo: 'titulo' | 'apartado' | 'parrafo' | 'punto'; texto: string } | { tipo: 'presupuesto' }
/** El texto, en bloques. Una línea en blanco separa párrafos; un salto suelto se respeta. */
export function bloquesDe(texto: string): Bloque[] {
  const r: Bloque[] = []
  let parrafo: string[] = []
  const cerrar = () => { if (parrafo.length) r.push({ tipo: 'parrafo', texto: parrafo.join('\n') }); parrafo = [] }
  for (const cruda of texto.split(/\r?\n/)) {
    const l = cruda.trim(), m = /^(##?|[-•*])\s+(.+)$/.exec(l)
    if (!l) cerrar()
    else if (SOLA.test(l)) { cerrar(); r.push({ tipo: 'presupuesto' }) }
    else if (m) { cerrar(); r.push({ tipo: m[1] === '#' ? 'titulo' : m[1] === '##' ? 'apartado' : 'punto', texto: m[2] }) }
    else parrafo.push(l)
  }
  cerrar()
  return r
}
/** Las filas de la tabla del presupuesto y su total. */
export function tablaDe(p: PresupuestoDoc): { filas: { que: string; mas: string; importe: string }[]; total: string; despues: string | null } {
  return {
    filas: p.lineas.length ? p.lineas.map((l) => ({ que: l.nombre, mas: [l.detalle, cuantas(l, eur)].filter(Boolean).join('. '), importe: `${eur(centDeLinea(l))}${alPeriodo(l.periodo)}` })) : [{ que: p.concepto, mas: '', importe: eur(p.importe_cent) }],
    total: eur(p.importe_cent), despues: fraseDespues(p.lineas, eur),
  }
}
export const nombreArchivo = (plantilla: string, cliente: string): string => `${`${plantilla} - ${cliente}`.replace(/[\\/:*?"<>|\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)}.pdf`

/** Para empezar: se cambian a gusto del despacho. */
export const DE_SERIE: readonly { nombre: string; que: string; cuerpo: string }[] = [
  { nombre: 'Hoja de encargo', que: 'Quién encarga, qué servicios, cuánto cuestan y cuándo se paga.', cuerpo: `# Hoja de encargo de servicios

En la fecha {hoy}, {nombre}, con NIF {nif}, encarga a {empresa}, con NIF {empresa_nif} y domicilio en {empresa_direccion}, los servicios que se detallan a continuación.

## Servicios y honorarios

{presupuesto}

## Lo que hace {empresa}

- Prestar los servicios encargados con la diligencia debida y dentro de plazo.
- Avisar al cliente de lo que falte para poder hacerlo.
- Guardar secreto de todo lo que conozca por este encargo.

## Lo que hace el cliente

- Entregar la documentación completa y a tiempo.
- Pagar los honorarios en la fecha acordada.

## Duración

El encargo empieza al firmar esta hoja. Los servicios que se cobran al mes o al año se renuevan solos, y cualquiera de las dos partes puede terminarlos avisando con un mes.

## Contacto

Para cualquier cosa de este encargo, el cliente habla con {responsable}. Los avisos se le mandan a {correo}.` },
  { nombre: 'Carta de presupuesto', que: 'El presupuesto en un PDF, para quien lo pide en papel.', cuerpo: `# Presupuesto

{empresa}, NIF {empresa_nif}
{empresa_direccion}

{hoy}

A la atención de {nombre}:

Este es el presupuesto de lo que nos has pedido.

{presupuesto}

El presupuesto vale 30 días. Si tienes cualquier duda, pregunta por {responsable}.` },
]
