require('dotenv').config();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;
const SECRET_KEY_BASE64 = process.env.SECRET_KEY_BASE64;

// --- MongoDB ---
mongoose.connect(MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
}).then(() => console.log('MongoDB connected'))
  .catch(err => console.error(' MongoDB error:', err));

const messageSchema = new mongoose.Schema({
  room: String,           // unique room ID (sorted usernames)
  username: String,
  encrypted: Object,
  createdAt: { type: Date, default: Date.now }
});
const Message = mongoose.model('Message', messageSchema);

// --- Express + Socket.IO setup ---
const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static('public'));

const onlineUsers = new Map(); // socket.id → username

// --- Helper: consistent room name for any pair ---
function makeRoom(u1, u2) {
  return [u1, u2].sort().join('__');
}

// --- Socket.IO logic ---
io.on('connection', (socket) => {
  console.log(' Connected:', socket.id);

  // Send encryption key
  socket.emit('key', SECRET_KEY_BASE64);

  let currentUser = null;

  // User joins
  socket.on('join', (username) => {
    currentUser = username.trim();
    onlineUsers.set(socket.id, currentUser);

    io.emit('updateUsers', Array.from(onlineUsers.values()));
    console.log(` ${currentUser} joined`);
  });

  // Start a private chat
  socket.on('startPrivateChat', async (targetUser) => {
    if (!currentUser || !targetUser) return;
    const room = makeRoom(currentUser, targetUser);
    socket.join(room);

    // Load previous messages for this pair
    const messages = await Message.find({ room }).sort({ createdAt: 1 });
    socket.emit('loadMessages', messages);
  });

  // Handle message in private chat
  socket.on('privateMessage', async (msg) => {
    const { to, encrypted } = msg;
    const room = makeRoom(currentUser, to);

    const message = new Message({
      room,
      username: currentUser,
      encrypted
    });
    await message.save();

    // Emit only to both participants
    io.to(room).emit('chatMessage', {
      username: currentUser,
      encrypted
    });
  });

  // Disconnect
  socket.on('disconnect', () => {
    const username = onlineUsers.get(socket.id);
    onlineUsers.delete(socket.id);
    io.emit('updateUsers', Array.from(onlineUsers.values()));
    console.log(`${username} left`);
  });
});

server.listen(PORT, () =>
  console.log(`Private chat server running at http://localhost:${PORT}`)
);
