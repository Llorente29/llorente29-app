// src/modules/conta/ventas/RecargoDevolucion.tsx
//
// REC1 (Julio, 16/12) · Ajustes › Pagos y TPV › «Recargo por devolución»: lo que se cobra de más al cliente por cada cuota que
// le devuelve el banco. Obligatorio al devolverse, pero cada empresa pone el suyo (de serie 2,00 € con IVA: 1,65 € + 21 %).
// Con IVA incluido, de 0 a 20,00 €; 0 = sin recargo. Solo un administrador lo cambia. La pantalla dice lo que pasó (regla 8).

import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton } from '@/modules/conta/diseno'
import { guardarRecargoDevolucion, leerRecargoDevolucion } from '@/modules/conta/services/cobrosService'
import { RECARGO_MAX_CENT, recargoDevuelto, recargoValido } from '../../../../supabase/functions/_shared/cobros/recobro.ts'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const eur = (c: number) => `${(c / 100).toFixed(2).replace('.', ',')} €`
/** «2,5», «2.50» o «2,50 €» → céntimos; null si no es un importe. */
export function centDeTexto(t: string): number | null {
  const x = t.replace(/€/g, '').replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(x)) return null
  return Math.round(Number(x) * 100)
}

export function RecargoDevolucion({ empresa, quien }: { empresa: string; quien: string | null }) {
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(() => leerRecargoDevolucion(empresa), `${empresa}:${vuelta}:recargo-devolucion`)
  const [texto, setTexto] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const actual = datos.datos ?? null
  const escrito = texto ?? (actual == null ? '' : (actual / 100).toFixed(2).replace('.', ','))
  const cent = centDeTexto(escrito)
  const frase = cent == null ? 'Escribe un importe, por ejemplo 2,00.' : recargoValido(cent)
  const d = cent != null && !frase ? recargoDevuelto(cent) : null
  const guardar = async () => {
    if (cent == null || frase) return
    setOcupado(true); setAviso(null)
    try {
      setAviso({ ok: true, texto: await guardarRecargoDevolucion(empresa, cent, quien) }); setTexto(null); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha guardado: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }
  return (
    <div className="fp-bloque-cabeza" role="group" aria-label="Recargo por devolución" data-prueba="recargo-devolucion">
      <div>
        <b>Recargo por devolución</b>
        <p className="fp-apoyo">
          Lo que se suma a lo devuelto por cada cuota que el banco devuelve (IVA incluido, de 0 a {eur(RECARGO_MAX_CENT)}; 0 = sin recargo).
          {actual != null ? ` Ahora: ${eur(actual)}.` : ''} Entra en los avisos, el enlace de pago, las cartas y el cuadre del banco.
        </p>
        <label className="s-campo-etiqueta" htmlFor="recargo-devolucion-importe">Importe con IVA (€)</label>
        <input id="recargo-devolucion-importe" className="s-campo-input" inputMode="decimal" value={escrito} onChange={(e) => setTexto(e.target.value)} disabled={ocupado} />
        {frase && texto != null && <p className="fp-apoyo" role="alert">{frase}</p>}
        {d && <p className="fp-apoyo" data-prueba="recargo-desglose">{eur(d.totalCent)} = {eur(d.baseCent)} + IVA {d.ivaPct} % ({eur(d.ivaCent)}).</p>}
        {aviso && <p className="fp-apoyo" role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
        {datos.error && <p className="fp-apoyo" role="alert">No se ha podido leer: {datos.error}</p>}
      </div>
      <Boton variante="principal" onClick={() => void guardar()} disabled={ocupado || cent == null || !!frase || cent === actual}>Guardar</Boton>
    </div>
  )
}
