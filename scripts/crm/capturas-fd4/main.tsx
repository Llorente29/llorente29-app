// Capturas de FD4 (índice pegajoso, «Ver como», atajos): las piezas REALES de la ficha (cabecera, banda, cifras, índice,
// marcos de sección, el gancho useIndiceFicha) con datos inventados (T11), sin red ni sesión. Lo fotografía capturar.mjs.
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { Suspense, lazy, useMemo } from 'react'
import '@fontsource-variable/inter'
import '@/index.css'
import '@/modules/conta/diseno/tokens.css'
import '@/modules/conta/crm/piel/piel.css'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import '@/modules/conta/crm/clientes/ficha/ficha.css'
import { Cabecera } from '@/modules/conta/crm/clientes/ficha/Cabecera'
import { BandaEstado } from '@/modules/conta/crm/clientes/ficha/BandaEstado'
import { Cifras } from '@/modules/conta/crm/clientes/ficha/Cifras'
import { comprobacionesBanda } from '@/modules/conta/crm/clientes/ficha/modeloCabecera'
import { MarcoSeccion, ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import { IndiceFicha } from '@/modules/conta/crm/clientes/ficha/indice/IndiceFicha'
import { AtajosFicha } from '@/modules/conta/crm/clientes/ficha/indice/AtajosFicha'
import { useIndiceFicha } from '@/modules/conta/crm/clientes/ficha/indice/useIndiceFicha'
import { registrarSeccion, seccionesDe, type ContextoFicha, type RolFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const q = new URLSearchParams(location.search)
const tema = q.get('tema') ?? 'claro'
const ahora = new Date('2026-12-16T10:00:00Z')
const todos: RolFicha[] = ['fiscal', 'laboral', 'cobros', 'renta', 'despacho', 'comercial']

const ctx = {
  cuenta: 'c', partyId: 'p-ejemplo-1', yo: 'u-ejemplo', nombre: 'Panadería Ejemplo, S.L.',
  datos: { party: { id: 'p', name: 'x', tax_id: null, archived_at: null, created_at: '2026-03-01T10:00:00Z', source: null } },
  fiscal: { entity_kind: 'company', fiscal_city: 'Valencia' }, cobros: null,
  resumen: { pagaAlMes: 310, activas: 2, proximo: { fecha: '2027-01-04', importe: 310, cuantos: 1, siguiente: { fecha: '2027-01-08', importe: 120 } }, clienteDesde: '2021-03-10', servicios: ['Contabilidad', 'Laboral', 'Renta'], cargos: [] },
  paga: { data: { fila: { debeCent: 0, devueltos: [] }, cobros: [{ devuelto: 0, cobrado: 31000, fecha: '2026-11-04' }], servicios: [] }, isLoading: false },
  tareasAbiertas: 0, ultimoContacto: '2026-11-02T09:00:00Z', ahora, recargar: () => undefined, qc: null,
} as unknown as ContextoFicha

// Las secciones de la maqueta, con el contenido de relleno de un texto inventado (el índice no mira dentro de ellas).
const Cuerpo = lazy(async () => ({ default: () => (
  <div className="crm-tarjeta" style={{ minHeight: 230 }}><p className="fc-tenue" style={{ margin: 0 }}>Contenido de ejemplo de la sección.</p></div>
) }))
const lista: [string, string, RolFicha[], number | null][] = [
  ['datos', 'Datos', todos, null], ['contratado', 'Contratado', ['cobros', 'comercial'], 5], ['cobros', 'Cobros y facturas', ['cobros'], 12],
  ['laboral', 'Laboral', ['laboral'], 3], ['obligaciones', 'Obligaciones', ['fiscal', 'renta'], 10], ['tramites', 'Trámites', ['fiscal', 'laboral', 'renta'], 8],
  ['personas', 'Personas y empresas', todos, 2], ['renta', 'Renta', ['renta'], 3], ['documentos', 'Documentos', ['fiscal', 'laboral', 'renta', 'despacho'], null], ['actividad', 'Actividad', todos, 14],
]
lista.forEach(([id, titulo, roles, n], i) => registrarSeccion({ id, titulo, modulo: 'nucleo', roles, orden: (i + 1) * 10, aplica: () => true, cuenta: () => n, Componente: Cuerpo,
  resumen: () => (n ? `${n} en total, datos de ejemplo` : 'Sin datos todavía') }))

const estado = { party_id: 'p', estado: 'activo' as const, estimado: true, revisar: false, porque: 'Tiene 2 suscripciones activas y el último recibo se cobró bien.', cobro_al_mes: 310, solo_renta: false, solo_renta_porque: null, fuentes: 2, calculado_at: '2026-12-16T09:50:00Z' }
const clave = { nif: 'B00000000', telefonos: ['600000000'], correos: ['ana@ejemplo.test'], enlaceCrm: null, empresaCrm: null }

function Ficha() {
  const secciones = useMemo(() => seccionesDe(ctx), [])
  const { area, cuerpo, pestanas, activa, ir, cambiarArea, ids } = useIndiceFicha({ cuenta: 'c', yo: 'u-ejemplo', secciones, ctx, departamento: q.get('depto') })
  return (
    <ProveedorAvisos>
      <div className="fc">
        <Cabecera ctx={ctx} clave={clave} desde="mar 2021 (5 años)" responsable="Ana Prueba" marcas={{ soloRenta: false, porque: null, archivado: false }} ir={() => undefined} />
        <BandaEstado e={estado} ahora={ahora} comprobaciones={comprobacionesBanda({ activas: 2, devueltos: 0, responsable: 'Ana Prueba' })} />
        <Cifras ctx={ctx} ir={() => undefined} />
        <IndiceFicha pestanas={pestanas} activa={activa} area={area} alIr={ir} alCambiarArea={cambiarArea} />
        <AtajosFicha ids={ids} nif={clave.nif} alIr={ir} />
        <div className="fc-cuerpo"><div className="fc-columna">
          {cuerpo.map((s) => (
            <MarcoSeccion key={s.id} id={s.id} titulo={s.titulo} modulo={s.modulo} resumen={s.resumen?.(ctx)}>
              <Suspense fallback={null}><s.Componente ctx={ctx} /></Suspense>
            </MarcoSeccion>
          ))}
        </div></div>
      </div>
    </ProveedorAvisos>
  )
}

createRoot(document.getElementById('raiz')!).render(
  <MemoryRouter initialEntries={[`/${location.search}`]}>
    <div className="cx crm-raiz"><div className="crm-piel crm-marco" data-tema={tema} data-densidad="comodo" style={{ padding: 0 }}><div className="crm-principal"><Ficha /></div></div></div>
  </MemoryRouter>,
)
