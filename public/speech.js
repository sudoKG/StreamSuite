export function volumePercent(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 100
}

export function speechRate(value) {
  return Number.isFinite(value) ? Math.max(0.5, Math.min(2, Math.round(value * 10) / 10)) : 1
}

const voiceKey = (voice) => voice.voiceURI || voice.name + ' (' + voice.lang + ')'

export function populateVoices(select, selected = select.value) {
  const voices = window.speechSynthesis?.getVoices() || []
  select.replaceChildren(new Option('Browser default', ''))
  for (const voice of voices) {
    const label = voice.name + ' · ' + voice.lang + (voice.localService ? '' : ' · Online')
    select.add(new Option(label, voiceKey(voice)))
  }
  // Keep the saved choice while voices load or when another browser lacks it.
  if (selected && !voices.some((v) => voiceKey(v) === selected)) {
    select.add(new Option('Saved voice unavailable · Using default', selected))
  }
  select.value = selected
}

export function readText(text, { speechVolume, speechSpeed, speechVoice } = {}) {
  const volume = volumePercent(speechVolume) / 100
  if (!volume || window.speechSynthesis.pending) return
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.volume = volume
  utterance.rate = speechRate(speechSpeed)
  if (speechVoice) {
    const voice = window.speechSynthesis.getVoices().find((v) => voiceKey(v) === speechVoice)
    if (voice) {
      utterance.voice = voice
      utterance.lang = voice.lang
    }
  }
  window.speechSynthesis.speak(utterance)
}
