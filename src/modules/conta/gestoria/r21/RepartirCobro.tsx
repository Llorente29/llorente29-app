// src/modules/conta/gestoria/r21/RepartirCobro.tsx
//
// A09 (Julio, 02/12) · «Repartir» un cobro del banco que paga VARIOS servicios del mismo cliente, en «Facturar el mes › Resolver
// lo pendiente». Pinta, no lee nada (los datos los pone pagina.tsx; las cuentas, _shared/factura/partirCobro.ts):
//   · Si la última factura de 2026 del cliente tiene el mismo total que el cobro, Sumied PROPONE repartirlo igual: sus líneas en
//     una lista corta y un solo botón principal, «Sí, como su factura de <mes>». Al lado, «Repartir a mano».
//   · «Repartir a mano»: una fila por servicio (qué es, cuántos, precio, con retención) con «Añadir otra línea» y «Quitar»; abajo,
//     en una frase, si da lo cobrado al céntimo (base + IVA − retención). El botón de guardar no se enciende hasta que cuadra, y
//     dice por qué.
// Palabras de la calle: «servicio», «cuántos», «precio», «con retención». El precio admite 4 decimales (1,6529), como Cegid.
// Lo prueba tests/unit/modules/conta/a09/repartirCobro.test.tsx.

import { useState } from 'react'
import { comprobarReparto, MAX_LINEAS, precioEnPalabras, type LineaPartida, type PropuestaPartir } from '../../../../../supabase/functions/_shared/factura/partirCobro'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'

export interface PropsRepartir {
  /** Lo cobrado, en céntimos. */
  cobroCent: number
  /** La empresa factura con retención (la autónoma): sale la casilla «con retención». */
  retiene: boolean
  /** Los conceptos que se pueden elegir (los de la empresa, los más usados primero). */
  conceptos: readonly { codigo: string; nombre: string }[]
  /** La propuesta (su última factura de 2026 con el mismo total), o null. */
  propuesta: PropuestaPartir | null
  /** Si un concepto lleva retención de normal para este cliente (sus facturas de 2026); null si no se sabe. */
  retencionHabitual?: (concepto: string) => boolean | null
  /** Un concepto que nunca lleva retención (la vigilancia, Contasimple): su casilla, apagada. */
  nuncaRetiene?: (concepto: string) => boolean
  ocupado: boolean
  alGuardar: (lineas: LineaPartida[], como: 'propuesta' | 'a_mano') => void
}

interface Fila { concepto: string; texto: string; cantidad: string; precio: string; retencion: boolean }
const aFila = (l: LineaPartida): Fila => ({ concepto: l.concepto, texto: l.texto ?? '', cantidad: String(l.cantidad).replace('.', ','), precio: String(l.precio).replace('.', ','), retencion: l.retencion })
/** Un número escrito a la española («1,6529», «1.234,50»); NaN si no lo es. */
export const numeroEscrito = (t: string): number => {
  const s = t.trim().replace(/\s|€/g, '')
  if (!s) return NaN
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) ? n : NaN
}
const aLinea = (f: Fila): LineaPartida => ({ concepto: f.concepto, texto: f.texto.trim() || null, cantidad: numeroEscrito(f.cantidad), precio: numeroEscrito(f.precio), retencion: f.retencion })

export function RepartirCobro(p: PropsRepartir) {
  const [aMano, setAMano] = useState<Fila[] | null>(p.propuesta ? null : [{ concepto: '', texto: '', cantidad: '1', precio: '', retencion: false }])
  const nombre = (codigo: string) => p.conceptos.find((c) => c.codigo === codigo)?.nombre ?? codigo

  if (!aMano && p.propuesta) {
    const pr = p.propuesta
    const c = comprobarReparto(pr.lineas, p.cobroCent, p.retiene)
    return (
      <div className="r21-elegir a09-repartir" data-prueba="repartir-propuesta" role="group" aria-label="Repartir el cobro como su factura">
        <p className="a09-titulo">Su factura de {pr.mes} ({pr.factura}) fue de {euros(p.cobroCent)}, lo mismo que este cobro. Sumied propone repartirlo igual:</p>
        <ul className="a09-lista">
          {pr.lineas.map((l, i) => (
            <li key={i} data-prueba="repartir-linea">
              <span>{l.texto ?? nombre(l.concepto)}</span>
              <span className="a09-cifra">{l.cantidad === 1 ? precioEnPalabras(l.precio) : `${String(l.cantidad).replace('.', ',')} × ${precioEnPalabras(l.precio)}`}{l.retencion ? ' · con retención' : ''}</span>
            </li>
          ))}
        </ul>
        <p className="a09-cuadre" data-tono={c.cuadra ? 'bien' : 'mal'} data-prueba="repartir-cuadre">{c.frase}</p>
        <div className="r21-acciones">
          <button type="button" className="r21-accion" data-principal="si" data-prueba="repartir-como-su-factura" disabled={p.ocupado || !c.cuadra}
            onClick={() => p.alGuardar(pr.lineas, 'propuesta')}>Sí, como su factura de {pr.mes}</button>
          <button type="button" className="r21-accion" data-prueba="repartir-a-mano" disabled={p.ocupado} onClick={() => setAMano(pr.lineas.map(aFila))}>Repartir a mano</button>
        </div>
      </div>
    )
  }

  const filas = aMano ?? []
  const lineas = filas.map(aLinea)
  const c = comprobarReparto(lineas, p.cobroCent, p.retiene)
  const cambiar = (i: number, x: Partial<Fila>) => setAMano(filas.map((f, k) => (k === i ? { ...f, ...x } : f)))
  return (
    <div className="r21-elegir a09-repartir" data-prueba="repartir-a-mano-caja" role="group" aria-label="Repartir el cobro a mano">
      <p className="a09-titulo">Reparte los {euros(p.cobroCent)} en los servicios que paga. El precio, sin IVA (admite 4 decimales, como Cegid).</p>
      <div className="a09-filas">
        {filas.map((f, i) => {
          const nunca = !!f.concepto && !!p.nuncaRetiene?.(f.concepto)
          const importe = Number.isFinite(lineas[i].cantidad) && Number.isFinite(lineas[i].precio) ? Math.round(lineas[i].cantidad * lineas[i].precio * 100) : null
          return (
            <div key={i} className="a09-fila" data-prueba="repartir-fila">
              <label className="a09-campo a09-servicio">Servicio
                <select aria-label={`Servicio de la línea ${i + 1}`} value={f.concepto} disabled={p.ocupado}
                  onChange={(e) => {
                    const k = e.target.value
                    const r = p.nuncaRetiene?.(k) ? false : p.retencionHabitual?.(k) ?? f.retencion
                    cambiar(i, { concepto: k, retencion: p.retiene ? r : false })
                  }}>
                  <option value="">Elige…</option>
                  {p.conceptos.map((o) => <option key={o.codigo} value={o.codigo}>{o.nombre} ({o.codigo})</option>)}
                </select>
              </label>
              <label className="a09-campo a09-texto">Texto en la factura
                <input type="text" maxLength={250} value={f.texto} placeholder={f.concepto ? nombre(f.concepto) : 'Como el servicio'} disabled={p.ocupado}
                  onChange={(e) => cambiar(i, { texto: e.target.value })} />
              </label>
              <label className="a09-campo a09-numero">Cuántos
                <input type="text" inputMode="decimal" aria-label={`Cuántos en la línea ${i + 1}`} value={f.cantidad} disabled={p.ocupado} onChange={(e) => cambiar(i, { cantidad: e.target.value })} />
              </label>
              <label className="a09-campo a09-numero">Precio
                <input type="text" inputMode="decimal" aria-label={`Precio de la línea ${i + 1}`} value={f.precio} placeholder="0,00" disabled={p.ocupado} onChange={(e) => cambiar(i, { precio: e.target.value })} />
              </label>
              {p.retiene && (
                <label className="a09-retencion" title={nunca ? 'Este servicio nunca lleva retención' : undefined}>
                  <input type="checkbox" checked={f.retencion && !nunca} disabled={p.ocupado || nunca} onChange={(e) => cambiar(i, { retencion: e.target.checked })} /> Con retención
                </label>
              )}
              <span className="a09-importe" data-prueba="repartir-importe">{importe != null && importe > 0 ? euros(importe) : '—'}</span>
              {filas.length > 1 && <button type="button" className="r21-deshacer" aria-label={`Quitar la línea ${i + 1}`} disabled={p.ocupado} onClick={() => setAMano(filas.filter((_, k) => k !== i))}>Quitar</button>}
            </div>
          )
        })}
      </div>
      {filas.length < MAX_LINEAS && (
        <button type="button" className="r21-deshacer a09-anadir" data-prueba="repartir-anadir" disabled={p.ocupado}
          onClick={() => setAMano([...filas, { concepto: '', texto: '', cantidad: '1', precio: '', retencion: false }])}>+ Añadir otra línea</button>
      )}
      <p className="a09-cuadre" data-tono={c.cuadra ? 'bien' : 'mal'} data-prueba="repartir-cuadre">{c.frase}</p>
      <div className="r21-acciones">
        <button type="button" className="r21-accion" data-principal="si" data-prueba="repartir-guardar" disabled={p.ocupado || !c.cuadra}
          onClick={() => p.alGuardar(lineas, 'a_mano')}>Guardar el reparto</button>
        {p.propuesta && <button type="button" className="r21-accion" disabled={p.ocupado} onClick={() => setAMano(null)}>Volver a la propuesta</button>}
      </div>
    </div>
  )
}
