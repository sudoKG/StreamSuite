import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { access, copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const execute = promisify(execFile)
const sdk = '1.0.4402.50'
const checksum = 'ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b'
const here = fileURLToPath(new URL('.', import.meta.url))
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const exists = (path) =>
  access(path).then(
    () => true,
    () => false,
  )
let setup

// The SDK and per-platform site data are optional and stay outside the project.
export function prepareReader() {
  return (setup ??= build().catch((error) => {
    setup = null
    throw error
  }))
}

async function build() {
  const { LOCALAPPDATA, SystemRoot } = process.env
  if (
    process.platform !== 'win32' ||
    !LOCALAPPDATA ||
    !SystemRoot ||
    !['x64', 'arm64', 'ia32'].includes(process.arch)
  )
    throw Error('The built-in reader needs Windows. Pair a browser tab instead.')
  const arch = process.arch === 'ia32' ? 'x86' : process.arch
  const root = join(LOCALAPPDATA, 'StreamSuite', 'Readers')
  const source = join(here, 'Reader.cs')
  const script = join(here, 'scan.js')
  const version = digest(Buffer.concat([await readFile(source), await readFile(script)])).slice(
    0,
    16,
  )
  const target = join(root, sdk + '-' + arch + '-' + version)
  const exe = join(target, 'StreamSuiteReader.exe')
  if (await exists(exe)) return { exe, root }
  await mkdir(root, { recursive: true })
  const stage = await mkdtemp(join(root, 'build-'))
  const work = { cwd: stage, windowsHide: true, timeout: 60000 }
  try {
    const cache = join(root, sdk + '.nupkg')
    let bytes = await readFile(cache).catch(() => null)
    if (!bytes || digest(bytes) !== checksum) {
      const response = await fetch(
        'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/' +
          sdk +
          '/microsoft.web.webview2.' +
          sdk +
          '.nupkg',
        { signal: AbortSignal.timeout(60000) },
      )
      if (!response.ok)
        throw Error('Microsoft WebView2 download failed. Check NuGet access and retry.')
      bytes = Buffer.from(await response.arrayBuffer())
      if (digest(bytes) !== checksum) throw Error('WebView2 SDK verification failed.')
      await writeFile(cache, bytes)
    }
    const core = 'Microsoft.Web.WebView2.Core.dll'
    const forms = 'Microsoft.Web.WebView2.WinForms.dll'
    const native = 'runtimes/win-' + arch + '/native/WebView2Loader.dll'
    await execute(
      join(SystemRoot, 'System32', 'tar.exe'),
      [
        '-xf',
        cache,
        'lib/net462/' + core,
        'lib/net462/' + forms,
        native,
        'LICENSE.txt',
        'NOTICE.txt',
      ],
      work,
    )
    for (const dll of [core, forms])
      await rename(join(stage, 'lib', 'net462', dll), join(stage, dll))
    await rename(join(stage, native), join(stage, 'WebView2Loader.dll'))
    await copyFile(script, join(stage, 'scan.js'))
    const compiler = join(SystemRoot, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
    await execute(
      compiler,
      [
        '/nologo',
        '/target:exe',
        '/platform:anycpu',
        '/optimize+',
        '/out:StreamSuiteReader.exe',
        '/r:System.Windows.Forms.dll',
        '/r:System.Drawing.dll',
        '/r:' + core,
        '/r:' + forms,
        source,
      ],
      work,
    )
    await rename(stage, target)
    return { exe, root }
  } finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 3 })
  }
}
