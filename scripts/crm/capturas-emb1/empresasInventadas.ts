const empresas = [{ id: 'e1', nombre: 'Gestoría Inventada SL' }, { id: 'e2', nombre: 'Asesores de Mentira SL' }]
export const useEmpresas = () => ({ cargando: false, error: null, empresas, activa: empresas[0], elegir: () => undefined, recargar: () => undefined })
export const useEmpresasSiHay = useEmpresas
