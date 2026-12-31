// Shared by TTS settings and the standalone installer. Only the fixed pack is downloaded.
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { installed, pack, packRoot } from './pack.mjs'

function progress(phase, percent) {
  if (process.connected) process.send({ phase, percent })
}

if (installed()) {
  console.log('Natural voices are already installed.')
  process.exit(0)
}
await mkdir(packRoot, { recursive: true })
const stage = await mkdtemp(join(packRoot, 'install-'))
try {
  const target = join(stage, 'pack')
  await mkdir(target)
  for (const name of ['package.json', 'package-lock.json']) {
    await cp(new URL(name, import.meta.url), join(stage, name))
  }
  console.log('Preparing the optional CPU runtime...')
  const flags = ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--cache', 'cache']
  const options = { cwd: stage, stdio: 'inherit', windowsHide: true }
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/d', '/c', 'npm.cmd', ...flags], options)
  } else {
    execFileSync('npm', flags, options)
  }

  progress('prepare')
  // Only copy native binaries for this machine. The browser and GPU builds are unused.
  const modules = join(stage, 'node_modules')
  await cp(modules, join(target, 'node_modules'), {
    recursive: true,
    filter(source) {
      const path = relative(modules, source).split(sep).join('/')
      if (path.endsWith('.map') || path === '.bin' || path === 'onnxruntime-web') return false
      if (path.startsWith('onnxruntime-node/bin/napi-v3/')) {
        const machine = 'onnxruntime-node/bin/napi-v3/' + process.platform + '/' + process.arch
        return machine.startsWith(path) || path.startsWith(machine + '/')
      }
      if (path.startsWith('@huggingface/transformers/dist/'))
        return path.endsWith('/transformers.node.cjs')
      if (path.startsWith('kokoro-js/voices/')) return /\/[ab][fm]_\w+\.bin$/.test(path)
      return true
    },
  })
  progress('download')
  await downloadModel(pathToFileURL(target + sep + 'model' + sep))
  progress('verify')
  console.log('Testing speech generation offline...')
  execFileSync(
    process.execPath,
    [fileURLToPath(new URL('worker.mjs', import.meta.url)), '--test', target],
    options,
  )
  await rename(target, pack)
  console.log('Natural voices installed in ' + pack)
} finally {
  await rm(stage, { recursive: true, force: true, maxRetries: 3 })
}

async function downloadModel(model) {
  const revision = '1939ad2a8e416c0acfeecc08a694d14ef25f2231'
  const base =
    'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/' + revision + '/'
  await mkdir(new URL('onnx/', model), { recursive: true })
  for (const [name, checksum] of Object.entries({
    'config.json': '790faf216e7e3f490e71e8bc80df79ed8941101c',
    'tokenizer.json': '4280f55fc1c32211bc9bb4d55545759a00054ecd',
    'tokenizer_config.json': '5c81e9a3a06db9139900d6ee5b60e8bb701ccb0b',
    'onnx/model_quantized.onnx': 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478',
  })) {
    const file = new URL(name, model)
    const valid = (bytes) =>
      bytes &&
      (checksum.length === 64
        ? createHash('sha256')
        : createHash('sha1').update('blob ' + bytes.length + '\0')
      )
        .update(bytes)
        .digest('hex') === checksum
    console.log('Downloading ' + name)
    const response = await fetch(base + name, { signal: AbortSignal.timeout(300000) })
    if (!response.ok)
      throw Error('Voice download failed for ' + name + ' (HTTP ' + response.status + ')')
    const parts = []
    let received = 0,
      last = -1
    for await (const chunk of response.body) {
      parts.push(chunk)
      received += chunk.length
      if (name.endsWith('.onnx')) {
        const percent = Math.min(100, Math.floor((received * 100) / 92361116))
        if (percent !== last) progress('download', percent)
        last = percent
      }
    }
    const bytes = Buffer.concat(parts)
    if (!valid(bytes)) throw Error('Unexpected file contents for ' + name)
    await writeFile(file, bytes)
  }
  console.log('Kokoro model files verified.')
}
