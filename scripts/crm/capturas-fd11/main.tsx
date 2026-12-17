/* eslint-disable react-refresh/only-export-components */
// Capturas de FD11 («Trámites»): la sección REAL (SeccionTramites dentro de su MarcoSeccion) con datos inventados (T11), sin red ni
// sesión: la lectura de pasos y las personas se siembran en la caché de React Query con la forma que devuelven sus lecturas.
// ?caso=lleno | vacio | sinembudo · ?tema=claro | oscuro. Lo fotografía capturar.mjs.
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter'
import '@/index.css'
import '@/modules/conta/diseno/tokens.css'
import '@/modules/conta/crm/piel/piel.css'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import '@/modules/conta/crm/clientes/ficha/ficha.css'
import { MarcoSeccion, ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import SeccionTramites from '@/modules/conta/crm/clientes/ficha/secciones/SeccionTramites'
import type { ExtraRegistro, PasoEmbudo } from '@/modules/conta/crm/clientes/ficha/modeloTramites'
import type { FilaRegistro } from '@/modules/conta/crm/clientes/ficha/modelo'
import { seccionesDe, type ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/secciones/fichaNucleo'

const q = new URLSearchParams(location.search)
const tema = q.get('tema') ?? 'claro'
const caso = q.get('caso') ?? 'lleno'
const ahora = new Date('2026-12-17T10:00:00Z')

const PASOS: PasoEmbudo[] = ['Recibir documentación', 'Preparar modelo', 'Revisión', 'Presentado', 'Archivado'].map((nombre, i) => ({
  id: `s${i + 1}`, embudo_id: 'e1', nombre, orden: i + 1, dias_max: i === 1 ? 10 : i === 2 ? 5 : null, cierre: i === 4 ? 'ganado' : null,
}))
const reg = (id: string, ext: string, titulo: string, paso: number, desde: string, embudo = 'Impuesto de sociedades'): FilaRegistro => ({
  id, externo_id: ext, externo_url: `https://ejemplo.bitrix24.es/crm/type/1032/details/${ext.split(':')[1]}/`, titulo, importe: null, paso_desde: desde, creado_at: desde, archivado_at: null,
  embudo: { nombre: embudo }, paso: { nombre: PASOS[paso - 1].nombre, orden: paso, cierre: paso === 5 ? 'ganado' : null },
})
const lleno = caso !== 'vacio'
const registros: FilaRegistro[] = lleno ? [
  reg('r1', 't1032:101', 'Impuesto de sociedades 2025', 2, '2026-11-20T10:00:00Z'),
  reg('r2', 't170:102', 'Cuentas anuales 2025', 3, '2026-12-14T10:00:00Z', 'Cuentas anuales'),
  reg('r3', 't1032:103', 'Modelo 347 2025', 5, '2026-02-10T10:00:00Z', 'Declaraciones informativas'),
  reg('r4', 't1032:104', 'Cierre contable 2024', 5, '2025-03-22T10:00:00Z', 'Cierre anual'),
  reg('r5', 't1032:105', 'Renta 2025 · socio', 4, '2026-06-30T10:00:00Z', 'Renta'),
] : []
const extra: ExtraRegistro[] = registros.map((r, i) => ({ id: r.id, embudo_id: caso === 'sinembudo' ? null : 'e1', paso_id: caso === 'sinembudo' ? null : `s${r.paso?.orden}`, responsable_id: i === 0 ? 'u1' : null }))
const ids = registros.map((r) => r.id)

const ctx = { cuenta: 'c', partyId: 'p1', yo: 'u', nombre: 'Panadería Ejemplo, S.L.', datos: { registros }, ahora, recargar: () => undefined } as unknown as ContextoFicha
const qc = new QueryClient()
qc.setQueryData(['crm', 'c', 'tramites', ids], { extra, pasos: caso === 'sinembudo' ? [] : PASOS })
qc.setQueryData(['crm', 'c', 'canal', 'personas'], [{ user_id: 'u1', nombre: 'Ana Ejemplo' }])
const sec = seccionesDe(ctx).find((s) => s.id === 'tramites')

createRoot(document.getElementById('raiz')!).render(
  <QueryClientProvider client={qc}><MemoryRouter initialEntries={['/']}>
    <div className="cx crm-raiz"><div className="crm-piel crm-marco" data-tema={tema} data-densidad="comodo" style={{ padding: 0 }}><div className="crm-principal">
      <ProveedorAvisos><div className="fc"><div className="fc-cuerpo"><div className="fc-columna">
        <MarcoSeccion id="tramites" titulo="Trámites" modulo="nucleo" resumen={sec?.resumen?.(ctx)}><SeccionTramites ctx={ctx} /></MarcoSeccion>
      </div></div></div></ProveedorAvisos>
    </div></div></div>
  </MemoryRouter></QueryClientProvider>,
)
