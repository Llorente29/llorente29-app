// src/modules/conta/crm/agentes/Respuesta.tsx
//
// IAN4 · La respuesta de un agente: el texto, las tablas enteras (cada una se baja en Excel) y qué hacer con ella: copiarla para pegarla
// en un correo o en Word con sus tablas, o imprimirla o guardarla en PDF.
import { useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { Copy, Download, Printer } from 'lucide-react'
import { trocear, valorExcel, type BloqueTabla } from '@/modules/conta/crm/agentes/modelo'

const PERMITIDO = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'hr', 'br', 'code']
const nombreDe = (t: string) => (t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).toLowerCase() || 'tabla')

async function bajarExcel(t: BloqueTabla) {
  const XLSX = await import('xlsx')
  const hoja = XLSX.utils.aoa_to_sheet([t.cabecera, ...t.filas.map((f) => f.map((x, i) => (t.derecha[i] ? valorExcel(x) : x)))])
  hoja['!cols'] = t.cabecera.map((c, i) => ({ wch: Math.min(48, Math.max(c.length, ...t.filas.map((f) => f[i].length)) + 2) }))
  const libro = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(libro, hoja, 'Tabla')
  const fichero = `${nombreDe(t.titulo)}.xlsx`
  XLSX.writeFile(libro, fichero)
  return fichero
}

const ESTILO_FUERA = 'body{font:14px/1.5 Inter,Arial,sans-serif;color:#16202E;margin:24px}table{border-collapse:collapse;width:100%;margin:8px 0 16px}caption{text-align:left;font-weight:600;padding:4px 0}th,td{border:1px solid #DCE3EB;padding:5px 8px;text-align:left;font-size:12.5px}.agt-der{text-align:right}thead{display:table-header-group}tr{break-inside:avoid}button{display:none}'

export function Respuesta({ texto, titulo }: { texto: string; titulo: string }) {
  const hoja = useRef<HTMLDivElement>(null)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const bloques = trocear(texto)

  async function copiar() {
    try {
      const limpia = hoja.current!.cloneNode(true) as HTMLElement
      limpia.querySelectorAll('button').forEach((b) => b.remove())
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([limpia.innerHTML], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })])
      setAviso({ tono: 'bien', texto: 'Copiado con sus tablas. Pégalo en un correo o en Word.' })
    } catch { setAviso({ tono: 'mal', texto: 'El navegador no deja copiar. Selecciona el texto y cópialo a mano.' }) }
  }

  function imprimir() {
    const marco = document.createElement('iframe')
    marco.style.cssText = 'position:fixed;width:0;height:0;border:0'
    marco.title = 'Imprimir'
    document.body.append(marco)
    const d = marco.contentDocument!, w = marco.contentWindow!
    d.title = titulo
    const estilo = d.createElement('style'); estilo.textContent = ESTILO_FUERA
    d.head.append(estilo)
    d.body.append(d.importNode(hoja.current!, true))
    w.addEventListener('afterprint', () => marco.remove())
    w.focus(); w.print()
  }

  return (
    <>
      <div className="agt-hoja" ref={hoja}>
        {bloques.map((b, i) => (b.tipo === 'texto'
          ? <ReactMarkdown key={i} allowedElements={PERMITIDO} unwrapDisallowed>{b.texto}</ReactMarkdown>
          : (
            <div key={i} className="agt-tabla">
              <div className="agt-tabla-rueda" tabIndex={0} role="region" aria-label={b.titulo || 'Tabla'}>
                <table>
                  {b.titulo && <caption>{b.titulo}</caption>}
                  <thead><tr>{b.cabecera.map((c, k) => <th key={k} scope="col" className={b.derecha[k] ? 'agt-der' : undefined}>{c}</th>)}</tr></thead>
                  <tbody>{b.filas.map((f, n) => <tr key={n}>{f.map((x, k) => <td key={k} className={b.derecha[k] ? 'agt-der' : undefined}>{x}</td>)}</tr>)}</tbody>
                </table>
              </div>
              <button type="button" className="agt-enlace" onClick={() => { bajarExcel(b).then((f) => setAviso({ tono: 'bien', texto: `Descargado ${f}, con ${b.filas.length} ${b.filas.length === 1 ? 'fila' : 'filas'}.` }), () => setAviso({ tono: 'mal', texto: 'No se ha podido hacer el Excel. Vuelve a probar.' })) }}>
                <Download size={13} aria-hidden /> Excel · {b.filas.length} {b.filas.length === 1 ? 'fila' : 'filas'}
              </button>
            </div>
          )))}
      </div>
      <div className="agt-acciones">
        <button type="button" className="agt-enlace" onClick={() => { void copiar() }}><Copy size={13} aria-hidden /> Copiar</button>
        <button type="button" className="agt-enlace" onClick={imprimir}><Printer size={13} aria-hidden /> Imprimir o guardar en PDF</button>
        {aviso && <span className={`agt-aviso agt-${aviso.tono}`} role={aviso.tono === 'bien' ? 'status' : 'alert'}>{aviso.texto}</span>}
      </div>
    </>
  )
}
