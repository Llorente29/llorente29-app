// src/modules/conta/libros/CajaDarlo.tsx
//
// X14m · La caja de «Darlo por bueno» en segundo plano, arriba del lado derecho de las dos pantallas de «Traer de ERP10»:
// en cola o en marcha, con cuántos lleva y su barra; si falla, en ámbar y en palabras (regla 8). Las frases, en
// lib/traer/darlo.ts.

import { cajaDarlo, type AvanceDarlo } from '@/modules/conta/lib/traer/darlo'

export function CajaDarlo({ avance, lectura, className = '' }: { avance: AvanceDarlo | null; lectura: string | null; className?: string }) {
  const c = cajaDarlo(avance)
  return (
    <>
      {c && (c.tono === 'aviso'
        ? <div className={`cxe-aviso ${className}`} role="alert" data-testid="darlo-caja"><p><strong>{c.titulo}</strong></p><p>{c.texto}</p></div>
        : (
          <div className={`cxe-nota cxt-darlo ${className}`} role="status" aria-live="polite" aria-busy="true" data-testid="darlo-caja">
            <p><strong>{c.titulo}</strong></p>
            {c.barra != null && <span className="cxt-darlo-barra" aria-hidden="true"><span style={{ width: `${Math.round(c.barra * 100)}%` }} /></span>}
            <p>{c.texto}</p>
          </div>
        ))}
      {lectura && <div className={`cxe-aviso ${className}`} role="alert"><p>{lectura}</p></div>}
    </>
  )
}
