// The signaling socket doubles as the audio path when direct UDP fails.
export function transport(
  url: URL,
  ticket: string,
  muted: ReadonlySet<string>,
  receive: (id: string, opus: Uint8Array) => void,
  status: (label: string) => void,
  disconnected: () => void,
) {
  const socket = new WebSocket(url, ['voice', ticket]);
  socket.binaryType = 'arraybuffer';
  let peer: RTCPeerConnection | undefined;
  let channel: RTCDataChannel | undefined;
  let fallback = false;
  let timer: number | undefined;
  const settings = { type: 'settings', mic: false, listen: false };
  const decoder = new TextDecoder();
  function signal(message: object) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  function sendSettings() {
    signal({ ...settings, muted: [...muted] });
  }

  function useSocket() {
    if (fallback || socket.readyState !== WebSocket.OPEN) return;
    fallback = true;
    clearTimeout(timer);
    signal({ type: 'websocket' });
    peer?.close();
    status('WebSocket');
  }

  function audio(data: ArrayBuffer) {
    if (!settings.listen) return;
    const bytes = new Uint8Array(data);
    const end = bytes.indexOf(0);
    if (end > 0 && end + 1 < bytes.length) receive(decoder.decode(bytes.subarray(0, end)), bytes.subarray(end + 1));
  }

  async function offer(stun: string) {
    timer = window.setTimeout(useSocket, 3000);
    const pc = (peer = new RTCPeerConnection({ iceServers: stun ? [{ urls: stun }] : [] }));
    const dc = (channel = pc.createDataChannel('voice', { maxRetransmits: 0 }));
    dc.binaryType = 'arraybuffer';
    dc.onmessage = (e) => {
      if (!fallback) audio(e.data);
    };
    dc.onopen = () => {
      if (fallback) return;
      clearTimeout(timer);
      status('WebRTC');
    };
    dc.onclose = dc.onerror = useSocket;
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') useSocket();
    };
    pc.onicecandidate = (e) => {
      if (!e.candidate && !fallback && pc.localDescription) signal(pc.localDescription);
    };
    await pc.setLocalDescription(await pc.createOffer());
  }

  socket.onopen = sendSettings;
  socket.onmessage = (e) => {
    if (typeof e.data !== 'string') {
      if (fallback) audio(e.data);
      return;
    }
    const msg = JSON.parse(e.data);
    if (fallback || msg === 'pong') return;
    if (msg === 'failed') useSocket();
    else if (msg.type === 'answer') void peer?.setRemoteDescription(msg).catch(useSocket);
    else if (typeof msg.stun === 'string') void offer(msg.stun).catch(useSocket);
  };
  const heartbeat = window.setInterval(() => signal({ type: 'ping' }), 10000);
  socket.onclose = disconnected;
  return {
    settings(mic: boolean, listen: boolean) {
      settings.mic = mic;
      settings.listen = listen;
      sendSettings();
    },
    send(frame: Uint8Array) {
      if (fallback) {
        if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 300) socket.send(frame);
      } else if (channel?.readyState === 'open' && channel.bufferedAmount < 300) channel.send(frame.slice());
    },
    close() {
      clearInterval(heartbeat);
      clearTimeout(timer);
      socket.onclose = null;
      socket.close();
      peer?.close();
    },
  };
}
