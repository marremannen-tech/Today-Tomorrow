const path = require("node:path");
const args = [path.join(__dirname, "server.cjs")];
console.log("Name       ttw-preview");
console.log("Type       STDIO");
console.log("Command    " + process.execPath);
console.log("Argument   " + args[0]);
console.log("Leave all other fields blank.\n");
console.log(JSON.stringify({mcpServers:{"ttw-preview":{command:process.execPath,args}}}, null, 2));