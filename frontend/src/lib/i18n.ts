import type { Lang } from './types'

const S = {
  brand: { am: 'ቃል', en: 'Kal' },
  brandSub: { am: 'የባንክ ቅጽ ረዳት', en: 'Banking form assistant' },
  branch: { am: 'ማሳያ ባንክ · ቅርንጫፍ 001', en: 'Demo Bank · Branch 001' },
  welcome: { am: 'እንኳን ደህና መጡ', en: 'Welcome' },
  welcomeSub: {
    am: 'የባንክ ቅጽዎን በአማርኛ በመናገር ወይም በመንካት ይሙሉ። ወረቀት አያስፈልግም።',
    en: 'Fill in your bank slip by speaking Amharic or by touch. No paper needed.',
  },
  chooseService: { am: 'አገልግሎት ይምረጡ', en: 'Choose a service' },
  orSay: { am: 'ወይም የሚፈልጉትን ይናገሩ', en: 'Or just say what you need' },
  tapToSpeak: { am: 'ለመናገር ይንኩ', en: 'Tap to speak' },
  listening: { am: 'እያዳመጥኩ ነው…', en: 'Listening…' },
  tapToStop: { am: 'ሲጨርሱ ይንኩ', en: 'Tap when done' },
  typeHere: { am: 'እዚህ ይጻፉ…', en: 'Type here…' },
  send: { am: 'ላክ', en: 'Send' },
  trySaying: { am: 'ለምሳሌ ይህን ይበሉ', en: 'Try saying' },
  help: { am: 'ሰራተኛ ይጥሩ', en: 'Call a teller' },
  cancel: { am: 'ሰርዝ', en: 'Cancel' },
  startOver: { am: 'እንደገና ጀምር', en: 'Start over' },
  yourForm: { am: 'ቅጽዎ', en: 'Your form' },
  date: { am: 'ቀን', en: 'Date' },
  amountWords: { am: 'መጠኑ በፊደል', en: 'Amount in words' },
  required: { am: 'የግድ', en: 'Required' },
  optional: { am: 'አማራጭ', en: 'Optional' },
  skipped: { am: 'ተዘሏል', en: 'Skipped' },
  nowAsking: { am: 'አሁን የሚጠየቀው', en: 'Asking now' },
  tapToEdit: { am: 'ለማስተካከል ይንኩ', en: 'Tap to edit' },
  completed: { am: 'ተሞልቷል', en: 'complete' },
  confirmForm: { am: 'ትክክል ነው፣ ቀጥል', en: 'Correct — continue' },
  changeSomething: { am: 'መቀየር እፈልጋለሁ', en: 'Change something' },
  readAloud: { am: 'አንብብልኝ', en: 'Read it to me' },
  save: { am: 'አስቀምጥ', en: 'Save' },
  close: { am: 'ዝጋ', en: 'Close' },
  clear: { am: 'አጥፋ', en: 'Clear' },
  steps: {
    am: ['አገልግሎት', 'መረጃ', 'ማረጋገጫ', 'መታወቂያ', 'ፊርማ', 'ወረፋ'],
    en: ['Service', 'Details', 'Review', 'ID', 'Sign', 'Ticket'],
  },
  idTitle: { am: 'የመታወቂያ ካርድ ፎቶ', en: 'Photo of your ID card' },
  idSub: {
    am: 'ካርዱን በክፈፉ ውስጥ ያድርጉት። የመታወቂያ ቁጥሩ ብቻ ይነበባል።',
    en: 'Place the card inside the frame. Only the ID number is read.',
  },
  idNote: {
    am: 'ማሳሰቢያ፦ ይህ ፎቶ ማንነትዎን አያረጋግጥም። ማንነትዎን የሚያረጋግጠው ገንዘብ ተቀባዩ ነው።',
    en: 'Note: this photo does not prove who you are. The teller verifies your identity.',
  },
  capture: { am: 'ፎቶ አንሳ', en: 'Take photo' },
  upload: { am: 'ፎቶ ስቀል', en: 'Upload photo' },
  specimen: { am: 'የማሳያ ካርድ ተጠቀም', en: 'Use specimen card' },
  retake: { am: 'እንደገና አንሳ', en: 'Retake' },
  idNumber: { am: 'የመታወቂያ ቁጥር', en: 'ID number' },
  confirmId: { am: 'ቁጥሩ ትክክል ነው', en: 'Number is correct' },
  skipId: { am: 'ዝለል', en: 'Skip' },
  reading: { am: 'እያነበብኩ ነው…', en: 'Reading…' },
  cameraOff: { am: 'ካሜራ አልተገኘም። ፎቶ ይስቀሉ ወይም የማሳያ ካርድ ይጠቀሙ።', en: 'No camera available. Upload a photo or use the specimen card.' },
  signTitle: { am: 'እባክዎ ይፈርሙ', en: 'Please sign' },
  signDeclare: {
    am: 'ከላይ ያለው መረጃ ትክክል መሆኑን አረጋግጣለሁ።',
    en: 'I confirm that the information above is correct.',
  },
  signHere: { am: 'እዚህ ይፈርሙ', en: 'Sign here' },
  submit: { am: 'ቅጹን ላክ', en: 'Submit form' },
  ticketTitle: { am: 'የወረፋ ቁጥርዎ', en: 'Your queue number' },
  ticketSub: {
    am: 'ቁጥርዎ ሲጠራ ወደ ገንዘብ ተቀባዩ ይሂዱ። ገንዘብ ተቀባዩ ቅጹን አረጋግጦ ግብይቱን ያከናውናል።',
    en: 'Go to the teller when your number is called. The teller checks the form and completes the transaction.',
  },
  assistTitle: { am: 'ሰራተኛ በቅርቡ ይረዳዎታል', en: 'A teller will help you shortly' },
  ahead: { am: 'ከፊትዎ ያሉ', en: 'Ahead of you' },
  nowServing: { am: 'አሁን የሚስተናገዱ', en: 'Now serving' },
  done: { am: 'ጨርሻለሁ', en: 'Done' },
  resetIn: { am: 'ስክሪኑ በ{n} ሰከንድ ይጸዳል', en: 'Screen clears in {n}s' },
  stillThere: { am: 'አሁንም አሉ?', en: 'Are you still there?' },
  stillThereSub: {
    am: 'ለደህንነትዎ፣ ቅጹ በ{n} ሰከንድ ውስጥ ይሰረዛል።',
    en: 'For your privacy, this form will be cleared in {n} seconds.',
  },
  imHere: { am: 'አለሁ፣ ቀጥል', en: "I'm here" },
  noVoice: { am: 'የአማርኛ ድምፅ በዚህ አሳሽ የለም — ጽሑፉን ያንብቡ', en: 'No voice for this language in this browser — read the text' },
  micUnsupported: { am: 'ድምፅ ማወቂያ በዚህ አሳሽ አይሰራም። Chrome ይጠቀሙ ወይም ይጻፉ።', en: 'Speech recognition is not available in this browser. Use Chrome or type.' },
  aiTrace: { am: 'የAI ሂደት', en: 'AI trace' },
  voiceOn: { am: 'ድምፅ በርቷል', en: 'Voice on' },
  voiceOff: { am: 'ድምፅ ጠፍቷል', en: 'Voice off' },
} as const

type Key = keyof typeof S

export function t(key: Key, lang: Lang, vars?: Record<string, string | number>): string {
  const entry = S[key] as unknown as Record<Lang, string>
  let s = entry[lang]
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v))
  return s
}

export function steps(lang: Lang): readonly string[] {
  return S.steps[lang]
}

export const ID_ISSUES: Record<string, { am: string; en: string }> = {
  too_dark: { am: 'በጣም ጨለማ', en: 'Too dark' },
  overexposed: { am: 'በጣም ብሩህ', en: 'Overexposed' },
  low_contrast: { am: 'ዝቅተኛ ንፅፅር', en: 'Low contrast' },
  blurry: { am: 'ደብዛዛ', en: 'Blurry' },
  low_resolution: { am: 'ዝቅተኛ ጥራት', en: 'Low resolution' },
  needs_staff_review: { am: 'ሰራተኛ ያረጋግጣል', en: 'Staff will review' },
}
