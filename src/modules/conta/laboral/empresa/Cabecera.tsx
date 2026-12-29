// src/modules/conta/laboral/empresa/Cabecera.tsx
//
// La cabecera común de la ficha de empresa (ASP5): el título como en el menú, de qué empresa es y sus dos pestañas.

import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { BotonPulgar, EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import '../ficha/ficha.css'
import './empresa.css'

const PESTANAS = [
  { id: 'empresa', titulo: 'Ficha de empresa', texto: 'La empresa' },
  { id: 'centros', titulo: 'Centros de trabajo', texto: 'Centros de trabajo' },
] as const

export function CabeceraEmpresa({ actual, principal }: { actual: (typeof PESTANAS)[number]['id']; principal?: ReactNode }) {
  const { activa } = useEmpresas()
  const navigate = useNavigate()
  return (
    <>
      <EncabezadoPagina titulo={PESTANAS.find((p) => p.id === actual)!.titulo} frase={activa?.nombre} principal={principal} />
      {principal && <BotonPulgar>{principal}</BotonPulgar>}
      <div role="tablist" aria-label="Qué ver de la empresa" className="s-persona-pestanas">
        {PESTANAS.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={actual === p.id} data-prueba={`empresa-pestana-${p.id}`}
            onClick={() => { if (actual !== p.id) navigate(rutaConta(CONTA.rutas.laboralPagina, { pagina: p.id })) }}>{p.texto}</button>
        ))}
      </div>
    </>
  )
}
