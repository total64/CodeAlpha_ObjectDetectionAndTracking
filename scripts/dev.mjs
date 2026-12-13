import { spawn } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const frontendDir = path.join(rootDir, 'frontend')
const pythonBin =
  process.platform === 'win32'
    ? path.join(rootDir, '.venv', 'Scripts', 'python.exe')
    : path.join(rootDir, '.venv', 'bin', 'python')

function isPortOpen(host, port) {
  return new Promise((resolve) => {
    const socket = new net.Socket()
    socket.setTimeout(600)
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('timeout', () => {
      socket.destroy()
      resolve(false)
    })
    socket.once('error', () => {
      socket.destroy()
      resolve(false)
    })
    socket.connect(port, host)
  })
}

async function waitForBackend(host, port, timeoutMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await isPortOpen(host, port)) return true
    await new Promise((r) => setTimeout(r, 350))
  }
  return false
}

async function main() {
  let backendProc = null
  const alreadyRunning = await isPortOpen('127.0.0.1', 8000)

  if (!alreadyRunning) {
    console.log('[dev] Starting FastAPI backend on http://127.0.0.1:8000 ...')
    backendProc = spawn(pythonBin, ['-m', 'src.main'], {
      cwd: rootDir,
      stdio: 'inherit',
    })
    backendProc.on('error', (err) => {
      console.error('[dev] Failed to launch backend:', err.message)
    })
    const ready = await waitForBackend('127.0.0.1', 8000)
    if (!ready) {
      console.warn('[dev] Backend did not answer on port 8000 within 30s; starting Vite anyway.')
    }
  } else {
    console.log('[dev] Backend already running on http://127.0.0.1:8000')
  }

  const viteBin = path.join(
    frontendDir,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'vite.cmd' : 'vite'
  )
  const viteProc = spawn(viteBin, process.argv.slice(2), {
    cwd: frontendDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })

  const shutdown = () => {
    if (viteProc && !viteProc.killed) viteProc.kill()
    if (backendProc && !backendProc.killed) backendProc.kill()
    process.exit(0)
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  viteProc.on('exit', (code) => {
    if (backendProc && !backendProc.killed) backendProc.kill()
    process.exit(code ?? 0)
  })
}

main()
