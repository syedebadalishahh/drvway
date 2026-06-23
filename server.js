const { google } = require("googleapis");
const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// 📌 PRESERVING YOUR EXACT ORIGINAL CREDENTIALS
const CLIENT_ID = "68038153414-n3ha4h3dde845imkqbej0cscb9phcgi4.apps.googleusercontent.com";
const CLIENT_SECRET = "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";
const REDIRECT_URI = "http://localhost";

const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
const drive = google.drive({ version: "v3", auth: oauth2Client });

// 🔒 Helper: Auto-load tokens before any Drive action
function checkDriveAuth() {
  const tokenPath = path.join(__dirname, "tokens.json");
  if (!fs.existsSync(tokenPath)) throw new Error("Client not authenticated. No tokens.json found.");
  const tokens = JSON.parse(fs.readFileSync(tokenPath, "utf8"));
  oauth2Client.setCredentials(tokens);
}

const SCOPES = ["https://www.googleapis.com/auth/drive"];

// Serve Frontend
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

// ==========================================
// ⚡ ZONE 1: AUTHENTICATION API
// ==========================================
app.get("/api/status", async (req, res) => {
  try {
    checkDriveAuth();
    return res.json({ authenticated: true });
  } catch (err) {
    return res.json({ authenticated: false, error: err.message });
  }
});

app.get("/api/auth/url", (req, res) => {
  const url = oauth2Client.generateAuthUrl({ access_type: "offline", scope: SCOPES, prompt: "consent" });
  res.json({ url });
});

app.post("/api/auth/verify", async (req, res) => {
  try {
    const { tokens } = await oauth2Client.getToken(req.body.code);
    fs.writeFileSync(path.join(__dirname, "tokens.json"), JSON.stringify(tokens, null, 2));
    oauth2Client.setCredentials(tokens);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 📁 ZONE 2: TARGET LOCATOR (drive.js Upgraded)
// ==========================================
app.get("/api/drive/folders", async (req, res) => {
  try {
    checkDriveAuth();
    // Scans specifically for Google Drive Folders
    const response = await drive.files.list({
      q: "mimeType='application/vnd.google-apps.folder' and trashed=false",
      pageSize: 40,
      fields: "files(id, name)",
      orderBy: "modifiedTime desc"
    });
    res.json({ folders: response.data.files || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 🚀 ZONE 3: HYPER-CLONER STREAM (clone.js Upgraded)
// ==========================================
app.get("/api/clone/stream", async (req, res) => {
  const { src, dest } = req.query;

  // Establish live Server-Sent Events connection
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const emit = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  try {
    checkDriveAuth();
    if (!src || !dest) throw new Error("Missing Source URL or Target ID");

    // Preserve user's exact RegEx parser
    const match = src.match(/[-\w]{25,}/);
    if (!match) throw new Error("Malformed Source URL. Could not extract 25+ char ID.");
    const sourceId = match[0];

    emit("log", { text: `Targeting Source ID: [${sourceId}]`, type: "system" });
    emit("log", { text: `Compiling deep file manifest...`, type: "info" });

    // Auto-Pagination (Bypassing the 100 limit)
    let files = [];
    let pageToken = null;
    do {
      const resp = await drive.files.list({
        q: `'${sourceId}' in parents and trashed=false`,
        pageSize: 100,
        fields: "nextPageToken, files(id, name, mimeType)",
        pageToken: pageToken,
      });
      if (resp.data.files) files = files.concat(resp.data.files);
      pageToken = resp.data.nextPageToken;
    } while (pageToken);

    if (files.length === 0) {
      emit("log", { text: "Directory is completely empty.", type: "warn" });
      return emit("complete", { success: true });
    }

    const total = files.length;
    let done = 0;
    emit("log", { text: `Manifest locked: ${total} total objects queued.`, type: "success" });

    // The Replication Loop
    for (const file of files) {
      done++;
      const percent = Math.round((done / total) * 100);

      // Sub-folder protection
      if (file.mimeType === "application/vnd.google-apps.folder") {
        emit("log", { text: `[Skipping Dir]: "${file.name}" is a sub-folder.`, type: "warn" });
        emit("progress", { percent });
        continue;
      }

      emit("log", { text: `Copying (${done}/${total}): ${file.name}`, type: "info" });
      emit("progress", { percent });

      try {
        await drive.files.copy({
          fileId: file.id,
          requestBody: { name: file.name, parents: [dest] }
        });
      } catch (copyErr) {
        emit("log", { text: `❌ Failed on "${file.name}": ${copyErr.message}`, type: "error" });
      }
    }

    emit("log", { text: "✨ REPLICATION PROTOCOL SUCCESSFUL!", type: "success" });
    emit("complete", { success: true });
    res.end();

  } catch (fatal) {
    emit("error", { message: fatal.message });
    res.end();
  }
});

app.listen(PORT, () => console.log(`\n🛸 EBEEDRIVE Matrix live at http://localhost:${PORT}\n`));
