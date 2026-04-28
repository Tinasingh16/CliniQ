/* ============================================================
   CliniQ – app.js
   AI-powered health assistant using Gemini API
   ============================================================ */

'use strict';

// ── Constants ─────────────────────────────────────────────────
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';
const STORAGE_KEY    = 'cliniq_api_key';

const EMERGENCY_KEYWORDS = [
  'chest pain', 'seene mein dard', 'seene ka dard',
  'breathing problem', 'saans nahi', 'saans lene mein takleef',
  'unconscious', 'behosh', 'behoshi',
  'severe bleeding', 'bahut khoon', 'zyada khoon',
  'heart attack', 'dil ka dora',
  'stroke', 'paralysis', 'laqwa',
  'not breathing', 'saans band',
];

// ── DOM Refs ───────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const screens       = { setup: $('screen-setup'), home: $('screen-home'), results: $('screen-results') };
const apiKeyInput   = $('api-key-input');
const apiKeyUpdate  = $('api-key-update');
const symptomText   = $('symptom-text');
const charCount     = $('char-count');
const voiceBtn      = $('btn-voice');
const voiceStatus   = $('voice-status');
const voiceTranscript = $('voice-transcript');
const imageInput    = $('image-input');
const imagePreview  = $('image-preview');
const imagePreviewContainer = $('image-preview-container');
const imagePlaceholder = $('image-placeholder');
const emergencyOverlay = $('emergency-overlay');
const resultsLoading = $('results-loading');
const resultsContent = $('results-content');
const resultsError   = $('results-error');
const errorMessage   = $('error-message');
const resultCondition = $('result-condition');
const resultAction   = $('result-action');
const resultDoctor   = $('result-doctor');
const modalSettings  = $('modal-settings');

// ── State ──────────────────────────────────────────────────────
let apiKey       = '';
let activeTab    = 'text';
let imageBase64  = null;
let imageMime    = null;
let recognition  = null;
let isRecording  = false;
let lastInput    = {};  // stored for retry

// ── Init ───────────────────────────────────────────────────────
function init() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    apiKey = saved;
    showScreen('home');
    apiKeyUpdate.value = saved;
  } else {
    showScreen('setup');
  }
  bindEvents();
}

// ── Screen Management ──────────────────────────────────────────
function showScreen(name) {
  Object.values(screens).forEach(s => { s.classList.remove('active'); s.classList.add('hidden'); });
  screens[name].classList.remove('hidden');
  screens[name].classList.add('active');
}

// ── Event Binding ──────────────────────────────────────────────
function bindEvents() {
  // Setup screen
  $('btn-save-key').addEventListener('click', handleSaveKey);
  $('btn-toggle-key').addEventListener('click', () => togglePasswordField(apiKeyInput, $('btn-toggle-key')));

  // Settings modal
  $('btn-api-settings').addEventListener('click', () => {
    apiKeyUpdate.value = apiKey;
    modalSettings.classList.remove('hidden');
  });
  $('btn-close-modal').addEventListener('click', () => modalSettings.classList.add('hidden'));
  $('btn-update-key').addEventListener('click', handleUpdateKey);
  $('btn-toggle-key-modal').addEventListener('click', () => togglePasswordField(apiKeyUpdate, $('btn-toggle-key-modal')));
  modalSettings.addEventListener('click', e => { if (e.target === modalSettings) modalSettings.classList.add('hidden'); });

  // Tabs
  ['text','voice','image'].forEach(tab => {
    $(`tab-${tab}`).addEventListener('click', () => switchTab(tab));
  });

  // Char counter
  symptomText.addEventListener('input', () => {
    const len = symptomText.value.length;
    charCount.textContent = Math.min(len, 500);
    if (len > 500) symptomText.value = symptomText.value.slice(0, 500);
  });

  // Voice
  voiceBtn.addEventListener('click', handleVoice);

  // Image
  imageInput.addEventListener('change', handleImageChange);
  $('btn-remove-image').addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    clearImage();
  });

  // Analyze
  $('btn-analyze').addEventListener('click', handleAnalyze);

  // Back
  $('btn-back').addEventListener('click', () => showScreen('home'));

  // Clinic buttons
  [$('btn-find-clinic'), $('btn-find-clinic-results')].forEach(btn => {
    btn.addEventListener('click', openClinicMap);
  });

  // Emergency overlay
  $('btn-emergency-close').addEventListener('click', () => emergencyOverlay.classList.add('hidden'));

  // Retry
  $('btn-retry').addEventListener('click', handleRetry);

  // New query
  $('btn-new-query').addEventListener('click', () => {
    clearImage();
    symptomText.value = '';
    charCount.textContent = '0';
    voiceTranscript.textContent = '';
    voiceStatus.textContent = 'Tayaar hoon...';
    showScreen('home');
  });

  // Enter key on API key inputs
  [apiKeyInput, apiKeyUpdate].forEach(el => {
    el.addEventListener('keydown', e => { if (e.key === 'Enter') el.closest('.card, .modal-box')?.querySelector('.btn-primary')?.click(); });
  });
}

// ── API Key Management ─────────────────────────────────────────
function handleSaveKey() {
  const key = apiKeyInput.value.trim();
  if (!key.startsWith('AI') || key.length < 20) {
    shake(apiKeyInput);
    showToast('Valid API key darrein (AIzaSy... se shuru hona chahiye)');
    return;
  }
  apiKey = key;
  localStorage.setItem(STORAGE_KEY, key);
  showScreen('home');
}

function handleUpdateKey() {
  const key = apiKeyUpdate.value.trim();
  if (!key.startsWith('AI') || key.length < 20) { shake(apiKeyUpdate); return; }
  apiKey = key;
  localStorage.setItem(STORAGE_KEY, key);
  modalSettings.classList.add('hidden');
  showToast('✅ API Key update ho gayi!');
}

function togglePasswordField(input, btn) {
  const isPass = input.type === 'password';
  input.type = isPass ? 'text' : 'password';
  btn.textContent = isPass ? '🙈' : '👁️';
}

// ── Tab Switching ──────────────────────────────────────────────
function switchTab(tab) {
  activeTab = tab;
  ['text','voice','image'].forEach(t => {
    $(`tab-${t}`).classList.toggle('active', t === tab);
    $(`tab-${t}`).setAttribute('aria-selected', t === tab);
    $(`input-${t}-panel`).classList.toggle('active', t === tab);
    $(`input-${t}-panel`).classList.toggle('hidden', t !== tab);
  });
}

// ── Voice Input ────────────────────────────────────────────────
function handleVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast('Aapke browser mein voice input support nahi hai. Chrome use karein.');
    return;
  }

  if (isRecording) {
    recognition && recognition.stop();
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = 'hi-IN';
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    isRecording = true;
    voiceBtn.classList.add('recording');
    voiceBtn.querySelector('.voice-label').textContent = 'Rok ne ke liye dabayein';
    voiceStatus.textContent = '🔴 Sun raha hoon...';
  };

  recognition.onresult = e => {
    let interim = '', final = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) final += t;
      else interim += t;
    }
    voiceTranscript.textContent = (voiceTranscript.textContent + final) || interim;
  };

  recognition.onerror = e => {
    voiceStatus.textContent = 'Error: ' + (e.error === 'no-speech' ? 'Koi awaaz nahi suni' : e.error);
    stopRecording();
  };

  recognition.onend = () => stopRecording();
  recognition.start();
}

function stopRecording() {
  isRecording = false;
  if (voiceBtn) {
    voiceBtn.classList.remove('recording');
    voiceBtn.querySelector('.voice-label').textContent = 'Bolne ke liye dabayein';
  }
  if (voiceStatus) voiceStatus.textContent = voiceTranscript.textContent ? '✅ Bol liya!' : 'Tayaar hoon...';
}

// ── Image Handling ─────────────────────────────────────────────
function handleImageChange(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) { showToast('Image 5MB se kam honi chahiye'); return; }

  imageMime = file.type || 'image/jpeg';
  const reader = new FileReader();
  reader.onload = ev => {
    imageBase64 = ev.target.result.split(',')[1];
    imagePreview.src = ev.target.result;
    imagePlaceholder.classList.add('hidden');
    imagePreviewContainer.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}

function clearImage() {
  imageBase64 = null; imageMime = null;
  imageInput.value = '';
  imagePreview.src = '';
  imagePreviewContainer.classList.add('hidden');
  imagePlaceholder.classList.remove('hidden');
}

// ── Emergency Detection ────────────────────────────────────────
function checkEmergency(text) {
  if (!text) return false;
  const lower = text.toLowerCase();
  return EMERGENCY_KEYWORDS.some(kw => lower.includes(kw));
}

// ── Main Analyze Handler ───────────────────────────────────────
async function handleAnalyze() {
  if (!apiKey) { showToast('Pehle API key save karein'); $('btn-api-settings').click(); return; }

  let inputText = '';
  let inputImage = null;

  if (activeTab === 'text') {
    inputText = symptomText.value.trim();
    if (!inputText) { shake(symptomText); showToast('Pehle apne symptoms likhein'); return; }
  } else if (activeTab === 'voice') {
    inputText = voiceTranscript.textContent.trim();
    if (!inputText) { shake(voiceBtn); showToast('Pehle kuch bolein'); return; }
  } else if (activeTab === 'image') {
    if (!imageBase64) { showToast('Pehle dawai ki photo upload karein'); return; }
    inputImage = { data: imageBase64, mimeType: imageMime };
  }

  // Emergency check
  if (checkEmergency(inputText)) {
    emergencyOverlay.classList.remove('hidden');
    return;
  }

  lastInput = { inputText, inputImage };
  await runAnalysis(inputText, inputImage);
}

async function runAnalysis(inputText, inputImage) {
  showScreen('results');
  resultsLoading.classList.remove('hidden');
  resultsContent.classList.add('hidden');
  resultsError.classList.add('hidden');

  try {
    let prompt, parts;

    if (inputImage) {
      prompt = `Aap ek helpful health assistant hain jo Hinglish mein simple jawab dete hain.

Yeh medicine/dawai ki ek photo hai. Please:
1. Photo mein jo text ya dawai ka naam dikhe usse identify karein
2. Batayein ki yeh dawai kis cheez ke liye istemal hoti hai (kya ho sakta hai section mein)
3. Safety warnings batayein (abhi kya karein section mein)
4. Doctor se kab milein yeh batayein (doctor kab dikhayein section mein)

IMPORTANT RULES:
- DOSAGE mat batayein
- Prescription mat dein
- Hinglish mein likho (Hindi + simple English mix)
- Short sentences use karein

Exactly is JSON format mein jawab dein:
{
  "kya_ho_sakta_hai": "...",
  "abhi_kya_karein": "...",
  "doctor_kab_dikhayein": "..."
}`;

      parts = [
        { text: prompt },
        { inlineData: { mimeType: inputImage.mimeType, data: inputImage.data } }
      ];
    } else {
      prompt = `Aap ek helpful health assistant hain jo Hinglish mein simple jawab dete hain. Aap DOCTOR NAHI hain.

User ke symptoms: "${inputText}"

IMPORTANT RULES:
- "It could be..." jaise safe language use karein, exact diagnosis mat dein
- Dosage ya prescription bilkul mat dein
- Hinglish mein likho (Hindi + simple English mix)
- Short, easy sentences use karein
- Agar symptoms serious lagein toh doctor ko milne ki strongly recommend karein

Exactly is JSON format mein jawab dein:
{
  "kya_ho_sakta_hai": "Yahan possible reasons batayein safe language mein",
  "abhi_kya_karein": "Yahan basic precautions batayein (rest, paani peena, etc)",
  "doctor_kab_dikhayein": "Yahan doctor se milne ke signs batayein"
}`;

      parts = [{ text: prompt }];
    }

    const body = {
      contents: [{ parts }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 1024 }
    };

    const res = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err?.error?.message || `API Error ${res.status}`);
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';

    // Parse JSON from response
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('AI ne sahi format mein jawab nahi diya. Dobara try karein.');

    const result = JSON.parse(jsonMatch[0]);
    displayResults(result);

  } catch (err) {
    console.error('CliniQ Error:', err);
    resultsLoading.classList.add('hidden');
    resultsError.classList.remove('hidden');
    errorMessage.textContent = formatError(err.message);
  }
}

function displayResults(result) {
  resultsLoading.classList.add('hidden');
  resultsError.classList.add('hidden');

  resultCondition.innerHTML = formatResultText(result.kya_ho_sakta_hai || 'Jawab nahi mila');
  resultAction.innerHTML    = formatResultText(result.abhi_kya_karein || 'Jawab nahi mila');
  resultDoctor.innerHTML    = formatResultText(result.doctor_kab_dikhayein || 'Jawab nahi mila');

  resultsContent.classList.remove('hidden');
}

// Convert plain text + bullet-like lines to styled HTML
function formatResultText(text) {
  if (!text) return '';
  return text
    .split('\n')
    .map(line => {
      line = line.trim();
      if (!line) return '';
      if (line.startsWith('-') || line.startsWith('•') || line.startsWith('*')) {
        return `<li>${line.replace(/^[-•*]\s*/, '')}</li>`;
      }
      return `<p>${line}</p>`;
    })
    .join('')
    .replace(/(<li>.*<\/li>)+/gs, m => `<ul>${m}</ul>`);
}

function formatError(msg) {
  if (!msg) return 'Kuch galat ho gaya. Dobara try karein.';
  if (msg.includes('API_KEY_INVALID') || msg.includes('401')) return 'API Key galat hai. Settings mein check karein.';
  if (msg.includes('QUOTA') || msg.includes('429'))            return 'API limit khatam ho gayi. Thodi der baad try karein.';
  if (msg.includes('network') || msg.includes('fetch'))        return 'Internet connection check karein aur dobara try karein.';
  return msg.slice(0, 120);
}

// ── Retry ──────────────────────────────────────────────────────
async function handleRetry() {
  if (lastInput.inputText || lastInput.inputImage) {
    await runAnalysis(lastInput.inputText, lastInput.inputImage);
  }
}

// ── Clinic Finder ──────────────────────────────────────────────
function openClinicMap() {
  window.open('https://www.google.com/maps/search/clinic+near+me', '_blank', 'noopener,noreferrer');
}

// ── UI Helpers ─────────────────────────────────────────────────
function shake(el) {
  el.style.animation = 'none';
  el.offsetHeight; // reflow
  el.style.animation = 'shakeEl 0.4s ease';
  el.addEventListener('animationend', () => { el.style.animation = ''; }, { once: true });
}

// Inject shake keyframe dynamically
const shakeStyle = document.createElement('style');
shakeStyle.textContent = `@keyframes shakeEl {
  0%,100%{transform:translateX(0)}
  20%{transform:translateX(-6px)}
  40%{transform:translateX(6px)}
  60%{transform:translateX(-4px)}
  80%{transform:translateX(4px)}
}`;
document.head.appendChild(shakeStyle);

let toastTimeout;
function showToast(msg) {
  let toast = document.getElementById('cliniq-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'cliniq-toast';
    toast.style.cssText = `
      position:fixed;bottom:90px;left:50%;transform:translateX(-50%) translateY(20px);
      background:#1a2e2b;color:#fff;padding:11px 20px;border-radius:50px;
      font-family:var(--font);font-size:0.83rem;font-weight:700;
      box-shadow:0 4px 20px rgba(0,0,0,0.25);z-index:1000;
      transition:opacity 0.3s,transform 0.3s;opacity:0;max-width:90%;text-align:center;
    `;
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(0)';
  });
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%) translateY(20px)';
  }, 3000);
}

// ── Boot ───────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
