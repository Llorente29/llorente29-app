// src/modules/conta/notificaciones/comprobar/Comprobar.tsx
//
// CMP1 · Dentro de una notificación: lo que liquida la carta contra lo que se presentó, o cuánto habría que retener de un proveedor o de un
// sueldo embargado. Es una propuesta: no para pagos, no toca nóminas ni libros y no avisa a nadie. Decide y responde una persona.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AvisoHecho, Boton, Campo, Chip, Selector } from '@/modules/conta/diseno'
import { fecha } from '@/modules/conta/certificados/modelo'
import type { Hacer } from '../api'
import type { Notificacion } from '../modelo'
import { apuntarTarea, guardarDatos, leerComprobacion } from './api'
import { claseDe, compararLiquidacion, datosDe, euros, presentadas, repartirProveedor, resumenLiquidacion, retenerSueldo, VEREDICTO, type Clase, type Comprobacion, type DatosCarta, type Pagas } from './modelo'
import { DibujoFacturas, DibujoSueldo } from './Dibujo'
import { DatosDeLaCarta } from './DatosDeLaCarta'
import './comprobar.css'

interface Tarea { titulo: string; detalle: string; puntos: string[] }
const TITULO: Record<Clase, string> = { liquidacion: 'Lo liquidado, contra lo presentado', creditos: 'Embargo de lo que se le debe a un proveedor', sueldo: 'Embargo de un sueldo' }
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export function Comprobar({ cuenta, n, hacer, ocupado }: { cuenta: string; n: Notificacion; hacer: Hacer; ocupado: boolean }) {
  const qc = useQueryClient(), clave = ['cyn-comprobar', n.id, n.party_id]
  const q = useQuery({ queryKey: clave, queryFn: () => leerComprobacion(n.id), enabled: !!n.party_id })
  const [editando, setEditando] = useState(false)
  if (!n.party_id) return null
  if (q.isError) return <AvisoHecho tono="falta">{(q.error as Error).message}</AvisoHecho>
  if (!q.data) return null
  const c = q.data, d = datosDe(c), clase = claseDe(n.tipo, d)
  // Lo que Sumied no sabe comprobar no ocupa sitio, salvo un embargo: ahí se dice qué falta.
  if (!clase && n.tipo !== 'embargo') return null
  const guardar = (x: DatosCarta | null) => void hacer(() => guardarDatos(n.id, x)).then((ok) => { if (ok) setEditando(false); void qc.invalidateQueries({ queryKey: clave }) })
  const apuntar = (t: Tarea) => void hacer(() => apuntarTarea(cuenta, n.party_id, t.titulo, t.detalle, t.puntos, n.plazo_hasta && n.plazo_hasta > c.hoy ? n.plazo_hasta : c.hoy))
  const comun = { c, d, cliente: n.cliente ?? 'el cliente', apuntar, ocupado }

  return (
    <section className="nbz-bloque" aria-label="Comprobación de la carta">
      <h3>{clase ? TITULO[clase] : '¿Qué se embarga?'}</h3>
      {editando ? <DatosDeLaCarta inicial={d} clase={clase} corregido={!!c.corregido} ocupado={ocupado} guardar={guardar} cerrar={() => setEditando(false)} /> : <>
        {!clase && <p>{c.lectura?.datos?.embargo ? 'Lo leído no es un embargo de un proveedor ni de un sueldo: aquí no hay nada que calcular. Si lo es, pon los datos.' : 'Todavía no se ha leído a quién embargan ni cuánto. Puedes ponerlo tú.'}</p>}
        {clase && !c.empresa && <p>Este cliente no tiene su contabilidad en Sumied, o no puedes verla: no hay con qué comparar.</p>}
        {clase === 'liquidacion' && <Liquidacion {...comun} />}
        {clase === 'creditos' && c.empresa && <Proveedor {...comun} />}
        {clase === 'sueldo' && <Sueldo {...comun} guardar={guardar} />}
        <p>{c.corregido ? `Datos puestos por ${c.corregido_por ?? 'una persona'} el ${fecha(c.corregido_at!)}.` : c.lectura?.datos ? 'Datos leídos por Sumied en el documento, sin comprobar.' : ''} Es una propuesta: Sumied no para pagos, no cambia nóminas ni libros y no avisa a nadie.</p>
        <div className="nbz-botones"><Boton variante="enlace" onClick={() => setEditando(true)}>{clase ? 'Corregir los datos de la carta' : 'Poner los datos'}</Boton></div>
      </>}
    </section>
  )
}

interface Bloque { c: Comprobacion; d: DatosCarta; cliente: string; apuntar: (t: Tarea) => void; ocupado: boolean }
const quePeriodo = (d: DatosCarta) => [d.modelo && `modelo ${d.modelo}`, d.periodos?.join(', '), d.ejercicio].filter(Boolean).join(' ')

function Liquidacion({ c, d, cliente, apuntar, ocupado }: Bloque) {
  const filas = compararLiquidacion(d, c.declaraciones), suyas = [...presentadas(c.declaraciones).values()]
  const distintas = filas.filter((f) => f.veredicto === 'cambia' || f.veredicto === 'no_es_lo_presentado')
  return (
    <>
      <p className="cmp-frase"><strong>{resumenLiquidacion(filas)}</strong></p>
      {c.empresa && (suyas.length > 0
        ? <p>{suyas.map((x) => `${d.modelo} ${x.periodo} ${d.ejercicio}, presentado${x.presentada_el ? ` el ${fecha(x.presentada_el)}` : ''}${x.secuencia > 1 ? ` (declaración ${x.secuencia})` : ''}${x.importe !== null ? `: ${x.resultado === 'to_refund' ? 'a devolver' : x.resultado === 'to_offset' ? 'a compensar' : x.resultado === 'to_pay' ? 'a ingresar' : 'resultado'} ${euros(x.importe)}` : ''}${x.csv ? `, CSV ${x.csv}` : ''}`).join('\n')}</p>
        : <p>{d.modelo && d.ejercicio ? `En Sumied no consta presentado el ${quePeriodo(d)}.` : 'Falta saber de qué modelo y ejercicio es.'}</p>)}
      {filas.length > 0 && <ul className="cmp-lista">{filas.map((f, i) => (
        <li key={i}>
          <span className="cmp-linea"><strong>{f.concepto}</strong><Chip tono={VEREDICTO[f.veredicto].tono}>{VEREDICTO[f.veredicto].nombre}</Chip></span>
          {f.presentado === null && f.comprobado === null ? f.importe !== null && <span className="cmp-linea"><span>En la carta <b className="cmp-num">{euros(f.importe)}</b></span></span>
            : <span className="cmp-linea"><span>Presentado <b className="cmp-num">{euros(f.presentado)}</b></span><span>Hacienda <b className="cmp-num">{euros(f.comprobado)}</b></span>
              {f.diferencia !== null && f.diferencia !== 0 && <span className="cmp-falta cmp-num">{f.diferencia > 0 ? '+' : ''}{euros(f.diferencia)}</span>}</span>}
          <small>{[f.periodo, f.casilla && `casilla ${f.casilla}`, f.declarado !== null && `la carta dice que se declaró ${euros(f.declarado)}`].filter(Boolean).join(' · ')}</small>
        </li>))}</ul>}
      {distintas.length > 0 && <div className="nbz-botones"><Boton disabled={ocupado} onClick={() => apuntar({
        titulo: `Revisar la liquidación · ${quePeriodo(d)} · ${cliente}`, detalle: resumenLiquidacion(filas),
        puntos: distintas.map((f) => `${f.concepto}${f.casilla ? ` (casilla ${f.casilla}${f.periodo ? `, ${f.periodo}` : ''})` : ''}: presentado ${euros(f.presentado)}, declarado según la carta ${euros(f.declarado)}, Hacienda ${euros(f.comprobado)}`),
      })}>Apuntarme la tarea</Boton></div>}
    </>
  )
}

function Proveedor({ c, d, cliente, apuntar, ocupado }: Bloque) {
  const e = d.embargo, r = repartirProveedor(c.facturas, e?.importe ?? null, c.hoy), quien = c.proveedores[0]?.nombre ?? e?.deudor ?? 'el proveedor'
  if (!e?.deudor_nif) return <p>Falta el NIF de a quién embargan. Ponlo en los datos de la carta.</p>
  return (
    <>
      <p className="cmp-frase"><strong>{r.debe === 0 ? `Hoy no consta nada pendiente de pagar a ${quien}. Hay que contestar igualmente.` : `Retener ${euros(r.retener)} de lo que se le debe a ${quien}.`}</strong></p>
      <DibujoFacturas r={r} />
      <dl className="cmp-cifras">
        <div><dt>Se le debe hoy</dt><dd>{euros(r.debe)}</dd></div>
        <div><dt>Embargan</dt><dd>{euros(e.importe)}</dd></div>
        {r.debe > 0 && <><div><dt>Ya vencido: ingresarlo</dt><dd>{euros(r.ya)}</dd></div><div><dt>Cuando venza</dt><dd>{euros(r.despues)}</dd></div></>}
      </dl>
      {!c.proveedores.length && <p>Nadie con el NIF {e.deudor_nif} está en sus proveedores. Compruébalo antes de contestar que no se debe nada.</p>}
      {e.importe == null && r.debe > 0 && <p>La carta no dice cuánto embargan: se propone todo lo que se debe.</p>}
      {r.enPago > 0 && <AvisoHecho tono="falta">Hay {euros(r.enPago)} de este proveedor en pagos ya preparados o enviados. Páralos a mano antes de que salgan.</AvisoHecho>}
      {r.abonos > 0 && <p>Descontados {euros(r.abonos)} de abonos suyos sin compensar.</p>}
      {r.sinAprobar > 0 && <p>{r.sinAprobar === 1 ? 'Una de estas facturas está' : `${r.sinAprobar} de estas facturas están`} sin aprobar: mira si se deben de verdad.</p>}
      {r.filas.length > 0 && <ul className="cmp-lista">{r.filas.map((f) => (
        <li key={f.id}><span className="cmp-linea"><strong>{f.numero ?? 'Sin número'}</strong><span className="cmp-num">{f.retener > 0 ? `retener ${euros(f.retener)}` : 'fuera de la retención'}</span></span>
          <small>{[`pendiente ${euros(f.pendiente)}`, f.vence ? `${f.vencida ? 'venció' : 'vence'} el ${fecha(f.vence)}` : 'sin vencimiento', !f.aprobada && 'sin aprobar', f.en_pago > 0 && 'en un pago'].filter(Boolean).join(' · ')}</small></li>))}</ul>}
      <p>Lo que se le pague al proveedor después de recibir la carta puede reclamárselo Hacienda al cliente. Si entra otra factura suya mientras dure el embargo, vuelve aquí: sale sola.</p>
      <div className="nbz-botones"><Boton disabled={ocupado} onClick={() => apuntar({
        titulo: `Embargo a ${quien} · ${cliente}`, detalle: `${r.debe === 0 ? 'No consta nada pendiente.' : `Se le deben ${euros(r.debe)}. Retener ${euros(r.retener)}: ${euros(r.ya)} ya vencidos y ${euros(r.despues)} cuando venzan.`}${e.diligencia ? ` Diligencia ${e.diligencia}.` : ''}`,
        puntos: [...(r.enPago > 0 ? [`Parar los pagos ya preparados: ${euros(r.enPago)}`] : []), ...r.filas.filter((f) => f.retener > 0).map((f) => `No pagar ${f.numero ?? 'la factura sin número'}: retener ${euros(f.retener)}`), 'Contestar a la diligencia, aunque no se deba nada', ...(r.retener > 0 ? ['Ingresar lo retenido'] : [])],
      })}>Apuntarme la tarea</Boton></div>
    </>
  )
}

function Sueldo({ c, d, cliente, apuntar, ocupado, guardar }: Bloque & { guardar: (d: DatosCarta) => void }) {
  const e = d.embargo, t = c.trabajador, nomina = t?.nomina ?? null, liquido = d.liquido ?? nomina?.liquido ?? null, pagas = d.pagas ?? 'aparte'
  const quien = t?.nombre ?? e?.deudor ?? 'la persona embargada'
  const r = liquido !== null && c.smi ? retenerSueldo(liquido, c.smi.valor, pagas, e?.importe ?? null) : null
  return (
    <>
      {r && <p className="cmp-frase"><strong>{r.total === 0 ? `No se puede retener nada: ${quien} no pasa de lo protegido.` : `Retener ${euros(r.total)} al mes a ${quien}.`}</strong></p>}
      {t?.baja && t.baja <= c.hoy && <AvisoHecho tono="falta">{quien} dejó la empresa el {fecha(t.baja)}. Hay que contestarlo así.</AvisoHecho>}
      {!t && c.empresa && <p>{e?.deudor_nif ? `No veo a nadie con el NIF ${e.deudor_nif} en su personal. Puede que no trabaje allí, o que no tengas permiso para ver sus nóminas.` : 'Falta el NIF de a quién embargan.'}</p>}
      {liquido === null ? <p>No veo su nómina. Pon el líquido del mes en los datos de la carta y sale la cuenta.</p> : (
        <p>{d.liquido != null ? `Líquido puesto a mano: ${euros(liquido)}.` : `Líquido de ${MES[nomina!.mes - 1]} de ${nomina!.anio}${nomina!.origen === 'cegid' ? ' (Cegid)' : ''}: ${euros(liquido)}.${nomina!.provisional ? ' Esa nómina es provisional.' : ''} Antes de retener, mira el del mes que toca.`}</p>)}
      {!c.smi && <p>Falta el salario mínimo de este año en Sumied: sin él no se puede calcular.</p>}
      <Campo etiqueta="Sus pagas extra">{(p) => (
        <Selector {...p} valor={pagas} disabled={ocupado} alCambiar={(v) => guardar({ ...d, clase: 'sueldo', pagas: v as Pagas })}
          opciones={[{ valor: 'aparte', texto: 'Aparte, y este mes no cobra ninguna' }, { valor: 'con_extra', texto: 'Este mes cobra una' }, { valor: 'prorrateadas', texto: 'Repartidas en cada mes' }]} />)}</Campo>
      {r && c.smi && <>
        {liquido !== null && <DibujoSueldo liquido={liquido} r={r} />}
        <ul className="cmp-lista">
          <li><span className="cmp-linea"><span>Protegido, no se toca</span><span className="cmp-num">{euros(r.protegido)}</span></span></li>
          {r.tramos.map((x) => <li key={x.pct}><span className="cmp-linea"><span>{x.pct} % de {euros(x.base)}</span><span className="cmp-num">{euros(x.retener)}</span></span></li>)}
        </ul>
        {r.tope && <p>La escala daría más, pero la deuda que queda es de {euros(e!.importe)}.</p>}
        <p>Con el salario mínimo de {c.smi.anio}: {euros(c.smi.valor)} al mes ({c.smi.norma}). Escala del artículo 607 de la Ley de Enjuiciamiento Civil.{r.tramos.length > 1 && pagas !== 'aparte' ? ' Con paga extra o prorrateo, los tramos se miden en salarios mínimos de un mes: compruébalo si el organismo da su propio cálculo.' : ''} Si esa persona tiene otro sueldo o pensión, o rebaja por cargas familiares, lo dice la carta y cambia la cuenta. No vale para pensiones de alimentos.</p>
      </>}
      {r && <div className="nbz-botones"><Boton disabled={ocupado} onClick={() => apuntar({
        titulo: `Embargo de sueldo · ${quien} · ${cliente}`, detalle: `Retener ${euros(r.total)} de un líquido de ${euros(liquido)}; protegido ${euros(r.protegido)}.${e?.importe != null ? ` Deuda: ${euros(e.importe)}.` : ''}${e?.diligencia ? ` Diligencia ${e.diligencia}.` : ''}`,
        puntos: ['Contestar a la diligencia', ...(r.total > 0 ? ['Confirmar el cálculo con el líquido del mes', 'Poner la retención en la próxima nómina', 'Ingresar lo retenido cada mes, hasta cubrir la deuda'] : []), 'Avisar al organismo si deja la empresa'],
      })}>Apuntarme la tarea</Boton></div>}
    </>
  )
}
