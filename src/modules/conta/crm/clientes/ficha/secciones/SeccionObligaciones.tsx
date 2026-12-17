// FD12a · Sección «Obligaciones» (§4.9), vista mínima y SOLO LECTURA: lo que vence a este cliente en los próximos días y lo
// que sigue pendiente con el plazo pasado, para verificar el modelo de datos y el calendario de plazos. La rejilla de 12
// meses y el ciclo anual son FD12b. Nada se esconde por un umbral (regla 7): «30 / 90 días» solo cambia la ventana, y lo
// atrasado y lo «por confirmar» salen siempre. Cada plazo dice de dónde sale (sede de la AEAT o norma y festivos, regla 5).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, Tarjeta, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'
import { leerModelosCliente, leerVencimientos } from '@/modules/conta/crm/clientes/ficha/apiObligaciones'
import {
  CADENCIA, ETIQUETA_ESTADO, cuandoVence, etiquetaPeriodo, lineaPlazo, nombreModelo, ordenar, origenPlazo, resumir, tonoDe, type FilaVence,
} from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/tramites.css'

const VENTANAS = [30, 90] as const
const TONO_CHIP = { rojo: 'rojo', ambar: 'ambar', verde: 'verde', neutro: 'gris' } as const

function Fila({ f }: { f: FilaVence }) {
  const tono = tonoDe(f)
  const hecho = f.estado === 'presentada' || f.estado === 'no_procede'
  return (
    <li className="ftr-fila" style={{ cursor: 'default' }} data-modelo={f.form_code} data-periodo={`${f.ejercicio}-${f.periodo}`}>
      <span className="ftr-cab">
        <span className="ftr-nombre">{nombreModelo(f.form_code)} · {etiquetaPeriodo(f.cadence, f.periodo, f.ejercicio)}</span>
        <Chip tono={f.estado === 'preparada' ? 'azul' : hecho ? 'verde' : 'gris'}>{ETIQUETA_ESTADO[f.estado]}</Chip>
        {f.atrasada && <Chip tono="rojo">Fuera de plazo</Chip>}
        {f.estado_plazo === 'por_confirmar' && <Chip tono="ambar">Plazo por confirmar</Chip>}
        <span className="ftr-fecha">{f.dias != null ? <Chip tono={TONO_CHIP[tono]}>{cuandoVence(f.dias)}</Chip> : null}</span>
      </span>
      <span className="ftr-linea">
        <span>{lineaPlazo(f)}</span>
        <span title={f.fuente ?? undefined}>{origenPlazo(f)}</span>
        {f.hecho_por_nombre && <span>{ETIQUETA_ESTADO[f.estado]} por {f.hecho_por_nombre}{f.motivo ? ` · ${f.motivo}` : ''}</span>}
      </span>
    </li>
  )
}

export default function SeccionObligaciones({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId } = ctx
  const [dias, setDias] = useState<number>(30)
  const modelosQ = useQuery({ queryKey: ['crm', cuenta, 'obligaciones', partyId, 'modelos'], staleTime: 300_000, queryFn: () => leerModelosCliente(cuenta, partyId) })
  const vivos = (modelosQ.data ?? []).filter((m) => !m.valid_to)
  const venceQ = useQuery({
    queryKey: ['crm', cuenta, 'obligaciones', partyId, 'vencen', dias], enabled: vivos.length > 0, staleTime: 300_000,
    queryFn: () => leerVencimientos(cuenta, partyId, dias),
  })

  if (modelosQ.isLoading) return <Tarjeta titulo="Lo próximo que vence"><Esqueleto filas={3} /></Tarjeta>
  if (modelosQ.isError) return <Tarjeta titulo="Lo próximo que vence"><div className="ftr-aviso" role="alert">No se han podido leer sus modelos: {(modelosQ.error as Error).message}</div></Tarjeta>
  if (!vivos.length) {
    return (
      <Tarjeta titulo="Lo próximo que vence" sub="Solo lectura">
        <VacioConAccion texto="No hay modelos apuntados. Elegir los modelos y abrir los trimestres llega con la rejilla de obligaciones." />
      </Tarjeta>
    )
  }
  const filas = ordenar(venceQ.data ?? [])
  const r = resumir(filas)
  return (
    <Tarjeta titulo="Lo próximo que vence" sinCuerpo
      derecha={<Chip tono="turquesa">Solo lectura</Chip>}
      pie={<span>Presenta {vivos.map((m) => `${m.form_code} (${CADENCIA[m.cadence]})`).join(', ')}. Fechas en hora de Madrid; si el último día es sábado, domingo o fiesta nacional, pasa al siguiente hábil.</span>}>
      <div className="cl-filtros" role="tablist" aria-label="Cuántos días mirar" style={{ padding: '10px 14px 0' }}>
        {VENTANAS.map((n) => (
          <button key={n} role="tab" className="eq-pestana" aria-selected={dias === n} onClick={() => setDias(n)}>{n} días</button>
        ))}
      </div>
      {venceQ.isLoading ? <div style={{ padding: 14 }}><Esqueleto filas={3} /></div>
        : venceQ.isError ? <div className="ftr-aviso" role="alert">No se han podido leer los plazos: {(venceQ.error as Error).message}</div>
          : filas.length === 0 ? <div style={{ padding: 14 }}><VacioConAccion texto={`Nada vence en los próximos ${dias} días y no hay nada fuera de plazo.`} /></div>
            : (
              <ul className="ftr-lista" aria-label="Lo que vence">
                {filas.map((f) => <Fila key={`${f.form_code}-${f.ejercicio}-${f.periodo}`} f={f} />)}
              </ul>
            )}
      {(r.atrasadas > 0 || r.porConfirmar > 0) && (
        <div className="ftr-aviso" role="status">
          {[r.atrasadas ? `${r.atrasadas} fuera de plazo sin presentar` : '', r.porConfirmar ? `${r.porConfirmar} sin fecha confirmada: la AEAT aún no la ha publicado o faltan los festivos del año` : ''].filter(Boolean).join(' · ')}
        </div>
      )}
    </Tarjeta>
  )
}
