export function volumePercent(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 100
}

export function readText(text, percent) {
  const volume = volumePercent(percent) / 100
  if (!volume || window.speechSynthesis.pending) return
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.volume = volume
  window.speechSynthesis.speak(utterance)
}
