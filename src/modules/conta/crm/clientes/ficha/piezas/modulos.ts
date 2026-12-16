// FD1 · Cómo se llama en la barra de sección el módulo dueño de una sección. El núcleo no lleva chip.
const NOMBRE_MODULO: Record<string, string> = { cobros: 'Cobros', laboral: 'Laboral', fiscal: 'Fiscal', renta: 'Renta', despacho: 'Despacho' }
export const chipModulo = (modulo: string): string | null => (modulo === 'nucleo' ? null : (NOMBRE_MODULO[modulo] ?? modulo))
