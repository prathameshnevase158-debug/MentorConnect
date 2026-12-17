require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
const configureSockets = require("./sockets");

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";
const allowedOrigins = FRONTEND_URL.split(",").map(x => x.trim());

app.use(cors({ origin: allowedOrigins, methods: ["GET", "POST", "PUT", "PATCH", "DELETE"], credentials: true }));
app.use(express.json({ limit: "1mb" }));

app.use("/api/messages", require("./routes/message.routes"));
app.use("/api/sessions", require("./routes/session.routes"));
app.use("/api/auth", require("./routes/auth.routes"));
app.use("/api/profiles", require("./routes/profile.routes"));

const io = new Server(server, { cors: { origin: allowedOrigins, methods: ["GET", "POST"], credentials: true } });
configureSockets(io);

app.get("/", (_req, res) => res.json({ success: true, message: "Welcome to MentorConnect API", status: "Server is running" }));
app.get("/api/health", (_req, res) => res.json({ success: true, message: "MentorConnect backend is healthy" }));

server.listen(PORT, () => console.log(`MentorConnect API running on port ${PORT}`));
