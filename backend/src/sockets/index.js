const { createClient } = require("@supabase/supabase-js");

function configureSockets(io) {
  const base = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("Authentication required"));
      const { data, error } = await base.auth.getUser(token);
      if (error || !data.user) return next(new Error("Invalid or expired token"));
      socket.user = data.user;
      socket.token = token;
      socket.db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } }
      });
      next();
    } catch (e) { next(new Error("Socket authentication failed")); }
  });

  io.on("connection", (socket) => {
    socket.on("session:join", async ({ sessionId } = {}, ack = () => {}) => {
      try {
        if (!sessionId) return ack({ success: false, error: "Session ID required" });
        const { data: session, error } = await socket.db.from("sessions")
          .select("id, mentor_id, student_id").eq("id", sessionId).maybeSingle();
        if (error) throw error;
        if (!session) return ack({ success: false, error: "Session not found" });
        if (![session.mentor_id, session.student_id].includes(socket.user.id)) {
          return ack({ success: false, error: "Not a session participant" });
        }
        socket.join(`session:${sessionId}`);
        ack({ success: true });
      } catch (e) { ack({ success: false, error: e.message }); }
    });

    socket.on("code:change", ({ sessionId, code, language } = {}) => {
      if (!sessionId || !socket.rooms.has(`session:${sessionId}`)) return;
      socket.to(`session:${sessionId}`).emit("code:update", {
        code: typeof code === "string" ? code.slice(0, 100000) : "",
        language: typeof language === "string" ? language.slice(0, 40) : "javascript",
        userId: socket.user.id
      });
    });

    socket.on("cursor:change", ({ sessionId, position } = {}) => {
      if (!sessionId || !socket.rooms.has(`session:${sessionId}`)) return;
      if (!position || !Number.isInteger(position.lineNumber) || !Number.isInteger(position.column)) return;
      socket.to(`session:${sessionId}`).emit("cursor:update", {
        userId: socket.user.id,
        position: {
          lineNumber: Math.max(1, Math.min(position.lineNumber, 100000)),
          column: Math.max(1, Math.min(position.column, 10000))
        }
      });
    });

    socket.on("rtc:signal", ({ sessionId, signal } = {}) => {
      if (!sessionId || !socket.rooms.has(`session:${sessionId}`)) return;
      socket.to(`session:${sessionId}`).emit("rtc:signal", {
        signal,
        from: socket.user.id
      });
    });

    socket.on("chat:send", async ({ sessionId, content } = {}, ack = () => {}) => {
      try {
        const clean = typeof content === "string" ? content.trim().slice(0, 4000) : "";
        if (!sessionId || !clean) return ack({ success: false, error: "Session and message are required" });
        if (!socket.rooms.has(`session:${sessionId}`)) return ack({ success: false, error: "Join the session first" });
        const { data, error } = await socket.db.from("messages")
          .insert({ session_id: sessionId, sender_id: socket.user.id, content: clean })
          .select().single();
        if (error) throw error;
        io.to(`session:${sessionId}`).emit("chat:new", data);
        ack({ success: true, message: data });
      } catch (e) { ack({ success: false, error: e.message }); }
    });

    socket.on("disconnect", () => {
      for (const room of socket.rooms) {
        if (room.startsWith("session:")) {
          socket.to(room).emit("session:participant-disconnected", { userId: socket.user.id });
        }
      }
    });
  });
}
module.exports = configureSockets;
