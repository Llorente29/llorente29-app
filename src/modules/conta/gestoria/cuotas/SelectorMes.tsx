// El mes que se mira: grande, con flechas para pasar de uno a otro; al pulsar en cualquier parte del nombre se abre el calendario.
import { mesAnterior, mesEnPalabras, mesSiguiente } from '../../../../../supabase/functions/_shared/cobro/recibo'

export function SelectorMes({ mes, alCambiar }: { mes: string; alCambiar: (mes: string) => void }) {
  return (
    <div className="g4-mes" role="group" aria-label="Cambiar de mes">
      <button type="button" aria-label={`Ir a ${mesEnPalabras(mesAnterior(mes))}`} title={mesEnPalabras(mesAnterior(mes))} onClick={() => alCambiar(mesAnterior(mes))}>‹</button>
      <input type="month" aria-label="Mes" value={mes}
        onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* sin calendario propio, se escribe */ } }}
        onChange={(e) => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) alCambiar(e.target.value) }} />
      <button type="button" aria-label={`Ir a ${mesEnPalabras(mesSiguiente(mes))}`} title={mesEnPalabras(mesSiguiente(mes))} onClick={() => alCambiar(mesSiguiente(mes))}>›</button>
    </div>
  )
}
