const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/master', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'master.html')));

// Room state
const roomState  = {};   // { userId: { userId, name, instrument, octave, socketId } }
let   sheetContent = ''; // Shared chord sheet

io.on('connection', (socket) => {
  console.log(`[+] ${socket.id}`);

  // Send current state to new connection
  socket.emit('room_state',   { users: Object.values(roomState) });
  socket.emit('sheet_update', { content: sheetContent });

  socket.on('user_join', ({ userId, name, instrument, octave }) => {
    roomState[userId] = { userId, name, instrument, octave: octave ?? 4, socketId: socket.id };
    io.emit('user_join',   { userId, name, instrument, octave: octave ?? 4 });
    io.emit('room_state',  { users: Object.values(roomState) });
  });

  socket.on('user_leave', ({ userId }) => {
    if (roomState[userId]) {
      delete roomState[userId];
      io.emit('user_leave',  { userId });
      io.emit('room_state',  { users: Object.values(roomState) });
    }
  });

  socket.on('change_instrument', ({ userId, instrument, octave }) => {
    if (roomState[userId]) {
      roomState[userId].instrument = instrument;
      if (octave !== undefined) roomState[userId].octave = octave;
      io.emit('change_instrument', { userId, instrument, octave: roomState[userId].octave });
    }
  });

  socket.on('change_octave', ({ userId, octave }) => {
    if (roomState[userId]) {
      roomState[userId].octave = octave;
      io.emit('change_octave', { userId, octave });
    }
  });

  socket.on('note_on',  ({ userId, note, velocity, instrument }) =>
    io.emit('note_on',  { userId, note, velocity, instrument }));

  socket.on('note_off', ({ userId, note, instrument }) =>
    io.emit('note_off', { userId, note, instrument }));

  socket.on('chat_message', ({ userId, name, text }) => {
    const safe = (text || '').trim().slice(0, 200);
    if (!safe) return;
    io.emit('chat_message', { userId, name, text: safe, timestamp: Date.now() });
  });

  socket.on('set_sheet', ({ content }) => {
    sheetContent = (content || '').slice(0, 8000);
    io.emit('sheet_update', { content: sheetContent });
  });

  socket.on('disconnect', () => {
    const entry = Object.values(roomState).find(u => u.socketId === socket.id);
    if (entry) {
      delete roomState[entry.userId];
      io.emit('user_leave', { userId: entry.userId });
      io.emit('room_state', { users: Object.values(roomState) });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🎸 asi-band  http://localhost:${PORT}/`);
  console.log(`🔊 master    http://localhost:${PORT}/master\n`);
});
