const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { cargarDatosEmpresa, obtenerMovimientos } = require('./empresaLoader')

const distPath = path.join(__dirname, '../dist')
const publicPath = app.isPackaged ? distPath : path.join(distPath, '../public')
const isDev = process.env.VITE_DEV_SERVER_URL !== undefined

let win: any = null

function createWindow() {
  win = new BrowserWindow({
    title: 'Generador de Recibos Memory',
    icon: path.join(publicPath, 'icon.ico'),
    width: 1280,
    height: 850,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: true
    },
  })

  win.setMenu(null)

  // Abrir DevTools solo en desarrollo para debugging
  if (isDev) {
    win.webContents.openDevTools()
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(distPath, 'index.html'))
  }
}

async function generarPdfReciboEnUnaPagina(webContents: any): Promise<Buffer> {
  const estiloOriginal = await webContents.executeJavaScript(`(() => {
    const recibo = document.getElementById('area-recibo')
    if (!recibo) return null

    const estilo = recibo.getAttribute('style')
    recibo.style.setProperty('width', '756px', 'important')
    recibo.style.setProperty('max-width', '756px', 'important')
    recibo.style.setProperty('padding', '0', 'important')
    recibo.style.setProperty('margin', '0', 'important')
    recibo.style.setProperty('border', '0', 'important')
    recibo.style.setProperty('box-shadow', 'none', 'important')
    recibo.style.setProperty('zoom', '1', 'important')

    const alto = recibo.getBoundingClientRect().height
    const escala = Math.min(1, 1020 / Math.max(alto, 1))
    recibo.style.setProperty('zoom', String(escala), 'important')
    return estilo
  })()`)

  try {
    return await webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: 0.2, bottom: 0.2, left: 0.2, right: 0.2 }
    })
  } finally {
    if (estiloOriginal !== null) {
      await webContents.executeJavaScript(`(() => {
        const recibo = document.getElementById('area-recibo')
        if (recibo) recibo.setAttribute('style', ${JSON.stringify(estiloOriginal)})
      })()`)
    }
  }
}

ipcMain.handle('dialog:seleccionarCarpeta', async () => {
  if (!win) return null
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Seleccionar Carpeta de la Empresa en Memory',
    properties: ['openDirectory']
  })
  if (canceled || filePaths.length === 0) return null
  return filePaths[0]
})

ipcMain.handle('empresa:cargarDatos', async (_: any, rutaCarpeta: string) => {
  try {
    return { exito: true, ...cargarDatosEmpresa(rutaCarpeta) }
  } catch (error: any) {
    return { exito: false, error: error.message }
  }
})

ipcMain.handle('empresa:obtenerMovimientos', async (_: any, { rutaCarpeta, idLiquidacion }: { rutaCarpeta: string; idLiquidacion: number }) => {
  try {
    return { exito: true, movimientos: obtenerMovimientos(rutaCarpeta, idLiquidacion) }
  } catch (error: any) {
    return { exito: false, error: error.message }
  }
})

ipcMain.handle('perfiles:obtener', async () => {
  const carpetas = [process.env.PORTABLE_EXECUTABLE_DIR, isDev ? process.cwd() : '', path.dirname(app.getPath('exe')), app.getPath('userData')]
    .filter((carpeta): carpeta is string => !!carpeta)
  for (const carpeta of carpetas) {
    const ruta = path.join(carpeta, 'perfiles.json')
    if (!fs.existsSync(ruta)) continue
    try {
      const contenido = JSON.parse(fs.readFileSync(ruta, 'utf8').replace(/^\uFEFF/, ''))
      const perfiles = Array.isArray(contenido) ? contenido : contenido?.perfiles
      if (!Array.isArray(perfiles)) throw new Error('el archivo no tiene la lista "perfiles"')
      return { exito: true, ruta, perfiles }
    } catch (error: any) {
      return { exito: false, ruta, perfiles: [], error: error.message }
    }
  }
  return { exito: true, ruta: null, perfiles: [] }
})

ipcMain.handle('recibo:guardarPdf', async (event: any, nombreSugerido: string) => {
  if (!win) return false
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Guardar Recibo de Sueldo',
    defaultPath: nombreSugerido,
    filters: [{ name: 'Documentos PDF', extensions: ['pdf'] }]
  })
  if (canceled || !filePath) return false

  try {
    const data = await generarPdfReciboEnUnaPagina(event.sender)
    fs.writeFileSync(filePath, data)
    return true
  } catch (error) {
    return false
  }
})

ipcMain.handle('dialog:seleccionarCarpetaDestino', async () => {
  if (!win) return null
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Seleccionar Carpeta para Guardar Recibos en Lote',
    properties: ['openDirectory']
  })
  if (canceled || filePaths.length === 0) return null
  return filePaths[0]
})

ipcMain.handle('recibo:guardarPdfSilencioso', async (event: any, { rutaDestino, nombreArchivo }: { rutaDestino: string; nombreArchivo: string }) => {
  try {
    const rutaCompleta = path.join(rutaDestino, nombreArchivo)
    const data = await generarPdfReciboEnUnaPagina(event.sender)
    fs.writeFileSync(rutaCompleta, data)
    return true
  } catch (error) {
    return false
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})

app.whenReady().then(createWindow)
