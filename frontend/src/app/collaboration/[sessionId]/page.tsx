"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { io, Socket } from "socket.io-client";
import type { editor as MonacoEditor, Position } from "monaco-editor";

const Editor = dynamic(() => import("@monaco-editor/react"), { ssr: false });
const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
const SOCKET = process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:5000";

type ChatMessage = { id: string; session_id: string; sender_id: string; content: string; created_at: string };
type SignalPayload = { type?: string; candidate?: string; sdpMid?: string | null; sdpMLineIndex?: number | null };

export default function CollaborationPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const socketRef = useRef<Socket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof import("monaco-editor") | null>(null);
  const remoteDecorationRef = useRef<string[]>([]);
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const [code, setCode] = useState("// Start collaborating...");
  const [language, setLanguage] = useState("javascript");
  const [connected, setConnected] = useState(false);
  const [callState, setCallState] = useState("Not connected");
  const [error, setError] = useState("");
  const [sessionTitle, setSessionTitle] = useState("Collaboration room");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatError, setChatError] = useState("");
  const [sending, setSending] = useState(false);
  const [remoteUser, setRemoteUser] = useState("");
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);

  const ensurePeer = useCallback(() => {
    if (pcRef.current) return pcRef.current;
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    pc.ontrack = event => { if (remoteVideo.current) remoteVideo.current.srcObject = event.streams[0]; };
    pc.onicecandidate = event => {
      if (event.candidate) socketRef.current?.emit("rtc:signal", { sessionId, signal: event.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => setCallState(pc.connectionState);
    pcRef.current = pc;
    return pc;
  }, [sessionId]);

  useEffect(() => {
    const token = localStorage.getItem("mentorconnect_token");
    if (!token) { setError("Please log in to join this room."); return; }
    let alive = true;
    const socket = io(SOCKET, { auth: { token }, transports: ["websocket", "polling"], reconnection: true, reconnectionAttempts: 8 });
    socketRef.current = socket;

    fetch(`${API}/sessions/${sessionId}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then(async r => { const d = await r.json(); if (!r.ok || !d.success) throw new Error(d.message || "Unable to load session"); return d; })
      .then(d => { if (alive) setSessionTitle(d.session.title); })
      .catch(e => { if (alive) setError(e.message); });

    fetch(`${API}/messages/${sessionId}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then(async r => { const d = await r.json(); if (!r.ok || !d.success) throw new Error(d.message || "Unable to load chat"); return d; })
      .then(d => { if (alive) setMessages(d.messages || []); })
      .catch(e => { if (alive) setChatError(e.message); });

    socket.on("connect", () => {
      socket.emit("session:join", { sessionId }, (result: { success: boolean; error?: string }) => {
        if (!alive) return;
        if (!result?.success) setError(result?.error || "Unable to join session");
        else { setConnected(true); setError(""); }
      });
    });
    socket.on("disconnect", () => { if (alive) setConnected(false); });
    socket.on("connect_error", e => { if (alive) setError(`Connection error: ${e.message}`); });
    socket.on("code:update", (payload: { code: string; language: string }) => {
      if (!alive) return;
      setCode(payload.code);
      setLanguage(payload.language);
    });
    socket.on("cursor:update", ({ userId, position }: { userId: string; position: Position }) => {
      if (!alive || !editorRef.current || !monacoRef.current) return;
      setRemoteUser(userId.slice(0, 8));
      const range = new monacoRef.current.Range(position.lineNumber, position.column, position.lineNumber, position.column + 1);
      remoteDecorationRef.current = editorRef.current.deltaDecorations(remoteDecorationRef.current, [{
        range,
        options: { className: "mc-remote-cursor", beforeContentClassName: "mc-remote-cursor-label", hoverMessage: { value: `Participant ${userId.slice(0, 8)}` } }
      }]);
    });
    socket.on("chat:new", (message: ChatMessage) => {
      if (!alive || message.session_id !== sessionId) return;
      setMessages(prev => prev.some(m => m.id === message.id) ? prev : [...prev, message]);
    });
    socket.on("session:participant-disconnected", () => { if (alive) setCallState("Participant disconnected"); });
    socket.on("rtc:signal", async ({ signal }: { signal: SignalPayload }) => {
      try {
        const pc = ensurePeer();
        if (signal?.type === "offer") {
          await pc.setRemoteDescription(new RTCSessionDescription(signal as RTCSessionDescriptionInit));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit("rtc:signal", { sessionId, signal: pc.localDescription?.toJSON() });
          for (const candidate of pendingCandidates.current.splice(0)) await pc.addIceCandidate(candidate);
        } else if (signal?.type === "answer") {
          await pc.setRemoteDescription(new RTCSessionDescription(signal as RTCSessionDescriptionInit));
          for (const candidate of pendingCandidates.current.splice(0)) await pc.addIceCandidate(candidate);
        } else if (signal?.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(new RTCIceCandidate(signal as RTCIceCandidateInit));
          else pendingCandidates.current.push(signal as RTCIceCandidateInit);
        }
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : "Video signaling failed"); }
    });

    return () => {
      alive = false;
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
      pcRef.current?.close(); pcRef.current = null;
      localStreamRef.current?.getTracks().forEach(t => t.stop()); localStreamRef.current = null;
      if (localVideo.current) localVideo.current.srcObject = null;
      if (remoteVideo.current) remoteVideo.current.srcObject = null;
    };
  }, [sessionId, ensurePeer]);

  const changeCode = (value?: string) => {
    const next = value ?? "";
    setCode(next);
    socketRef.current?.emit("code:change", { sessionId, code: next, language });
  };

  const handleEditorMount = (editor: MonacoEditor.IStandaloneCodeEditor, monaco: typeof import("monaco-editor")) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    editor.onDidChangeCursorPosition(event => {
      socketRef.current?.emit("cursor:change", { sessionId, position: event.position });
    });
  };

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const content = chatText.trim();
    const socket = socketRef.current;
    if (!content || !socket?.connected) { setChatError("Connect to the session before sending messages."); return; }
    setSending(true); setChatError("");
    socket.emit("chat:send", { sessionId, content }, (result: { success: boolean; error?: string }) => {
      setSending(false);
      if (!result?.success) setChatError(result?.error || "Message could not be sent");
      else setChatText("");
    });
  }

  async function startCall() {
    try {
      setError("");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      localStreamRef.current = stream;
      if (localVideo.current) localVideo.current.srcObject = stream;
      const pc = ensurePeer();
      stream.getTracks().forEach(track => pc.addTrack(track, stream));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socketRef.current?.emit("rtc:signal", { sessionId, signal: pc.localDescription?.toJSON() });
      setMicEnabled(true);
      setCameraEnabled(true);
      setCallState("Calling…");
    } catch (e) { setError(e instanceof Error ? e.message : "Camera/microphone permission failed"); }
  }

  function toggleMicrophone() {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMicEnabled(track.enabled);
  }

  function toggleCamera() {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setCameraEnabled(track.enabled);
  }

  function stopCall() {
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    localStreamRef.current = null;
    pcRef.current?.close(); pcRef.current = null;
    if (localVideo.current) localVideo.current.srcObject = null;
    if (remoteVideo.current) remoteVideo.current.srcObject = null;
    setMicEnabled(true);
    setCameraEnabled(true);
    setCallState("Call ended");
  }

  return <main className="min-h-screen bg-slate-950 p-4 text-white">
    <style jsx global>{`.mc-remote-cursor{border-left:2px solid #f59e0b;margin-left:-1px}.mc-remote-cursor-label:after{content:'${remoteUser}';position:absolute;top:-18px;left:0;background:#f59e0b;color:#111827;font-size:10px;padding:1px 4px;border-radius:3px;white-space:nowrap}`}</style>
    <header className="mx-auto mb-4 flex max-w-7xl flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs text-indigo-300">MentorConnect live workspace</p><h1 className="text-xl font-bold">{sessionTitle}</h1><p className="text-xs text-slate-400">Session: {sessionId}</p></div>
      <span className={`rounded-full px-3 py-1 text-xs ${connected ? "bg-emerald-900 text-emerald-200" : "bg-amber-900 text-amber-200"}`}>{connected ? "Connected" : "Reconnecting…"}</span>
    </header>
    <div className="mx-auto grid max-w-7xl gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 p-3"><strong>Collaborative Code Editor</strong>
          <select className="rounded bg-slate-800 p-2 text-sm" value={language} onChange={e => { setLanguage(e.target.value); socketRef.current?.emit("code:change", { sessionId, code, language: e.target.value }); }}>
            {["javascript","typescript","python","java","html","css","json","sql","c","cpp","go","rust"].map(x => <option key={x}>{x}</option>)}
          </select>
        </div>
        <Editor height="64vh" theme="vs-dark" language={language} value={code} onChange={changeCode} onMount={handleEditorMount} options={{ fontSize: 14, minimap: { enabled: false }, automaticLayout: true, cursorBlinking: "smooth" }} />
        <p className="p-3 text-xs text-slate-400">Code and cursor positions are synchronized with the other authenticated session participant.</p>
      </section>
      <aside className="space-y-4">
        <section className="rounded-xl border border-slate-700 bg-slate-900 p-3">
          <div className="mb-3 flex items-center justify-between"><strong>Video call</strong><span className="text-xs text-slate-400">{callState}</span></div>
          <video ref={remoteVideo} autoPlay playsInline className="mb-2 aspect-video w-full rounded bg-black" />
          <video ref={localVideo} autoPlay muted playsInline className="aspect-video w-full rounded bg-black" />
          <button onClick={startCall} disabled={!connected || !!localStreamRef.current} className="mt-3 w-full rounded-lg bg-indigo-600 p-3 text-sm font-semibold disabled:opacity-40">Start video call</button>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button onClick={toggleMicrophone} disabled={!localStreamRef.current} className="rounded-lg border border-slate-600 p-2 text-sm disabled:opacity-40">{micEnabled ? "Mute mic" : "Unmute mic"}</button>
            <button onClick={toggleCamera} disabled={!localStreamRef.current} className="rounded-lg border border-slate-600 p-2 text-sm disabled:opacity-40">{cameraEnabled ? "Turn camera off" : "Turn camera on"}</button>
          </div>
          <button onClick={stopCall} className="mt-2 w-full rounded-lg border border-rose-700 p-2 text-sm text-rose-300">End call</button>
          <p className="mt-2 text-xs text-slate-400">Camera/microphone access is required. A TURN server may be needed on restrictive networks.</p>
        </section>
        <section className="rounded-xl border border-slate-700 bg-slate-900 p-3">
          <div className="mb-3 flex items-center justify-between"><strong>Live chat</strong><span className="text-xs text-slate-400">{messages.length} messages</span></div>
          <div className="mb-3 max-h-64 space-y-2 overflow-y-auto" aria-live="polite">
            {messages.length === 0 ? <p className="py-6 text-center text-xs text-slate-500">No messages yet. Say hello!</p> : messages.map(m => <div key={m.id} className="rounded-lg bg-slate-800 p-2"><p className="text-[10px] text-indigo-300">{m.sender_id.slice(0, 8)} · {new Date(m.created_at).toLocaleTimeString()}</p><p className="mt-1 break-words text-sm">{m.content}</p></div>)}
          </div>
          <form onSubmit={sendMessage} className="flex gap-2"><input value={chatText} onChange={e => setChatText(e.target.value)} maxLength={4000} placeholder="Write a message…" className="min-w-0 flex-1 rounded-lg bg-slate-800 px-3 py-2 text-sm outline-none" /><button disabled={!chatText.trim() || sending || !connected} className="rounded-lg bg-indigo-600 px-3 text-sm font-semibold disabled:opacity-40">Send</button></form>
          {chatError && <p className="mt-2 text-xs text-rose-300">{chatError}</p>}
        </section>
        {error && <p className="rounded-lg bg-red-950 p-3 text-sm text-red-200">{error}</p>}
        <a href="/" className="block rounded-lg border border-slate-700 p-3 text-center text-sm">Back to dashboard</a>
      </aside>
    </div>
  </main>;
}
