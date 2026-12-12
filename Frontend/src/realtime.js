import { io } from 'socket.io-client';

const socketUrl = import.meta.env.VITE_SOCKET_URL || 'http://127.0.0.1:5000';

export const trackingSocket = io(socketUrl, {
  transports: ['websocket', 'polling'],
  autoConnect: true,
});
