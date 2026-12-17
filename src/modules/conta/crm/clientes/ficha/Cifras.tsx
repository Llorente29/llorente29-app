// src/modules/conta/crm/clientes/ficha/Cifras.tsx
//
// FD3 · Las cifras de la ficha (definición §4.2): las que registran los módulos, sin «—» (sin dato, una frase tenue) y con la
// rejilla del tamaño de las registradas. Toda la cifra es botón y lleva a su sección.
import type { CSSProperties } from 'react'
import { cifrasRegistradas, type CifraFicha, type ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export function Cifras({ ctx, ir, abrir }: { ctx: ContextoFicha; ir: (seccion: string) => void; abrir?: (panel: NonNullable<CifraFicha['panel']>) => void }) {
  const cifras = cifrasRegistradas().map((c) => ({ c, v: c.leer(ctx) }))
  return (
    <section className="fc-cifras fc-cifras-6" style={{ ['--fc-cols' as string]: Math.min(cifras.length, 6) } as CSSProperties} aria-label="Cifras del cliente">
      {cifras.map(({ c, v }) => {
        const cuerpo = (
          <>
            <div className="crm-total-et">{c.etiqueta}</div>
            <div className={`crm-total-cifra${v?.vacio ? ' fc-cifra-vacia' : ''}${v?.tono === 'mal' ? ' fc-rojo' : v?.tono === 'bien' ? ' fc-verde' : ''}`}>{v?.valor ?? 'Sin dato'}</div>
            {v?.barras && v.barras.length > 0 && <div className="fc-barras" aria-hidden>{v.barras.map((b, i) => <span key={i} className={`fc-barra fc-barra-${b.tono}`} style={{ height: `${Math.round(b.alto * 100)}%` }} />)}</div>}
            <div className="crm-total-sub">{v?.sub ?? ''}</div>
          </>
        )
        if (c.panel && abrir) {
          return <button key={c.id} className="crm-total fc-cifra fc-cifra-boton" aria-haspopup="dialog" onClick={() => abrir(c.panel!)}><div className="crm-total-texto">{cuerpo}</div></button>
        }
        return c.irA
          ? <button key={c.id} className="crm-total fc-cifra fc-cifra-boton" onClick={() => ir(c.irA!)}><div className="crm-total-texto">{cuerpo}</div></button>
          : <div key={c.id} className="crm-total fc-cifra"><div className="crm-total-texto">{cuerpo}</div></div>
      })}
    </section>
  )
}
