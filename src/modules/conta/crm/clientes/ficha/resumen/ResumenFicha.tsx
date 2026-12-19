// src/modules/conta/crm/clientes/ficha/resumen/ResumenFicha.tsx
//
// FD17 · «✦ Resumen» de la columna derecha de la ficha (definición §4.16). Se hace A PETICIÓN, con «Resumir» (abrir la
// ficha no llama a la IA, por coste): al abrir solo se lee el último que pedí y la huella de ahora. Si la ficha cambió desde
// entonces, «Resumen de hace X · Rehacer». Cada frase lleva sus fuentes (sección y dato) y cada fuente lleva a su sección.
// Regla 8: al acabar dice con qué y cuántas frases; si falla, lo dice en pantalla.
// Fuera de este PR (siguiente): «Corregir» y «Pregunta sobre este cliente».
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { Esqueleto } from '@/modules/conta/crm/clientes/ficha/piezas/Esqueleto'
import { leerResumen, resumirFicha } from '@/modules/conta/crm/clientes/ficha/resumen/apiResumen'
import { confirmacion, estadoResumen, haceCuanto, type ResumenGuardado } from '@/modules/conta/crm/clientes/ficha/resumen/modeloResumen'
import { SECCIONES } from '../../../../../../../supabase/functions/_shared/crm/resumenFicha.ts'

interface Props { cuenta: string; partyId: string; ahora: Date; ir?: (id: string) => void }

export function ResumenFicha({ cuenta, partyId, ahora, ir }: Props) {
  const qc = useQueryClient()
  const clave = ['crm', cuenta, 'ficha-resumen', partyId]
  const q = useQuery({ queryKey: clave, staleTime: 60_000, retry: false, queryFn: () => leerResumen(cuenta, partyId) })
  const [haciendo, setHaciendo] = useState(false)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const estado = estadoResumen(q.data)

  const resumir = async () => {
    if (haciendo) return
    setHaciendo(true); setAviso(null)
    try {
      const r = await resumirFicha(cuenta, partyId)
      const guardado: ResumenGuardado = { id: r.id, resultado: r.resultado, huella: r.huella, material: r.material, creado_at: r.creado_at }
      qc.setQueryData(clave, { ultimo: guardado, huella: r.huella })
      setAviso({ ok: true, texto: confirmacion(r.resultado, r.material.filas.length) })
    } catch (e) {
      setAviso({ ok: false, texto: `No se ha hecho el resumen: ${(e as Error).message}` })
    } finally { setHaciendo(false) }
  }

  // «Siguiente paso» está en esta misma columna (no es una sección del índice): se va a ella sin tocar `?s=`.
  const irA = (seccion: string) => {
    if (seccion === 'siguiente') document.getElementById('fc-sec-siguiente')?.scrollIntoView({ block: 'nearest' })
    else ir?.(seccion)
  }
  const r = estado.tipo === 'nada' ? null : estado.r
  return (
    <section className="crm-tarjeta fc-panel fc-resumen" aria-label="Resumen del cliente">
      <header className="fc-panel-cab"><Sparkles size={14} aria-hidden /><b className="fc-resumen-titulo">Resumen</b>
        {r && <button className="cl-enlace fc-der" onClick={() => void resumir()} disabled={haciendo}>Rehacer</button>}</header>

      {q.isLoading && <Esqueleto filas={3} etiqueta="Cargando el resumen…" />}
      {q.isError && <p className="eq-error" role="alert">No se ha podido leer el resumen: {(q.error as Error).message}</p>}

      {haciendo && <Esqueleto filas={3} etiqueta="Haciendo el resumen…" />}

      {!haciendo && !q.isLoading && !q.isError && !r && (
        <>
          <p className="fc-tenue">Un resumen de la ficha en 3 o 4 frases, cada una con su fuente. Se hace solo cuando lo pides.</p>
          <button className="eq-boton eq-boton-chico" onClick={() => void resumir()}>Resumir</button>
        </>
      )}

      {!haciendo && r && (
        <>
          {estado.tipo === 'cambiado' && (
            <p className="fc-resumen-viejo" role="status">Resumen de {haceCuanto(r.creado_at, ahora)} · la ficha ha cambiado desde entonces ·{' '}
              <button className="cl-enlace" onClick={() => void resumir()}>Rehacer</button></p>
          )}
          {r.resultado.vacio ? <p className="fc-tenue">No hay nada que resumir con los datos de la ficha.</p> : (
            <ul className="fc-resumen-frases">
              {r.resultado.frases.map((f, i) => (
                <li key={i}><span>{f.texto}</span>{' '}
                  {f.fuentes.map((s) => (
                    <button key={s.id} className="fc-resumen-fuente" title={`De ${SECCIONES[s.seccion]} › ${s.etiqueta}`} onClick={() => irA(s.seccion)}>
                      {SECCIONES[s.seccion]} · {s.etiqueta}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
          )}
          <p className="fc-resumen-pie">Hecho con {r.material.filas.length} datos de la ficha · {haceCuanto(r.creado_at, ahora)}</p>
        </>
      )}

      {aviso && <p className={aviso.ok ? 'fc-esc-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
    </section>
  )
}
