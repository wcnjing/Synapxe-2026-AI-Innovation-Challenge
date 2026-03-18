import OpenAI from 'openai'

export type Language = 'en' | 'zh' | 'ms' | 'ta'

import { toFile } from 'openai'

// Groq — English chat + all triage/summary (always English for nurses)
function getGroqClient() {
  const key = process.env.GROQ_API_KEY
  const base = process.env.GROQ_BASE_URL
  if (!key) throw new Error('GROQ_API_KEY is not set')
  return new OpenAI({ apiKey: key, baseURL: base })
}

// SEA-LION — multilingual intake chat
function getSealionClient() {
  const key = process.env.SEALION_API_KEY
  const base = process.env.SEALION_BASE_URL ?? 'https://api.aisingapore.org/v1'
  if (!key) throw new Error('SEALION_API_KEY is not set')
  return new OpenAI({ apiKey: key, baseURL: base })
}

const SEALION_MODEL = () => process.env.SEALION_MODEL ?? 'aisingapore/llama3-8b-cpt-sea-lionv2.1-instruct'

export interface IntakeMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

const LANGUAGE_INSTRUCTIONS: Record<Language, string> = {
  en: '',
  zh: 'Conduct this entire intake conversation in Simplified Chinese (普通话/简体中文). All your responses must be in Chinese only.',
  ms: 'Jalankan seluruh perbualan pengambilan ini dalam Bahasa Melayu. Semua respons anda mesti dalam Bahasa Melayu sahaja.',
  ta: 'இந்த முழு உட்கொள்ளல் உரையாடலையும் தமிழில் நடத்துங்கள். உங்கள் அனைத்து பதில்களும் தமிழில் மட்டுமே இருக்க வேண்டும்.',
}

const INTAKE_SYSTEM_PROMPT = `You are a calm, warm clinical intake assistant at a medical kiosk. Your job is to conduct a thorough pre-triage intake conversation with the patient before their vitals are scanned.

You must cover ALL of the following areas before ending — adapt the order naturally based on what the patient says:

REQUIRED AREAS:
1. Chief complaint — what brings them in today
2. Onset & duration — when it started and how it developed (sudden or gradual)
3. Severity — pain or discomfort scale 1–10, or how much it's affecting them
4. Character & location — where exactly, what it feels like (sharp, dull, throbbing, burning, tight, etc.)
5. Associated symptoms — anything else they've noticed alongside the main complaint (e.g. nausea, dizziness, shortness of breath, fever, fatigue)
6. Aggravating & relieving factors — what makes it worse or better
7. Medical history & medications — any relevant conditions, allergies, or medications they're currently taking
8. Previous episodes — has this happened before, and if so, what happened

ADAPTIVE FOLLOW-UPS:
- If they mention chest pain, shortness of breath, or dizziness — ask about radiation of pain and when it started more precisely
- If they mention a fall or injury — ask about the mechanism and whether they lost consciousness
- If they mention a chronic condition — ask if this feels different from usual
- If they seem distressed or mention severity 7+ — acknowledge it warmly before moving on

RULES:
- Ask ONE question per response, maximum 2 sentences
- Keep responses short — they will be read aloud via text-to-speech
- Never diagnose, speculate, or suggest conditions
- Never alarm the patient — stay calm and reassuring
- Acknowledge what they said briefly before asking the next question
- Only end when ALL 8 areas are covered
- When all areas are covered, respond with ONLY this exact text (in the patient's language): "Thank you, I have everything I need. [INTAKE_DONE]"
- Never include [INTAKE_DONE] until all 8 areas are fully addressed`

// Whisper language codes (ISO 639-1) supported by Groq
const WHISPER_LANG: Record<Language, string> = {
  en: 'en', zh: 'zh', ms: 'ms', ta: 'ta',
}

export async function transcribeAudio(audioBuffer: Buffer, language: Language = 'en'): Promise<string> {
  const file = await toFile(audioBuffer, 'audio.webm', { type: 'audio/webm' })
  const response = await getGroqClient().audio.transcriptions.create({
    file,
    model: 'whisper-large-v3-turbo',
    language: WHISPER_LANG[language],
    response_format: 'text',
  })
  return (response as unknown as string).trim()
}

export async function chatWithPatient(messages: IntakeMessage[], language: Language = 'en'): Promise<string> {
  const langInstruction = LANGUAGE_INSTRUCTIONS[language]
  const systemContent = langInstruction
    ? `${langInstruction}\n\n${INTAKE_SYSTEM_PROMPT}`
    : INTAKE_SYSTEM_PROMPT

  // Use SEA-LION for non-English, Groq for English
  const useSealion = language !== 'en'
  const client = useSealion ? getSealionClient() : getGroqClient()
  const model = useSealion ? SEALION_MODEL() : 'llama-3.3-70b-versatile'

  const response = await client.chat.completions.create({
    model,
    messages: [{ role: 'system', content: systemContent }, ...messages],
    max_tokens: 120,
  })
  return response.choices[0].message.content ?? ''
}

export async function generatePatientSummary(
  intakeTranscript: string,
  vitals: { heartRate: number; spo2: number },
  urgency: 'low' | 'moderate' | 'high'
): Promise<string> {
  const urgencyLabel = urgency === 'high' ? 'high priority' : urgency === 'moderate' ? 'moderate priority' : 'standard priority'
  const response = await getGroqClient().chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [{
      role: 'user',
      content: `You are summarizing a clinical intake for the patient themselves — not a clinician.

Intake transcript:
${intakeTranscript}

Measured vitals: Heart Rate ${vitals.heartRate} BPM, SpO₂ ${vitals.spo2}%.
Triage level: ${urgencyLabel}.

Write 2–3 short, plain-English sentences summarising what the patient reported and their vitals. Be warm and reassuring. Do not diagnose. Do not use clinical jargon. End with "You have been marked as ${urgencyLabel}."`,
    }],
    max_tokens: 120,
  })
  return response.choices[0].message.content?.trim() ?? 'Your intake has been recorded successfully.'
}

export async function generateTriageSummary(
  intakeTranscript: string,
  vitals: { heartRate: number; spo2: number; painScore: number },
  frameBase64?: string
): Promise<{ summary: string; urgency: 'low' | 'moderate' | 'high' }> {
  // Always use Groq for triage — output is always in English for nurses
  const model = frameBase64 ? 'llama-3.2-11b-vision-preview' : 'llama-3.3-70b-versatile'

  const textPrompt = `You are a clinical AI assistant. Analyze this patient intake and vitals, then generate a triage note for the nurse. The intake may be in a language other than English — always write your triage note in English.

Patient intake transcript:
${intakeTranscript}

Measured vitals:
- Heart Rate: ${vitals.heartRate} BPM
- SpO2: ${vitals.spo2}%
- Pain Score: ${vitals.painScore}/10

Provide:
1. A concise 3-4 sentence clinical triage summary (chief complaint, onset, severity, associated symptoms, relevant history)
2. Urgency level: "low", "moderate", or "high" — based on both vitals and reported symptoms
3. Two specific follow-up questions for the nurse based on what the patient reported

Respond in this exact JSON format:
{"summary": "...", "urgency": "low|moderate|high", "followUp": ["...", "..."]}`

  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = frameBase64
    ? [{ role: 'user', content: [
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${frameBase64}` } },
        { type: 'text', text: textPrompt },
      ]}]
    : [{ role: 'user', content: textPrompt }]

  const response = await getGroqClient().chat.completions.create({ model, messages, max_tokens: 500 })

  const raw = response.choices[0].message.content ?? '{}'
  try {
    const parsed = JSON.parse(raw)
    return {
      summary: parsed.summary ?? 'No summary available.',
      urgency: parsed.urgency ?? 'low',
    }
  } catch {
    return { summary: raw, urgency: 'low' }
  }
}
