// src/modules/conta/fichaCliente/EntrarEnSuContabilidad.tsx
//
// Ficha única, paso 3 (1/01/2027) · Ida: desde la ficha del cliente a su contabilidad («Entrar en su contabilidad»), elegida
// su empresa. Si no le llevamos la contabilidad, el botón sale apagado y dice por qué (no desaparece). La vuelta es
// «Ver su ficha», en la cabecera de las pantallas de la empresa (menu/MarcoMenu.tsx). Misma fila que la pestaña Contabilidad.
// Si la lleva en otra cuenta tuya (2/01/2027), el botón abre esa cuenta: no es un cliente «sin contabilidad».

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen } from 'lucide-react'
import { rutaLibroDiario } from '@/config/navegacion'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { filaDelCliente } from '@/modules/conta/services/fichaClienteService'
import { contabilidadDe } from './contabilidadCliente'
import { useOtraCuenta } from './otraCuenta'

export function EntrarEnSuContabilidad({ cuenta, partyId }: { cuenta: string; partyId: string }) {
  const navegar = useNavigate()
  const { empresas, inactivas, cargando, elegir, activa } = useEmpresas()
  const fila = useLeer(() => filaDelCliente(cuenta, partyId).then((f) => ({ f })), `${cuenta}|${partyId}|fila`)
  const de = useMemo(() => (fila.datos && !cargando ? contabilidadDe(fila.datos.f, [...empresas, ...(inactivas ?? [])]) : null), [fila.datos, cargando, empresas, inactivas])
  const otra = useOtraCuenta(de?.que === 'otra_cuenta' ? de.companyId : null)
  const [fallo, setFallo] = useState('')
  if (!de || (de.que === 'otra_cuenta' && !otra.listo)) return null
  if (de.que === 'otra_cuenta') {
    return otra.cuenta ? (
      <button type="button" className="f4-acceso" data-prueba="ficha-entrar-contabilidad" title={`Abre la cuenta ${otra.cuenta.nombre}, donde está su contabilidad`}
        onClick={() => { void otra.entrar(rutaLibroDiario('revisar')).catch((e: unknown) => setFallo(e instanceof Error ? e.message : String(e))) }}>
        <BookOpen size={16} aria-hidden /><span className="f4-acceso-et">{fallo || 'Entrar en su contabilidad'}</span>
      </button>
    ) : (
      <span className="f4-acceso f4-acceso-sin" role="link" aria-disabled="true" data-prueba="ficha-entrar-contabilidad"
        title="Su contabilidad está en otra cuenta de Sumied a la que no tienes acceso"><BookOpen size={16} aria-hidden /><span className="f4-acceso-et">En otra cuenta</span></span>
    )
  }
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
