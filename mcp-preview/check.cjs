const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const client = new Client({name:"ttw-smoke",version:"0.1.0"});
async function call(name,args={},fail=false) {
  const response=await client.callTool({name,arguments:args});
  assert.equal(Boolean(response.isError),fail,response.isError ? response.content[0].text : name);
  if (!fail) return JSON.parse(response.content[0].text);
}
async function check() {
  const file=path.resolve(__dirname,"server.cjs");
  const env = {...process.env};
  if(process.argv.includes("--offline")) env.APPDATA=path.join(__dirname,"not-a-profile");
  await client.connect(new StdioClientTransport({command:process.execPath,args:[file],env}));
  const names=(await client.listTools()).tools.map(t=>t.name);
  assert.deepEqual(names.sort(),["board_info","create_note","list_notes","move_note","set_reminder"]);
  console.log(names);
  if(process.argv.includes("--offline")){
    await call("board_info",{},true);
    return console.log("No profile fallback");
  }
  const info=await call("board_info");
  assert.equal(info.board,"MCP preview");
  console.log(info);
  const title="MCP preview · Plan a picnic";
  const before=await call("list_notes",{query:title});
  assert.equal(before.notes.length,0,"Example already exists, leaving it untouched");
  const date=new Date(info.now);
  date.setDate(date.getDate()+((4-date.getDay()+7)%7||7));
  const when=require("../renderer/note-core").localDateKey(date)+"T09:00";
  await call("create_note",{text:"Reject archive",lane:"finished"},true);
  await call("create_note",{text:"Reject past",lane:"today",reminderAt:"2001-01-01T10:00"},true);
  await call("create_note",{text:"Reject invalid",lane:"today",reminderAt:"2099-02-31T10:00"},true);
  const created=await call("create_note",{text:title,lane:"tomorrow",starred:true});
  await call("set_reminder",{id:created.id,reminderAt:when});
  await call("move_note",{id:created.id,lane:"today"});
  const result=(await call("list_notes",{query:title})).notes;
  assert.equal(result.length,1);
  assert.deepEqual(Object.fromEntries(["id","lane","text","starred","done","reminderAt"].map(k=>[k,result[0][k]])),{id:created.id,lane:"today",text:title,starred:true,done:false,reminderAt:when});
  const data=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,"ttw-mcp-preview","notes.json"),"utf8"));
  assert.equal(data.today.find(note=>note.id===created.id).reminderAt,when);
  console.log("Verified persisted",result);
}
check().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>client.close());
