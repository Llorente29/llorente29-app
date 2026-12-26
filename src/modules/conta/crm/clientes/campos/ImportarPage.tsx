// src/modules/conta/crm/clientes/campos/ImportarPage.tsx
//
// CRM26 · IMPORTAR clientes de un Excel o CSV (módulo 3, PR 5; mapa: «importar Excel/CSV con mapeo y vista previa»).
// Tres pasos: 1) el fichero, 2) a qué campo va cada columna (Sumied lo propone por la cabecera), 3) la vista previa,
// que hace la base con la MISMA función que importa (sin dejar nada), y después importar. Un cliente que ya existe
// (por NIF, correo o teléfono) se COMPLETA: solo lo vacío. Nunca escribe en Bitrix24. En /conta/crm/clientes/importar.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as XLSX from 'xlsx'
import { AlertTriangle, ArrowLeft, CircleCheck, FileSpreadsheet, SlidersHorizontal, Upload, XCircle } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { rutaConta } from '@/config/navegacion'
import { importar, leerCampos } from '@/modules/conta/crm/clientes/campos/api'
import {
  celdaTexto, DESTINO_NOMBRE, destinos, filasParaImportar, fraseFila, NO_IMPORTAR, partir, proponerMapeo, resumenImportar, sumar,
  type FilaResultado, type ResultadoImportar,
} from '@/modules/conta/crm/clientes/campos/modelo'
import { Cabecera, Chip, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import '@/modules/conta/crm/clientes/ficha/ficha.css'
import './campos.css'

const MAX_FILAS = 5000
interface Fichero { nombre: string; hoja: string; cabeceras: string[]; filas: unknown[][] }
type Filtro = 'todas' | 'nuevo' | 'completar' | 'avisos' | 'error'

async function leerFichero(f: File): Promise<Fichero> {
  // Un CSV se lee como texto y sin adivinar tipos: «01/02/2024» es 1 de febrero (no 2 de enero) y los acentos no se rompen.
  const csv = /\.csv$/i.test(f.name) || f.type === 'text/csv'
  const libro = csv ? XLSX.read(await f.text(), { type: 'string', raw: true }) : XLSX.read(await f.arrayBuffer(), { cellDates: true, type: 'array' })
  const hoja = libro.SheetNames[0]
  if (!hoja) throw new Error('El fichero no tiene ninguna hoja.')
  const todo = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[hoja], { header: 1, defval: '', blankrows: false, raw: true })
  if (todo.length < 2) throw new Error('El fichero no trae filas debajo de la de cabeceras.')
  const cabeceras = (todo[0] ?? []).map((c, i) => celdaTexto(c) || `Columna ${i + 1}`)
  const filas = todo.slice(1)
  if (filas.length > MAX_FILAS) throw new Error(`El fichero trae ${filas.length.toLocaleString('es-ES')} filas; como mucho ${MAX_FILAS.toLocaleString('es-ES')} de cada vez. Pártelo en varios.`)
  return { nombre: f.name, hoja, cabeceras, filas }
}

export default function ImportarClientesPage() {
  const { accountId: cuenta } = useCuentaConta()
  const qc = useQueryClient()
  const cfg = useQuery({ queryKey: ['crm', cuenta, 'campos'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerCampos(cuenta!) })
  const [fich, setFich] = useState<Fichero | null>(null)
  const [mapeo, setMapeo] = useState<string[]>([])
  const [res, setRes] = useState<ResultadoImportar | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const campos = useMemo(() => cfg.data?.campos ?? [], [cfg.data])
  const ds = useMemo(() => destinos(campos), [campos])
  const filas = useMemo(() => (fich ? filasParaImportar(fich.filas, mapeo) : []), [fich, mapeo])
  const conNombre = mapeo.includes(DESTINO_NOMBRE)

  const elegir = async (f: File | undefined) => {
    if (!f) return
    setError(null); setRes(null); setFich(null)
    try {
      const x = await leerFichero(f)
      setFich(x)
      setMapeo(proponerMapeo(x.cabeceras, campos))
    } catch (e) {
      setError(`No se ha podido leer «${f.name}»: ${(e as Error).message}`)
    }
  }
  const correr = async (probar: boolean) => {
    if (!fich) return
    setError(null); setOcupado(probar ? 'Preparando la vista previa…' : 'Importando…')
    const rs: ResultadoImportar[] = []
    try {
      const partes = partir(filas, 500)
      for (const [i, p] of partes.entries()) {
        if (partes.length > 1) setOcupado(`${probar ? 'Vista previa' : 'Importando'}: parte ${i + 1} de ${partes.length}…`)
        rs.push(await importar(cuenta!, p, fich.nombre, probar))
      }
      setRes(sumar(rs)); setFiltro('todas')
      if (!probar) await qc.invalidateQueries({ queryKey: ['crm', cuenta] })
    } catch (e) {
      if (!probar && rs.length > 0) {
        // Lo ya importado sí está hecho: se enseña y no se deja volver a empezar desde la parte 1.
        setRes(sumar(rs)); setFiltro('todas')
        await qc.invalidateQueries({ queryKey: ['crm', cuenta] })
        setError(`La importación se ha parado en la parte ${rs.length + 1}: ${(e as Error).message} Las ${rs.length} ${rs.length === 1 ? 'parte anterior ya está importada' : 'partes anteriores ya están importadas'} (abajo ves cuáles); las filas siguientes no. Importa de nuevo solo esas filas.`)
      } else {
        setError(`${probar ? 'No se ha podido hacer la vista previa' : 'La importación no se ha hecho'}: ${(e as Error).message}`)
      }
    } finally {
      setOcupado(null)
    }
  }
  const cambiarMapeo = (col: number, v: string) => {
    setRes(null)
    setMapeo((m) => m.map((x, i) => (i === col ? v : x !== NO_IMPORTAR && x === v ? NO_IMPORTAR : x)))
  }
  const vistas = (res?.detalle ?? []).filter((f: FilaResultado) =>
    filtro === 'todas' || (filtro === 'avisos' ? f.avisos.length > 0 : f.accion === filtro))
  const hecho = res && !res.probar

  return (
    <MarcoCrm actual="clientes">
      <Cabecera titulo="Importar contactos"
        sub="De un Excel (.xlsx, .xls) o un CSV. Primero ves lo que pasará; nada se guarda hasta que pulsas «Importar». Un cliente que ya existe se completa, nunca se duplica ni se pisa."
        derecha={(
          <>
            <Link className="eq-boton" to={rutaConta('crm/clientes/campos')}><SlidersHorizontal size={14} aria-hidden /> Campos de la ficha</Link>
            <Link className="eq-boton crm-solo-menu-antes" to={rutaConta('crm/clientes')}><ArrowLeft size={14} aria-hidden /> Clientes</Link>
          </>
        )} />
      <div className="crm-cuerpo cl cp">
        {cfg.isError && <p className="eq-error" role="alert">{(cfg.error as Error).message}</p>}
        {cfg.data && !cfg.data.administra && <p className="eq-error" role="alert">Importar contactos es del administrador o encargado de la cuenta.</p>}
        {error && <p className="eq-error" role="alert">{error}</p>}

        <section className="crm-tarjeta cp-bloque" aria-label="Fichero">
          <h2 className="cp-titulo">1 · El fichero</h2>
          <label className={`cp-subir${hecho ? ' cp-apagado' : ''}`}>
            <FileSpreadsheet size={22} aria-hidden />
            <span>{fich ? <><b>{fich.nombre}</b> · hoja «{fich.hoja}» · {fich.filas.length.toLocaleString('es-ES')} filas</> : 'Elige un Excel o un CSV con una fila de cabeceras'}</span>
            <input type="file" accept=".xlsx,.xls,.csv,text/csv" aria-label="Fichero para importar" disabled={!!ocupado || !cfg.data}
              onChange={(e) => { void elegir(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          {cfg.data && campos.length === 0 && (
            <p className="fc-tenue">Tu cuenta aún no tiene campos propios: solo se importarán nombre y NIF. <Link className="cl-enlace" to={rutaConta('crm/clientes/campos')}>Elige tu sector</Link> antes si quieres más.</p>
          )}
        </section>

        {fich && (
          <section className="crm-tarjeta cp-bloque" aria-label="Columnas">
            <h2 className="cp-titulo">2 · A qué va cada columna</h2>
            <p className="fc-tenue">Sumied lo propone por la cabecera; cámbialo si no acierta. Correo y teléfono también sirven para encontrar a quien ya es cliente.</p>
            <table className="cp-mapeo">
              <thead><tr><th>Columna del fichero</th><th>Ejemplos</th><th>Va a</th></tr></thead>
              <tbody>
                {fich.cabeceras.map((cab, col) => (
                  <tr key={col}>
                    <td><b>{cab}</b></td>
                    <td className="fc-tenue">{fich.filas.slice(0, 3).map((f) => celdaTexto(f[col])).filter(Boolean).join(' · ') || '—'}</td>
                    <td>
                      <select className="fc-esc-campo" value={mapeo[col] ?? NO_IMPORTAR} disabled={!!ocupado || !!hecho} aria-label={`Destino de ${cab}`}
                        onChange={(e) => cambiarMapeo(col, e.target.value)}>
                        {ds.map((d) => <option key={d.valor} value={d.valor}>{d.nombre}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!conNombre && <p className="eq-error" role="alert">Falta la columna del nombre: elige cuál es «Nombre o razón social».</p>}
            {!hecho && (
              <div className="bd-botones">
                <button type="button" className="eq-boton eq-boton-accion" disabled={!conNombre || !!ocupado || !filas.length || !cfg.data?.administra} onClick={() => void correr(true)}>
                  Ver la vista previa de {filas.length.toLocaleString('es-ES')} filas
                </button>
              </div>
            )}
          </section>
        )}

        {ocupado && <p className="fc-tenue" role="status">{ocupado}</p>}

        {res && (
          <section className="crm-tarjeta cp-bloque" aria-label={res.probar ? 'Vista previa' : 'Resultado'}>
            <h2 className="cp-titulo">{res.probar ? '3 · Vista previa (aún no se ha guardado nada)' : 'Hecho'}</h2>
            <p className={res.probar ? 'bd-vista' : 'cp-ok'} role="status">{resumenImportar(res)}{hecho ? ' Cada uno lleva una nota en su ficha con el fichero del que viene.' : ''}</p>
            <div className="cl-filtros" role="tablist" aria-label="Filtrar filas">
              {([['todas', 'Todas', res.detalle.length], ['nuevo', 'Nuevos', res.nuevos], ['completar', 'Ya clientes', res.completados],
                 ['avisos', 'Con avisos', res.avisos], ['error', 'No se importan', res.errores]] as [Filtro, string, number][]).map(([k, t, n]) => (
                <button key={k} type="button" role="tab" aria-selected={filtro === k} className="eq-pestana" onClick={() => setFiltro(k)}>
                  {t} <span className="eq-num">{n.toLocaleString('es-ES')}</span>
                </button>
              ))}
            </div>
            <ul className="cp-resultado">
              {vistas.slice(0, 300).map((f) => (
                <li key={f.n}>
                  <span className="cp-n">Fila {f.n}</span>
                  {f.accion === 'error' ? <XCircle size={15} className="cp-rojo" aria-hidden /> : f.avisos.length ? <AlertTriangle size={15} className="cp-ambar" aria-hidden /> : <CircleCheck size={15} className="cp-verde" aria-hidden />}
                  <span className="cp-res-nombre">
                    {hecho && f.party_id ? <Link className="cl-enlace" to={rutaConta(`crm/clientes/${f.party_id}`)}>{f.nombre}</Link> : <b>{f.nombre ?? 'Sin nombre'}</b>}
                    <Chip tono={f.accion === 'nuevo' ? 'verde' : f.accion === 'completar' ? 'azul' : 'rojo'}>{f.accion === 'nuevo' ? 'Nuevo' : f.accion === 'completar' ? 'Ya cliente' : 'No se importa'}</Chip>
                  </span>
                  <span className="cp-frase">{fraseFila(f, res.probar)}{f.avisos.map((a) => <span key={a} className="cp-aviso">{a}</span>)}</span>
                </li>
              ))}
            </ul>
            {vistas.length > 300 && <p className="fc-tenue">Se enseñan 300 de {vistas.length.toLocaleString('es-ES')}. Filtra para ver el resto.</p>}
            {res.probar ? (
              <div className="bd-botones">
                <button type="button" className="eq-boton eq-boton-accion" disabled={!!ocupado || res.nuevos + res.completados === 0} onClick={() => void correr(false)}>
                  <Upload size={14} aria-hidden /> Importar {(res.nuevos + res.completados).toLocaleString('es-ES')} {res.nuevos + res.completados === 1 ? 'cliente' : 'clientes'}
                </button>
                <span className="fc-tenue">Las filas que no se importan se quedan fuera. Si arreglas el fichero y lo importas otra vez, quien ya tiene NIF, correo o teléfono se reconoce; las filas solo con nombre se darían de alta de nuevo, así que importa solo las arregladas.</span>
              </div>
            ) : (
              <div className="bd-botones">
                <Link className="eq-boton eq-boton-accion" to={rutaConta('crm/clientes')}>Ver los clientes</Link>
                <button type="button" className="eq-boton" onClick={() => { setFich(null); setRes(null); setMapeo([]) }}>Importar otro fichero</button>
              </div>
            )}
          </section>
        )}
      </div>
    </MarcoCrm>
  )
}
