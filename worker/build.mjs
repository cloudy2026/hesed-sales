import {copyFile,mkdir,readdir,readFile,writeFile} from "node:fs/promises";
import {extname,join,resolve} from "node:path";
const stage=resolve(process.argv[2] ?? ".build");
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",
  ".svg":"image/svg+xml",".woff2":"font/woff2",".txt":"text/plain; charset=utf-8"};
const assets={};
for (const name of await readdir("dist")) {
  if (types[extname(name)]) assets["/"+name]=[types[extname(name)],(await readFile(join("dist",name))).toString("base64")];
}
const preset=JSON.parse(await readFile("worker/seed.json","utf8"));
const model=await readFile("dist/model.js","utf8");
const worker=await readFile("worker/handler.mjs","utf8");
const output="const assets="+JSON.stringify(assets)+";\nconst initialState="+JSON.stringify(preset)+";\n"+model+"\n"+worker;
for (const folder of [".openai","dist/server","drizzle"]) await mkdir(join(stage,folder),{recursive:true});
await Promise.all([copyFile(".openai/hosting.json",join(stage,".openai/hosting.json")),
  copyFile("drizzle/0000_workspace.sql",join(stage,"drizzle/0000_workspace.sql")),
  writeFile(join(stage,"dist/server/index.js"),output)]);
