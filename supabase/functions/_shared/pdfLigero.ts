// supabase/functions/_shared/pdfLigero.ts
//
// A20v (04/12) · El PDF de una factura, comprimido sin perder nada, para subirlo a ERP10. jsPDF guardaba el logo sin
// comprimir (en QBO, 3,9 MB por factura de una página) y ERP10 no guarda un PDF así (500 «An error has occurred»). Aquí
// cada «stream» que va sin filtro se comprime con Flate (lo mismo que hace cualquier PDF): se ve igual, letra a letra y
// píxel a píxel. El PDF de Sumied no se toca (una factura emitida no cambia su PDF): solo la copia que sube a ERP10.
//
// Lee el PDF clásico que escribe jsPDF (objetos «N G obj … endobj», tabla xref y trailer). Si no lo entiende entero
// (otra forma, un objeto sin cerrar, un /Length que no es un número), devuelve los bytes tal cual: no se adivina.

/**
 * El PDF como texto, un carácter por byte (las posiciones valen en bytes). ESP2 (22/12) · Con TextDecoder: a trozos y sumando
 * cadenas gastaba casi toda la CPU de cada subida (unos 0,6 s de los 2 s que tiene la función), y la salida sola se cortaba a la
 * tercera factura. «latin1» es windows-1252 y cambia 0x80–0x9F: solo sirve para buscar y para diccionarios en ASCII (se comprueba).
 */
const LATIN1 = new TextDecoder('latin1')
const aTexto = (b: Uint8Array): string => LATIN1.decode(b)
// eslint-disable-next-line no-control-regex
const esAscii = (s: string) => /^[\x00-\x7f]*$/.test(s)
const enc = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff)

async function deflate(datos: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate')
  const salida = new Response(new Blob([datos as BlobPart]).stream().pipeThrough(cs))
  return new Uint8Array(await salida.arrayBuffer())
}

function juntar(trozos: readonly Uint8Array[]): Uint8Array {
  const n = trozos.reduce((a, t) => a + t.length, 0)
  const r = new Uint8Array(n)
  let i = 0
  for (const t of trozos) { r.set(t, i); i += t.length }
  return r
}

/** El PDF con sus streams sin filtro comprimidos (Flate). Si no lo entiende, el mismo. */
export async function pdfLigero(pdf: Uint8Array): Promise<Uint8Array> {
  try {
    const texto = aTexto(pdf)
    const cabecera = /^%PDF-[^\n]*\n(%[^\n]*\n)?/.exec(texto)
    if (!cabecera) return pdf
    const trailer = /trailer\s*<<([\s\S]*?)>>\s*startxref/.exec(texto.slice(texto.lastIndexOf('trailer')))
    if (!trailer || !esAscii(trailer[1])) return pdf
    const objetos: { num: number; trozo: Uint8Array }[] = []
    const re = /(\d+) (\d+) obj\b/g
    let pos = cabecera[0].length
    let comprimidos = 0
    for (;;) {
      re.lastIndex = pos
      const m = re.exec(texto)
      if (!m) break
      if (texto.slice(pos, m.index).trim() && !/^xref\b/.test(texto.slice(pos, m.index).trim())) return pdf
      if (/^\s*xref\b/.test(texto.slice(pos, m.index))) break
      const inicio = m.index
      const tras = inicio + m[0].length
      const s = texto.indexOf('stream', tras)
      const fin = texto.indexOf('endobj', tras)
      if (fin < 0) return pdf
      if (s >= 0 && s < fin && /^\s*$/.test(texto.slice(texto.lastIndexOf('>>', s) + 2, s))) {
        // Un objeto con stream: «<< dict >> stream\n DATOS \nendstream».
        const dict = texto.slice(tras, s)
        if (!esAscii(dict)) return pdf
        const largo = /\/Length\s+(\d+)\b(?!\s+\d+\s+R)/.exec(dict)
        if (!largo) return pdf
        let ini = s + 'stream'.length
        if (texto[ini] === '\r') ini++
        if (texto[ini] === '\n') ini++
        const n = Number(largo[1])
        const datos = pdf.subarray(ini, ini + n)
        const cierre = texto.indexOf('endstream', ini + n)
        if (cierre < 0 || cierre > fin || texto.slice(ini + n, cierre).trim()) return pdf
        if (/\/Filter\b/.test(dict) || n < 64) {
          objetos.push({ num: Number(m[1]), trozo: pdf.subarray(inicio, fin + 'endobj'.length) })
        } else {
          const z = await deflate(datos)
          const nuevo = dict.replace(/\/DecodeParms\s*<<[^<>]*>>/, '').replace(/\/Length\s+\d+/, `/Length ${z.length} /Filter /FlateDecode`)
          objetos.push({ num: Number(m[1]), trozo: juntar([enc(`${m[0]}${nuevo}stream\n`), z, enc('\nendstream\nendobj')]) })
          comprimidos++
        }
      } else {
        objetos.push({ num: Number(m[1]), trozo: pdf.subarray(inicio, fin + 'endobj'.length) })
      }
      pos = fin + 'endobj'.length
    }
    if (!comprimidos || !objetos.length) return pdf
    // La tabla xref otra vez, con los sitios nuevos; el trailer, el mismo.
    const max = Math.max(...objetos.map((o) => o.num))
    const sitio = new Map<number, number>()
    const trozos: Uint8Array[] = [pdf.subarray(0, cabecera[0].length)]
    let off = trozos[0].length
    for (const o of objetos) {
      sitio.set(o.num, off)
      trozos.push(o.trozo, enc('\n'))
      off += o.trozo.length + 1
    }
    const lineas = ['xref', `0 ${max + 1}`, '0000000000 65535 f ']
    for (let i = 1; i <= max; i++) {
      const x = sitio.get(i)
      lineas.push(x == null ? '0000000000 65535 f ' : `${String(x).padStart(10, '0')} 00000 n `)
    }
    const dictTrailer = trailer[1].replace(/\/Size\s+\d+/, `/Size ${max + 1}`)
    trozos.push(enc(`${lineas.join('\n')}\ntrailer\n<<${dictTrailer}>>\nstartxref\n${off}\n%%EOF\n`))
    const r = juntar(trozos)
    return r.length < pdf.length ? r : pdf
  } catch {
    return pdf
  }
}
