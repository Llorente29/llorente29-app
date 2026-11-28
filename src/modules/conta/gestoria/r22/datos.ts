// src/modules/conta/gestoria/r22/datos.ts
//
// R22b · Lo que se lee y se guarda de la revisión de las facturas (la 1925): lo revisado de cada factura, «Está bien» /
// «Hay un error» y «Todo correcto: QBO da el visto bueno» (que escribe el visto bueno del paso 4 del R21). Y el logo de
// la empresa (company.logo_path, el de Ajustes) para la factura.
// R22c · Y el «Qué incluye» de cada servicio de «Tarifa y paquetes» (conta_servicio.clave e incluye), para la
// explicación debajo del nombre de cada línea.
// Columnas de conta_factura_revision: las de la 1925; company.logo_path: la 0120; conta_servicio (company_id, clave,
// incluye, activo): comprobadas en producción el 28/11 (regla 40).

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { logoParaPdf } from '@/modules/conta/services/ventasService'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import type { EstadoRevision, RevisionGuardada } from './revision'

type Fila = Record<string, unknown>
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)
// eslint-disable-next-line no-restricted-syntax -- x es un entero (céntimos): a euros con dos decimales
const aEuros = (x: number) => (x / 100).toFixed(2)

/** Lo revisado vivo (no sustituido) de un mes y una serie, por cliente de Cegid. */
export async function leerRevisiones(empresa: string, mes: string, serie = '1'): Promise<Map<number, RevisionGuardada>> {
  const r = await tabla('conta_factura_revision').select('cliente, serie, total, estado, frase, quien, at')
    .eq('company_id', empresa).eq('mes', `${mes}-01`).eq('serie', serie).is('sustituido_at', null).limit(5000)
  if (r.error) throw new Error(mensaje('No se ha podido leer lo revisado', r.error))
  return new Map(((r.data ?? []) as Fila[]).map((x) => [Number(x.cliente), {
    cliente: Number(x.cliente), serie: String(x.serie), totalCent: cent(x.total), estado: String(x.estado) as EstadoRevision,
    frase: x.frase == null ? null : String(x.frase), quien: x.quien == null ? null : String(x.quien), at: String(x.at),
  }]))
}

/** «Está bien» o «Hay un error» (con su frase) de una factura. Devuelve la frase de la base. */
export async function revisarFactura(empresa: string, mes: string, serie: string, cliente: number, totalCent: number, estado: EstadoRevision, frase: string | null): Promise<string> {
  const r = await rpc<Fila>('conta_factura_revisar', { p_company: empresa, p_mes: `${mes}-01`, p_serie: serie, p_cliente: cliente, p_total: aEuros(totalCent), p_estado: estado, p_frase: frase })
  return String(r?.frase ?? 'Apuntado.')
}

/** «Todo correcto: QBO da el visto bueno»: el visto bueno del paso 4, solo si la base ve las N bien y ninguna con error. */
export async function todoCorrecto(empresa: string, mes: string, serie: string, totalCent: number, facturas: number): Promise<string> {
  const r = await rpc<Fila>('conta_factura_revision_todo_correcto', { p_company: empresa, p_mes: `${mes}-01`, p_serie: serie, p_total: aEuros(totalCent), p_facturas: facturas })
  return String(r?.frase ?? 'QBO da el visto bueno.')
}

/** El logo de la empresa (Ajustes › logo, company.logo_path) para la factura; null si no tiene (salen las iniciales). */
export async function leerLogoEmpresa(cuenta: string, empresa: string): Promise<DatosFacturaQbo['emisor']['logo']> {
  const r = await tabla('company').select('logo_path').eq('account_id', cuenta).eq('id', empresa).maybeSingle()
  if (r.error) throw new Error(mensaje('No se ha podido leer el logo de la empresa', r.error))
  const ruta = (r.data as Fila | null)?.logo_path
  return typeof ruta === 'string' && ruta ? logoParaPdf(ruta) : null
}

/** R22c · El «Qué incluye» de los servicios de la empresa (por su clave), solo los que lo tienen escrito. */
export async function leerIncluye(empresa: string): Promise<Map<string, string>> {
  const r = await tabla('conta_servicio').select('clave, incluye').eq('company_id', empresa).not('incluye', 'is', null).limit(1000)
  if (r.error) throw new Error(mensaje('No se ha podido leer «Tarifa y paquetes»', r.error))
  return new Map(((r.data ?? []) as Fila[]).filter((x) => typeof x.incluye === 'string' && x.incluye.trim() && x.clave != null).map((x) => [String(x.clave), String(x.incluye).trim()]))
}
