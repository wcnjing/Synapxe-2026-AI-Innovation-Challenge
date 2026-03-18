import { io, type Socket } from 'socket.io-client'

let sharedSocket: Socket | null = null

export function getSocket(): Socket {
  if (!sharedSocket || sharedSocket.disconnected) {
    sharedSocket?.removeAllListeners()
    sharedSocket = io('/', {
      transports: ['polling', 'websocket'], // polling first so Vite proxy handshake works, then upgrades
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    })
  }
  return sharedSocket
}
