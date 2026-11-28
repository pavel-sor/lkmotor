document.addEventListener('DOMContentLoaded', () => {
    const toggleBtn = document.getElementById('chatToggleBtn');
    const chatWindow = document.getElementById('chatWindow');
    const closeBtn = document.getElementById('chatCloseBtn');
    const messagesEl = document.getElementById('chatMessages');
    const inputEl = document.getElementById('chatInput');
    const sendBtn = document.getElementById('chatSendBtn');

    if (!toggleBtn || !chatWindow) return;

    // Восстанавливаем состояние чата при загрузке страницы
    const isChatOpen = sessionStorage.getItem('chatOpen') === 'true';
    if (isChatOpen) {
        chatWindow.style.display = 'flex';
        toggleBtn.style.display = 'none';
    }

    // Функция для открытия окна
    function openChat() {
        chatWindow.style.display = 'flex';
        toggleBtn.style.display = 'none';
        sessionStorage.setItem('chatOpen', 'true');
        inputEl.focus();
    }

    // Функция для закрытия окна
    function closeChat() {
        chatWindow.style.display = 'none';
        toggleBtn.style.display = 'flex';
        sessionStorage.setItem('chatOpen', 'false');
    }

    // 1. Открытие по кнопке
    toggleBtn.addEventListener('click', openChat);

    // 2. Закрытие по крестику
    closeBtn.addEventListener('click', closeChat);

    // 3. Закрытие по клику вне окна (на фон)
    document.addEventListener('click', (e) => {
        if (chatWindow.style.display !== 'none') {
            if (!chatWindow.contains(e.target) && !toggleBtn.contains(e.target)) {
                closeChat();
            }
        }
    });

    // --- Логика отправки сообщений ---
    async function sendMessage() {
        const text = inputEl.value.trim();
        if (!text) return;

        // 1. Добавляем сообщение пользователя
        addMessage(text, 'user');
        inputEl.value = '';
        inputEl.focus();

        // 2. Показываем индикатор "печатает..."
        const typingDiv = document.createElement('div');
        typingDiv.className = 'message bot';
        typingDiv.textContent = 'Печатает...';
        typingDiv.id = 'typingIndicator';
        messagesEl.appendChild(typingDiv);
        messagesEl.scrollTop = messagesEl.scrollHeight;

        try {
            // 3. Отправляем запрос на сервер
            const res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: text })
            });
            const data = await res.json();

            // 4. Удаляем индикатор и добавляем ответ
            document.getElementById('typingIndicator')?.remove();
            
            if (res.ok) {
                addMessage(data.reply, 'bot');
            } else {
                addMessage(data.error || 'Ошибка сервера', 'bot');
            }
        } catch (err) {
            document.getElementById('typingIndicator')?.remove();
            addMessage('Ошибка сети. Попробуйте позже.', 'bot');
        }
    }

    function addMessage(text, type) {
        const div = document.createElement('div');
        div.className = `message ${type}`;
        div.textContent = text;
        messagesEl.appendChild(div);
        messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    sendBtn.addEventListener('click', sendMessage);
    inputEl.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendMessage();
    });
});