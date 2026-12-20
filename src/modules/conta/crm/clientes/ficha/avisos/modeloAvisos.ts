// src/modules/conta/crm/clientes/ficha/avisos/modeloAvisos.ts
//
// FD9 · Los avisos de la ficha del cliente (definición §4.3). Lo PURO: de lo que devuelve conta_crm_ficha_avisos
// (migración 20261218T1645) a lo que se pinta. Sin React ni base: se prueba en tests/unit/conta/crm/fichaAvisos.test.ts.
//
// LA REGLA DE HUELLA (en SQL, no aquí): un aviso es (aviso_id, clave del objeto, huella = md5 de lo que lo dispara). Un
// descarte vale mientras la terna coincida; si cambia el dato, cambia la huella y el aviso vuelve solo.
// REGLA 7: la zona ordena, no esconde. Se ven los 3 más graves; «Ver N avisos más» enseña todos, y los descartados
// siguen a la vista en su propio desplegable, con quién, cuándo y por qué.

export type TonoAviso = 'rojo' | 'ambar' | 'azul' | 'gris'

/** Una fila de conta_crm_ficha_avisos.avisos. */
export interface FilaAviso {
  aviso_id: string
  clave: string
  huella: string
  tono: TonoAviso
  fecha: string | null
  datos: Record<string, unknown>
  descarte: { id: string; por_nombre: string | null; at: string; motivo: string } | null
}

/** Una fila de conta_crm_ficha_avisos.historial (también los deshechos): lo que sale en Actividad. */
export interface FilaDescarte {
  id: string
  aviso_id: string
  motivo: string
  resumen: { titulo?: string } | null
  por_nombre: string | null
  at: string
  deshecho_at: string | null
  deshecho_por_nombre: string | null
}

export interface RespuestaAvisos { hoy: string; avisos: FilaAviso[]; historial: FilaDescarte[] }

/** Lo que se pinta de un aviso. `ir` = id de la sección a la que lleva el botón principal (enlace profundo ?s=). */
export interface AvisoPintado {
  llave: string
  avisoId: string
  clave: string
  huella: string
  tono: TonoAviso
  titulo: string
  texto: string
  origen: string
  principal: { etiqueta: string; ir: string } | null
  /** «Ya está»: el botón secundario que pide motivo. Los grises (fuente que no se pudo leer) no se descartan. */
  descartable: boolean
  fecha: string | null
  descarte: FilaAviso['descarte']
}

/** Los avisos de serie. `encendido: false` = registrado pero no se publica (sin fuente o por encima del umbral). */
export interface AvisoDeSerie { id: string; nombre: string; encendido: boolean; nota?: string }
export const AVISOS_DE_SERIE: readonly AvisoDeSerie[] = [
  { id: 'certificado', nombre: 'Certificado caducado o a menos de 30 días', encendido: true },
  { id: 'retencion', nombre: 'Retención distinta entre Cegid y Sumied', encendido: true },
  { id: 'tramite_parado', nombre: 'Trámite parado más días de los de su paso', encendido: true },
  // Apagado (ensayo 50348495207, corte 18/12/2026): salta al 29 % de los clientes (100 de 342), por encima del umbral del 20 %.
  { id: 'cuota_distinta', nombre: 'Cuota de Bitrix24 distinta de lo cobrado', encendido: false, nota: 'salta al 29 % de los clientes' },
  { id: 'duplicado', nombre: 'Ficha duplicada', encendido: true },
  { id: 'devuelto', nombre: 'Recibo devuelto sin resolver', encendido: true },
  { id: 'sin_mandato', nombre: 'Domiciliado sin mandato SEPA activo', encendido: true },
  { id: 'hoja_encargo', nombre: 'Sin hoja de encargo firmada', encendido: false, nota: 'sin fuente todavía' },
]

/** Ficha v4 · Lo que confirma «Ya está» en cada aviso (el botón lo dice: «Ya está renovado», no un «Ya está» a secas). */
export const YA_ESTA: Readonly<Record<string, string>> = {
  certificado: 'Ya está renovado', retencion: 'Ya está cuadrada', tramite_parado: 'Ya ha avanzado', cuota_distinta: 'Ya cuadra',
  duplicado: 'No es la misma', devuelto: 'Ya está cobrado', sin_mandato: 'Ya tiene mandato', hoja_encargo: 'Ya está firmada',
}
export const textoYaEsta = (avisoId: string): string => YA_ESTA[avisoId] ?? 'Ya está resuelto'

export const VISIBLES = 3
const PESO: Record<TonoAviso, number> = { rojo: 0, ambar: 1, azul: 2, gris: 3 }

const euros = (cent: unknown): string => {
  const n = Number(cent)
  if (!Number.isFinite(n)) return '—'
  return `${(n / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
}
const fechaCorta = (iso: unknown): string => {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return ''
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}
const txt = (v: unknown, otro = ''): string => (typeof v === 'string' && v.trim() ? v.trim() : otro)
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0)
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

const TIPO_CERT: Record<string, string> = {
  persona_fisica: 'de persona física', representante_pj: 'de representante de sociedad', representante_sin_personalidad: 'de representante',
  representante_unico: 'de administrador único', sello: 'de sello', empleado_publico: 'de empleado público',
}

/** Del aviso calculado en la base a lo que se pinta. Null si el aviso no está encendido o no se conoce. */
export function pintarAviso(f: FilaAviso, serie: readonly AvisoDeSerie[] = AVISOS_DE_SERIE): AvisoPintado | null {
  const def = serie.find((s) => s.id === f.aviso_id)
  if (!def || !def.encendido) return null
  const d = f.datos ?? {}
  const base = { llave: `${f.aviso_id}:${f.clave}`, avisoId: f.aviso_id, clave: f.clave, huella: f.huella, tono: f.tono, fecha: f.fecha, descarte: f.descarte, descartable: f.tono !== 'gris' }
  if (f.tono === 'gris') {
    return { ...base, titulo: `No se ha podido comprobar ${txt(d.fuente, 'una fuente')}`, texto: 'El resto de avisos sí está al día. Vuelve a leer en un rato.', origen: 'Sumied', principal: null }
  }
  switch (f.aviso_id) {
    case 'certificado': {
      const dias = num(d.dias)
      const caducado = dias < 0
      return { ...base,
        titulo: caducado ? `Certificado ${TIPO_CERT[txt(d.tipo)] ?? ''} caducado`.replace('  ', ' ') : `Certificado ${TIPO_CERT[txt(d.tipo)] ?? ''} caduca en ${plural(dias, 'día', 'días')}`.replace('  ', ' '),
        texto: `${txt(d.titular, 'Su titular')} · ${caducado ? 'caducó' : 'caduca'} el ${fechaCorta(d.caduca_el)}. Sin certificado vigente no se puede presentar ni vigilar sus notificaciones.`,
        origen: 'Certificados del despacho', principal: { etiqueta: 'Ver documentos', ir: 'documentos' } }
    }
    // Revisión 3 (20/12) · Como la maqueta C · v4.2: el título dice qué trámite y cuánto lleva; el detalle, una línea; la
    // acción, concreta («Ver trámite»). La misma forma que el de la ficha (avisosDeTramites).
    case 'tramite_parado':
      return { ...base,
        titulo: `«${txt(d.titulo, 'Sin título')}» lleva ${plural(num(d.dias), 'día', 'días')}${txt(d.paso) ? ` en «${txt(d.paso)}»` : ''}`,
        texto: `Plazo vencido: su paso da ${plural(num(d.dias_max), 'día', 'días')}`,
        origen: 'Embudos del CRM', principal: { etiqueta: 'Ver trámite', ir: 'tramites' } }
    case 'cuota_distinta':
      return { ...base,
        titulo: 'La cuota de Bitrix24 no es lo que se cobra',
        texto: `Bitrix24 dice ${euros(d.cuota_cent)} al mes y en ${txt(d.mes)} se cobraron ${euros(d.cobrado_cent)}. La factura del mes que viene saldrá con una de las dos.`,
        origen: 'Dato de Bitrix24 y recibos del despacho', principal: { etiqueta: 'Ver cobros', ir: 'cobros' } }
    case 'duplicado':
      return { ...base,
        titulo: 'Puede estar duplicado',
        texto: `${txt(d.otro) ? `Se parece a «${txt(d.otro)}»` : 'Hay otra ficha que se le parece'}: ${txt(d.motivo, 'mismos datos')}. Dos fichas reparten su historial y sus cobros.`,
        origen: 'Revisión de duplicados', principal: { etiqueta: 'Ver personas y empresas', ir: 'personas' } }
    case 'devuelto': {
      const n = num(d.recibos)
      return { ...base,
        titulo: `${plural(n, 'recibo devuelto', 'recibos devueltos')} sin resolver`,
        texto: `${euros(d.total_cent)} pendientes de ${Array.isArray(d.meses) ? (d.meses as string[]).join(', ') : 'meses anteriores'}. Mientras no se cobren, la deuda sigue creciendo.`,
        origen: 'Recibos del despacho', principal: { etiqueta: 'Ver cobros', ir: 'cobros' } }
    }
    case 'retencion':
      return { ...base,
        titulo: d.cegid_con ? 'Cegid factura con retención y se cobra sin ella' : 'Se cobra con retención y Cegid factura sin ella',
        texto: `Factura ${txt(d.factura)} de base ${euros(d.base_cent)} y último cobro de ${euros(d.cobro_cent)} el ${fechaCorta(d.cobro_el)}. La próxima factura saldrá mal.`,
        origen: 'Cegid y GoCardless', principal: { etiqueta: 'Ver cobros', ir: 'cobros' } }
    case 'sin_mandato':
      return { ...base,
        titulo: 'Domiciliado sin mandato SEPA activo',
        texto: `Paga por domiciliación${txt(d.empresa) ? ` con ${txt(d.empresa)}` : ''} y no tiene mandato firmado ni activo en GoCardless. El próximo cargo no se podrá pasar.`,
        origen: 'Mandatos de Sumied y GoCardless', principal: { etiqueta: 'Ver cobros', ir: 'cobros' } }
    default:
      return null
  }
}

/** Rojo > ámbar > azul > gris; dentro, el más antiguo primero (lleva más tiempo mal); y luego por llave, estable. */
export function ordenar(xs: readonly AvisoPintado[]): AvisoPintado[] {
  return [...xs].sort((a, b) => PESO[a.tono] - PESO[b.tono] || (a.fecha ?? '9999').localeCompare(b.fecha ?? '9999') || a.llave.localeCompare(b.llave))
}

/** Reparte la zona: los vivos (3 a la vista y el resto tras «Ver N más») y los descartados, aparte y a la vista. */
export function repartir(filas: readonly FilaAviso[], serie: readonly AvisoDeSerie[] = AVISOS_DE_SERIE, visibles = VISIBLES) {
  const pintados = filas.map((f) => pintarAviso(f, serie)).filter((x): x is AvisoPintado => !!x)
  const vivos = ordenar(pintados.filter((x) => !x.descarte))
  const descartados = ordenar(pintados.filter((x) => !!x.descarte))
  return { arriba: vivos.slice(0, visibles), mas: vivos.slice(visibles), descartados, total: pintados.length }
}

/** Lo que se guarda con el descarte para leerlo en Actividad aunque el dato cambie. */
export const resumenDe = (a: AvisoPintado) => ({ titulo: a.titulo })

export function motivoValido(m: string): string | null {
  const t = m.trim()
  if (t.length < 3) return 'Escribe un motivo corto (al menos 3 letras).'
  if (t.length > 200) return 'El motivo va en 200 letras como mucho.'
  return null
}

/** Los descartes como momentos de Actividad (clase «cambio»). */
export function momentosDeDescartes(h: readonly FilaDescarte[]) {
  const out: { id: string; at: string; clase: 'cambio'; titulo: string; texto: string | null; de: string | null }[] = []
  for (const x of h) {
    const titulo = x.resumen?.titulo || AVISOS_DE_SERIE.find((s) => s.id === x.aviso_id)?.nombre || 'Aviso'
    out.push({ id: `aviso-descarte:${x.id}`, at: x.at, clase: 'cambio', titulo: `Aviso descartado: ${titulo}`, texto: `Motivo: ${x.motivo}`, de: x.por_nombre })
    if (x.deshecho_at) out.push({ id: `aviso-deshecho:${x.id}`, at: x.deshecho_at, clase: 'cambio', titulo: `Aviso vuelto a mostrar: ${titulo}`, texto: null, de: x.deshecho_por_nombre })
  }
  return out
}

/** «18/12 a las 17:05», en hora de Madrid (regla 4). */
export function cuandoMadrid(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const dia = d.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit' })
  const hora = d.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })
  return `${dia} a las ${hora}`
}
