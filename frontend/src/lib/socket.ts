import { io, type Socket } from 'socket.io-client';
import { boot } from './config';

export function createSocket(token: string): Socket {
  return io(boot.realtimeUrl, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
    timeout: 10_000,
    autoConnect: true,
  });
}
