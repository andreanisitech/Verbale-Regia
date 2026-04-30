// --- Safe LocalStorage Wrapper ---
const Storage = {
    get(key, defaultValue = null) {
        try {
            const val = localStorage.getItem(key);
            return val !== null ? val : defaultValue;
        } catch (e) {
            console.warn("LocalStorage non disponibile", e);
            return defaultValue;
        }
    },
    set(key, value) {
        try {
            localStorage.setItem(key, value);
            return true;
        } catch (e) {
            console.warn("Impossibile salvare in LocalStorage", e);
            return false;
        }
    }
};

// --- State ---
let mediaRecorder;
let audioChunks = [];
let isRecording = false;
let startTime;
let timerInterval;
let geminiApiKey = Storage.get('geminiApiKey', '');

// Attendi che il DOM sia completamente caricato
document.addEventListener('DOMContentLoaded', () => {
    
    const views = {
        record: document.getElementById('viewRecord'),
        result: document.getElementById('viewResult'),
        history: document.getElementById('viewHistory')
    };

    const btnRecord = document.getElementById('recordBtn');
    const recordIcon = document.getElementById('recordIcon');
    const recordText = document.getElementById('recordText');
    const recordingPulse = document.getElementById('recordingPulse');
    const recordingTimer = document.getElementById('recordingTimer');
    const processingState = document.getElementById('processingState');

    const navRecord = document.getElementById('navRecord');
    const navHistory = document.getElementById('navHistory');

    const verbaleContent = document.getElementById('verbaleContent');
    const verbaleDate = document.getElementById('verbaleDate');
    const shareBtn = document.getElementById('shareBtn');
    const saveVerbaleBtn = document.getElementById('saveVerbaleBtn');
    const backFromEditBtn = document.getElementById('backFromEditBtn');

    const historyList = document.getElementById('historyList');

    const settingsBtn = document.getElementById('settingsBtn');
    const settingsModal = document.getElementById('settingsModal');
    const settingsModalContent = document.getElementById('settingsModalContent');
    const closeSettingsBtn = document.getElementById('closeSettingsBtn');
    const saveSettingsBtn = document.getElementById('saveSettingsBtn');
    const apiKeyInput = document.getElementById('apiKeyInput');
    const toast = document.getElementById('toast');

    // --- Initialization ---
    function init() {
        if(apiKeyInput) apiKeyInput.value = geminiApiKey;
        loadHistory();
        if (!geminiApiKey) {
            showSettings();
        }
    }

    // --- Navigation ---
    function switchView(viewName) {
        Object.values(views).forEach(v => {
            if(v) v.classList.add('hidden');
        });
        if(views[viewName]) views[viewName].classList.remove('hidden');
        
        if (viewName === 'record') {
            if(navRecord) {
                navRecord.classList.add('text-brico-red');
                navRecord.classList.remove('text-gray-400');
            }
            if(navHistory) {
                navHistory.classList.remove('text-brico-red');
                navHistory.classList.add('text-gray-400');
            }
        } else if (viewName === 'history') {
            if(navHistory) {
                navHistory.classList.add('text-brico-red');
                navHistory.classList.remove('text-gray-400');
            }
            if(navRecord) {
                navRecord.classList.remove('text-brico-red');
                navRecord.classList.add('text-gray-400');
            }
            loadHistory();
        }
    }

    if(navRecord) navRecord.addEventListener('click', () => switchView('record'));
    if(navHistory) navHistory.addEventListener('click', () => switchView('history'));
    if(backFromEditBtn) backFromEditBtn.addEventListener('click', () => switchView('record'));

    // --- Settings Modal ---
    function showSettings() {
        if(!settingsModal) return;
        settingsModal.classList.remove('hidden');
        setTimeout(() => {
            settingsModal.classList.remove('opacity-0');
            if(settingsModalContent) settingsModalContent.classList.remove('scale-95');
        }, 10);
    }

    function hideSettings() {
        if(!settingsModal) return;
        settingsModal.classList.add('opacity-0');
        if(settingsModalContent) settingsModalContent.classList.add('scale-95');
        setTimeout(() => {
            settingsModal.classList.add('hidden');
        }, 300);
    }

    if(settingsBtn) settingsBtn.addEventListener('click', showSettings);
    if(closeSettingsBtn) closeSettingsBtn.addEventListener('click', hideSettings);
    if(saveSettingsBtn) saveSettingsBtn.addEventListener('click', async () => {
        if(!apiKeyInput) return;
        geminiApiKey = apiKeyInput.value.trim();
        Storage.set('geminiApiKey', geminiApiKey);
        
        // Verifica modelli disponibili all'inserimento
        try {
            saveSettingsBtn.textContent = "Verifica in corso...";
            const modelsRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${geminiApiKey}`);
            const modelsData = await modelsRes.json();
            if (modelsData.error) {
                alert("Errore API Key: " + modelsData.error.message);
            } else if (modelsData.models) {
                const valid = modelsData.models
                    .filter(m => m.supportedGenerationMethods && m.supportedGenerationMethods.includes("generateContent"))
                    .map(m => m.name.replace('models/', ''));
                alert("API Key Valida!\n\nModelli disponibili nel tuo account per generare testo/audio:\n\n" + valid.join('\n'));
            }
        } catch (e) {
            alert("Impossibile connettersi a Google API: " + e.message);
        } finally {
            saveSettingsBtn.textContent = "Salva Impostazioni";
        }
        
        showToast('Impostazioni salvate');
        hideSettings();
    });

    function showToast(msg) {
        if(!toast) {
            alert(msg);
            return;
        }
        toast.textContent = msg;
        toast.classList.remove('opacity-0');
        setTimeout(() => toast.classList.add('opacity-0'), 3000);
    }

    // --- Recording Logic ---
    if(btnRecord) btnRecord.addEventListener('click', async () => {
        if (!geminiApiKey) {
            alert("Inserisci l'API Key di Google Gemini nelle impostazioni (icona ingranaggio in alto a destra) per continuare.");
            showSettings();
            return;
        }

        if (!isRecording) {
            startRecording();
        } else {
            stopRecording();
        }
    });

    async function startRecording() {
        try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                alert("ATTENZIONE: Il tuo browser ha bloccato l'accesso al microfono.\nQuesto succede di solito quando si apre un file locale senza usare HTTPS (es. tramite Live Server o caricando la cartella su Netlify).");
                return;
            }
            
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorder = new MediaRecorder(stream);
            audioChunks = [];

            mediaRecorder.ondataavailable = e => {
                if (e.data.size > 0) audioChunks.push(e.data);
            };

            mediaRecorder.onstop = processAudio;

            mediaRecorder.start();
            isRecording = true;
            
            if(recordIcon) {
                recordIcon.classList.remove('fa-microphone');
                recordIcon.classList.add('fa-stop');
            }
            if(recordText) recordText.textContent = 'STOP';
            if(btnRecord) btnRecord.classList.replace('bg-brico-red', 'bg-gray-800');
            if(recordingPulse) recordingPulse.classList.remove('hidden');
            if(recordingTimer) recordingTimer.classList.remove('hidden');
            
            startTime = Date.now();
            timerInterval = setInterval(updateTimer, 1000);
        } catch (err) {
            alert('Errore microfono: ' + err.message + '\n\nAssicurati di aver dato i permessi.');
            console.error(err);
        }
    }

    function stopRecording() {
        if(!mediaRecorder) return;
        mediaRecorder.stop();
        mediaRecorder.stream.getTracks().forEach(track => track.stop());
        isRecording = false;
        
        clearInterval(timerInterval);
        if(recordIcon) {
            recordIcon.classList.remove('fa-stop');
            recordIcon.classList.add('fa-microphone');
        }
        if(recordText) recordText.textContent = 'INIZIA';
        if(btnRecord) {
            btnRecord.classList.replace('bg-gray-800', 'bg-brico-red');
            btnRecord.classList.add('hidden');
        }
        if(recordingPulse) recordingPulse.classList.add('hidden');
        if(recordingTimer) {
            recordingTimer.classList.add('hidden');
            recordingTimer.textContent = '00:00';
        }
        if(processingState) {
            processingState.classList.remove('hidden');
            processingState.classList.add('flex');
        }
    }

    function updateTimer() {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        const mins = String(Math.floor(elapsed / 60)).padStart(2, '0');
        const secs = String(elapsed % 60).padStart(2, '0');
        if(recordingTimer) recordingTimer.textContent = `${mins}:${secs}`;
    }

    // --- API Processing ---
    async function processAudio() {
        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
        
        try {
            const base64Audio = await blobToBase64(audioBlob);
            
            // 1. Trova dinamicamente il modello corretto per evitare l'errore "not found"
            let targetModel = "gemini-2.5-flash"; // default fallback scelto per piano gratuito
            try {
                const modelsRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${geminiApiKey}`);
                const modelsData = await modelsRes.json();
                if (modelsData.models) {
                    const validModels = modelsData.models.filter(m => 
                        m.supportedGenerationMethods && 
                        m.supportedGenerationMethods.includes("generateContent") &&
                        m.name.includes("gemini")
                    );
                    // Poiché il PRO non ha piano gratuito (limite 0), usiamo FLASH che ha un'enorme capacità token
                    const preferred = validModels.find(m => m.name === "models/gemini-2.5-flash") || 
                                      validModels.find(m => m.name === "models/gemini-2.0-flash");
                    if (preferred) {
                        targetModel = preferred.name.replace('models/', '');
                    }
                }
            } catch (e) {
                console.warn("Impossibile recuperare la lista dei modelli, uso il default", e);
            }

            const promptText = `
    Sei l'assistente per il negozio "Brico IO". Questa è la registrazione audio della riunione di "regia" settimanale tra i responsabili del negozio.
    Trascrivi le informazioni principali e genera un Verbale strutturato.

    Devi restituire SOLO codice HTML puro (senza i tag markdown come \`\`\`html), utilizzando la seguente struttura:
    <h2>Sintesi della Riunione</h2>
    <p>Riassunto dei temi principali affrontati...</p>

    <h2>Vendite della Scorsa Settimana</h2>
    <p>Dettagli sulle vendite, andamento, note importanti...</p>

    <h2>Lavori e Cantieri Completati</h2>
    <ul>
      <li>Lavoro 1</li>
    </ul>

    <h2>Lavori e Iniziative da Fare (Prossima Settimana)</h2>
    <table>
      <tr><th>Lavoro/Iniziativa</th><th>Responsabile / Chi deve eseguire</th><th>Scadenza (se detta)</th></tr>
      <tr><td>Descrizione</td><td>Nome persona</td><td>...</td></tr>
    </table>

    Assicurati che l'HTML sia pulito e usa tag semantici (h2, p, ul, li, table, tr, th, td).
            `;

            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${geminiApiKey}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    contents: [{
                        parts: [
                            { text: promptText },
                            {
                                inlineData: {
                                    mimeType: "audio/webm",
                                    data: base64Audio.split(',')[1] // Rimuove il prefisso data:audio...
                                }
                            }
                        ]
                    }],
                    generationConfig: {
                        temperature: 0.2,
                    }
                })
            });

            const data = await response.json();
            
            if (data.error) {
                throw new Error(data.error.message);
            }

            if(!data.candidates || data.candidates.length === 0) {
                throw new Error("L'Intelligenza Artificiale non ha restituito una risposta valida.");
            }

            let htmlContent = data.candidates[0].content.parts[0].text;
            
            // Pulizia output se l'IA ha messo i markdown tags
            htmlContent = htmlContent.replace(/```html/gi, '').replace(/```/g, '').trim();

            // Mostra Risultato
            const today = new Date().toLocaleDateString('it-IT');
            if(verbaleDate) verbaleDate.textContent = today;
            if(verbaleContent) verbaleContent.innerHTML = htmlContent;
            
            switchView('result');

        } catch (err) {
            alert('Errore durante l\'elaborazione: ' + err.message);
            console.error(err);
        } finally {
            if(btnRecord) btnRecord.classList.remove('hidden');
            if(processingState) {
                processingState.classList.add('hidden');
                processingState.classList.remove('flex');
            }
        }
    }

    function blobToBase64(blob) {
        return new Promise((resolve, _) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.readAsDataURL(blob);
        });
    }

    // --- Share Logic ---
    if(shareBtn) shareBtn.addEventListener('click', async () => {
        const vDate = verbaleDate ? verbaleDate.textContent : new Date().toLocaleDateString();
        const vText = verbaleContent ? verbaleContent.innerText : '';
        const contentText = "VERBALE DI REGIA - Brico IO\nData: " + vDate + "\n\n" + vText;
        
        if (navigator.share) {
            try {
                await navigator.share({
                    title: 'Verbale Regia Brico IO',
                    text: contentText,
                });
                showToast('Condiviso con successo');
            } catch (err) {
                console.log('Condivisione annullata o non supportata', err);
            }
        } else {
            // Fallback
            try {
                await navigator.clipboard.writeText(contentText);
                showToast('Testo copiato negli appunti (Condivisione nativa non supportata)');
            } catch(e) {
                alert('Impossibile copiare. Seleziona il testo manualmente.');
            }
        }
    });

    // --- History Logic ---
    if(saveVerbaleBtn) saveVerbaleBtn.addEventListener('click', () => {
        const verbaleObj = {
            id: Date.now(),
            date: verbaleDate ? verbaleDate.textContent : new Date().toLocaleDateString(),
            html: verbaleContent ? verbaleContent.innerHTML : ''
        };
        
        let historyStr = Storage.get('verbaleHistory', '[]');
        let history = [];
        try { history = JSON.parse(historyStr); } catch(e){}
        
        history.unshift(verbaleObj);
        Storage.set('verbaleHistory', JSON.stringify(history));
        
        showToast('Verbale salvato nello storico');
        switchView('history');
    });

    function loadHistory() {
        if(!historyList) return;
        
        let historyStr = Storage.get('verbaleHistory', '[]');
        let history = [];
        try { history = JSON.parse(historyStr); } catch(e){}
        
        historyList.innerHTML = '';
        
        if (!history || history.length === 0) {
            historyList.innerHTML = '<p class="text-gray-500 text-center mt-10">Nessun verbale salvato.</p>';
            return;
        }
        
        history.forEach(item => {
            const div = document.createElement('div');
            div.className = 'bg-white p-4 rounded-xl shadow-sm border border-gray-100 cursor-pointer active:bg-gray-50 flex justify-between items-center';
            div.innerHTML = `
                <div>
                    <h3 class="font-bold text-gray-800">Verbale del ${item.date}</h3>
                    <p class="text-xs text-gray-500 mt-1">Tocca per visualizzare</p>
                </div>
                <div class="flex gap-2">
                    <button class="text-brico-red p-2 delete-btn" data-id="${item.id}"><i class="fa-solid fa-trash"></i></button>
                    <i class="fa-solid fa-chevron-right text-gray-300"></i>
                </div>
            `;
            
            div.addEventListener('click', (e) => {
                if(e.target.closest('.delete-btn')) return;
                if(verbaleDate) verbaleDate.textContent = item.date;
                if(verbaleContent) verbaleContent.innerHTML = item.html;
                switchView('result');
                if(saveVerbaleBtn) saveVerbaleBtn.classList.add('hidden');
            });
            
            const deleteBtn = div.querySelector('.delete-btn');
            if(deleteBtn) {
                deleteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if(confirm('Sei sicuro di voler eliminare questo verbale?')) {
                        const newHistory = history.filter(h => h.id !== item.id);
                        Storage.set('verbaleHistory', JSON.stringify(newHistory));
                        loadHistory();
                        showToast('Verbale eliminato');
                    }
                });
            }
            
            historyList.appendChild(div);
        });
    }

    if(btnRecord && saveVerbaleBtn) {
        btnRecord.addEventListener('click', () => {
            saveVerbaleBtn.classList.remove('hidden');
        });
    }

    // Initialize the app now that DOM is ready
    init();
});
