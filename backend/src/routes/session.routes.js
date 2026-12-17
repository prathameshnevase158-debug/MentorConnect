const express = require("express");
const router = express.Router();
const authenticateUser = require("../middleware/auth.middleware");

// Every session endpoint requires a valid Supabase access token.
router.use(authenticateUser);

// Create a session. Only the authenticated mentor can create a session for themselves.
router.post("/create", async (req, res) => {
  try {
    const { title, description, mentor_id, student_id, scheduled_at } = req.body;
    const user = req.user;
    const role = user.user_metadata?.role;

    if (!title?.trim() || !mentor_id || !student_id) {
      return res.status(400).json({ success: false, message: "Title, mentor and student are required" });
    }
    if (role !== "mentor" || mentor_id !== user.id) {
      return res.status(403).json({ success: false, message: "Only the assigned mentor can create this session" });
    }
    if (student_id === mentor_id) {
      return res.status(400).json({ success: false, message: "Mentor and student must be different users" });
    }

    const { data, error } = await req.supabase.from("sessions")
      .insert([{ title: title.trim(), description: description || null, mentor_id, student_id, scheduled_at: scheduled_at || null, status: "scheduled" }])
      .select().single();
    if (error) throw error;
    return res.status(201).json({ success: true, session: data });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
});

// Participants only see their own sessions.
router.get("/", async (req, res) => {
  try {
    const { data, error } = await req.supabase.from("sessions").select("*")
      .or(`mentor_id.eq.${req.user.id},student_id.eq.${req.user.id}`)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return res.json({ success: true, sessions: data || [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get("/:sessionId", async (req, res) => {
  try {
    const { data, error } = await req.supabase.from("sessions").select("*").eq("id", req.params.sessionId).maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Session not found" });
    if (![data.mentor_id, data.student_id].includes(req.user.id)) {
      return res.status(403).json({ success: false, message: "You are not a participant in this session" });
    }
    return res.json({ success: true, session: data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.patch("/:sessionId/status", async (req, res) => {
  try {
    const { status } = req.body;
    if (!["scheduled", "active", "completed", "cancelled"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid session status" });
    }
    const db = req.supabase;
    const { data: session, error: readError } = await db.from("sessions").select("*").eq("id", req.params.sessionId).maybeSingle();
    if (readError) throw readError;
    if (!session) return res.status(404).json({ success: false, message: "Session not found" });
    if (![session.mentor_id, session.student_id].includes(req.user.id)) {
      return res.status(403).json({ success: false, message: "Not a session participant" });
    }
    if (session.mentor_id !== req.user.id) {
      return res.status(403).json({ success: false, message: "Only the session mentor can change its status" });
    }
    if (status === "active" && session.status !== "scheduled") {
      return res.status(409).json({ success: false, message: "Only scheduled sessions can be started" });
    }
    if (status === "completed" && session.status !== "active") {
      return res.status(409).json({ success: false, message: "Only active sessions can be ended" });
    }
    const { data, error } = await db.from("sessions").update({ status }).eq("id", session.id).select().single();
    if (error) throw error;
    return res.json({ success: true, session: data });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
});

module.exports = router;
