import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadEngine, pack } from './pack.mjs'

if (process.argv[2] === '--test') {
  const root = process.argv[3]
  const engine = await loadEngine(root)
  const sample = await engine.generate('Hello chat!', { voice: 'af_heart' })
  if (!sample.audio.some((x) => Math.abs(x) > 0.01)) throw Error('Voice test failed')
  await writeFile(join(root, 'ready.json'), JSON.stringify(Object.keys(engine.voices)))
} else {
  process.on('disconnect', () => process.exit(0))
  const engine = await loadEngine(pack)
  process.on('message', async ({ text, voice, speed }) => {
    try {
      const { audio } = await engine.generate(text, { voice, speed })
      process.send(audio)
    } catch {
      process.send(null)
    }
  })
}
