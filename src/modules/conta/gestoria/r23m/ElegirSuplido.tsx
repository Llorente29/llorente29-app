// src/modules/conta/gestoria/r23m/ElegirSuplido.tsx
//
// R23m · «Es un suplido recibido» (regla de QBO, 30/11): lo que un cliente adelanta para un trámite que QBO paga por él no
// se factura al cobrarlo. Va a una 555 a nombre del cliente o de la sociedad y, cuando acaba el trámite, se factura.
// Las dos casillas que piden lo mismo en «Facturar el mes › Pendientes» y en «Revisar las facturas › No se factura»:
//   · «A nombre de»: el cliente o la sociedad (por ejemplo, la sociedad que se está constituyendo);
//   · «Cuenta»: la 555 que ya lleva ese nombre (se elige sola), otra 555, o «Abrir una nueva» («Suplidos <nombre>», la
//     siguiente libre). El servidor vuelve a comprobarlo todo y propone el asiento banco → 555.
import { useMemo } from 'react'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { Cuenta555 } from '@/modules/conta/services/cegidService'

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
/** Las 555 que llevan ese nombre (todas sus palabras de 3 letras o más). */
export function cuentasDelNombre(cuentas: readonly Cuenta555[], titular: string): Cuenta555[] {
  const palabras = norm(titular).split(' ').filter((w) => w.length >= 3 && !['sl', 'slu', 'sa', 'sociedad', 'limitada'].includes(w))
  if (!palabras.length) return []
  return cuentas.filter((c) => { const n = ` ${norm(c.name)} `; return palabras.every((w) => n.includes(` ${w} `)) })
}

/** La cuenta que va: la elegida; si no, la única que lleva ese nombre; si no, ninguna («abrir una nueva»). */
export function cuentaElegida(cuentas: readonly Cuenta555[] | null, titular: string, cuenta: string): string | null {
  if (cuenta) return cuenta
  const suyas = cuentasDelNombre(cuentas ?? [], titular)
  return suyas.length === 1 ? suyas[0].id : null
}

export function ElegirSuplido({ titular, cuenta, cuentas, siguiente, ocupado, alCambiar, prueba = 'suplido' }: {
  titular: string; cuenta: string; cuentas: readonly Cuenta555[] | null; siguiente: string | null; ocupado: boolean
  alCambiar: (x: { titular?: string; cuenta?: string }) => void; prueba?: string
}) {
  const suyas = useMemo(() => cuentasDelNombre(cuentas ?? [], titular), [cuentas, titular])
  const otras = (cuentas ?? []).filter((c) => !suyas.includes(c))
  // Sin elegir: la única que lleva ese nombre; si no hay ninguna, una nueva.
  const valor = cuentaElegida(cuentas, titular, cuenta) ?? ''
  const nueva = `Abrir una nueva: ${siguiente ?? '555…'} · Suplidos ${titular.trim() || '…'}`
  return (
    <div className="r23m-suplido" data-prueba={prueba}>
      <label className="r22-suplido-campo">A nombre de (el cliente o la sociedad)
        <input type="text" data-prueba={`${prueba}-titular`} maxLength={120} value={titular} disabled={ocupado} placeholder="Nombre del cliente o de la sociedad"
          onChange={(e) => alCambiar({ titular: e.target.value, cuenta: '' })} />
      </label>
      <label className="r22-suplido-campo">Cuenta
        <select data-prueba={`${prueba}-cuenta`} value={valor} disabled={ocupado || cuentas === null} onChange={(e) => alCambiar({ cuenta: e.target.value })}>
          {suyas.length !== 1 && <option value="">{nueva}</option>}
          {suyas.length > 0 && <optgroup label="De este nombre">{suyas.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}{c.saldoCent ? ` (tiene ${euros(c.saldoCent)})` : ''}</option>)}</optgroup>}
          {suyas.length === 1 && <option value="">{nueva}</option>}
          {otras.length > 0 && <optgroup label="Otras cuentas de suplidos (555)">{otras.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</optgroup>}
        </select>
      </label>
      <p className="r22-suplido-ayuda">No se factura ahora: va a esta cuenta hasta que acabe el trámite, y entonces se factura la parte de suplido y la de honorarios. Sumied propone el asiento (banco → esta cuenta) para validarlo.</p>
    </div>
  )
}
