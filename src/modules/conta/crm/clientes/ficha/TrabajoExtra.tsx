// TE2 · Botón «Trabajo extra» de la ficha: servicio del catálogo (o «Otro trabajo»), base, lo que paga, detalle y forma de cobro.
// La confirmación dice lo que ha pasado (regla 8). Cada intento lleva su clave: un doble clic no apunta dos veces. «Aparte» se ve
// apagado hasta TE3. La lista de abajo muestra los trabajos del cliente con el estado de cada plazo.
import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { apuntarTrabajoExtra, quitarTrabajoExtra, useMediosExtra, useOpcionesExtra, useTrabajosExtra } from '@/modules/conta/crm/clientes/ficha/datosTrabajoExtra'
import { centimosDe } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'
import {
  agruparTrabajos, claveNueva, mesesDesde, pideVistoBueno, repartoPlazos, TEXTO_ESTADO, textoPlazo, totalConIvaCent, type Trabajo,
} from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { mesLargo } from '@/modules/conta/crm/clientes/ficha/modeloNotas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'

const OTRO = '__otro__'
const TONO = { pendiente: 'ambar', rechazado: 'rojo', quitado: 'gris', pausado: 'ambar', en_curso: 'verde' } as const

export default function TrabajoExtra({ cuenta, partyId, empresa, ahora }: { cuenta: string; partyId: string; empresa: string | null; ahora: Date }) {
  const qc = useQueryClient()
  const avisar = useAviso()
  const opciones = useOpcionesExtra(cuenta, empresa)
  const medios = useMediosExtra(empresa, partyId)
  const lista = useTrabajosExtra(cuenta, partyId)
  const clave = useRef(claveNueva())
  const [abierto, setAbierto] = useState(false)
  const [servicio, setServicio] = useState('')
  const [concepto, setConcepto] = useState('')
  const [base, setBase] = useState('')
  const [pedido, setPedido] = useState('')
  const [forma, setForma] = useState<'cuota' | 'plazos'>('cuota')
  const [plazos, setPlazos] = useState(3)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  const hoy = hoyEnMadrid(ahora)
  const baseCent = centimosDe(base)
  const ivaPct = opciones.data?.ivaPct ?? 21
  const n = forma === 'cuota' ? 1 : plazos
  const reparto = baseCent != null ? repartoPlazos(baseCent, n) : null
  const primerMes = hoy.slice(0, 7)
  const totalIva = baseCent != null ? totalConIvaCent(baseCent, ivaPct) : null
  const visto = totalIva != null && medios.data ? pideVistoBueno(servicio === OTRO ? null : (servicio || null), totalIva, medios.data.umbral_visto_bueno_cent, medios.data.hay_aprobadores) : false
  const puede = !!empresa && servicio !== '' && concepto.trim() !== '' && baseCent != null && !ocupado

  const elegir = (id: string) => {
    setServicio(id)
    const s = opciones.data?.servicios.find((x) => x.id === id)
    if (s) { setConcepto(s.nombre); if (s.precioCent != null) setBase(eur2(s.precioCent).replace(/[^\d,]/g, '')) }
    if (id === OTRO) setConcepto('')
  }
  const refrescar = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['ficha-trabajos-extra', cuenta, partyId] }),
    qc.invalidateQueries({ queryKey: ['ficha-cargos-extra', cuenta, partyId] }),
    qc.invalidateQueries({ queryKey: ['ficha-notas-cargo', cuenta, partyId] }),
    qc.invalidateQueries({ queryKey: ['trabajos-extra-por-aprobar'] }),
  ])
  const guardar = async () => {
    if (!puede || !empresa || baseCent == null) return
    setOcupado(true); setFallo(null)
    try {
      const r = await apuntarTrabajoExtra({ empresa, partyId, servicioId: servicio === OTRO ? null : servicio, concepto: concepto.trim(), baseCent, forma, plazos, pedidoPor: pedido, clave: clave.current })
      avisar(r.frase)
      clave.current = claveNueva()
      setServicio(''); setConcepto(''); setBase(''); setPedido(''); setForma('cuota'); setAbierto(false)
      await refrescar()
    } catch (e) {
      setFallo(`No se ha apuntado el trabajo: ${(e as Error).message}`)
    } finally { setOcupado(false) }
  }
  const quitar = async (t: Trabajo) => {
    if (!t.trabajoId || !window.confirm(`¿Quitar el trabajo «${t.concepto}» y sus plazos que aún no están en una nota emitida?`)) return
    try { avisar((await quitarTrabajoExtra(t.trabajoId, null)).frase); await refrescar() } catch (e) { avisar(`No se ha podido quitar: ${(e as Error).message}`, { mal: true }) }
  }

  const trabajos = agruparTrabajos(lista.data ?? [])
  const sinMandato = !!medios.data && !medios.data.disponibles.some((m) => m.medio === 'domiciliacion')
  return (
    <section className="fc-trabajo-extra" aria-label="Trabajos extra">
      <div className="fc-serv-cab">
        <button type="button" className="eq-boton eq-boton-chico" aria-expanded={abierto} disabled={!empresa} onClick={() => setAbierto((a) => !a)}
          title={empresa ? undefined : 'Este cliente aún no tiene una empresa de cobro: no hay contra qué cargar.'}>
          <Plus size={13} aria-hidden /> Trabajo extra
        </button>
      </div>
      {abierto && (
        <form className="crm-tarjeta fc-esc" aria-label="Trabajo extra" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          {opciones.isLoading ? <Esqueleto filas={3} etiqueta="Cargando los servicios…" /> : (
            <>
              <label>Servicio{' '}
                <select className="fc-esc-caja" value={servicio} onChange={(e) => elegir(e.target.value)} aria-label="Servicio del trabajo">
                  <option value="">Elige…</option>
                  {(opciones.data?.servicios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}{s.precioCent != null ? ` · ${eur2(s.precioCent)}` : ''}</option>)}
                  <option value={OTRO}>Otro trabajo</option>
                </select>
              </label>
              <input className="fc-esc-caja fc-esc-linea" value={concepto} maxLength={200} onChange={(e) => setConcepto(e.target.value)} aria-label="Detalle del trabajo" placeholder="Detalle (sale en la factura)" />
              <label>Base (€) <input className="fc-esc-caja" inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} aria-label="Base del trabajo en euros" placeholder="50,00" /></label>{' '}
              <label>Lo pidió <input className="fc-esc-caja" value={pedido} maxLength={80} onChange={(e) => setPedido(e.target.value)} aria-label="Quién lo pidió" placeholder="Cliente por teléfono…" /></label>
              <fieldset className="fc-esc-forma">
                <legend>Cómo se cobra</legend>
                <label><input type="radio" name="te-forma" checked={forma === 'cuota'} onChange={() => setForma('cuota')} /> Con la cuota</label>{' '}
                <label><input type="radio" name="te-forma" checked={forma === 'plazos'} onChange={() => setForma('plazos')} /> En plazos{' '}
                  <select value={plazos} disabled={forma !== 'plazos'} onChange={(e) => setPlazos(Number(e.target.value))} aria-label="Número de plazos">{[2, 3, 4, 5, 6].map((k) => <option key={k} value={k}>{k}</option>)}</select></label>{' '}
                <label title="Llega en la próxima versión (TE3)"><input type="radio" name="te-forma" disabled /> Ahora, aparte <span className="fc-tenue">(llega en TE3)</span></label>
              </fieldset>
              <p className="fc-tenue">Medio: domiciliación con su mandato{medios.data?.disponibles.some((m) => m.medio === 'enlace') ? ' (tarjeta o Bizum por enlace llegan en TE3)' : ''}.</p>
              {sinMandato && <p className="eq-error" role="alert">Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar.</p>}
              {reparto && totalIva != null && (
                <p className="fc-tenue" role="status">
                  Paga {eur2(totalIva)} con IVA ({ivaPct} %), antes de la retención de su ficha si la tiene.{' '}
                  {n > 1 ? `En ${n} plazos de base ${reparto.map(eur2).join(' + ')}: ${mesesDesde(primerMes, n).map(mesLargo).join(', ')}.` : `Entra en la nota de ${mesLargo(primerMes)}.`}
                  {visto ? ' Pedirá el visto bueno de un autorizado.' : ''}
                </p>
              )}
              {fallo && <p className="eq-error" role="alert">{fallo}</p>}
              <button type="submit" className="eq-boton" disabled={!puede || sinMandato}>{ocupado ? 'Apuntando…' : 'Apuntar trabajo'}</button>
            </>
          )}
        </form>
      )}
      {lista.isError && <p className="eq-error" role="alert">{(lista.error as Error).message}</p>}
      {trabajos.length > 0 && (
        <ul className="fc-serv-detalle" aria-label="Trabajos extra del cliente">
          {trabajos.map((t) => (
            <li key={t.clave}>
              {t.concepto} · {eur2(t.totalCent)}{t.plazos.length > 1 ? ` en ${t.plazos.length} plazos` : ''}{t.pedidoPor ? ` · lo pidió ${t.pedidoPor}` : ''}{' '}
              <Chip tono={TONO[t.estado]}>{TEXTO_ESTADO[t.estado]}</Chip>
              {(t.estado === 'pendiente' || t.estado === 'en_curso' || t.estado === 'pausado') && t.trabajoId && <>{' '}<button type="button" className="eq-boton eq-boton-chico" onClick={() => void quitar(t)}>Quitar</button></>}
              <ul>{t.plazos.map((p) => <li key={p.id}>{t.plazos.length > 1 ? `Plazo ${p.plazo}/${p.plazos} · ` : ''}{mesLargo(p.mes)} · {eur2(p.totalCent)} · {textoPlazo(p)}</li>)}</ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
