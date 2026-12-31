import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

export const packRoot = join(
  process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'),
  'StreamSuite',
)
export const pack = join(packRoot, 'Kokoro-1')
export const installed = () => existsSync(join(pack, 'ready.json'))

// This module runs only inside the installer or the optional speech process.
export async function loadEngine(root) {
  const { createRequire } = await import('node:module')
  const require = createRequire(join(root, 'package.json'))
  const { KokoroTTS } = require('kokoro-js')
  const { env, StyleTextToSpeech2Model, AutoTokenizer } = require('@huggingface/transformers')
  env.allowRemoteModels = false
  env.useFSCache = false
  env.localModelPath = root
  const model = await StyleTextToSpeech2Model.from_pretrained('model', {
    dtype: 'q8',
    device: 'cpu',
    session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
  })
  return new KokoroTTS(model, await AutoTokenizer.from_pretrained('model'))
}
