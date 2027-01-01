// src/modules/conta/fichaCliente/EntrarEnSuContabilidad.tsx
//
// Ficha única, paso 3 (1/01/2027) · Ida: desde la ficha del cliente a su contabilidad («Entrar en su contabilidad»), elegida
// su empresa. Si no le llevamos la contabilidad, el botón sale apagado y dice por qué (no desaparece). La vuelta es
// «Ver su ficha», en la cabecera de las pantallas de la empresa (menu/MarcoMenu.tsx). Misma fila que la pestaña Contabilidad.

import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen } from 'lucide-react'
import { rutaLibroDiario } from '@/config/navegacion'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { filaDelCliente } from '@/modules/conta/services/fichaClienteService'
import { contabilidadDe } from './contabilidadCliente'

export function EntrarEnSuContabilidad({ cuenta, partyId }: { cuenta: string; partyId: string }) {
  const navegar = useNavigate()
  const { empresas, inactivas, cargando, elegir, activa } = useEmpresas()
  const fila = useLeer(() => filaDelCliente(cuenta, partyId).then((f) => ({ f })), `${cuenta}|${partyId}|fila`)
  const de = useMemo(() => (fila.datos && !cargando ? contabilidadDe(fila.datos.f, [...empresas, ...(inactivas ?? [])]) : null), [fila.datos, cargando, empresas, inactivas])
  if (!de) return null
  if (de.que !== 'empresa') {
    return (
      <span className="f4-acceso f4-acceso-sin" role="link" aria-disabled="true" data-prueba="ficha-entrar-contabilidad"
        title="No le llevamos la contabilidad en Sumied"><BookOpen size={16} aria-hidden /><span className="f4-acceso-et">Sin contabilidad</span></span>
    )
  }
  const id = de.empresa.id
  return (
    <button type="button" className="f4-acceso" data-prueba="ficha-entrar-contabilidad" title={`Abrir la contabilidad de ${de.empresa.nombre}`}
      onClick={() => { if (id !== activa?.id) elegir(id); navegar(rutaLibroDiario('revisar')) }}>
      <BookOpen size={16} aria-hidden /><span className="f4-acceso-et">Entrar en su contabilidad</span>
    </button>
  )
}
