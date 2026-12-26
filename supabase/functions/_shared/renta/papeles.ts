// supabase/functions/_shared/renta/papeles.ts
//
// REN14 · Lo que se le pregunta a un cliente sobre su renta y los papeles que se le piden. Lo usan la página del cliente (src/publicas/papeles.ts),
// el servidor (conta-renta-papeles) y la mesa del despacho (renta/mesa/papeles.ts). Puro: sin red ni pantalla.
// Las claves de «apartados» son las de renta/prerenta/ingresos.ts: así lo contestado cae en su sitio.

export type Apartado = 'trabajo' | 'bancos' | 'casas' | 'ventas' | 'planes' | 'otros'
/** «yo» es el declarante; «nose», que no está seguro y lo mira el despacho. */
export type Quien = 'no' | 'yo' | 'conyuge' | 'dos' | 'nose'
export interface Pregunta { clave: Apartado; titulo: string; pregunta: string; papeles: string }

/** `{ano}` es el ejercicio. En las palabras del cliente, sin casillas. */
export const PREGUNTAS: readonly Pregunta[] = [
  { clave: 'trabajo', titulo: 'Sueldo, pensión o paro', pregunta: '¿Has cobrado un sueldo, una pensión, el paro o una baja en {ano}?', papeles: 'El certificado de retenciones de cada empresa, de la Seguridad Social o del SEPE. Si no lo tienes, la última nómina de {ano}.' },
  { clave: 'bancos', titulo: 'Bancos y seguros', pregunta: '¿Te han dado intereses, dividendos o ganancias de un seguro de ahorro?', papeles: 'La información fiscal de {ano} de cada banco. Se descarga de su web o de su app.' },
  { clave: 'casas', titulo: 'Casas y locales', pregunta: '¿Tienes alguna casa, local, garaje o terreno además de donde vives?', papeles: 'El recibo del IBI de cada uno. De los alquilados, también el contrato y los gastos: comunidad, seguro, reparaciones e hipoteca.' },
  { clave: 'ventas', titulo: 'Ventas', pregunta: '¿Has vendido una casa, acciones, fondos o criptomonedas en {ano}?', papeles: 'Las escrituras de compra y de venta, o el informe de ganancias del banco, del bróker o de la plataforma.' },
  { clave: 'planes', titulo: 'Gastos que pueden ahorrarte dinero', pregunta: '¿Has pagado algo de esto: plan de pensiones, donativos, guardería, cuota de un sindicato o hipoteca de tu casa si la compraste antes de 2013?', papeles: 'El certificado de cada uno: del banco, de la ONG, de la guardería o del sindicato.' },
  { clave: 'otros', titulo: 'Ayudas y premios', pregunta: '¿Has recibido una subvención, una ayuda, un premio o una indemnización?', papeles: 'La carta o el certificado de quien te lo pagó.' },
]
export type ClavePapel = Apartado | 'familia' | 'alquiler' | 'anterior' | 'mas'
export const TITULO_PAPEL: Readonly<Record<ClavePapel, string>> = {
  ...Object.fromEntries(PREGUNTAS.map((p) => [p.clave, p.titulo])) as Record<Apartado, string>,
  familia: 'Familia', alquiler: 'Alquiler de su vivienda', anterior: 'Renta del año anterior', mas: 'Otros documentos',
}
export const esClavePapel = (x: unknown): x is ClavePapel => typeof x === 'string' && Object.hasOwn(TITULO_PAPEL, x)

export type Civil = 'soltero' | 'casado' | 'separado' | 'viudo'
export const CIVILES: readonly { clave: Civil; nombre: string }[] = [{ clave: 'soltero', nombre: 'Sin casar' }, { clave: 'casado', nombre: 'Casado o casada' }, { clave: 'separado', nombre: 'Con separación o divorcio' }, { clave: 'viudo', nombre: 'Viudo o viuda' }]
export type Vivienda = 'propia' | 'alquiler' | 'otra'
export const VIVIENDAS: readonly { clave: Vivienda; nombre: string }[] = [{ clave: 'propia', nombre: 'Es mía' }, { clave: 'alquiler', nombre: 'Pago un alquiler' }, { clave: 'otra', nombre: 'Es de mi familia o de otra persona' }]
export const COMUNIDADES_RENTA: readonly { clave: string; nombre: string }[] = [
  ['andalucia', 'Andalucía'], ['aragon', 'Aragón'], ['asturias', 'Asturias'], ['baleares', 'Illes Balears'], ['canarias', 'Canarias'], ['cantabria', 'Cantabria'], ['castilla_la_mancha', 'Castilla-La Mancha'],
  ['castilla_y_leon', 'Castilla y León'], ['cataluna', 'Cataluña'], ['ceuta', 'Ceuta'], ['extremadura', 'Extremadura'], ['galicia', 'Galicia'], ['madrid', 'Madrid'], ['melilla', 'Melilla'], ['murcia', 'Murcia'],
  ['la_rioja', 'La Rioja'], ['valenciana', 'Comunitat Valenciana'], ['foral', 'Navarra o País Vasco'],
].map(([clave, nombre]) => ({ clave, nombre }))

export interface Familiar { nombre: string; nacimiento: string }
export interface Respuestas {
  nacimiento?: string; comunidad?: string; vivienda?: Vivienda
  civil?: Civil; conyuge?: Familiar; hijos: Familiar[]; mayores: Familiar[]
  /** Con texto: quién tiene una discapacidad reconocida y de qué grado. */
  discapacidad: string
  apartados: Partial<Record<Apartado, { quien: Quien; detalle: string }>>
  aparte: string
}
export const SIN_RESPUESTAS: Respuestas = { hijos: [], mayores: [], discapacidad: '', apartados: {}, aparte: '' }

const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {})
const texto = (x: unknown, n: number) => (typeof x === 'string' ? x.replace(/\p{Cc}+/gu, ' ').slice(0, n) : '')
/** Una fecha que existe, AAAA-MM-DD, de 1900 en adelante. */
export function fecha(x: unknown): string {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x) || x < '1900-01-01') return ''
  const d = new Date(`${x}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== x ? '' : x
}
const familiar = (x: unknown): Familiar => ({ nombre: texto(objeto(x).nombre, 120), nacimiento: fecha(objeto(x).nacimiento) })
const familiares = (x: unknown) => (Array.isArray(x) ? x.slice(0, 12).map(familiar) : [])
const deLista = <T extends string>(x: unknown, l: readonly { clave: string }[]): T | undefined => (l.some((o) => o.clave === x) ? x as T : undefined)
const QUIENES: readonly Quien[] = ['no', 'yo', 'conyuge', 'dos', 'nose']

/** Lo que llega, limpio: solo lo que se pregunta y con su forma. Lo demás se tira. */
export function leerRespuestas(x: unknown): Respuestas {
  const o = objeto(x), a = objeto(o.apartados), civil = deLista<Civil>(o.civil, CIVILES), casado = civil === 'casado'
  const apartados: Respuestas['apartados'] = {}
  for (const { clave } of PREGUNTAS) {
    const p = objeto(a[clave])
    if (!QUIENES.includes(p.quien as Quien)) continue
    const quien = p.quien as Quien
    // Sin cónyuge, nada puede ser suyo.
    apartados[clave] = { quien: !casado && (quien === 'dos' || quien === 'conyuge') ? 'yo' : quien, detalle: texto(p.detalle, 1000) }
  }
  const nacimiento = fecha(o.nacimiento), comunidad = deLista<string>(o.comunidad, COMUNIDADES_RENTA), vivienda = deLista<Vivienda>(o.vivienda, VIVIENDAS)
  return {
    ...(nacimiento ? { nacimiento } : {}), ...(comunidad ? { comunidad } : {}), ...(vivienda ? { vivienda } : {}), ...(civil ? { civil } : {}), ...(casado ? { conyuge: familiar(o.conyuge) } : {}),
    hijos: familiares(o.hijos), mayores: familiares(o.mayores), discapacidad: texto(o.discapacidad, 300), apartados, aparte: texto(o.aparte, 2000),
  }
}

/** Lo primero que falta para poder enviarlo, y en qué pregunta. Null si está todo. */
export function loQueFalta(r: Respuestas, ejercicio: number): { donde: string; frase: string } | null {
  if (!r.nacimiento) return { donde: 'nacimiento', frase: 'Escribe tu fecha de nacimiento.' }
  if (!r.comunidad) return { donde: 'comunidad', frase: `Elige dónde vivías el 31 de diciembre de ${ejercicio}.` }
  if (!r.vivienda) return { donde: 'vivienda', frase: 'Di de quién es la casa en la que vives.' }
  if (!r.civil) return { donde: 'civil', frase: `Elige cómo estabas el 31 de diciembre de ${ejercicio}.` }
  const mal = (f: Familiar) => !f.nombre.trim() || !f.nacimiento || f.nacimiento > `${ejercicio}-12-31`
  if (r.conyuge && mal(r.conyuge)) return { donde: 'conyuge', frase: 'Escribe el nombre y la fecha de nacimiento de tu cónyuge.' }
  const h = r.hijos.findIndex(mal), m = r.mayores.findIndex(mal)
  if (h >= 0) return { donde: `hijos-${h}`, frase: `Al hijo ${h + 1} le falta el nombre, o una fecha de nacimiento que valga para ${ejercicio}.` }
  if (m >= 0) return { donde: `mayores-${m}`, frase: `Al familiar ${m + 1} le falta el nombre, o una fecha de nacimiento que valga.` }
  for (const p of PREGUNTAS) if (!r.apartados[p.clave]) return { donde: p.clave, frase: `Falta contestar: ${p.titulo}.` }
  return null
}

// ── Los ficheros ──
export const TIPOS_PAPEL = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const
export type TipoPapel = typeof TIPOS_PAPEL[number]
export const BYTES_PAPEL = 15 * 1024 * 1024
const POR_EXTENSION: Readonly<Record<string, TipoPapel>> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' }
/** El tipo que dice el navegador; algunos móviles no lo dicen, y entonces, por su nombre. */
export function tipoDe(nombre: string, dicho: string): TipoPapel | null {
  if ((TIPOS_PAPEL as readonly string[]).includes(dicho)) return dicho as TipoPapel
  return dicho && dicho !== 'application/octet-stream' ? null : POR_EXTENSION[nombre.split('.').pop()?.toLowerCase() ?? ''] ?? null
}
/** Lo que es de verdad, por cómo empieza. Null si no es ni un PDF ni una foto. */
export function tipoPorDentro(b: Uint8Array): TipoPapel | null {
  const letras = (de: number, a: number) => String.fromCharCode(...b.subarray(de, a))
  if (letras(0, 1024).includes('%PDF-')) return 'application/pdf'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b[0] === 0x89 && letras(1, 4) === 'PNG') return 'image/png'
  if (letras(0, 4) === 'RIFF' && letras(8, 12) === 'WEBP') return 'image/webp'
  if (letras(4, 8) === 'ftyp') { const m = letras(8, 12); if (/^(heic|heix|hevc|hevx|heim|heis)$/.test(m)) return 'image/heic'; if (/^(mif1|msf1)$/.test(m)) return 'image/heif' }
  return null
}
