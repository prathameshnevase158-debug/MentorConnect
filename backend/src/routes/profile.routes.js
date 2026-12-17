const express = require("express");
const router = express.Router();
const authenticateUser = require("../middleware/auth.middleware");

router.get("/", authenticateUser, async (req, res) => {
  try {
    const role = req.query.role;
    let query = req.supabase.from("profiles").select("id,name,role,bio,skills,created_at").order("name");
    if (role && ["mentor", "student"].includes(role)) query = query.eq("role", role);
    const { data, error } = await query;
    if (error) throw error;
    res.json({ success: true, profiles: data || [] });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get("/me", authenticateUser, async (req, res) => {
  try {
    const { data, error } = await req.supabase.from("profiles").select("*").eq("id", req.user.id).maybeSingle();
    if (error) throw error;
    res.json({ success: true, profile: data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
