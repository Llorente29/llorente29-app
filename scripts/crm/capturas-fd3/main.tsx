// Capturas de FD3 (cabecera, banda y cifras): las piezas REALES de la ficha con datos inventados (T11), sin red ni sesión.
// Se sirve con vite (vite.config.mjs de esta carpeta) y lo fotografía capturar.mjs.
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import '@fontsource-variable/inter'
import '@/index.css'
import '@/modules/conta/diseno/tokens.css'
import '@/modules/conta/crm/piel/piel.css'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import '@/modules/conta/crm/clientes/ficha/ficha.css'
import '@/modules/conta/crm/clientes/ficha/secciones/fichaNucleo'
import { Cabecera } from '@/modules/conta/crm/clientes/ficha/Cabecera'
import { BandaEstado } from '@/modules/conta/crm/clientes/ficha/BandaEstado'
import { Cifras } from '@/modules/conta/crm/clientes/ficha/Cifras'
import { comprobacionesBanda } from '@/modules/conta/crm/clientes/ficha/modeloCabecera'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const q = new URLSearchParams(location.search)
const caso = q.get('caso') ?? 'lleno'
const tema = q.get('tema') ?? 'claro'
const ahora = new Date('2026-12-16T10:00:00Z')
const lleno = caso === 'lleno'

const ctx = {
  cuenta: 'c', partyId: lleno ? 'p-ejemplo-1' : 'p-ejemplo-2', yo: null, nombre: lleno ? 'Panadería Ejemplo, S.L.' : 'Marta Prueba Ejemplo',
  datos: { party: { id: 'p', name: 'x', tax_id: null, archived_at: null, created_at: '2026-03-01T10:00:00Z', source: null } },
  fiscal: { entity_kind: lleno ? 'company' : null, fiscal_city: lleno ? 'Valencia' : null },
  cobros: null,
  resumen: lleno
    ? { pagaAlMes: 310, activas: 2, proximo: { fecha: '2027-01-04', importe: 310, cuantos: 1, siguiente: { fecha: '2027-01-08', importe: 120 } }, clienteDesde: '2021-03-10', servicios: ['Contabilidad', 'Laboral', 'Renta'], cargos: [] }
    : { pagaAlMes: null, activas: 0, proximo: null, clienteDesde: null, servicios: [], cargos: [] },
  paga: { data: { fila: { debeCent: 0, devueltos: [] }, cobros: [{ devuelto: 0, cobrado: 31000, fecha: '2026-11-04' }], servicios: [] }, isLoading: false },
  tareasAbiertas: 0, ultimoContacto: lleno ? '2026-11-02T09:00:00Z' : null, ahora, recargar: () => undefined, qc: null,
} as unknown as ContextoFicha

const estado = lleno
  ? { party_id: 'p', estado: 'activo' as const, estimado: true, revisar: false, porque: 'Tiene 2 suscripciones activas y el último recibo se cobró bien.', cobro_al_mes: 310, solo_renta: false, solo_renta_porque: null, fuentes: 2, calculado_at: '2026-12-16T09:50:00Z' }
  : { party_id: 'p', estado: 'inactivo' as const, estimado: true, revisar: true, porque: 'Sin cobros ni actividad en 12 meses.', cobro_al_mes: null, solo_renta: false, solo_renta_porque: null, fuentes: 0, calculado_at: '2026-12-16T09:50:00Z' }
const clave = { nif: lleno ? 'B00000000' : null, telefonos: lleno ? ['600000000'] : [], correos: lleno ? ['ana@ejemplo.test'] : [], enlaceCrm: lleno ? 'https://ejemplo.test/crm' : null, empresaCrm: null }
const responsable = lleno ? 'Ana Prueba' : null

createRoot(document.getElementById('raiz')!).render(
  <MemoryRouter>
    <div className="cx crm-raiz"><div className="crm-piel" data-tema={tema} data-densidad="comodo" style={{ padding: 0 }}>
      <div className="fc">
        <Cabecera ctx={ctx} clave={clave} desde={lleno ? 'mar 2021 (5 años)' : null} responsable={responsable} marcas={{ soloRenta: false, porque: null, archivado: false }} ir={() => undefined} />
        <BandaEstado e={estado} ahora={ahora} comprobaciones={comprobacionesBanda({ activas: ctx.resumen!.activas, devueltos: 0, responsable })} />
        <Cifras ctx={ctx} ir={() => undefined} />
      </div>
    </div></div>
  </MemoryRouter>,
)
