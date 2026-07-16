// Professional Backend-Driven Conversational AI Chat Widget
const chatToggle = document.getElementById('chatToggle');
const chatWidget = document.getElementById('chatWidget');
const chatClose = document.getElementById('chatClose');
const chatWindow = document.getElementById('chatWindow');
const chatInput = document.getElementById('chatInput');
const chatSend = document.getElementById('chatSend');
const chatBody = document.getElementById('chatBody');
const quickReplies = document.getElementById('quickReplies');

// Conversational Memory
let chatHistory = [
    { sender: 'agent', text: "Hi there! 😊 I'm Mila from Maimoon Dental Care. Hope you are having a wonderful day!\n\nHow can I help you today? Are you experiencing any tooth pain, or just looking to schedule a checkup?" }
];
let sessionBookings = [];

// Open / Close Chat Panel
if (chatToggle && chatWidget) {
    chatToggle.addEventListener('click', () => {
        chatWidget.classList.toggle('open');
        const dot = chatToggle.querySelector('.chat-notification-dot');
        if (dot) dot.style.display = 'none';
        scrollToBottom();
    });
}

if (chatClose && chatWidget) {
    chatClose.addEventListener('click', () => {
        chatWidget.classList.remove('open');
    });
}

// Convert markdown-like strings to safe HTML for display
function parseMarkdown(text) {
    return text
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');
}

// Render Messages
function renderMessage(sender, text) {
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${sender}`;
    bubble.innerHTML = parseMarkdown(text);
    chatBody.appendChild(bubble);
    scrollToBottom();
}

function scrollToBottom() {
    chatBody.scrollTop = chatBody.scrollHeight;
}

// Show Typing Indicator
function showTypingIndicator() {
    const typingBubble = document.createElement('div');
    typingBubble.className = 'chat-bubble agent typing';
    typingBubble.id = 'typingIndicator';
    typingBubble.innerHTML = `
        <div class="typing-dots">
            <span></span>
            <span></span>
            <span></span>
        </div>
    `;
    chatBody.appendChild(typingBubble);
    scrollToBottom();
}

function removeTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) indicator.remove();
}

// Render Quick Replies
function renderQuickReplies(replies) {
    quickReplies.innerHTML = '';
    if (!replies || replies.length === 0) {
        quickReplies.style.display = 'none';
        return;
    }

    replies.forEach(reply => {
        const btn = document.createElement('button');
        btn.className = 'quick-reply-btn';
        btn.textContent = reply;
        btn.onclick = () => handleQuickReply(reply);
        quickReplies.appendChild(btn);
    });
    quickReplies.style.display = 'flex';
}

// Handle Quick Reply Click
function handleQuickReply(text) {
    if (text === 'No, Start Over' || text === 'Start Over') {
        startOver();
    } else {
        sendMessage(text);
    }
}

// Reset Conversation State
function startOver() {
    chatHistory = [
        { sender: 'agent', text: "Sure, let's start fresh. 😊 How can I help you today? Are you experiencing any tooth pain, or just looking to schedule a checkup?" }
    ];
    chatBody.innerHTML = '';
    renderMessage('agent', chatHistory[0].text);
    renderQuickReplies(["Routine Checkup", "Root Canal Treatment", "Teeth Scaling & Cleaning", "Braces & Aligners", "Dental Implants"]);
}

// Post Booking Data to Express Endpoint
async function submitBookingToServer(data) {
    try {
        const response = await fetch('/api/book', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                ...data,
                source: 'AI Coordinator (Mila)'
            })
        });
        const resJson = await response.json();
        return resJson.success;
    } catch (e) {
        console.error('Submit booking failed:', e);
        return false;
    }
}

// Send standard chat message (calls Gemini/fallback Q&A on backend)
async function sendMessage(text) {
    if (!text.trim()) return;

    // Render User Message bubble
    renderMessage('user', text);
    chatHistory.push({ sender: 'user', text });

    // Show Typing Indicator
    showTypingIndicator();
    quickReplies.style.display = 'none';

    try {
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ 
                history: chatHistory,
                sessionBookings: sessionBookings
            })
        });

        const result = await response.json();
        removeTypingIndicator();

        // Render Agent Response
        renderMessage('agent', result.text);
        chatHistory.push({ sender: 'agent', text: result.text });

        // If backend returned booking details, finalize booking
        if (result.bookingDetails) {
            const success = await submitBookingToServer(result.bookingDetails);
            if (success) {
                sessionBookings.push(result.bookingDetails);
            }
        }

        // Render Quick Replies
        renderQuickReplies(result.quickReplies);

    } catch (error) {
        console.error('Error fetching chat response:', error);
        removeTypingIndicator();
        renderMessage('agent', "I'm having trouble connecting to the clinic server. Please call us directly at **0333 0245353**.");
    }
}

// Text Input Send Handlers
if (chatSend && chatInput) {
    chatSend.addEventListener('click', () => {
        const text = chatInput.value;
        chatInput.value = '';
        sendMessage(text);
    });

    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            const text = chatInput.value;
            chatInput.value = '';
            sendMessage(text);
        }
    });
}

// Initialize Quick Replies on first load
renderQuickReplies(["Routine Checkup", "Root Canal Treatment", "Teeth Scaling & Cleaning", "Braces & Aligners", "Dental Implants"]);
