// src/modules/conta/crm/embudos/clientes/PresupuestosFicha.tsx
//
// EMB5 · Los presupuestos mandados desde la ficha: si lo ha abierto, si ha pagado y con qué. Del que está sin pagar se copia el
// enlace, se apunta un pago hecho por fuera o se deja sin valor. Los de antes se siguen viendo (regla 7).
import { useState } from 'react'
import { Copy } from 'lucide-react'
import { urlPago } from '@/modules/conta/crm/suspension/modelo'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import { eur } from './modelo'
import { comoVa, METODOS, type Metodo, type Presupuesto } from './presupuesto'

const ESTADO = { enviado: 'Sin pagar', pagado: 'Pagado', anulado: 'Sin valor' } as const

export default function PresupuestosFicha({ lista, nombre, fijo, ocupado, hacer, decir }: {
  lista: readonly Presupuesto[]; nombre: string; fijo: boolean; ocupado: boolean; hacer: Hacer; decir: (ok: boolean, texto: string) => void
}) {
  const [abierto, setAbierto] = useState<'pagado' | 'quitar' | null>(null)
  const copiar = (p: Presupuesto) => void navigator.clipboard.writeText(urlPago(window.location.origin, p.token!))
    .then(() => decir(true, `Copiado el enlace de pago de ${eur(p.importe_cent)}.`), () => decir(false, 'El navegador no ha dejado copiar el enlace.'))
  return (
    <section className="cln-tarjeta pre-lista" aria-label="Presupuestos">
      {lista.map((p) => (
        <article key={p.id} data-estado={p.estado}>
          <div className="pre-linea"><b>{p.concepto}</b><b className="pre-cifra">{eur(p.pagado_cent ?? p.importe_cent)}</b><span className="pre-estado">{ESTADO[p.estado]}</span></div>
          <small>{comoVa(p)}</small>
          {p.estado === 'enviado' && !fijo && (
            <div className="pre-botones">
              {abierto === 'pagado' ? <>
                <span>¿Cómo ha pagado?</span>
                {METODOS.map((m) => <button key={m.clave} type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await api.presupuestoPagado(p.id, m.clave as Metodo); return `Apuntado: ${nombre} ha pagado ${eur(p.importe_cent)}. Queda la tarea de hacer su factura.` }).then(() => setAbierto(null))}>{m.nombre}</button>)}
                <button type="button" className="tar-enlace" onClick={() => setAbierto(null)}>Volver</button>
              </> : abierto === 'quitar' ? <>
                <span>{p.forma === 'enlace' ? 'El enlace dejará de funcionar.' : 'Quedará sin valor.'} A {nombre} no se le avisa.</span>
                <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await api.presupuestoSinEfecto(p.id); return `El presupuesto de ${eur(p.importe_cent)} ya no vale.` }).then(() => setAbierto(null))}>Sí, dejarlo sin valor</button>
                <button type="button" className="tar-enlace" onClick={() => setAbierto(null)}>Volver</button>
              </> : <>
                {p.token && <button type="button" className="tar-boton" onClick={() => copiar(p)}><Copy size={14} aria-hidden />Copiar enlace</button>}
                <button type="button" className="tar-boton" onClick={() => setAbierto('pagado')}>Marcar como pagado</button>
                <button type="button" className="tar-enlace" onClick={() => setAbierto('quitar')}>Dejarlo sin valor</button>
              </>}
            </div>
          )}
        </article>
      ))}
    </section>
  )
}
