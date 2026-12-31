import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareStorage } from '../storage.mjs'

test('a live upgrade keeps the final chat, settings and an untouched backup', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'streamsuite-test-'))
  const root = join(workspace, 'StreamSuite')
  const data = join(root, 'data')
  const old = join(workspace, 'RelayChat', 'data')
  for (const path of [data, old]) mkdirSync(path, { recursive: true })
  writeFileSync(join(data, 'pending-session'), '1700000000000')
  writeFileSync(join(old, 'pending-session'), '1700000000001')
  const db = new DatabaseSync(join(old, 'relay.sqlite'))
  db.exec(
    "CREATE TABLE kv(k TEXT PRIMARY KEY,v TEXT); INSERT INTO kv VALUES('channels','live'); CREATE TABLE messages(body TEXT); INSERT INTO messages VALUES('final message')",
  )
  db.close()
  writeFileSync(join(old, 'viewer-counter.json'), '{"excluded":["1"]}')
  await assert.rejects(prepareStorage(root), /changed/)
  assert.ok(existsSync(join(old, 'relay.sqlite')))
  writeFileSync(join(old, 'pending-session'), '1700000000000')
  const file = await prepareStorage(root)
  assert.equal(file, join(data, 'streamsuite.sqlite'))
  assert.equal(readFileSync(join(data, 'viewer-counter.json'), 'utf8'), '{"excluded":["1"]}')
  assert.ok(existsSync(join(data, 'previous-session', 'data', 'relay.sqlite')))
  const imported = new DatabaseSync(file)
  assert.equal(imported.prepare("SELECT v FROM kv WHERE k='channels'").get().v, 'live')
  assert.equal(imported.prepare('SELECT body FROM messages').get().body, 'final message')
  imported.exec("UPDATE kv SET v='new'")
  imported.close()
  const again = new DatabaseSync(await prepareStorage(root))
  assert.equal(again.prepare("SELECT v FROM kv WHERE k='channels'").get().v, 'new')
  again.close()
})
