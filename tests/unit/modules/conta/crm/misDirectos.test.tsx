// CHB6 · «Mis mensajes directos» en «Copia de Bitrix24»: cómo sacar la clave propia, cómo va y qué ve quien no la ha puesto.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import MisDirectos from '@/modules/conta/crm/copia/MisDirectos'
import type { EstadoMisDirectos } from '@/modules/conta/crm/copia/api'
import { porQueNoValeParaDirectos } from '../../../../../supabase/functions/conta-bitrix-leer/recuentoTareas'

const nada: EstadoMisDirectos = { portal: 'portal.example', clave: false, ocupado: false, encendido: true, cuando: null, conversaciones: 0, al_dia: 0 }
function pintar(e: Partial<EstadoMisDirectos> | null) {
  const qc = new QueryClient()
  qc.setQueryData(['crm-copia-mis-directos', 'cuenta-1'], e && { ...nada, ...e })
  return renderToStaticMarkup(<QueryClientProvider client={qc}><MisDirectos cuenta="cuenta-1" /></QueryClientProvider>)
}

describe('la clave de los mensajes directos', () => {
  it('sin clave: con tu propio usuario, los dos permisos y sin tocar la de las tareas', () => {
    const h = pintar({})
    for (const p of ['tu propio usuario', 'Chat y notificaciones (im)', 'Drive (disk)', 'no edites el de las tareas', 'type="password"', 'https://portal.example/rest/…']) expect(h).toContain(p)
    expect(h).not.toContain('Tareas (task)')
    expect(h).not.toContain('Quitar')
  })
  it('con clave: cómo va, y se puede quitar', () => {
    expect(pintar({ clave: true })).toContain('empiezan a entrar en unos minutos')
    expect(pintar({ clave: true, conversaciones: 12, al_dia: 5 })).toContain('Copiadas 5 de 12 conversaciones.')
    expect(pintar({ clave: true, conversaciones: 12, al_dia: 12 })).toContain('12 conversaciones copiadas y al día.')
    expect(pintar({ clave: true, encendido: false })).toContain('está apagada')
    expect(pintar({ clave: true })).toContain('Quitar')
  })
  it('si la ha puesto otra persona, se dice y no hay dónde pegar; sin permiso, nada', () => {
    expect(pintar({ ocupado: true })).toContain('Otra persona de la cuenta ya copia los suyos')
    expect(pintar({ ocupado: true })).not.toContain('<input')
    expect(pintar(null)).toBe('')
  })
  it('los permisos que faltan se dicen por su nombre; ser administrador de Bitrix24 no hace falta', () => {
    expect(porQueNoValeParaDirectos({ permisos: ['disk', 'im'] })).toBeNull()
    expect(porQueNoValeParaDirectos({ permisos: ['im', 'task'] })).toBe('No se ha guardado. Le falta marcar: Drive (disk).')
  })
})
