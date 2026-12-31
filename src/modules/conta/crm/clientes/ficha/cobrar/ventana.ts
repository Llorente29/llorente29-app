// Las partes de la ventana de cobros y la dirección que la abre: ?p=cobros&vc=cuota. En la dirección, para que «atrás» la cierre,
// se pueda enlazar y sobreviva a recargar.
import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

export const ZONAS = [
  { id: 'cuota', titulo: 'Cuota mensual' },
  { id: 'puntuales', titulo: 'Cobros puntuales' },
  { id: 'proximos', titulo: 'Próximos recibos' },
  { id: 'deuda', titulo: 'Deuda' },
  { id: 'pago', titulo: 'Forma de pago' },
  { id: 'recibos', titulo: 'Recibos y facturas' },
] as const
export type ZonaCobros = (typeof ZONAS)[number]['id']
const esZona = (v: string | null): v is ZonaCobros => ZONAS.some((z) => z.id === v)

export function useVentanaCobros() {
  const [params, setParams] = useSearchParams()
  const v = params.get('vc')
  const poner = useCallback((zona: ZonaCobros | null, o: { nuevo?: boolean; replace?: boolean } = {}) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (zona) { n.set('p', 'cobros'); n.delete('s'); n.set('vc', zona) } else n.delete('vc')
    if (zona && o.nuevo) n.set('nuevo', '1'); else n.delete('nuevo')
    return n
  }, { replace: o.replace ?? false }), [setParams])
  return {
    zona: esZona(v) ? v : null,
    /** Se ha llegado con «Añadir cobro puntual»: su formulario, abierto. */
    nuevo: params.get('nuevo') === '1',
    abrir: useCallback((z: ZonaCobros, nuevo = false) => poner(z, { nuevo }), [poner]),
    cambiar: useCallback((z: ZonaCobros) => poner(z, { replace: true }), [poner]),
    cerrar: useCallback(() => poner(null, { replace: true }), [poner]),
  }
}
