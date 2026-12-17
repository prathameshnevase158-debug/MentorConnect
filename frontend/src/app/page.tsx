
"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { io, Socket } from "socket.io-client";
import {
  LayoutDashboard, CalendarDays, Users, Code2, MessageCircle,
  Settings, Search, Bell, Plus, ArrowUpRight, Video,
  Clock, ChevronDown, Play, Zap, Menu, X,
  CheckCircle2, MoreHorizontal
} from "lucide-react";

interface ChatMessage {
  id: string;
  session_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

interface Profile { id: string; name: string; role: "mentor" | "student"; bio?: string | null; skills?: string[]; created_at?: string; }

interface Session {
  id: string;
  title: string;
  description: string | null;
  mentor_id: string;
  student_id: string;
  scheduled_at: string | null;
  status: string;
  created_at: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

export default function Home() {
  const router = useRouter();
  const [active, setActive] = useState("Overview");
  const [showMenu, setShowMenu] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [sessionCode, setSessionCode] = useState("");
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");

  const [sessions, setSessions] = useState<Session[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [currentRole, setCurrentRole] = useState<"mentor" | "student">("student");
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionError, setSessionError] = useState("");

  // Create session form states
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [mentorId, setMentorId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");

  // Session chat states
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [chatError, setChatError] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const socketRef = useRef<Socket | null>(null);

  const fetchProfiles = async () => {
    try {
      setProfileLoading(true); setProfileError("");
      const response = await fetch(`${API_URL}/profiles`, { headers: getAuthHeaders(), cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to load profiles");
      setProfiles(result.profiles || []);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Unable to load profiles");
    } finally { setProfileLoading(false); }
  };

  const fetchSessions = async () => {
    try {
      setSessionError("");
      const response = await fetch(`${API_URL}/sessions`, { headers: getAuthHeaders() });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load sessions");
      }

      setSessions(result.sessions || []);
    } catch (error) {
      console.error(error);
      setSessionError("Unable to load sessions. Please try again.");
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem("mentorconnect_token");
    if (!token) { router.replace("/login"); return; }
    fetchSessions();
    fetchProfiles();

    try {
      const storedUser = localStorage.getItem("mentorconnect_user");
      if (storedUser) {
        const parsedUser = JSON.parse(storedUser);
        setCurrentUserId(parsedUser.id || "");
        setCurrentRole(parsedUser.user_metadata?.role === "mentor" ? "mentor" : "student");
      }
    } catch (error) {
      console.error("Unable to read saved user", error);
    }
  }, []);

  const getAuthHeaders = () => {
    const token = localStorage.getItem("mentorconnect_token");
    if (!token) throw new Error("Please log in again. Authentication token is missing.");
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
  };

  const fetchMessages = async (sessionId: string, showLoader = false) => {
    try {
      if (showLoader) setChatLoading(true);
      setChatError("");

      const response = await fetch(`${API_URL}/messages/${sessionId}`, {
        method: "GET",
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load messages");
      }

      setMessages(result.messages || []);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Unable to load messages");
    } finally {
      if (showLoader) setChatLoading(false);
    }
  };

  useEffect(() => {
    if (active !== "Session Room" || !selectedSession?.id) return;
    let mounted = true;
    setMessages([]);
    fetchMessages(selectedSession.id, true);

    const token = localStorage.getItem("mentorconnect_token");
    if (!token) {
      setChatError("Please log in again. Authentication token is missing.");
      return;
    }

    const socket = io(process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:5000", {
      auth: { token },
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      socket.emit("session:join", { sessionId: selectedSession.id }, (result: { success: boolean; message?: string }) => {
        if (!result?.success && mounted) setChatError(result?.message || "Unable to join live chat");
      });
    });
    socket.on("chat:new", (message: ChatMessage) => {
      if (!mounted || message.session_id !== selectedSession.id) return;
      setMessages(previous => previous.some(item => item.id === message.id) ? previous : [...previous, message]);
    });
    socket.on("connect_error", (error: Error) => {
      if (mounted) setChatError(`Live chat connection failed: ${error.message}`);
    });

    return () => {
      mounted = false;
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [active, selectedSession?.id]);

  const handleSendMessage = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const content = chatText.trim();
    if (!content || !selectedSession) return;

    try {
      setSendingMessage(true);
      setChatError("");

      const socket = socketRef.current;
      if (!socket?.connected) throw new Error("Live chat is not connected. Reopen the session and try again.");
      socket.emit("chat:send", { sessionId: selectedSession.id, content }, (result: { success: boolean; message?: ChatMessage; error?: string }) => {
        if (!result?.success) {
          setChatError(result?.error || "Unable to send message");
          return;
        }
        setChatText("");
      });
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Unable to send message");
    } finally {
      setSendingMessage(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (currentRole !== "mentor") { setFormError("Only a mentor account can create a session. Students should use Join Session."); return; }
    const savedUser = JSON.parse(localStorage.getItem("mentorconnect_user") || "{}");
    const effectiveMentorId = savedUser.id || "";
    if (!title.trim() || !effectiveMentorId || !studentId.trim()) {
      setFormError("Please select a student and enter a session title.");
      return;
    }

    try {
      setCreating(true);

      const response = await fetch(`${API_URL}/sessions/create`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          title,
          description,
          mentor_id: effectiveMentorId,
          student_id: studentId.trim(),
          scheduled_at: scheduledAt
            ? new Date(scheduledAt).toISOString()
            : null,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Session creation failed");
      }

      setTitle("");
      setDescription("");
      setMentorId("");
      setStudentId("");
      setScheduledAt("");
      setShowCreate(false);

      await fetchSessions();
      alert("Session created successfully!");
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Something went wrong"
      );
    } finally {
      setCreating(false);
    }
  };

  const handleSessionStatus = async (status: "active" | "completed") => {
    if (!selectedSession) return;
    try {
      const response = await fetch(`${API_URL}/sessions/${selectedSession.id}/status`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to update session status");
      setSelectedSession(result.session);
      setSessions(previous => previous.map(item => item.id === result.session.id ? result.session : item));
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : "Unable to update session");
    }
  };

  const handleJoinSession = async () => {
    const code = sessionCode.trim();
    if (!code) {
      setJoinError("Please enter a session code.");
      return;
    }

    try {
      setJoining(true);
      setJoinError("");

      // Verify the code against sessions returned by the existing sessions API.
      const response = await fetch(`${API_URL}/sessions`, { headers: getAuthHeaders() });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to verify session.");
      }

      const matchedSession = (result.sessions || []).find(
        (session: Session) => session.id.toLowerCase() === code.toLowerCase()
      );

      if (!matchedSession) {
        setJoinError("Session not found. Please check the session code.");
        return;
      }

      setSessions(result.sessions || []);
      setSelectedSession(matchedSession);
      setShowJoin(false);
      setSessionCode("");
      setActive("Session Room");
    } catch (error) {
      setJoinError(
        error instanceof Error ? error.message : "Unable to join session."
      );
    } finally {
      setJoining(false);
    }
  };

  const navigation = [
    { name: "Overview", icon: LayoutDashboard },
    { name: "My Sessions", icon: CalendarDays },
    { name: "Mentors", icon: Users },
    { name: "Code Editor", icon: Code2 },
    { name: "Messages", icon: MessageCircle },
  ];

  const formatDate = (date: string | null) => {
    if (!date) return "Schedule not set";

    return new Date(date).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <main className="min-h-screen bg-[#f7f8fc] text-slate-800">
      <div className="flex min-h-screen">

        {showMenu && (
          <div
            className="fixed inset-0 z-40 bg-black/40 lg:hidden"
            onClick={() => setShowMenu(false)}
          />
        )}

        <aside
          className={`${showMenu ? "translate-x-0" : "-translate-x-full"} fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-100 bg-white p-6 transition-transform lg:static lg:translate-x-0`}
        >
          <div className="mb-10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <Code2 size={23} />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight">MentorConnect</h1>
                <p className="text-[10px] font-medium uppercase tracking-[2px] text-slate-400">
                  Learn Together
                </p>
              </div>
            </div>
            <button className="lg:hidden" onClick={() => setShowMenu(false)}>
              <X />
            </button>
          </div>

          <p className="mb-4 px-2 text-[10px] font-bold uppercase tracking-[2px] text-slate-400">
            Workspace
          </p>

          <nav className="space-y-1">
            {navigation.map((item) => (
              <button
                key={item.name}
                onClick={() => {
                  setActive(item.name);
                  setShowMenu(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${
                  active === item.name
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <item.icon size={19} />
                {item.name}
                {item.name === "Messages" && (
                  <span className="ml-auto rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] text-white">
                    2
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="mt-10">
            <p className="mb-4 px-2 text-[10px] font-bold uppercase tracking-[2px] text-slate-400">
              Account
            </p>
            <button
              onClick={() => setActive("Settings")}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-slate-500 hover:bg-slate-50"
            >
              <Settings size={19} /> Settings
            </button>
          </div>

          <div className="mt-auto rounded-2xl bg-indigo-600 p-4 text-white">
            <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
              <Zap size={19} />
            </div>
            <p className="text-sm font-bold">Keep Growing!</p>
            <p className="mt-1 text-xs leading-5 text-indigo-100">
              Consistency is the key to becoming a better developer.
            </p>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/20">
              <div className="h-full w-[70%] rounded-full bg-white" />
            </div>
            <p className="mt-2 text-[10px] text-indigo-100">
              Your learning journey starts here
            </p>
          </div>
        </aside>

        <section className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-[76px] items-center justify-between border-b border-slate-100 bg-white/95 px-5 backdrop-blur md:px-9">
            <div className="flex items-center gap-3">
              <button className="lg:hidden" onClick={() => setShowMenu(true)}>
                <Menu />
              </button>
              <div>
                <p className="text-xs text-slate-400">Workspace / {active}</p>
                <h2 className="text-lg font-bold">{active}</h2>
              </div>
            </div>

            <div className="flex items-center gap-3 md:gap-5">
              <div className="hidden items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 md:flex">
                <Search size={17} className="text-slate-400" />
                <input
                  placeholder="Search anything..."
                  className="w-36 bg-transparent text-xs outline-none"
                />
                <span className="rounded border bg-white px-1.5 py-0.5 text-[10px] text-slate-400">
                  ⌘ K
                </span>
              </div>

              <button className="relative rounded-xl p-2 text-slate-500 hover:bg-slate-100">
                <Bell size={20} />
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />
              </button>

              <div className="flex items-center gap-2 border-l border-slate-100 pl-3">
                <button type="button" title="Sign out" onClick={() => { localStorage.removeItem("mentorconnect_token"); localStorage.removeItem("mentorconnect_user"); router.replace("/login"); }} className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700 hover:bg-indigo-200">
                  PN
                </button>
                <div className="hidden sm:block">
                  <p className="text-xs font-bold">Prathamesh</p>
                  <p className="text-[10px] text-slate-400">Student</p>
                </div>
                <ChevronDown size={15} className="text-slate-400" />
              </div>
            </div>
          </header>

          <div className="mx-auto max-w-[1500px] space-y-7 p-5 md:p-9">
            {active === "Session Room" ? (
              <div className="space-y-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-medium text-indigo-600">Mentorship workspace</p>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
                      Session Room
                    </h1>
                    <p className="mt-2 text-sm text-slate-500">
                      You have opened a valid session.
                    </p>
                  </div>
                  <button
                    onClick={() => setActive("My Sessions")}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Back to My Sessions
                  </button>
                </div>

                {selectedSession ? (
                  <>
                    <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="text-xl font-bold text-slate-900">{selectedSession.title}</h2>
                          <p className="mt-1 text-sm text-slate-500">
                            {selectedSession.description || "One-to-one mentorship session"}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold capitalize text-indigo-700">{selectedSession.status}</span>
                          {selectedSession.status === "scheduled" && <button onClick={() => handleSessionStatus("active")} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">Start session</button>}
                          {selectedSession.status === "active" && <button onClick={() => handleSessionStatus("completed")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">End session</button>}
                          <a href={`/collaboration/${selectedSession.id}`} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700">Open Live Editor & Video</a>
                        </div>
                      </div>
                      <div className="mt-5 grid gap-4 sm:grid-cols-2">
                        <div className="rounded-xl bg-slate-50 p-4">
                          <p className="text-xs text-slate-400">Scheduled date</p>
                          <p className="mt-1 text-sm font-semibold text-slate-800">{formatDate(selectedSession.scheduled_at)}</p>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-4">
                          <p className="text-xs text-slate-400">Session ID</p>
                          <p className="mt-1 break-all text-xs font-semibold text-slate-800">{selectedSession.id}</p>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                            <MessageCircle size={21} />
                          </div>
                          <div>
                            <h2 className="font-bold text-slate-900">Session Chat</h2>
                            <p className="text-xs text-slate-400">Messages refresh automatically every 3 seconds.</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => fetchMessages(selectedSession.id, true)}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Refresh chat
                        </button>
                      </div>

                      <div className="mt-5 h-[360px] space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4">
                        {chatLoading ? (
                          <p className="py-10 text-center text-sm text-slate-400">Loading messages...</p>
                        ) : messages.length === 0 ? (
                          <div className="flex h-full flex-col items-center justify-center text-center">
                            <MessageCircle size={30} className="text-slate-300" />
                            <p className="mt-3 text-sm font-semibold text-slate-700">No messages yet</p>
                            <p className="mt-1 text-xs text-slate-400">Send the first message to start the conversation.</p>
                          </div>
                        ) : (
                          messages.map((message) => {
                            const isOwnMessage = message.sender_id === currentUserId;
                            return (
                              <div key={message.id} className={`flex ${isOwnMessage ? "justify-end" : "justify-start"}`}>
                                <div className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm ${isOwnMessage ? "rounded-br-sm bg-indigo-600 text-white" : "rounded-bl-sm border border-slate-100 bg-white text-slate-800"}`}>
                                  <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
                                  <p className={`mt-1 text-[10px] ${isOwnMessage ? "text-indigo-100" : "text-slate-400"}`}>
                                    {new Date(message.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                                  </p>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {chatError && (
                        <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-600">{chatError}</p>
                      )}

                      <form onSubmit={handleSendMessage} className="mt-4 flex gap-2">
                        <input
                          value={chatText}
                          onChange={(e) => setChatText(e.target.value)}
                          placeholder="Type your message..."
                          maxLength={2000}
                          className="min-w-0 flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                        />
                        <button
                          type="submit"
                          disabled={sendingMessage || !chatText.trim()}
                          className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {sendingMessage ? "Sending..." : "Send"}
                        </button>
                      </form>
                    </div>
                  </>
                ) : (
                  <div className="rounded-2xl border border-slate-100 bg-white p-8 text-center">
                    <p className="text-sm text-slate-500">No session selected. Open a session from My Sessions.</p>
                    <button onClick={() => setActive("My Sessions")} className="mt-4 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white">
                      Go to My Sessions
                    </button>
                  </div>
                )}
              </div>
            ) : active === "My Sessions" ? (
              <>
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-medium text-indigo-600">Your mentorship workspace</p>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">My Sessions</h1>
                    <p className="mt-2 text-sm text-slate-500">View and manage your one-to-one mentorship sessions.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={fetchSessions} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Refresh</button>
                    <button onClick={() => { setFormError(""); setShowCreate(true); }} className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-700"><Plus size={18} /> Create Session</button>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"><p className="text-xs text-slate-500">Total sessions</p><p className="mt-2 text-3xl font-bold text-slate-900">{sessions.length}</p></div>
                  <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"><p className="text-xs text-slate-500">Scheduled</p><p className="mt-2 text-3xl font-bold text-indigo-600">{sessions.filter((s) => s.status?.toLowerCase() === "scheduled").length}</p></div>
                  <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"><p className="text-xs text-slate-500">Completed</p><p className="mt-2 text-3xl font-bold text-emerald-600">{sessions.filter((s) => s.status?.toLowerCase() === "completed").length}</p></div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm md:p-6">
                  <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">All Sessions</h2><p className="mt-1 text-xs text-slate-400">Live data loaded from your database</p></div><span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">{sessions.length} total</span></div>
                  {loadingSessions ? (
                    <div className="py-12 text-center text-sm text-slate-400">Loading your sessions...</div>
                  ) : sessionError ? (
                    <div className="rounded-xl bg-red-50 p-4 text-sm text-red-600">{sessionError}<button onClick={fetchSessions} className="ml-3 font-semibold underline">Try again</button></div>
                  ) : sessions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 px-5 py-12 text-center"><CalendarDays size={36} className="mx-auto text-slate-300" /><h3 className="mt-3 font-semibold text-slate-700">No sessions found</h3><p className="mt-1 text-sm text-slate-400">Create your first one-to-one mentorship session.</p><button onClick={() => setShowCreate(true)} className="mt-4 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white">Create Session</button></div>
                  ) : (
                    <div className="space-y-3">
                      {sessions.map((session) => (
                        <article key={session.id} className="flex flex-col gap-4 rounded-xl border border-slate-100 p-4 transition hover:border-indigo-200 hover:bg-slate-50/50 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-start gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><CalendarDays size={21} /></div><div className="min-w-0"><h3 className="break-words text-sm font-bold text-slate-800">{session.title}</h3><p className="mt-1 text-sm text-slate-500">{session.description || "One-to-one mentorship session"}</p><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400"><span className="flex items-center gap-1"><Clock size={12} /> {formatDate(session.scheduled_at)}</span><span>Created: {formatDate(session.created_at)}</span></div><p className="mt-2 break-all text-[10px] text-slate-400">Session ID: {session.id}</p></div></div>
                          <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end"><span className={`rounded-full px-3 py-1 text-[11px] font-semibold capitalize ${session.status?.toLowerCase() === "completed" ? "bg-emerald-50 text-emerald-700" : "bg-indigo-50 text-indigo-700"}`}>{session.status || "scheduled"}</span><button onClick={() => { setSessionCode(session.id); setShowJoin(true); }} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700">View / Join</button></div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : active === "Overview" ? (
              <>

            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-medium text-indigo-600">
                  Tuesday, December 15, 2026
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
                  Welcome back, Prathamesh! 👋
                </h1>
                <p className="mt-2 text-sm text-slate-500">
                  Ready to learn something new and build something amazing?
                </p>
              </div>

              <button
                onClick={() => {
                  setFormError("");
                  setShowCreate(true);
                }}
                className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-700"
              >
                <Plus size={18} /> Create Session
              </button>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {
                  label: "Total Sessions",
                  value: String(sessions.length),
                  sub: "Sessions in database",
                  icon: CalendarDays,
                  color: "bg-blue-50 text-blue-600",
                },
                {
                  label: "Hours Learned",
                  value: "24.5",
                  sub: "Total learning time",
                  icon: Clock,
                  color: "bg-purple-50 text-purple-600",
                },
                {
                  label: "Connected Mentors",
                  value: "04",
                  sub: "Your learning network",
                  icon: Users,
                  color: "bg-emerald-50 text-emerald-600",
                },
                {
                  label: "Code Projects",
                  value: "08",
                  sub: "Collaborative projects",
                  icon: Code2,
                  color: "bg-orange-50 text-orange-600",
                },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">{stat.label}</span>
                    <div className={`rounded-xl p-2.5 ${stat.color}`}>
                      <stat.icon size={20} />
                    </div>
                  </div>
                  <h3 className="mt-4 text-3xl font-bold text-slate-900">{stat.value}</h3>
                  <p className="mt-1 text-xs text-slate-400">{stat.sub}</p>
                </div>
              ))}
            </div>

            <div className="grid gap-6 xl:grid-cols-[1.65fr_1fr]">
              <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-600 p-6 text-white shadow-lg shadow-indigo-100 md:p-8">
                <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                  <div className="max-w-lg">
                    <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider">
                      Your next big step
                    </span>
                    <h2 className="mt-5 text-2xl font-bold leading-tight md:text-3xl">
                      Learn. Collaborate.
                      <br />
                      Build your future.
                    </h2>
                    <p className="mt-3 text-sm leading-6 text-indigo-100">
                      Connect with experienced mentors, write code together
                      and turn your ideas into real projects.
                    </p>
                    <div className="mt-6 flex flex-wrap gap-3">
                      <button
                        onClick={() => setShowJoin(true)}
                        className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                      >
                        <Play size={15} /> Join a Session
                      </button>
                      <button
                        onClick={() => setActive("Code Editor")}
                        className="flex items-center gap-2 rounded-xl border border-white/30 px-4 py-3 text-xs font-semibold hover:bg-white/10"
                      >
                        <Code2 size={16} /> Open Editor
                      </button>
                    </div>
                  </div>
                  <div className="hidden h-40 w-40 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 sm:flex">
                    <div className="flex h-28 w-28 items-center justify-center rounded-full border border-white/30 bg-white/10">
                      <Code2 size={65} strokeWidth={1.2} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">Quick Actions</h3>
                  <Zap size={18} className="text-amber-500" />
                </div>
                <div className="mt-5 space-y-3">
                  <button
                    onClick={() => setShowCreate(true)}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-100 p-3 text-left hover:border-indigo-200 hover:bg-indigo-50/50"
                  >
                    <div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-600">
                      <Plus size={19} />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold">Create New Session</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">Start mentoring someone</p>
                    </div>
                    <ArrowUpRight size={17} className="text-slate-400" />
                  </button>

                  <button
                    onClick={() => setShowJoin(true)}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-100 p-3 text-left hover:border-indigo-200 hover:bg-indigo-50/50"
                  >
                    <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-600">
                      <Video size={19} />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold">Join a Session</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">Enter a session code</p>
                    </div>
                    <ArrowUpRight size={17} className="text-slate-400" />
                  </button>

                  <button
                    onClick={() => setActive("Code Editor")}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-100 p-3 text-left hover:border-indigo-200 hover:bg-indigo-50/50"
                  >
                    <div className="rounded-xl bg-orange-50 p-2.5 text-orange-600">
                      <Code2 size={19} />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold">Collaborative Editor</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">Write code together</p>
                    </div>
                    <ArrowUpRight size={17} className="text-slate-400" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid gap-6 xl:grid-cols-[1.65fr_1fr]">
              <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900">Upcoming Sessions</h3>
                    <p className="mt-1 text-xs text-slate-400">Your sessions from the database</p>
                  </div>
                  <button
                    onClick={() => setActive("My Sessions")}
                    className="text-xs font-semibold text-indigo-600"
                  >
                    View all <ArrowUpRight size={14} className="inline" />
                  </button>
                </div>

                <div className="mt-5 space-y-3">
                  {loadingSessions ? (
                    <p className="py-8 text-center text-sm text-slate-400">Loading sessions...</p>
                  ) : sessionError ? (
                    <p className="py-8 text-center text-sm text-red-500">{sessionError}</p>
                  ) : sessions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center">
                      <CalendarDays size={32} className="mx-auto text-slate-300" />
                      <p className="mt-3 text-sm font-semibold text-slate-600">No sessions yet</p>
                      <p className="mt-1 text-xs text-slate-400">Create your first mentorship session.</p>
                    </div>
                  ) : (
                    sessions.map((session) => (
                      <div key={session.id} className="flex flex-col justify-between gap-3 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
                            <CalendarDays size={20} />
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{session.title}</p>
                            <p className="mt-1 text-xs text-slate-400">
                              {session.description || "One-to-one mentorship"}
                            </p>
                            <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                              <Clock size={12} /> {formatDate(session.scheduled_at)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold capitalize text-emerald-700">
                            {session.status}
                          </span>
                          <button
                            onClick={() => setShowJoin(true)}
                            className="rounded-lg bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            Join <ArrowUpRight size={13} className="inline" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">Your Learning</h3>
                  <MoreHorizontal size={19} className="text-slate-400" />
                </div>
                <p className="mt-1 text-xs text-slate-400">Your personal learning progress</p>
                <div className="mt-7 flex items-center gap-5">
                  <div
                    className="relative flex h-28 w-28 shrink-0 items-center justify-center rounded-full"
                    style={{ background: "conic-gradient(#6366f1 0deg 252deg, #eef0f7 252deg 360deg)" }}
                  >
                    <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full bg-white">
                      <span className="text-2xl font-bold">70%</span>
                      <span className="text-[9px] text-slate-400">Progress</span>
                    </div>
                  </div>
                  <div>
                    <p className="text-sm font-bold">Great progress!</p>
                    <p className="mt-1 text-xs leading-5 text-slate-400">
                      Keep learning and stay consistent with your sessions.
                    </p>
                  </div>
                </div>
                <div className="mt-7 space-y-4">
                  <div>
                    <div className="mb-2 flex justify-between text-xs">
                      <span className="font-medium text-slate-600">Coding Practice</span>
                      <span className="text-slate-400">80%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100">
                      <div className="h-2 w-[80%] rounded-full bg-indigo-500" />
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 flex justify-between text-xs">
                      <span className="font-medium text-slate-600">Mentorship Goals</span>
                      <span className="text-slate-400">60%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100">
                      <div className="h-2 w-[60%] rounded-full bg-emerald-500" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 text-xs text-slate-400">
              <p>© 2026 MentorConnect. Built for collaborative learning.</p>
              <div className="flex gap-4">
                <span className="flex items-center gap-1">
                  <CheckCircle2 size={13} className="text-emerald-500" />
                  Platform preview
                </span>
                <span>Help & Support</span>
              </div>
            </div>
              </>
            ) : active === "Mentors" ? (
              <div className="space-y-5">
                <div><h1 className="text-2xl font-bold text-slate-900">Find a Mentor</h1><p className="text-sm text-slate-500">Browse registered mentors and start a one-to-one session.</p></div>
                {profileError && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{profileError}</p>}
                {profileLoading ? <p className="rounded-xl bg-white p-8 text-center">Loading mentors…</p> :
                  profiles.filter(p => p.role === "mentor").length === 0 ? <div className="rounded-xl bg-white p-10 text-center text-slate-500">No mentors registered yet. Create a Mentor account using Register to appear here.</div> :
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{profiles.filter(p => p.role === "mentor").map(mentor => <article key={mentor.id} className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"><div className="flex items-center gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-100 font-bold text-indigo-700">{mentor.name.slice(0,1).toUpperCase()}</div><div><h3 className="font-bold text-slate-900">{mentor.name}</h3><p className="text-xs text-indigo-600">Verified profile role: Mentor</p></div></div><p className="mt-3 text-sm text-slate-500">{mentor.bio || "MentorConnect community mentor."}</p><div className="mt-3 flex flex-wrap gap-2">{(mentor.skills || []).map(skill => <span key={skill} className="rounded-full bg-slate-100 px-2 py-1 text-xs">{skill}</span>)}</div><button onClick={() => { setMentorId(mentor.id); setStudentId(currentUserId); setShowCreate(true); }} disabled={currentRole !== "mentor"} className="mt-4 w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{currentRole === "mentor" ? "Create session" : "Only mentors can create sessions"}</button></article>)}</div>}
              </div>
            ) : active === "Code Editor" ? (
              <div className="space-y-5"><div><h1 className="text-2xl font-bold text-slate-900">Collaborative Code Editor</h1><p className="text-sm text-slate-500">Open a session workspace to code together in real time.</p></div><div className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="font-semibold">Your sessions</h2>{sessions.length ? <div className="mt-3 space-y-2">{sessions.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><div><p className="font-medium">{item.title}</p><p className="text-xs text-slate-500">{item.status} · {item.id}</p></div><button onClick={() => window.location.assign(`/collaboration/${item.id}`)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">Open editor</button></div>)}</div> : <p className="mt-3 text-sm text-slate-500">No sessions yet. Create or join a session first.</p>}</div></div>
            ) : active === "Messages" ? (
              <div className="space-y-5"><div><h1 className="text-2xl font-bold text-slate-900">Session Messages</h1><p className="text-sm text-slate-500">Open a session to access its timestamped real-time chat.</p></div><div className="rounded-2xl bg-white p-5 shadow-sm">{sessions.length ? <div className="space-y-2">{sessions.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><div><p className="font-medium">{item.title}</p><p className="text-xs text-slate-500">{item.status}</p></div><button onClick={() => { setSelectedSession(item); setActive("Session Room"); }} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">Open chat</button></div>)}</div> : <p className="text-sm text-slate-500">No session chats yet. Create or join a session first.</p>}</div></div>
            ) : (
              <div className="rounded-2xl border border-slate-100 bg-white p-10 text-center shadow-sm"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600"><Code2 size={26} /></div><h1 className="mt-4 text-xl font-bold text-slate-900">{active}</h1><p className="mt-2 text-sm text-slate-500">Use the workspace navigation to manage your mentoring sessions.</p></div>
            )}
          </div>
        </section>
      </div>

      {/* CREATE SESSION MODAL */}
      {showCreate && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <div className="my-auto w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Create a Session</h3>
              <button onClick={() => setShowCreate(false)}>
                <X size={20} />
              </button>
            </div>

            <p className="mt-2 text-sm text-slate-500">
              Schedule a one-to-one mentorship session.
            </p>

            <form onSubmit={handleCreateSession} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Session Title *
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. React Mentorship"
                  required
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Description
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter session details..."
                  rows={3}
                  className="w-full resize-none rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Mentor</label>
                {currentRole === "mentor" ? <input readOnly value={JSON.parse(typeof window !== "undefined" ? localStorage.getItem("mentorconnect_user") || "{}" : "{}").user_metadata?.name || "You"} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm" /> :
                  <select required value={mentorId} onChange={e => setMentorId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"><option value="">Select mentor</option>{profiles.filter(p => p.role === "mentor").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Student</label>
                {currentRole === "mentor" ? <select required value={studentId} onChange={e => setStudentId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"><option value="">Select student</option>{profiles.filter(p => p.role === "student").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select> :
                  <input readOnly value="Only a mentor can create a session" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm" />}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Schedule Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              {formError && (
                <p className="rounded-lg bg-red-50 p-3 text-xs text-red-600">
                  {formError}
                </p>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="flex-1 rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create Session"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* JOIN SESSION MODAL */}
      {showJoin && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Join a Session</h3>
              <button onClick={() => setShowJoin(false)}>
                <X size={20} />
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-500">
              Enter the session code shared by your mentor.
            </p>
            <input
              value={sessionCode}
              onChange={(e) => setSessionCode(e.target.value)}
              placeholder="Enter session code"
              className="mt-5 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
            />
            <button
              disabled={!sessionCode.trim()}
              onClick={handleJoinSession}
              className="mt-4 w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white disabled:opacity-40"
            >
              {joining ? "Verifying..." : "Continue"}
            </button>
            {joinError && (
              <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-600">{joinError}</p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
