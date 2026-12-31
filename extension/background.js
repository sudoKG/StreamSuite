chrome.runtime.onMessage.addListener((data, sender, reply) => {
  if (sender.id !== chrome.runtime.id || data?.type !== 'streamsuite') return
  fetch('http://127.0.0.1:4788/bridge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
    .then((r) => r.json())
    .then(reply)
    .catch(() => reply({ error: 'Start StreamSuite on this computer first.' }))
  return true
})
