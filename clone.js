const { google } = require("googleapis");
const fs = require("fs");
const readline = require("readline");

const tokens = JSON.parse(fs.readFileSync("tokens.json"));

const oauth2Client = new google.auth.OAuth2();
oauth2Client.setCredentials(tokens);

const drive = google.drive({ version: "v3", auth: oauth2Client });

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

// 🔥 helper to ask input
function ask(q) {
  return new Promise(resolve => rl.question(q, ans => resolve(ans)));
}

async function start() {
  console.log("\n🚀 Google Drive Folder Cloner Started\n");

  // 📌 USER INPUT 1: Source folder
  const sourceLink = await ask("👉 Paste SOURCE folder link: ");

  // 📌 USER INPUT 2: Destination folder
  const destFolder = await ask("👉 Paste DESTINATION folder ID (your Drive folder): ");

  rl.close();

  // extract folder ID
  const sourceId = sourceLink.match(/[-\w]{25,}/)[0];

  console.log("\n📡 Scanning source folder...\n");

  const res = await drive.files.list({
    q: `'${sourceId}' in parents and trashed=false`,
    fields: "files(id, name, mimeType)",
  });

  const files = res.data.files;

  if (!files || files.length === 0) {
    return console.log("❌ No files found!");
  }

  const total = files.length;
  let done = 0;

  console.log(`📦 Total Files: ${total}\n`);

  for (const file of files) {
    try {
      done++;

      const percent = ((done / total) * 100).toFixed(2);

      process.stdout.write(
        `\r⏳ ${percent}% | ${done}/${total} | Copying: ${file.name}            `
      );

      await drive.files.copy({
        fileId: file.id,
        requestBody: {
          name: file.name,
          parents: [destFolder], // 🔥 USER destination
        },
      });

    } catch (err) {
      console.log(`\n❌ Failed: ${file.name}`);
    }
  }

  console.log("\n\n🎉 DONE! All files copied successfully!");
}

start();
