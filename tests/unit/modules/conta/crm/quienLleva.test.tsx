// BTAR · «Quién lleva en Sumied las tareas de quien no tiene usuario», en «Copia de Bitrix24». Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import QuienLleva from '@/modules/conta/crm/copia/QuienLleva'
import type { TareasDeOtro } from '@/modules/conta/crm/copia/api'

function pintar(e: TareasDeOtro) {
  const qc = new QueryClient()
  qc.setQueryData(['crm-copia-quien-lleva', 'cuenta-1'], e)
  return renderToStaticMarkup(<QueryClientProvider client={qc}><QuienLleva cuenta="cuenta-1" /></QueryClientProvider>)
}

describe('quién lleva las tareas de quien no tiene usuario', () => {
  const equipo = [{ id: 'u1', nombre: 'Ana Inventada' }]
  it('cada uno con sus tareas, si está desactivado allí y quién las lleva aquí', () => {
    const h = pintar({ equipo, sin_usuario: [
      { bitrix_id: '91', nombre: 'General inventada', activo: true, lleva: 'u1', abiertas: 12, sin_nadie: 0 },
      { bitrix_id: '92', nombre: null, activo: false, lleva: null, abiertas: 3, sin_nadie: 3 },
    ] })
    for (const p of ['General inventada', 'Usuario 92', 'desactivado allí', 'En Bitrix24 el responsable no cambia y no se avisa a nadie', '<option value="u1" selected="">Ana Inventada</option>']) expect(h).toContain(p)
  })
  it('si todos tienen usuario, no sale', () => { expect(pintar({ equipo, sin_usuario: [] })).toBe('') })
})
