type Receive = (id: string, opus: Uint8Array) => void;
type Status = (label: string) => void;
type Settings = { mic: boolean; listen: boolean; muted: ReadonlySet<string> };

export function transport(
  url: URL,
  ticket: string,
  muted: ReadonlySet<string>,
  receive: Receive,
  status: Status,
  onOutage: () => void,
) {
  const settings = { mic: false, listen: false, muted };
  let failures = 0;
  let retry: number | undefined;
  let current: ReturnType<typeof connect> | undefined;

  function open() {
    clearTimeout(retry);
    current = connect(url, ticket, settings, receive, status, healthy, reconnect);
  }

  function resume() {
    if (!current && !document.hidden) open();
  }

  function healthy() {
    failures = 0;
  }

  function reconnect() {
    current?.close();
    current = undefined;
    const prolonged = failures >= 8;
    if (prolonged) {
      onOutage();
      if (!settings.listen) return;
    }
    status('Reconnecting…');
    const delay = prolonged ? 30000 : Math.min(8000, 500 * 2 ** failures);
    failures++;
    retry = window.setTimeout(resume, delay * (1 + Math.random() * 0.25));
  }

  open();
  window.addEventListener('online', resume);
  document.addEventListener('visibilitychange', resume);
  return {
    settings(mic: boolean, listen: boolean) {
      settings.mic = mic;
      settings.listen = listen;
      current?.sendSettings();
    },
    send(frame: Uint8Array) {
      current?.send(frame);
    },
    close() {
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
      clearTimeout(retry);
      current?.close();
      current = undefined;
    },
  };
}

// The signaling socket doubles as the audio path when direct UDP fails.
function connect(
  url: URL,
  ticket: string,
  settings: Settings,
  receive: Receive,
  status: Status,
  healthy: () => void,
  reconnect: () => void,
) {
  const socket = new WebSocket(url, ['voice', ticket]);
  socket.binaryType = 'arraybuffer';
  let peer: RTCPeerConnection | undefined;
  let channel: RTCDataChannel | undefined;
  let fallback = false;
  let timer: number | undefined;
  let closed = false;
  const decoder = new TextDecoder();
  function signal(message: object) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  function sendSettings() {
    signal({ type: 'settings', ...settings, muted: [...settings.muted] });
  }

  function useSocket() {
    if (closed || fallback || socket.readyState !== WebSocket.OPEN) return;
    fallback = true;
    clearTimeout(timer);
    signal({ type: 'websocket' });
    peer?.close();
    status('WebSocket');
  }

  function audio(data: ArrayBuffer) {
    if (closed || !settings.listen) return;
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
      if (closed || fallback) return;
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
    if (msg === 'pong') {
      waiting = false;
      healthy();
      return;
    }
    if (fallback) return;
    if (msg === 'failed') useSocket();
    else if (msg.type === 'answer') void peer?.setRemoteDescription(msg).catch(useSocket);
    else if (typeof msg.stun === 'string') void offer(msg.stun).catch(useSocket);
  };
  let waiting = false;
  const heartbeat = window.setInterval(() => {
    if (waiting || socket.readyState !== WebSocket.OPEN) return reconnect();
    waiting = true;
    signal({ type: 'ping' });
  }, 10000);
  socket.onclose = reconnect;
  return {
    sendSettings,
    send(frame: Uint8Array) {
      if (fallback) {
        if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 300) socket.send(frame);
      } else if (channel?.readyState === 'open' && channel.bufferedAmount < 300) channel.send(frame.slice());
    },
    close() {
      closed = true;
      clearInterval(heartbeat);
      clearTimeout(timer);
      socket.onopen = socket.onmessage = socket.onclose = null;
      socket.close();
      peer?.close();
    },
  };
}
