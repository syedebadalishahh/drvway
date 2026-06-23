const { google } = require("googleapis");
const fs = require("fs");

const tokens = JSON.parse(fs.readFileSync("tokens.json"));

const oauth2Client = new google.auth.OAuth2();
oauth2Client.setCredentials(tokens);

const drive = google.drive({ version: "v3", auth: oauth2Client });

async function testDrive() {
  const res = await drive.files.list({
    pageSize: 10,
    fields: "files(id, name)"
  });

  console.log("YOUR DRIVE FILES:");
  res.data.files.forEach(file => {
    console.log(file.name + " => " + file.id);
  });
}

testDrive();
