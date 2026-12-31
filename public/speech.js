import { isNatural, readNatural } from './natural.js'

export function volumePercent(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 100
}

export function speechRate(value) {
  return Number.isFinite(value) ? Math.max(0.5, Math.min(2, Math.round(value * 10) / 10)) : 1
}

const voiceKey = (voice) => voice.voiceURI || voice.name + ' (' + voice.lang + ')'

export function populateVoices(select, selected = select.value, natural = []) {
  const voices = window.speechSynthesis?.getVoices() || []
  select.replaceChildren(new Option('Browser default', ''))
  if (natural.length) {
    const group = document.createElement('optgroup')
    group.label = 'Natural · Kokoro · Offline'
    for (const id of natural) {
      const name = id[3].toUpperCase() + id.slice(4)
      const accent = id[0] === 'a' ? 'US' : 'UK'
      const tone = id[1] === 'f' ? 'Female' : 'Male'
      group.append(new Option(name + ' · ' + accent + ' · ' + tone, 'kokoro:' + id))
    }
    select.append(group)
  }
  for (const voice of voices) {
    const label = voice.name + ' · ' + voice.lang + (voice.localService ? '' : ' · Online')
    select.add(new Option(label, voiceKey(voice)))
  }
  // Keep the saved choice while voices load or when another browser lacks it.
  if (selected && ![...select.options].some((item) => item.value === selected)) {
    const label = isNatural(selected)
      ? 'Natural voice unavailable · Reinstall pack'
      : 'Saved voice unavailable · Using default'
    select.add(new Option(label, selected))
  }
  select.value = selected
}

export function readText(
  text,
  { speechVolume, speechSpeed, speechVoice } = {},
  report = console.warn,
) {
  const volume = volumePercent(speechVolume) / 100
  if (!volume) return
  if (isNatural(speechVoice)) {
    return readNatural({ text, voice: speechVoice, speed: speechRate(speechSpeed), volume }, report)
  }
  if (!window.speechSynthesis) return report('Read aloud is unavailable in this browser')
  if (window.speechSynthesis.pending) return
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
