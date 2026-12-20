// src/modules/conta/crm/correoPiezas.tsx
//
// Las piezas con que la Bandeja enseña un correo, para que la tarea lo enseñe igual (sin otra forma de leerlo):
//   · TextoPlano: el texto, con lo citado escondido tras «•••»;
//   · MarcoCorreo: el html en un marco sin scripts que crece con lo que lleva dentro;
//   · Adjuntos: abrir o guardar cada uno (se piden a Gmail al pulsar) y guardarlo en el expediente.
// `citasAbiertas`: lo citado se ve de entrada (un reenvío es el mensaje entero, no se puede plegar a la primera).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileText, Image as ImagenIcono } from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { CITAS, documentoCorreo, sinCitar, tamano } from '@/modules/conta/crm/bandejaModelo'
import { GuardarAdjunto } from '@/modules/conta/crm/GuardarAdjunto'

const ICONO = 14

export function TextoPlano({ texto, citasAbiertas = false }: { texto: string; citasAbiertas?: boolean }) {
  const { nuevo, citado } = sinCitar(texto)
  const [ver, setVer] = useState(citasAbiertas)
  return (
    <>
      <div className="bdj-texto">{nuevo}</div>
      {citado && <button className="bdj-citado-boton" onClick={() => setVer((v) => !v)} title="Mostrar lo citado">•••</button>}
      {citado && ver && <div className="bdj-texto bdj-cargando">{citado}</div>}
    </>
  )
}

/** El correo con su formato, en un marco sin scripts (sandbox) que crece con lo que lleva dentro. */
export function MarcoCorreo({ html, citasAbiertas = false }: { html: string; citasAbiertas?: boolean }) {
  const marco = useRef<HTMLIFrameElement>(null)
  const [alto, setAlto] = useState(60)
  const [hayCitas, setHayCitas] = useState(false)
  const [verCitas, setVerCitas] = useState(citasAbiertas)
  const doc = useMemo(() => documentoCorreo(html, null), [html])

  const medir = useCallback(() => {
    const d = marco.current?.contentDocument
    if (d?.documentElement) setAlto(Math.min(20000, d.documentElement.scrollHeight + 4))
  }, [])
  const alCargar = () => {
    const d = marco.current?.contentDocument
    if (!d) return
    const citas = d.querySelector(CITAS.join(','))
    setHayCitas(!!citas)
    d.body.classList.toggle('sin-citas', !!citas && !verCitas)
    d.querySelectorAll('img').forEach((img) => img.addEventListener('load', medir))
    medir()
  }
  useEffect(() => {
    const d = marco.current?.contentDocument
    if (d?.body) { d.body.classList.toggle('sin-citas', hayCitas && !verCitas); medir() }
  }, [verCitas, hayCitas, medir])

  return (
    <>
      <iframe ref={marco} className="bdj-marco-correo" title="El correo" srcDoc={doc} style={{ height: alto }} onLoad={alCargar}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" />
      {hayCitas && <button className="bdj-citado-boton" onClick={() => setVerCitas((v) => !v)} title={verCitas ? 'Ocultar lo citado' : 'Mostrar lo citado'}>•••</button>}
    </>
  )
}

export function Adjuntos({ cuenta, mensaje, adjuntos }: { cuenta: string; mensaje: string; adjuntos: canal.Adjunto[] }) {
  const [bajando, setBajando] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  if (!adjuntos.length) return null
  const abrir = async (a: canal.Adjunto, guardar: boolean) => {
    setBajando(a.id); setFallo(null)
    // La pestaña se abre antes de esperar (si no, el navegador la bloquea como ventana emergente).
    const pestana = !guardar && /^(application\/pdf|image\/|text\/plain)/.test(a.tipo) ? window.open('', '_blank') : null
    try {
      const url = URL.createObjectURL(await canal.adjunto(cuenta, mensaje, a))
      if (pestana) pestana.location.href = url
      else {
        const enlace = document.createElement('a')
        enlace.href = url; enlace.download = a.nombre
        document.body.appendChild(enlace); enlace.click(); enlace.remove()
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      pestana?.close()
      setFallo(e instanceof Error ? e.message : String(e))
    } finally { setBajando(null) }
  }
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div className="bdj-adjuntos">
        {adjuntos.map((a) => {
          const tipo = a.tipo === 'application/pdf' ? 'pdf' : a.tipo.startsWith('image/') ? 'imagen' : 'otro'
          return (
            <div key={a.id} className="bdj-adjunto" role="group" aria-label={a.nombre}>
              <span className="bdj-adjunto-icono" data-tipo={tipo}>{tipo === 'imagen' ? <ImagenIcono size={16} /> : <FileText size={16} />}</span>
              <button style={{ all: 'unset', cursor: 'pointer', minWidth: 0 }} onClick={() => abrir(a, false)} disabled={bajando === a.id} title={`Abrir ${a.nombre}`}>
                <div className="bdj-adjunto-nombre">{a.nombre}</div>
                <div className="bdj-adjunto-tam">{bajando === a.id ? 'Abriendo…' : tamano(a.tamano)}</div>
              </button>
              <button className="bdj-boton fantasma" onClick={() => abrir(a, true)} disabled={bajando === a.id} aria-label={`Guardar ${a.nombre}`} title="Guardar">
                <Download size={ICONO} />
              </button>
              <GuardarAdjunto cuenta={cuenta} mensaje={mensaje} a={a} />
            </div>
          )
        })}
      </div>
      {fallo && <div className="bdj-aviso" data-tono="falta">{fallo}</div>}
    </div>
  )
}

