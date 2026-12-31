import { DatabaseSync, backup } from 'node:sqlite'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'

// Local upgrades made during a stream have matching session markers in both
// folders. Fresh installs have no marker and never inspect sibling folders.
export async function prepareStorage(root) {
  const base = realpathSync(root)
  const data = join(base, 'data')
  mkdirSync(data, { recursive: true })
  const pending = join(data, 'pending-session')
  const target = join(data, 'streamsuite.sqlite')
  const upgrading = existsSync(pending)
  let source = data
  if (upgrading) {
    const archive = join(data, 'previous-session')
    const session = readFileSync(pending, 'utf8').trim()
    if (!/^\d{13}$/.test(session) || realpathSync(data) !== data)
      throw Error('Invalid StreamSuite data location')
    if (!existsSync(archive)) {
      const old = join(dirname(base), 'RelayChat')
      if (
        realpathSync(old) !== old ||
        realpathSync(join(old, 'data')) !== join(old, 'data') ||
        readFileSync(join(old, 'data', 'pending-session'), 'utf8').trim() !== session ||
        !existsSync(join(old, 'data', 'relay.sqlite')) ||
        readdirSync(old).some((name) => !['.gitignore', 'data', 'public'].includes(name))
      )
        throw Error('Previous session folder has changed. Original files left in place.')
      // The old chat and counter can take a few seconds to release Windows file handles.
      for (let attempt = 0; ; attempt++) {
        try {
          renameSync(old, archive)
          break
        } catch (e) {
          if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || attempt >= 30) throw e
          await wait(500)
        }
      }
    }
    source = join(archive, 'data')
    if (readFileSync(join(source, 'pending-session'), 'utf8').trim() !== session)
      throw Error('Previous session does not match this installation')
    const settings = join(source, 'viewer-counter.json')
    if (existsSync(settings) && !existsSync(join(data, 'viewer-counter.json'))) {
      const text = readFileSync(settings, 'utf8')
      JSON.parse(text)
      copyFileSync(settings, join(data, 'viewer-counter.json'))
    }
  }
  const previous = join(source, 'relay.sqlite')
  if (!existsSync(target) && (upgrading || existsSync(previous))) {
    const staged = join(data, randomUUID() + '.tmp')
    const db = new DatabaseSync(previous, { readOnly: true })
    try {
      await backup(db, staged)
    } finally {
      db.close()
    }
    const check = new DatabaseSync(staged, { readOnly: true })
    try {
      if (check.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
        throw Error('Could not verify saved chat history')
      check.prepare('SELECT count(*) FROM kv').get()
    } finally {
      check.close()
    }
    renameSync(staged, target)
  }
  if (upgrading) renameSync(pending, join(data, 'session-imported'))
  return target
}
