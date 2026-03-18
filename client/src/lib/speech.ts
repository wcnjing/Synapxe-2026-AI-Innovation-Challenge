type SpeechRecognitionCtor = new () => any

let recognition: InstanceType<SpeechRecognitionCtor> | null = null
let isSpeaking = false
let speakGeneration = 0

// Preferred voices per language (first match wins)
const VOICE_PREFS: Record<string, string[]> = {
  'en-US': [
    'Google UK English Female', 'Google US English',
    'Microsoft Aria Online (Natural) - English (United States)',
    'Microsoft Jenny Online (Natural) - English (United States)',
    'Samantha', 'Karen', 'Moira', 'Fiona', 'Google UK English Male',
  ],
  'zh-CN': [
    'Google 普通话（中国大陆）', 'Microsoft Xiaoxiao Online (Natural) - zh-CN',
    'Microsoft Yunxi Online (Natural) - zh-CN', 'Ting-Ting',
  ],
  'ms-MY': [
    'Google Bahasa Melayu', 'Microsoft Wavenet Malay',
    'Microsoft Damayanti Online (Natural) - ms-MY', 'Damayanti',
  ],
  'ta-IN': [
    'Google தமிழ்', 'Microsoft Valluvar Online (Natural) - ta-IN',
    'Microsoft Valluvar Online - ta-IN',
  ],
}

function pickVoice(lang = 'en-US'): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  if (voices.length === 0) return null
  const prefs = VOICE_PREFS[lang] ?? VOICE_PREFS['en-US']
  for (const name of prefs) {
    const v = voices.find((v) => v.name === name)
    if (v) return v
  }
  // Fallback: any voice matching the language prefix
  return voices.find((v) => v.lang.startsWith(lang.split('-')[0])) ?? null
}

export function speak(text: string, onEnd?: () => void, lang = 'en-US'): void {
  isSpeaking = false
  window.speechSynthesis.cancel()
  if (!text) { onEnd?.(); return }

  speakGeneration++
  const myGeneration = speakGeneration
  isSpeaking = true

  const utterance = new SpeechSynthesisUtterance(text)
  utterance.rate = 0.92
  utterance.pitch = 1
  utterance.volume = 1
  utterance.lang = lang

  const done = () => {
    if (myGeneration === speakGeneration) isSpeaking = false
    onEnd?.()
  }
  utterance.onend = done
  utterance.onerror = done

  const trySpeak = () => {
    const voice = pickVoice(lang)
    if (voice) utterance.voice = voice
    window.speechSynthesis.speak(utterance)
  }

  const voices = window.speechSynthesis.getVoices()
  if (voices.length > 0) {
    trySpeak()
  } else {
    window.speechSynthesis.onvoiceschanged = () => {
      window.speechSynthesis.onvoiceschanged = null
      trySpeak()
    }
  }
}

export function startListening(
  onResult: (transcript: string) => void,
  onEnd: () => void,
  onInterim?: (transcript: string) => void,
  lang = 'en-US'
): void {
  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }

  const SpeechRecognitionAPI = win.SpeechRecognition ?? win.webkitSpeechRecognition
  if (!SpeechRecognitionAPI) {
    console.warn('Speech recognition not supported')
    onEnd()
    return
  }

  const start = () => {
    recognition = new SpeechRecognitionAPI()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1
    recognition.lang = lang

    let accumulated = ''
    let silenceTimer: ReturnType<typeof setTimeout> | null = null

    const resetSilenceTimer = () => {
      if (silenceTimer) clearTimeout(silenceTimer)
      silenceTimer = setTimeout(() => {
        const text = accumulated.trim()
        if (text) {
          accumulated = ''
          recognition?.stop()
          onResult(text)
        }
      }, 1200)
    }

    recognition.onresult = (event: any) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const t = event.results[i][0].transcript
        if (event.results[i].isFinal) {
          accumulated += (accumulated ? ' ' : '') + t.trim()
        } else {
          interim += t
        }
      }
      if (onInterim) onInterim(interim || accumulated)
      if (accumulated) resetSilenceTimer()
    }

    recognition.onerror = (event: any) => {
      if (silenceTimer) clearTimeout(silenceTimer)
      if (event.error === 'no-speech') {
        recognition?.stop()
        onEnd()
        return
      }
      console.warn('[Speech] Recognition error:', event.error)
      onEnd()
    }

    recognition.onend = () => {
      if (silenceTimer) clearTimeout(silenceTimer)
      const text = accumulated.trim()
      if (text) {
        accumulated = ''
        onResult(text)
      } else {
        onEnd()
      }
    }

    recognition.start()
    console.log(`[Speech] Recognition started (lang=${lang})`)
  }

  if (isSpeaking) {
    let waited = 0
    const poll = setInterval(() => {
      waited += 100
      if (!isSpeaking || waited >= 3000) {
        clearInterval(poll)
        setTimeout(start, 150)
      }
    }, 100)
  } else {
    setTimeout(start, 150)
  }
}

export function stopListening(): void {
  recognition?.stop()
  recognition = null
}
