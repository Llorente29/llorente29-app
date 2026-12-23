// src/modules/conta/crm/embudos/clientes/PorDonde.tsx
//
// Las casillas de por dónde se manda algo (correo, WhatsApp); lo que se puede y por qué no, en usePorDonde.ts.
import type { usePorDonde } from './usePorDonde'

export function PorDonde({ via, alCambiar }: { via: ReturnType<typeof usePorDonde>; alCambiar: () => void }) {
  const { elegidos, setCanales, porque, listos, a } = via
  return (
    <fieldset className="pre-canales"><legend>Por dónde</legend>
      {(['correo', 'whatsapp'] as const).map((c) => (
        <label key={c} data-puesto={elegidos.includes(c)} data-apagado={!!porque[c]}><input type="checkbox" checked={elegidos.includes(c)} disabled={!!porque[c]} onChange={(e) => { setCanales(e.target.checked ? [...elegidos, c] : elegidos.filter((x) => x !== c)); alCambiar() }} />
          <span>{c === 'correo' ? 'Correo' : 'WhatsApp'}<small>{listos ? porque[c] ?? a[c] : 'Un momento…'}</small></span></label>
      ))}</fieldset>
  )
}
