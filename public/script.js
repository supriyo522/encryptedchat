const socket = io();

const usernameInput = document.getElementById('username');
const msgInput = document.getElementById('msg');
const sendBtn = document.getElementById('send');
const messagesList = document.getElementById('messages');
const userList = document.getElementById('user-list');

let username = '';
let currentChatUser = null;
let secretKey;

// === Encryption helpers ===
function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function importSharedKey(base64) {
  const raw = base64ToArrayBuffer(base64);
  secretKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function encryptMessage(text) {
  const enc = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, secretKey, enc.encode(text));
  return { iv: Array.from(iv), data: Array.from(new Uint8Array(encrypted)) };
}

async function decryptMessage(ivArr, dataArr) {
  const iv = new Uint8Array(ivArr);
  const data = new Uint8Array(dataArr);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, secretKey, data);
  return new TextDecoder().decode(decrypted);
}

// === Socket setup ===
socket.on('key', async (keyBase64) => {
  await importSharedKey(keyBase64);
  console.log(' Key imported from server');
});

// User joins
usernameInput.addEventListener('change', () => {
  username = usernameInput.value.trim();
  if (username) socket.emit('join', username);
});

// Display online users
socket.on('updateUsers', (users) => {
  userList.innerHTML = '';
  users.forEach(u => {
    if (u === username) return; // skip yourself
    const li = document.createElement('li');
    li.textContent = u;
    li.classList.add('online');
    li.style.cursor = 'pointer';
    li.addEventListener('click', () => startPrivateChat(u));
    userList.appendChild(li);
  });
});

// Start private chat
function startPrivateChat(targetUser) {
  currentChatUser = targetUser;
  messagesList.innerHTML = '';
  socket.emit('startPrivateChat', targetUser);
  addSystemMessage(`🔒 Chatting privately with ${targetUser}`);
}

// Load previous messages for that chat
socket.on('loadMessages', async (messages) => {
  for (const msg of messages) {
    try {
      const text = await decryptMessage(msg.encrypted.iv, msg.encrypted.data);
      addMessage({ username: msg.username, text });
    } catch {
      addMessage({ username: msg.username, text: '[Encrypted message]' });
    }
  }
});

// Receive new chat message
socket.on('chatMessage', async (msg) => {
  const text = await decryptMessage(msg.encrypted.iv, msg.encrypted.data);
  addMessage({ username: msg.username, text });
});

// === Sending messages ===
sendBtn.addEventListener('click', async () => {
  const text = msgInput.value.trim();
  if (!username) return alert('Enter your name first!');
  if (!currentChatUser) return alert('Select someone to chat with!');
  if (!text) return;

  const encrypted = await encryptMessage(text);
  socket.emit('privateMessage', { to: currentChatUser, encrypted });
  msgInput.value = '';
});

// === UI helpers ===
function addMessage(msg) {
  const li = document.createElement('li');
  li.textContent = `${msg.username}: ${msg.text}`;
  messagesList.appendChild(li);
  messagesList.scrollTop = messagesList.scrollHeight;
}

function addSystemMessage(text) {
  const li = document.createElement('li');
  li.textContent = text;
  li.classList.add('system');
  messagesList.appendChild(li);
}
