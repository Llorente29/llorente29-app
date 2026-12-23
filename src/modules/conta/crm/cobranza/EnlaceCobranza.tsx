// src/modules/conta/crm/cobranza/EnlaceCobranza.tsx
//
// El enlace discreto «Cobranza de fin de mes →» de la cabecera de Tareas: lleva a los ajustes de Cobros (Embudos),
// donde está la tarjeta con «Generar ahora». Solo sale si la cobranza está encendida o quien mira puede cambiarla (puede_cambiar, lo dice la base).
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { leerAjusteCobranza } from '@/modules/conta/crm/cobranza/api'

export default function EnlaceCobranza({ cuenta }: { cuenta: string }) {
  // La misma consulta que la tarjeta de Cobros: comparten caché.
  const q = useQuery({ queryKey: ['crm', cuenta, 'cobranza', 'ajuste'], queryFn: () => leerAjusteCobranza(cuenta), staleTime: 300_000 })
  const a = q.data
  if (!a || !(a.encendida || a.puede_cambiar)) return null
  return <Link className="tar-enlace-cobranza" to={`${rutaConta('crm/embudos')}?embudo=cobros&ajustes=1`} data-testid="enlace-cobranza">Cobranza de fin de mes →</Link>
}
