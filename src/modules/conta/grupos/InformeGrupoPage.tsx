// src/modules/conta/grupos/InformeGrupoPage.tsx
//
// GRE1 · Los informes de un grupo de empresas (Julio, 26/12): una columna por empresa, «Entre ellas» y «Grupo», en cuatro vistas. Se entra por
// Clientes › Informes del grupo (se elige el grupo) y por Contabilidad › Informes del grupo (el de la empresa abierta). Las cuentas, en
// informeGrupo.ts. Es un informe de gestión: no son las cuentas consolidadas, y se dice.

import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { Boton } from '@/modules/conta/diseno'
import { ComprobacionInforme, ControlesInforme, FiltroSelector, TablaInforme, VistaInforme } from '@/modules/conta/diseno/plantillas'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { excelHojas, pdfTabla, type FilaTabla } from '@/modules/conta/libros/exportar'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { leerLineas, leerMapeo } from '@/modules/conta/services/librosService'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { leerGrupos, leerIva, leerSaldos, type EmpresaDeGrupo, type Grupo } from './api'
import {
  bancoDelGrupo, estadoDelGrupo, fechasDelInforme, ivaDelGrupo, loQueNoCasa, modeloComun, nombreCorto, trimestresDelInforme,
  type EmpresaConSaldos, type EstadoGrupo, type FilaGrupo, type IvaEmpresa, type NoCasa, type TablaGrupo, type Vista,
} from './informeGrupo'
import './grupos.css'

const VISTAS: readonly { id: Vista; nombre: string }[] = [
  { id: 'resultados', nombre: 'Resultados' }, { id: 'balance', nombre: 'Balance' }, { id: 'banco', nombre: 'Banco, cobros y pagos' }, { id: 'iva', nombre: 'IVA' },
]
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const GESTION = 'Es un informe de gestión: no son las cuentas consolidadas oficiales.'
const ENTRE = '«Entre ellas» quita lo que se facturan y lo que se deben unas a otras, para no contarlo dos veces. No quita préstamos, cuentas corrientes ni participaciones entre ellas.'
const razon = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function InformeGrupoPage({ deLaEmpresa = false }: { deLaEmpresa?: boolean }) {
  const abierta = useEmpresasSiHay()?.activa ?? null
  const [busca, setBusca] = useSearchParams()
  const d = useLeer(leerGrupos, 'grupos')
  const grupos = (d.datos?.grupos ?? []).filter((g) => (deLaEmpresa ? g.empresas.some((e) => e.id === abierta?.id) : true))
  const grupo = grupos.find((g) => g.id === busca.get('grupo')) ?? grupos[0] ?? null
  const elegir = (id: string) => setBusca((p) => { const n = new URLSearchParams(p); n.set('grupo', id); return n }, { replace: true })
  const aGrupos = <Link to={rutaConta(CONTA.rutas.grupos)}>Grupos de empresas</Link>

  if (d.error || !d.datos || !grupo) {
    return (
      <section className="cxl-pagina gr" aria-label="Informes del grupo">
        <EncabezadoPagina titulo="Informes del grupo" />
        {d.error ? <ErrorConReintento mensaje={d.error} reintentar={d.recargar} /> : !d.datos ? <TarjetaCargando />
          : <p className="gr-caja">{deLaEmpresa ? <>{abierta?.nombre ?? 'Esta empresa'} no está en ningún grupo. Se mete en {aGrupos}.</> : <>Todavía no hay ningún grupo. Créalo en {aGrupos}.</>}</p>}
      </section>
    )
  }
  return <Informe key={grupo.id} grupo={grupo} otros={grupos} elegir={elegir} aGrupos={aGrupos} />
}

type Leida<T> = { empresa: EmpresaDeGrupo; datos: T | null; error: string | null }
/** Una empresa que falla no deja sin informe a las demás: su columna falta y se dice por qué. */
const deCadaUna = <T,>(empresas: readonly EmpresaDeGrupo[], leer: (e: EmpresaDeGrupo) => Promise<T>): Promise<Leida<T>[]> =>
  Promise.all(empresas.map((empresa) => leer(empresa).then((datos) => ({ empresa, datos, error: null }), (e: unknown) => ({ empresa, datos: null, error: razon(e) }))))

function Informe({ grupo, otros, elegir, aGrupos }: { grupo: Grupo; otros: readonly Grupo[]; elegir: (id: string) => void; aGrupos: ReactNode }) {
  const hoy = hoyEnMadrid()
  const fechas = fechasDelInforme(hoy)
  const trimestres = trimestresDelInforme(hoy)
  const [vista, setVista] = useState<Vista>('resultados')
  const [fecha, setFecha] = useState(fechas[0])
  const [trim, setTrim] = useState(0)
  const [aviso, setAviso] = useState<string | null>(null)
  // Las cuentas se leen al entrar; el I.V.A., la primera vez que se abre su vista. Ir y volver no vuelve a leer.
  const [abrioIva, setAbrioIva] = useState(false)
  const { ejercicio, trimestre } = trimestres[trim]

  const visibles = grupo.empresas.filter((e) => e.ve)
  const conPlan = visibles.filter((e) => !e.estimacion)
  const clave = grupo.empresas.map((e) => `${e.id}${e.ve ? 1 : 0}`).join()
  const conta = useLeer(async () => {
    const leidas = await deCadaUna(conPlan, (e) => leerSaldos(grupo.id, e, fecha))
    const empresas = leidas.flatMap((x) => (x.datos ? [x.datos] : []))
    const modelo = modeloComun(empresas)
    const deEstado = async (est: 'balance' | 'pyg') => ({ lineas: await leerLineas(modelo, est), serie: (await leerMapeo(empresas[0].id, modelo, est)).serie })
    const [bal, pyg] = empresas.length ? await Promise.all([deEstado('balance'), deEstado('pyg')]) : [null, null]
    return { leidas, empresas, balance: bal && estadoDelGrupo('balance', modelo, bal.lineas, bal.serie, empresas), pyg: pyg && estadoDelGrupo('pyg', modelo, pyg.lineas, pyg.serie, empresas), noCasa: loQueNoCasa(empresas) }
  }, `${clave}:${fecha}`)
  const iva = useLeer(!abrioIva ? null : () => deCadaUna(visibles, (e) => leerIva(grupo.id, e.id, ejercicio, trimestre)), `${abrioIva}:${clave}:${ejercicio}:${trimestre}`)

  const esIva = vista === 'iva'
  const leido = esIva ? iva : conta
  const conCifra = (iva.datos ?? []).filter((x): x is Leida<IvaEmpresa> & { datos: IvaEmpresa } => x.datos !== null && x.datos.estado !== 'simplificado' && x.datos.estado !== 'sin_permiso')
  const columnas = esIva ? conCifra.map((x) => x.empresa) : (conta.datos?.empresas ?? [])
  const estado: EstadoGrupo | null = vista === 'balance' ? conta.datos?.balance ?? null : vista === 'resultados' ? conta.datos?.pyg ?? null : null
  const tablas: TablaGrupo[] = esIva ? (iva.datos ? [ivaDelGrupo(conCifra.map((x) => x.datos))] : [])
    : vista === 'banco' ? (conta.datos?.empresas.length ? [bancoDelGrupo(conta.datos.empresas)] : []) : estado?.tablas ?? []
  const cabecera = [...columnas.map((e) => nombreCorto(e.nombre)), ...(esIva ? [] : ['Entre ellas']), 'Grupo']
  const valores = (f: FilaGrupo): (number | null)[] => [...f.empresas, ...(f.entre === null ? [] : [f.entre === 0 ? null : f.entre]), f.grupo]
  const cuando = esIva ? `${trimestre}.º trimestre de ${ejercicio}` : vista === 'resultados' ? `Del 01/01/${fecha.slice(0, 4)} al ${ddmm(fecha)}` : `A ${ddmm(fecha)}`
  const hay = columnas.length > 0 && tablas.length > 0

  const faltan = grupo.empresas.flatMap((e) => {
    if (!e.ve) return [`${e.nombre}: no tienes permiso para ver sus cifras.`]
    if (!esIva && e.estimacion) return [`${e.nombre}: es un autónomo y no lleva balance. Aquí solo sale en IVA.`]
    const x = (esIva ? iva.datos : conta.datos?.leidas)?.find((y) => y.empresa.id === e.id)
    if (x?.error) return [`${e.nombre}: no se ha podido leer. ${x.error}`]
    const est = esIva ? (x as Leida<IvaEmpresa> | undefined)?.datos?.estado : undefined
    if (est === 'simplificado') return [`${e.nombre}: está en el régimen simplificado, y su IVA no se calcula con sus facturas.`]
    if (est === 'sin_permiso') return [`${e.nombre}: para ver sus impuestos hay que ser administrador o encargado y tener abierta su cuenta o la del despacho.`]
    return []
  })
  const notas = esIva ? notasDelIva(conCifra) : conta.datos ? notasDeCuentas(conta.datos.empresas, estado, fecha) : []

  const nombre = `${grupo.nombre} - ${VISTAS.find((v) => v.id === vista)!.nombre} - ${esIva ? `${trimestre}T ${ejercicio}` : fecha}`.replace(/[\\/:*?"<>|]/g, '-')
  const exportar = (como: 'excel' | 'pdf') => {
    const cab = ['', ...cabecera]
    const filas = (t: TablaGrupo): FilaTabla[] => t.filas.map((f) => [`${'  '.repeat(Math.max(0, f.nivel - 1))}${f.texto}`, ...valores(f)])
    const falta = faltan.map((x) => `No está en la suma: ${x}`)
    const pie = [esIva ? 'Cada empresa presenta su propio 303: aquí solo se ven juntas.' : ENTRE, GESTION, ...falta, ...(!esIva && conta.datos ? conta.datos.noCasa.map(fraseNoCasa) : [])]
    const ok = como === 'excel'
      ? excelHojas(`${nombre}.xlsx`, [{ nombre: VISTAS.find((v) => v.id === vista)!.nombre, filas: [[grupo.nombre], [cuando], [], ...tablas.flatMap((t) => [[t.titulo, ...cabecera], ...filas(t), []]), ...pie.map((x) => [x])] }])
      : pdfTabla(`${nombre}.pdf`, grupo.nombre, `${VISTAS.find((v) => v.id === vista)!.nombre} · ${cuando}`, cab.map((c) => cortar(c, cab.length)),
          tablas.flatMap((t) => (tablas.length > 1 ? [[t.titulo.toUpperCase()], ...filas(t), []] : filas(t))), undefined, pie.join(' '))
    setAviso(ok ? `Bajado: ${nombre}.${como === 'excel' ? 'xlsx' : 'pdf'}, con ${columnas.length} ${columnas.length === 1 ? 'empresa' : 'empresas'}.` : 'No había nada que bajar.')
  }

  return (
    <section className="cxl-pagina gr" aria-label="Informes del grupo">
      <EncabezadoPagina titulo="Informes del grupo" frase={`${grupo.nombre}: ${grupo.empresas.map((e) => nombreCorto(e.nombre)).join(', ') || 'sin empresas'}.`}
        secundarios={<><Boton icono="descargar" disabled={!hay} onClick={() => exportar('excel')}>Excel</Boton><Boton disabled={!hay} onClick={() => exportar('pdf')}>PDF</Boton></>} />
      <ControlesInforme>
        {otros.length > 1 && <FiltroSelector etiqueta="Grupo" valor={grupo.id} alCambiar={elegir} opciones={otros.map((g) => ({ valor: g.id, texto: g.nombre }))} />}
        {esIva
          ? <FiltroSelector etiqueta="Trimestre" valor={String(trim)} alCambiar={(v) => setTrim(Number(v))} opciones={trimestres.map((t, i) => ({ valor: String(i), texto: `${t.trimestre}T ${t.ejercicio}` }))} />
          : <FiltroSelector etiqueta={vista === 'resultados' ? 'Hasta' : 'A fecha'} valor={fecha} alCambiar={setFecha} opciones={fechas.map((f) => ({ valor: f, texto: ddmm(f) }))} />}
        <VistaInforme etiqueta="Qué informe" vistas={VISTAS} actual={vista} alCambiar={(v) => { setVista(v); setAviso(null); if (v === 'iva') setAbrioIva(true) }} />
      </ControlesInforme>
      {aviso && <p className="gr-aviso" data-tono="bien" role="status">{aviso}</p>}
      {leido.error && <ErrorConReintento mensaje={leido.error} reintentar={leido.recargar} />}
      {!leido.error && !leido.datos && <TarjetaCargando />}
      {leido.datos && (
        <>
          {grupo.empresas.length < 2 && <p className="gr-caja">Para ver informes juntos hacen falta al menos dos empresas. Se marcan en {aGrupos}.</p>}
          {faltan.length > 0 && <Lista titulo="No están en la suma" cosas={faltan} />}
          {!esIva && hay && <Casan noCasa={conta.datos?.noCasa ?? []} descuadre={vista === 'balance' ? estado?.descuadreGrupo ?? 0 : 0} varias={columnas.length > 1} />}
          {hay && tablas.map((t) => (
            <div key={t.titulo} className="gr-tabla">
              <TablaInforme etiqueta={t.titulo} concepto={t.titulo} columnas={cabecera}
                lineas={t.filas.map((f) => ({ id: f.id, calle: f.texto, total: f.total, nivel: f.nivel, valores: valores(f).map((v) => (v === null ? '' : eurosExactos(v))) }))} />
            </div>
          ))}
          {!hay && <p className="gr-caja">No hay ninguna empresa con cifras para este informe.</p>}
          {notas.length > 0 && <Lista titulo="Para tener en cuenta" cosas={notas} />}
          <p className="gr-nota">{esIva ? 'Cada empresa presenta su propio 303: aquí solo se ven juntas. ' : `${ENTRE} `}{GESTION}</p>
        </>
      )}
    </section>
  )
}

/** Los títulos del PDF no saltan de línea: se cortan a lo que cabe. */
const cortar = (t: string, columnas: number) => { const n = Math.max(7, Math.floor((columnas > 5 ? 76 : 50) / Math.max(1, columnas - 1))); return t.length > n ? `${t.slice(0, n - 1)}…` : t }

const fraseNoCasa = (n: NoCasa): string => n.que === 'facturas'
  ? `${nombreCorto(n.de)} ha facturado ${eurosExactos(n.una)} a ${nombreCorto(n.con)}, que tiene de gasto con ella ${eurosExactos(n.otra)}.`
  : `Según ${nombreCorto(n.de)}, ${nombreCorto(n.con)} le debe ${eurosExactos(n.una)}; según ${nombreCorto(n.con)}, ${eurosExactos(n.otra)}.`

function Casan({ noCasa, descuadre, varias }: { noCasa: readonly NoCasa[]; descuadre: number; varias: boolean }) {
  if (!varias) return null
  if (noCasa.length === 0 && descuadre === 0) return <ComprobacionInforme cuadra etiqueta="Lo que tienen entre ellas"><strong>Casan.</strong> Lo que una ha apuntado con otra es lo mismo que tiene la otra.</ComprobacionInforme>
  return (
    <>
      <ComprobacionInforme cuadra={false} etiqueta="Lo que tienen entre ellas">
        <strong>No casan.</strong> Lo que una ha apuntado con otra no es lo mismo que tiene la otra{descuadre !== 0 ? `, y el balance del grupo descuadra ${eurosExactos(Math.abs(descuadre))}` : ''}.
      </ComprobacionInforme>
      {noCasa.length > 0 && <ul className="gr-nocasa">{noCasa.map((n) => <li key={`${n.que}${n.de}${n.con}`}>{fraseNoCasa(n)}</li>)}</ul>}
    </>
  )
}

function Lista({ titulo, cosas }: { titulo: string; cosas: readonly string[] }) {
  return <div className="gr-caja gr-cosas" role="note" aria-label={titulo}><strong>{titulo}</strong><ul>{cosas.map((c) => <li key={c}>{c}</li>)}</ul></div>
}

function notasDelIva(datos: readonly { empresa: EmpresaDeGrupo; datos: IvaEmpresa }[]): string[] {
  const dichas = { presentado: 'es el 303 presentado', en_parte: 'una parte es de sus 303 presentados y el resto, de sus libros', libros: 'sale de sus libros: el 303 no consta presentado' } as const
  return datos.flatMap((x) => (x.datos.estado in dichas ? [`${x.empresa.nombre}: ${dichas[x.datos.estado as keyof typeof dichas]}.`] : []))
}

function notasDeCuentas(empresas: readonly EmpresaConSaldos[], estado: EstadoGrupo | null, fecha: string): string[] {
  return [
    ...empresas.flatMap((e) => (e.saldos.length === 0 ? [`${e.nombre}: no tiene contabilidad en Sumied hasta el ${ddmm(fecha)}, y su columna sale a cero.`] : [])),
    ...empresas.flatMap((e) => (!e.ejercicio ? [`${e.nombre}: no tiene ejercicio en Sumied a ${ddmm(fecha)}.`]
      : !e.ejercicio.inicio.endsWith('-01-01') ? [`${e.nombre}: su ejercicio empieza el ${ddmm(e.ejercicio.inicio)}, y su columna va desde ese día.`] : [])),
    ...empresas.flatMap((e) => (e.mezclados > 0 ? [`${e.nombre}: ${e.mezclados === 1 ? 'un asiento lleva' : `${e.mezclados} asientos llevan`} a la vez a una empresa del grupo y a otro tercero. Sus ventas o gastos no se han quitado en «Entre ellas».`] : [])),
    ...(estado?.descuadres ?? []).map((d) => `${d.empresa}: su balance no cuadra por ${eurosExactos(Math.abs(d.diferencia))}.`),
    ...(estado?.sinSitio ?? []).map((s) => `${s.empresa}: ${s.cuentas.length === 1 ? 'la cuenta' : 'las cuentas'} ${s.cuentas.join(', ')} no ${s.cuentas.length === 1 ? 'tiene' : 'tienen'} línea en el modelo y no ${s.cuentas.length === 1 ? 'está' : 'están'} en el informe.`),
  ]
}
