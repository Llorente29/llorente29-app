// BTAR · «Tareas de Bitrix24» en «Copia de Bitrix24»: sin clave dice cómo crear el webhook; con clave dice quién la puso y deja
// quitarla. La dirección no se enseña nunca. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import ClaveTareas from '@/modules/conta/crm/copia/ClaveTareas'
import type { EstadoClaveTareas } from '@/modules/conta/crm/copia/api'

function pintar(e: EstadoClaveTareas) {
  const qc = new QueryClient()
  qc.setQueryData(['crm-copia-clave-tareas', 'cuenta-1'], e)
  return renderToStaticMarkup(<QueryClientProvider client={qc}><ClaveTareas cuenta="cuenta-1" /></QueryClientProvider>)
}

describe('el webhook de tareas en la pantalla', () => {
  it('sin clave: los tres permisos y dónde pegarla', () => {
    const h = pintar({ portal: 'portal.example', clave: false, quien: null, cuando: null })
    for (const p of ['Tareas (task)', 'Chat y notificaciones (im)', 'Drive (disk)', 'Comprobar y guardar', 'https://portal.example/rest/…']) expect(h).toContain(p)
    expect(h).toContain('type="password"')
    expect(h).not.toContain('Quitar')
  })
  it('con clave: quién la puso, cambiarla y quitarla', () => {
    const h = pintar({ portal: 'portal.example', clave: true, quien: 'Persona Inventada', cuando: '2026-12-21T21:00:00Z' })
    for (const p of ['Webhook guardado por Persona Inventada', 'Cambiarlo por otro', 'Quitar']) expect(h).toContain(p)
  })
  it('el interruptor de toda tarea nueva: solo con el webhook puesto, y dice quién lo encendió', () => {
    const con = { portal: 'portal.example', clave: true, quien: null, cuando: null }
    expect(pintar({ ...con })).not.toContain('Toda tarea nueva')
    expect(pintar({ ...con, clave: false, todas_desde: null })).not.toContain('Toda tarea nueva')
    expect(pintar({ ...con, todas_desde: null })).toContain('Toda tarea nueva, en Sumied y en Bitrix24')
    expect(pintar({ ...con, todas_desde: '2026-12-26T11:00:00Z', todas_quien: 'Persona Inventada' })).toContain('Encendido por Persona Inventada')
  })
})
