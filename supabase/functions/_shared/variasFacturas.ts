// supabase/functions/_shared/variasFacturas.ts
//
// VAR1 (Julio, 30/12) · UN PDF CON VARIAS FACTURAS. Un PDF de Drive puede traer varias seguidas (un proveedor que manda el mes entero en un fichero). La lectura
// saca una factura por fichero, así que solo se leía una y las demás se perdían sin decirlo. Aquí, sin red: qué se le pregunta al modelo y cómo se entiende lo que
// contesta. Tres salidas y ninguna más:
//   · una: es una sola factura (o ninguna: un extracto, un contrato). Se lee entero, como siempre.
//   · varias: cada página es de una factura y de una sola. Se separa por ahí.
//   · duda: trae varias, pero no se sabe por dónde separarlas (dos en la misma página, una página de nadie…), o no se entiende la respuesta. No se lee entero,
//     porque se perderían todas menos una: queda como no leído y, si no hay manera, se avisa.

export const PROMPT_PARTIR =
  `Este PDF tiene {N} páginas. Míralas TODAS, una a una, y dime cuántas FACTURAS distintas trae y qué páginas ocupa cada una.\n` +
  `Una factura distinta es la que tiene su propio número de factura (o, si es un tique sin número, su propia fecha, hora y total). Cuentan también las rectificativas y los abonos.\n` +
  `- Una factura de varias páginas es UNA sola: sus páginas van juntas («página 2 de 3», la continuación de las líneas, los totales al final).\n` +
  `- El original y su copia son la MISMA factura: van juntas.\n` +
  `- Un albarán, un justificante de pago, unas condiciones o una portada no son una factura aparte: sus páginas van con la factura a la que acompañan.\n` +
  `- Cada página del PDF tiene que estar en una factura, y ninguna puede faltar. Si en una misma página hay dos facturas distintas, pon esa página en las dos.\n` +
  `- Si el PDF no trae ninguna factura (un extracto, un contrato, un modelo de impuestos), la lista va vacía.\n` +
  `Contesta SOLO este JSON, sin más texto: {"facturas":[{"numero":"<número de factura, tal como está escrito, o null>","emisor":"<quién la emite>","nif":"<NIF de quien la emite, o null>",` +
  `"fecha":"AAAA-MM-DD o null","total":<total a pagar como número, o null>,"paginas":[1,2]}]}`

/** Más facturas que esto en un PDF no se separan solas. */
export const MAX_PARTES = 60

export type Parte = { numero: string | null; emisor: string | null; nif: string | null; fecha: string | null; total: number | null; paginas: number[] }
export type Entendido = { que: 'una' } | { que: 'varias'; partes: Parte[] } | { que: 'duda'; motivo: string }

const soloLetrasYCifras = (x: string | null | undefined): string => (x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
/** El número de una factura para compararlo, como conta_clave_numero en la base: solo letras y cifras, y «S/N» o «000» es no tener número. */
export const claveNumero = (x: string | null | undefined): string => soloLetrasYCifras(x).replace(/^(SN|SINNUMERO|SINNMERO|SINNUM|0+)$/, '')

const texto = (x: unknown, largo: number): string | null => (typeof x === 'string' && x.trim() && x.trim().toLowerCase() !== 'null' ? x.trim().slice(0, largo) : null)

/** La misma factura dicha dos veces (la original y su copia): el mismo número, y nada que diga que son de dos emisores, dos días o dos importes. Ante la duda son dos: una
 * repetida se reconoce al apuntarla, y una fundida con otra se perdería. */
function laMisma(a: Parte, b: Parte): boolean {
  if (!claveNumero(a.numero) || claveNumero(a.numero) !== claveNumero(b.numero)) return false
  if (a.nif && b.nif ? soloLetrasYCifras(a.nif) !== soloLetrasYCifras(b.nif) : soloLetrasYCifras(a.emisor) !== soloLetrasYCifras(b.emisor)) return false
  if (a.fecha && b.fecha && a.fecha !== b.fecha) return false
  return a.total == null || b.total == null || Math.abs(a.total - b.total) <= 0.02
}

function unir(a: Parte, b: Parte): void {
  a.paginas = [...new Set([...a.paginas, ...b.paginas])].sort((x, y) => x - y)
  a.total ??= b.total; a.fecha ??= b.fecha; a.nif ??= b.nif; a.emisor ??= b.emisor
}

export function entenderPartes(x: unknown, paginas: number): Entendido {
  const duda = (motivo: string): Entendido => ({ que: 'duda', motivo })
  const lista = (x as { facturas?: unknown } | null)?.facturas
  if (!Array.isArray(lista)) return duda('no se ha entendido cuántas facturas trae')
  const partes: Parte[] = []
  for (const f of lista as Record<string, unknown>[]) {
    const p = f?.paginas
    if (!Array.isArray(p) || !p.length || !p.every((n) => Number.isInteger(n) && n >= 1 && n <= paginas)) {
      if (lista.length < 2) break // una sola: da igual en qué páginas, se lee entera
      return duda('no se sabe en qué páginas está cada factura')
    }
    const nueva: Parte = {
      numero: texto(f.numero, 60), emisor: texto(f.emisor, 120), nif: texto(f.nif, 20),
      fecha: typeof f.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.fecha) ? f.fecha : null,
      total: typeof f.total === 'number' && Number.isFinite(f.total) ? f.total : null,
      paginas: [...new Set(p as number[])].sort((a, b) => a - b),
    }
    const otra = partes.find((y) => laMisma(y, nueva))
    if (otra) unir(otra, nueva)
    else partes.push(nueva)
  }
  // Al unir dos puede saberse algo que haga la misma a una tercera (su NIF): se mira otra vez hasta que no quede ninguna, o lo guardado no valdría al volver.
  for (let i = 0; i < partes.length; i++) {
    const k = partes.findIndex((y, n) => n > i && laMisma(partes[i], y))
    if (k < 0) continue
    unir(partes[i], partes.splice(k, 1)[0])
    i = -1
  }
  if (partes.length < 2) return { que: 'una' }
  if (partes.length > MAX_PARTES) return duda(`trae ${partes.length} facturas, más de las que se separan solas`)
  const vistas = new Set<number>()
  for (const y of partes) for (const n of y.paginas) {
    if (vistas.has(n)) return duda(`en la página ${n} hay más de una factura`)
    vistas.add(n)
  }
  if (vistas.size !== paginas) {
    const falta = Array.from({ length: paginas }, (_, i) => i + 1).filter((n) => !vistas.has(n))
    return duda(`no se sabe de qué factura ${falta.length === 1 ? `es la página ${falta[0]}` : `son las páginas ${falta.join(', ')}`}`)
  }
  return { que: 'varias', partes: partes.sort((a, b) => a.paginas[0] - b.paginas[0]) }
}

/** Las partes guardadas, comprobadas otra vez al volver de la base: si no valen, null. */
export function partesGuardadas(x: unknown, paginas: number): Parte[] | null {
  const r = entenderPartes({ facturas: x }, paginas)
  return r.que === 'varias' && Array.isArray(x) && r.partes.length === x.length ? r.partes : null
}
