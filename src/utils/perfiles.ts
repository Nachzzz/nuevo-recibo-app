export interface ValoresPorDefectoPerfil {
  incluirScvo: boolean
  incluirSeguroCCT: boolean
  valorSeguroCCT: number
  incluirArt: boolean
  incluirSIPA: boolean
  incluirObraSocialPatronal: boolean
  incluirSeguroAsimra: boolean
  valorSeguroAsimra: number
  incluirFFEP: boolean
  valorFFEP: number
}

export interface PerfilEmpresa {
  id: string
  nombre: string
  cuits: string[]
  legajosAsimra: number[]
  legajosAporteSolidario: number[]
  noRemunerativos: {
    rangos: [number, number][]
    codigos: number[]
  }
  etiquetasDescuentos: Record<string, string>
  valoresPorDefecto: ValoresPorDefectoPerfil
}

export type PerfilEmpresaParcial = Partial<Omit<PerfilEmpresa, 'noRemunerativos' | 'valoresPorDefecto'>> & {
  noRemunerativos?: Partial<PerfilEmpresa['noRemunerativos']>
  valoresPorDefecto?: Partial<ValoresPorDefectoPerfil>
}

export const PERFIL_BASE: PerfilEmpresa = {
  id: 'base',
  nombre: 'General',
  cuits: [],
  legajosAsimra: [8, 11, 24, 60],
  legajosAporteSolidario: [70, 74],
  noRemunerativos: {
    rangos: [[2200, 2299], [500, 599]],
    codigos: [512, 514],
  },
  etiquetasDescuentos: {
    '7050': 'Sindicato 2%',
    '5001': 'Jubilación',
    '5003': 'Jubilación',
    '5005': 'Ley 19032',
    '5006': 'Ley 19032',
    '5007': 'Ley 23660 Fam Adic',
    '5020': 'Obra Social',
    '5022': 'Obra Social',
    '7004': 'Seguro ASIMRA',
  },
  valoresPorDefecto: {
    incluirScvo: true,
    incluirSeguroCCT: true,
    valorSeguroCCT: 8045.65,
    incluirArt: true,
    incluirSIPA: true,
    incluirObraSocialPatronal: true,
    incluirSeguroAsimra: false,
    valorSeguroAsimra: 8648,
    incluirFFEP: false,
    valorFFEP: 1935,
  },
}

export const normalizarCuit = (valor: any): string => String(valor ?? '').replace(/\D/g, '')

export const obtenerCuitEmpresa = (empresa: any): string =>
  normalizarCuit(
    empresa?.EM_CUIT || empresa?.CUIT || empresa?.EM_RUC || empresa?.PR_CUIT || empresa?.EMP_CUIT ||
    empresa?.EM_RUT || empresa?.EM_NROCUI || empresa?.EM_IDENTIF || ''
  )

const listaNumeros = (valor: any, porDefecto: number[]): number[] =>
  Array.isArray(valor) ? valor.map(Number).filter(Number.isFinite) : porDefecto

export const validarPerfiles = (perfiles: any[]): string[] => {
  const errores: string[] = []
  const cuitsVistos = new Map<string, string>()
  perfiles.forEach((perfil, indice) => {
    const nombre = perfil?.nombre || perfil?.id || `#${indice + 1}`
    if (!perfil || typeof perfil !== 'object') {
      errores.push(`Perfil ${nombre}: no es un objeto`)
      return
    }
    if (!perfil.id) errores.push(`Perfil ${nombre}: falta "id"`)
    const cuits = Array.isArray(perfil.cuits) ? perfil.cuits.map(normalizarCuit) : []
    if (cuits.length === 0) errores.push(`Perfil ${nombre}: falta "cuits"`)
    cuits.forEach((cuit: string) => {
      if (cuit.length !== 11) errores.push(`Perfil ${nombre}: CUIT inválido (${cuit})`)
      const otro = cuitsVistos.get(cuit)
      if (otro) errores.push(`El CUIT ${cuit} está en los perfiles ${otro} y ${nombre}`)
      cuitsVistos.set(cuit, nombre)
    })
  })
  return errores
}

export const resolverPerfil = (cuitEmpresa: any, perfiles: PerfilEmpresaParcial[] = []): PerfilEmpresa => {
  const cuit = normalizarCuit(cuitEmpresa)
  const perfil = cuit
    ? perfiles.find((p) => Array.isArray(p?.cuits) && p.cuits.map(normalizarCuit).includes(cuit))
    : undefined
  if (!perfil) return PERFIL_BASE

  return {
    id: String(perfil.id || 'sin-id'),
    nombre: String(perfil.nombre || perfil.id || 'Sin nombre'),
    cuits: perfil.cuits || [],
    legajosAsimra: listaNumeros(perfil.legajosAsimra, PERFIL_BASE.legajosAsimra),
    legajosAporteSolidario: listaNumeros(perfil.legajosAporteSolidario, PERFIL_BASE.legajosAporteSolidario),
    noRemunerativos: {
      rangos: Array.isArray(perfil.noRemunerativos?.rangos)
        ? perfil.noRemunerativos!.rangos.map((r) => [Number(r[0]), Number(r[1])] as [number, number])
        : PERFIL_BASE.noRemunerativos.rangos,
      codigos: listaNumeros(perfil.noRemunerativos?.codigos, PERFIL_BASE.noRemunerativos.codigos),
    },
    etiquetasDescuentos: { ...PERFIL_BASE.etiquetasDescuentos, ...(perfil.etiquetasDescuentos || {}) },
    valoresPorDefecto: { ...PERFIL_BASE.valoresPorDefecto, ...(perfil.valoresPorDefecto || {}) },
  }
}
