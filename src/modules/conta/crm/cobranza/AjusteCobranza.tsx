// src/modules/conta/crm/cobranza/AjusteCobranza.tsx
//
// CBV3 · La tarjeta «Cobranza de fin de mes» de los ajustes del CRM (en Cobros, junto al ajuste del embudo de C7a):
// encendida o apagada, los días hasta el vencimiento de cada tarea y «Generar ahora la de este mes» (idempotente: dice qué
// creó y qué ya estaba, regla 8). Solo la cambia quien cambia los ajustes del CRM (_conta_crm_admin_de, lo dice la base:
// puede_cambiar); los demás la leen en una línea.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CalendarCheck, ExternalLink, Loader2, Wallet } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { generarCobranza, guardarAjusteCobranza, leerAjusteCobranza } from '@/modules/conta/crm/cobranza/api'
import { fraseGenerada } from '@/modules/conta/crm/cobranza/reclamar'
import '@/modules/conta/crm/cobranza/cobranza.css'

export default function AjusteCobranza({ cuenta }: { cuenta: string }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'cobranza', 'ajuste'], queryFn: () => leerAjusteCobranza(cuenta) })
  const [enc, setEnc] = useState<boolean | null>(null)
  const [dias, setDias] = useState<number | null>(null)
  const [ocupado, setOcupado] = useState<'guardar' | 'generar' | null>(null)
  const [frase, setFrase] = useState<{ ok: boolean; texto: string } | null>(null)
  const a = q.data
  if (!a) return q.isError ? <p className="cbz-error" role="alert">No se ha podido leer la cobranza de fin de mes: {(q.error as Error).message}</p> : null

  const encendida = enc ?? a.encendida
  const diasVence = dias ?? a.dias_vence
  const cambiado = enc !== null && enc !== a.encendida || dias !== null && dias !== a.dias_vence
  const resumen = a.encendida
    ? `Encendida: el último día hábil de cada mes nace una tarea por responsable con clientes que deben, que vence en ${a.dias_vence} días.`
    : 'Apagada: no nace ninguna tarea de cobranza a fin de mes.'

  if (!a.puede_cambiar) {
    return (
      <section className="crm-tarjeta cbz-ajuste" aria-label="Cobranza de fin de mes">
        <h3><Wallet size={15} aria-hidden />Cobranza de fin de mes</h3>
        <p className="cbz-gris">{resumen} La cambia quien cambia los ajustes de Nexo.</p>
      </section>
    )
  }

  const guardar = async () => {
    setOcupado('guardar'); setFrase(null)
    try {
      const r = await guardarAjusteCobranza(cuenta, encendida, diasVence)
      setEnc(null); setDias(null)
      await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'cobranza', 'ajuste'] })
      setFrase({ ok: true, texto: r.encendida
        ? `Guardado. Cobranza encendida: el último día hábil del mes nace una tarea por responsable, que vence en ${r.dias_vence} días.`
        : 'Guardado. Cobranza apagada: a fin de mes no nacerá ninguna tarea. Las que ya existen siguen como están.' })
    } catch (e) { setFrase({ ok: false, texto: (e as Error).message }) } finally { setOcupado(null) }
  }
  const generar = async () => {
    setOcupado('generar'); setFrase(null)
    try { setFrase({ ok: true, texto: fraseGenerada(await generarCobranza(cuenta)) }) }
    catch (e) { setFrase({ ok: false, texto: (e as Error).message }) } finally { setOcupado(null) }
  }

  return (
    <section className="crm-tarjeta cbz-ajuste" aria-label="Cobranza de fin de mes" data-testid="cobranza-ajuste">
      <h3><Wallet size={15} aria-hidden />Cobranza de fin de mes</h3>
      <p className="cbz-gris">{resumen}</p>
      <div className="cbz-ajuste-campos">
        <label className="cbz-interruptor">
          <input type="checkbox" role="switch" checked={encendida} onChange={(e) => setEnc(e.target.checked)} data-testid="cobranza-ajuste-encendida" />
          {encendida ? 'Encendida' : 'Apagada'}
        </label>
        <label>Cada tarea vence en
          <input type="number" min={1} max={31} value={diasVence} onChange={(e) => setDias(Math.max(1, Math.min(31, Number(e.target.value) || 1)))} data-testid="cobranza-ajuste-dias" />
          días
        </label>
      </div>
      {frase && <p className={frase.ok ? 'cbz-aviso' : 'cbz-error'} role={frase.ok ? 'status' : 'alert'} data-testid="cobranza-ajuste-frase">{frase.texto}</p>}
      <div className="cbz-ajuste-botones">
        <button type="button" className="cbz-boton cbz-primario" disabled={!cambiado || !!ocupado} onClick={() => void guardar()} data-testid="cobranza-ajuste-guardar">
          {ocupado === 'guardar' && <Loader2 size={14} className="cbz-gira" />}Guardar
        </button>
        <button type="button" className="cbz-boton" disabled={!!ocupado} onClick={() => void generar()} data-testid="cobranza-generar">
          {ocupado === 'generar' ? <Loader2 size={14} className="cbz-gira" /> : <CalendarCheck size={14} />}Generar ahora la de este mes
        </button>
        <Link className="cbz-boton" to={rutaConta('crm/tareas')}><ExternalLink size={14} />Ver las tareas</Link>
      </div>
    </section>
  )
}
