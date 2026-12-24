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
  let stun = '';
  let canUpgrade = false;
  let attempt = 0;
  let delay = 30000;
  let lastAudio = -Infinity;
  let timer: number | undefined;
  let offerBytes = 0;
  let closed = false;
  const decoder = new TextDecoder();
  function signal(message: object) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  function sendSettings() {
    signal({ type: 'settings', ...settings, muted: [...settings.muted] });
  }

  function idle() {
    return (
      !document.hidden &&
      socket.readyState === WebSocket.OPEN &&
      !socket.bufferedAmount &&
      performance.now() - lastAudio >= 1000
    );
  }

  function retry() {
    if (!idle()) {
      timer = window.setTimeout(retry, 5000);
      return;
    }
    delay = Math.min(300000, delay * 2);
    offer();
  }

  function useSocket() {
    if (closed || socket.readyState !== WebSocket.OPEN) return;
    clearTimeout(timer);
    offerBytes = 0;
    signal({ type: 'websocket' });
    const old = peer;
    peer = undefined;
    channel = undefined;
    old?.close();
    if (!fallback) status('WebSocket');
    fallback = true;
    if (canUpgrade) timer = window.setTimeout(retry, delay * (1 + Math.random() * 0.25));
  }

  function audio(data: ArrayBuffer) {
    if (closed || !settings.listen) return;
    if (fallback) lastAudio = performance.now();
    const bytes = new Uint8Array(data);
    const end = bytes.indexOf(0);
    if (end > 0 && end + 1 < bytes.length) receive(decoder.decode(bytes.subarray(0, end)), bytes.subarray(end + 1));
  }

  function offer() {
    const id = ++attempt;
    let pc: RTCPeerConnection;
    let dc: RTCDataChannel;
    try {
      pc = peer = new RTCPeerConnection({ iceServers: stun ? [{ urls: stun }] : [] });
      dc = pc.createDataChannel('voice', { maxRetransmits: 0 });
    } catch {
      return useSocket();
    }
    const current = () => !closed && peer === pc;
    function fail() {
      if (current()) useSocket();
    }
    function activate() {
      clearTimeout(timer);
      if (fallback) signal({ type: 'upgrade' });
      channel = dc;
      fallback = false;
      status('WebRTC');
    }

    // Require two quick round trips a second apart before leaving a working socket.
    let replies = 0;
    function probe() {
      if (!current()) return;
      if (!idle() || dc.readyState !== 'open') return fail();
      clearTimeout(timer);
      timer = window.setTimeout(fail, 400);
      dc.send('probe');
    }
    dc.binaryType = 'arraybuffer';
    dc.onopen = () => {
      if (!current()) return;
      if (fallback) probe();
      else activate();
    };
    dc.onmessage = (e) => {
      if (!current()) return;
      if (channel === dc && typeof e.data !== 'string') return audio(e.data);
      if (!fallback || e.data !== 'probe') return;
      if (!idle()) return fail();
      clearTimeout(timer);
      if (++replies === 2) activate();
      else timer = window.setTimeout(probe, 1000);
    };
    dc.onclose = dc.onerror = fail;
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') fail();
    };
    pc.onicecandidate = (e) => {
      if (!current() || e.candidate || !pc.localDescription) return;
      if (fallback && !idle()) return fail();
      signal({ type: 'offer', sdp: pc.localDescription.sdp, attempt: id });
      if (fallback) offerBytes = socket.bufferedAmount;
    };
    timer = window.setTimeout(fail, fallback ? 8000 : 3000);
    void pc
      .createOffer()
      .then((description) => pc.setLocalDescription(description))
      .catch(fail);
  }

  socket.onopen = sendSettings;
  socket.onmessage = (e) => {
    if (typeof e.data !== 'string') {
      audio(e.data);
      return;
    }
    const msg = JSON.parse(e.data);
    if (msg === 'pong') {
      waiting = false;
      healthy();
      return;
    }
    if (typeof msg.stun === 'string') {
      stun = msg.stun;
      canUpgrade = msg.upgrade === true && typeof RTCPeerConnection !== 'undefined';
      offer();
      return;
    }
    if (!peer || (msg.attempt !== undefined && msg.attempt !== attempt)) return;
    if (msg === 'failed' || msg.type === 'failed') useSocket();
    else if (msg.type === 'answer') {
      offerBytes = 0;
      const pc = peer;
      void pc.setRemoteDescription(msg).catch(() => {
        if (peer === pc) useSocket();
      });
    }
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
        lastAudio = performance.now();
        // An offer queued in this turn doesn't count towards the audio backlog.
        if (socket.bufferedAmount < offerBytes) offerBytes = 0;
        if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < offerBytes + 300) socket.send(frame);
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
