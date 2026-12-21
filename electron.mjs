import { app, BrowserWindow, dialog, Menu, session } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { start } from './app.mjs'
import { home, token, win } from './core.mjs'
import { statuses, shutdown } from './switches.mjs'

let window,
  server,
  closing = false
const mac = process.platform === 'darwin'
function show() {
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}
function quit(e) {
  if (closing) return
  if (server?.busy()) {
    e.preventDefault()
    dialog.showErrorBox(
      'OpenModel is busy',
      'Wait for the current app change to finish before quitting.',
    )
    return
  }
  if (Object.values(statuses()).some((s) => s.on)) {
    const choice = dialog.showMessageBoxSync(window, {
      type: 'question',
      buttons: ['Keep running', 'Restore and quit'],
      defaultId: 0,
      cancelId: 0,
      message: 'Restore your usual agent settings?',
      detail:
        'Restart open agents after OpenModel quits. Minimize this window instead to keep overrides active.',
    })
    if (choice !== 1) {
      e.preventDefault()
      return
    }
  }
  try {
    shutdown()
  } catch (err) {
    e.preventDefault()
    dialog.showErrorBox('Could not restore an override', err.message)
    return
  }
  closing = true
  server?.close()
}
async function setup() {
  const folderFile = path.join(app.getPath('userData'), 'workspace.txt')
  const saved = fs.existsSync(folderFile) ? fs.readFileSync(folderFile, 'utf8') : home
  const secret = token()
  const cli = app.isPackaged
    ? [path.join(process.resourcesPath, 'bin', win ? 'openmodel.exe' : 'openmodel')]
    : [win ? 'node.exe' : 'node', path.join(app.getAppPath(), 'openmodel.mjs')]
  if (app.isPackaged && !fs.existsSync(cli[0]))
    throw Error('The bundled command-line launcher is missing.')
  server = await start(false, {
    secret,
    cli,
    folder: fs.existsSync(saved) ? saved : home,
    pickFolder: async (defaultPath) => {
      const { filePaths, canceled } = await dialog.showOpenDialog(window, {
        title: 'Choose the agent working folder',
        defaultPath,
        properties: ['openDirectory'],
      })
      if (canceled) return
      fs.writeFileSync(folderFile, filePaths[0], { mode: 0o600 })
      return filePaths[0]
    },
    quit: () => app.quit(),
  })
  const isolated = session.fromPartition('openmodel-' + token())
  isolated.setPermissionRequestHandler((_contents, _permission, done) => done(false))
  isolated.setPermissionCheckHandler(() => false)
  isolated.webRequest.onBeforeSendHeaders((req, done) => {
    if (!req.url.startsWith(server.url + '/')) return done({ cancel: true })
    done({ requestHeaders: { ...req.requestHeaders, 'X-OpenModel-App': secret } })
  })
  window = new BrowserWindow({
    width: 1050,
    height: 840,
    minWidth: 620,
    minHeight: 580,
    backgroundColor: '#fcfcfb',
    title: 'OpenModel',
    show: false,
    autoHideMenuBar: !mac,
    icon: path.join(app.getAppPath(), 'icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      session: isolated,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (e) => e.preventDefault())
  window.on('close', quit)
  window.once('ready-to-show', show)
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac ? [{ role: 'appMenu' }] : []),
      {
        label: 'File',
        submenu: [
          {
            label: 'Choose working folder…',
            accelerator: 'CmdOrCtrl+O',
            click: () =>
              window.webContents.executeJavaScript("document.getElementById('choose').click()"),
          },
          { role: mac ? 'close' : 'quit' },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
    ]),
  )
  await window.loadURL(server.url)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', show)
  app.on('activate', show)
  app.on('before-quit', quit)
  app.on('window-all-closed', () => app.quit())
  app
    .whenReady()
    .then(setup)
    .catch((e) => {
      dialog.showErrorBox('OpenModel could not start', e.message)
      app.exit(1)
    })
}
