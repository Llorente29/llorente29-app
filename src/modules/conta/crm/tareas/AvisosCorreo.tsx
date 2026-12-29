// src/modules/conta/crm/tareas/AvisosCorreo.tsx
//
// TAV1 · «Avisos por correo»: lo que cada persona recibe de sus tareas (resumen de la mañana y aviso al vencer un paso o una tarea) y,
// para un administrador, lo que decide el despacho (encendido, hora, solo laborables, días de adelanto). Confirma con contenido (regla 8).
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Mail, X } from 'lucide-react'
import { rpc } from '@/modules/conta/services/bd'
import { apagarAvisos, encenderAvisos, probarAvisos } from '@/modules/conta/crm/chat/fase3'

interface Ajuste {
  es_admin: boolean; resumen_activo: boolean; hora: number; solo_laborables: boolean; dias_adelante: number; vencida_inmediata: boolean
  mi_resumen: boolean; mi_vencida: boolean
  /** AVI1 · Una base sin la tanda no los trae: valen encendidos. */
  alta_inmediata?: boolean; mi_alta?: boolean
}

export default function AvisosCorreo({ cuenta, abiertoAlEmpezar = false }: { cuenta: string; abiertoAlEmpezar?: boolean }) {
  const qc = useQueryClient()
  const [abierto, setAbierto] = useState(abiertoAlEmpezar)
  const [dicho, setDicho] = useState<{ ok: boolean; texto: string } | null>(null)
  const q = useQuery({ queryKey: ['crm', 'tareas', 'avisos-correo', cuenta], queryFn: () => rpc<Ajuste>('conta_crm_correo_ajuste_leer', { p_cuenta: cuenta }), enabled: abierto })
  const a = q.data
  const alternar = () => { setDicho(null); setAbierto(!abierto) }
  const movil = async (accion: () => Promise<string>) => {
    try { setDicho({ ok: true, texto: await accion() }) } catch (e) { setDicho({ ok: false, texto: e instanceof Error ? e.message : 'No se ha podido.' }) }
  }

  async function guardar(accion: () => Promise<Ajuste>, texto: (n: Ajuste) => string) {
    try {
      const n = await accion()
      qc.setQueryData(['crm', 'tareas', 'avisos-correo', cuenta], n)
      setDicho({ ok: true, texto: texto(n) })
    } catch (e) {
      setDicho({ ok: false, texto: e instanceof Error ? e.message : 'No se ha podido guardar.' })
    }
  }
  const persona = (resumen: boolean, vencida: boolean) => guardar(
    () => rpc<Ajuste>('conta_crm_correo_pref_guardar', { p_cuenta: cuenta, p_resumen: resumen, p_vencida: vencida }),
    (n) => `Guardado. Resumen de la mañana: ${n.mi_resumen ? 'sí' : 'no'}. Aviso al vencer: ${n.mi_vencida ? 'sí' : 'no'}.`)
  const alta = (si: boolean) => guardar(
    () => rpc<Ajuste>('conta_crm_correo_alta_guardar', { p_cuenta: cuenta, p_alta: si }),
    (n) => `Guardado. Correo cuando me incluyen en algo: ${n.mi_alta ? 'sí' : 'no'}.`)
  const despacho = (c: Partial<Ajuste>) => a && guardar(
    () => rpc<Ajuste>('conta_crm_correo_ajuste_guardar', { p_cuenta: cuenta, p_datos: { ...a, ...c } }),
    (n) => `Guardado para el despacho: resumen ${n.resumen_activo ? `a las ${String(n.hora).padStart(2, '0')}:00` : 'apagado'}, ${n.solo_laborables ? 'de lunes a viernes' : 'todos los días'}, ${n.dias_adelante} días de adelanto, aviso al vencer ${n.vencida_inmediata ? 'encendido' : 'apagado'}, aviso al incluir a alguien ${n.alta_inmediata ?? true ? 'encendido' : 'apagado'}.`)

  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="tar-boton" aria-expanded={abierto} onClick={alternar}><Mail size={14} />Avisos</button>
      {abierto && (
        <div role="dialog" aria-label="Avisos" className="tar-grupo tar-avisos">
          <button type="button" className="tar-avisos-cerrar" aria-label="Cerrar los avisos" onClick={alternar}><X size={16} aria-hidden /></button>
          {!a ? <p className="tar-gris">{q.isError ? 'No se han podido leer los avisos.' : 'Leyendo…'}</p> : (
            <>
              <strong>En el móvil o el ordenador</strong>
              <p className="tar-gris">Te avisa al instante cuando te incluyen en una tarea, un trámite, un cliente o un chat, te mencionan, alguien escribe en una tarea, ficha o chat donde participas, o vence algo tuyo.</p>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="tar-boton principal" onClick={() => void movil(() => encenderAvisos(cuenta))}>Encender en este dispositivo</button>
                <button type="button" className="tar-boton" onClick={() => void movil(() => probarAvisos(cuenta))}>Probar</button>
                <button type="button" className="tar-boton" onClick={() => void movil(apagarAvisos)}>Apagar aquí</button>
              </div>
              <strong style={{ marginTop: 6 }}>Por correo: lo que recibo yo</strong>
              <label className="tar-check"><input type="checkbox" checked={a.mi_resumen} onChange={(e) => persona(e.target.checked, a.mi_vencida)} />Resumen cada mañana: lo vencido, lo de hoy y lo próximo</label>
              <label className="tar-check"><input type="checkbox" checked={a.mi_vencida} onChange={(e) => persona(a.mi_resumen, e.target.checked)} />Correo en cuanto vence un paso o una tarea mía</label>
              <label className="tar-check"><input type="checkbox" checked={a.mi_alta ?? true} onChange={(e) => alta(e.target.checked)} />Correo en cuanto alguien me incluye en algo</label>
              {a.es_admin && (
                <>
                  <strong style={{ marginTop: 6 }}>Para todo el despacho</strong>
                  <label className="tar-check"><input type="checkbox" checked={a.resumen_activo} onChange={(e) => despacho({ resumen_activo: e.target.checked })} />Mandar el resumen de la mañana</label>
                  <label className="tar-check"><input type="checkbox" checked={a.vencida_inmediata} onChange={(e) => despacho({ vencida_inmediata: e.target.checked })} />Mandar el aviso al vencer</label>
                  <label className="tar-check"><input type="checkbox" checked={a.alta_inmediata ?? true} onChange={(e) => despacho({ alta_inmediata: e.target.checked })} />Mandar el aviso al incluir a alguien</label>
                  <label className="tar-check"><input type="checkbox" checked={a.solo_laborables} onChange={(e) => despacho({ solo_laborables: e.target.checked })} />Solo de lunes a viernes</label>
                  <label className="tar-check">Hora del resumen (Madrid)
                    <select className="tar-select" value={a.hora} onChange={(e) => despacho({ hora: Number(e.target.value) })}>
                      {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
                    </select>
                  </label>
                  <label className="tar-check">Incluir los próximos
                    <select className="tar-select" value={a.dias_adelante} onChange={(e) => despacho({ dias_adelante: Number(e.target.value) })}>
                      {[0, 1, 2, 3, 5, 7, 14].map((d) => <option key={d} value={d}>{d} días</option>)}
                    </select>
                  </label>
                </>
              )}
              <p className="tar-gris">Solo llegan a las personas de Sumied, nunca a clientes. Sin nada pendiente, no se manda nada.</p>
            </>
          )}
          {dicho && <p className={dicho.ok ? 'tar-gris' : 'tar-error'} role="status">{dicho.texto}</p>}
        </div>
      )}
    </div>
  )
}
