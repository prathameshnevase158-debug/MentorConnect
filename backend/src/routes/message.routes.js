
const express = require("express");
const router = express.Router();

const authenticateUser = require("../middleware/auth.middleware");

// GET messages for a session
router.get("/:sessionId", authenticateUser, async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user.id;
    const db = req.supabase;

    // Find session
    const { data: session, error: sessionError } = await db
      .from("sessions")
      .select("id, mentor_id, student_id")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError) throw sessionError;

    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
      });
    }

    // Verify participant
    if (
      session.mentor_id !== userId &&
      session.student_id !== userId
    ) {
      return res.status(403).json({
        success: false,
        message: "You are not a participant in this session",
      });
    }

    // Fetch messages
    const { data, error } = await db
      .from("messages")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true });

    if (error) throw error;

    return res.json({
      success: true,
      messages: data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// SEND message
router.post("/", authenticateUser, async (req, res) => {
  try {
    const { session_id, content } = req.body;
    const userId = req.user.id;
    const db = req.supabase;

    if (
      !session_id ||
      typeof content !== "string" ||
      !content.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Session ID and message are required",
      });
    }

    // Find session
    const { data: session, error: sessionError } = await db
      .from("sessions")
      .select("id, mentor_id, student_id")
      .eq("id", session_id)
      .maybeSingle();

    if (sessionError) throw sessionError;

    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
      });
    }

    // Verify participant
    if (
      session.mentor_id !== userId &&
      session.student_id !== userId
    ) {
      return res.status(403).json({
        success: false,
        message: "You are not a participant in this session",
      });
    }

    // Insert message
    const { data, error } = await db
      .from("messages")
      .insert({
        session_id,
        sender_id: userId,
        content: content.trim(),
      })
      .select()
      .single();

    if (error) throw error;

    return res.status(201).json({
      success: true,
      message: data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

module.exports = router;
