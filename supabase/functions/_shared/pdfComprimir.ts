// supabase/functions/_shared/pdfComprimir.ts
//
// API1b (17/12) · Hace más pequeño un PDF SIN cambiar lo que se ve: comprime con Flate los flujos que están sin comprimir.
// Por qué: las facturas de Anny pesan 3,9 MB porque jsPDF guarda el logo como píxeles en bruto, y la API de ERP10
// (uploademitida) contesta 500 con cuerpos de ~4 MB. Solo se usa para lo que se SUBE a ERP10; el PDF guardado en Sumied
// (el que recibió el cliente) no se toca.
//
// Solo entiende lo que escribe jsPDF (xref clásica, objetos numerados seguidos, /Length directo). Con cualquier cosa rara
// devuelve el PDF tal cual (nunca uno roto). Sin dependencias de Node ni de Deno: usa CompressionStream.

const aTexto = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return s }
const aBytes = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b }

async function deflate(d: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate')
  const w = cs.writable.getWriter()
  void w.write(d as BufferSource).then(() => w.close())
  return new Uint8Array(await new Response(cs.readable).arrayBuffer())
}

/** El PDF con sus flujos sin comprimir ya comprimidos; si no puede (o no gana nada), el mismo PDF. */
export async function comprimirPdf(pdf: Uint8Array): Promise<Uint8Array> {
  try {
    const t = aTexto(pdf) // latín-1: cada byte, un carácter (las posiciones valen en bytes)
    const finTrailer = t.lastIndexOf('trailer')
    const iXref = t.lastIndexOf('\nxref')
    if (finTrailer < 0 || iXref < 0 || !t.startsWith('%PDF-')) return pdf
    const primero = t.search(/\n\d+ 0 obj/)
    if (primero < 0) return pdf
    const cabecera = t.slice(0, primero + 1)
    const cuerpo = t.slice(primero + 1, iXref + 1)
    const trailer = t.slice(finTrailer, t.indexOf('startxref', finTrailer))
    // Cada objeto: «N 0 obj … endobj».
    const trozos: { n: number; txt: string }[] = []
    // Con tope de cifras: sin él, una tira larga de cifras dentro del PDF cuesta el cuadrado de su largo (medido: 250.000 cifras, 45 s) y corta la función.
    const re = /(?<!\d)(\d{1,9}) 0 obj/g
    const marcas: { n: number; i: number }[] = []
    for (let m = re.exec(cuerpo); m; m = re.exec(cuerpo)) marcas.push({ n: Number(m[1]), i: m.index })
    if (!marcas.length) return pdf
    // Un «N 0 obj» dentro de un flujo binario no vale como inicio: solo cuentan los que siguen a «endobj\n» o al principio.
    const validas = marcas.filter((x) => x.i === 0 || /endobj\r?\n$/.test(cuerpo.slice(Math.max(0, x.i - 8), x.i)))
    for (let k = 0; k < validas.length; k++) trozos.push({ n: validas[k].n, txt: cuerpo.slice(validas[k].i, k + 1 < validas.length ? validas[k + 1].i : cuerpo.length) })
    // Los números son de 1 a N sin huecos ni repetidos (jsPDF no los escribe en orden): si no, no se toca.
    const orden = trozos.map((x) => x.n).sort((a, b) => a - b)
    if (orden.some((n, k) => n !== k + 1)) return pdf

    const juntar = (a: Uint8Array[]) => { const r = new Uint8Array(a.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of a) { r.set(p, o); o += p.length } return r }
    const objetos: Uint8Array[] = []
    let ganado = 0
    for (const x of trozos) {
      const ini = x.txt.indexOf('stream\n')
      const dic = ini < 0 ? '' : x.txt.slice(0, ini)
      const len = /\/Length (\d+)(?! \d)/.exec(dic)
      if (ini < 0 || /\/Filter/.test(dic) || !len || /\/Length \d+ \d+ R/.test(dic)) { objetos.push(aBytes(x.txt)); continue }
      const sIni = ini + 7
      const largo = Number(len[1])
      const resto = x.txt.slice(sIni + largo)
      if (largo < 1024 || !/^\s*endstream/.test(resto)) { objetos.push(aBytes(x.txt)); continue }
      const c = await deflate(aBytes(x.txt.slice(sIni, sIni + largo)))
      if (c.length >= largo) { objetos.push(aBytes(x.txt)); continue }
      ganado += largo - c.length
      const dicNuevo = dic.replace(/\/Length \d+/, `/Length ${c.length}`).replace(/>>\s*$/, '/Filter /FlateDecode\n>>\n')
      objetos.push(juntar([aBytes(dicNuevo + 'stream\n'), c, aBytes(resto)]))
    }
    if (ganado < 4096) return pdf

    // Posiciones nuevas, xref nueva y el mismo trailer.
    let pos = cabecera.length
    const porNumero: number[] = []
    objetos.forEach((o, k) => { porNumero[trozos[k].n] = pos; pos += o.length })
    const xref = `xref\n0 ${trozos.length + 1}\n0000000000 65535 f \n` + porNumero.slice(1).map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
    const sal = juntar([aBytes(cabecera), ...objetos, aBytes(`${xref}${trailer}startxref\n${pos}\n%%EOF\n`)])
    return sal.length < pdf.length ? sal : pdf
  } catch {
    return pdf
  }
}
