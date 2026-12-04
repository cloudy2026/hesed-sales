const responseHeaders={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",
  "X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"same-origin"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...responseHeaders,"Content-Type":"application/json; charset=utf-8"}});

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (url.pathname==="/api/state") {
      if (request.method==="GET") {
        const saved=await env.DB.prepare("SELECT payload,revision,modified_at FROM workspace WHERE id=1").first();
        return json(saved?{state:JSON.parse(saved.payload),revision:saved.revision,modifiedAt:saved.modified_at}:
          {state:initialState,revision:0,modifiedAt:null});
      }
      if (request.method!=="PUT") return json({error:"지원하지 않는 요청입니다."},405);
      if (request.headers.get("Origin")!==url.origin || !request.headers.get("Content-Type")?.startsWith("application/json")) {
        return json({error:"앱을 다시 열어서 저장해 주세요."},403);
      }
      let input;
      try {
        const length=Number(request.headers.get("Content-Length") ?? "0");
        if (length>1_200_000) return json({error:"장부 크기가 한도를 넘었습니다."},413);
        const text=await request.text();
        if (text.length>1_200_000) return json({error:"장부 크기가 한도를 넘었습니다."},413);
        input=JSON.parse(text);
        if (!Number.isSafeInteger(input.revision) || input.revision<0) throw Error("저장 버전을 확인해 주세요.");
        validateState(input.state,initialState.kind);
      } catch (error) { return json({error:error.message || "장부 형식을 확인해 주세요."},400); }
      const payload=JSON.stringify(input.state);
      const modifiedAt=Date.now();
      const query=input.revision===0 ?
        env.DB.prepare("INSERT OR IGNORE INTO workspace(id,payload,revision,modified_at) VALUES (1,?,1,?) RETURNING revision").bind(payload,modifiedAt) :
        env.DB.prepare("UPDATE workspace SET payload=?,revision=revision+1,modified_at=? WHERE id=1 AND revision=? RETURNING revision").bind(payload,modifiedAt,input.revision);
      const saved=await query.first();
      return saved?json({revision:saved.revision,modifiedAt}):json({error:"다른 창에서 먼저 저장했습니다. 변경본을 백업한 뒤 최신 장부를 불러오세요."},409);
    }
    if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405,headers:responseHeaders});
    const path=url.pathname==="/"?"/index.html":url.pathname;
    if (!Object.hasOwn(assets,path)) return new Response("페이지를 찾을 수 없습니다.",{status:404,headers:responseHeaders});
    const [type,data]=assets[path];
    const body=request.method==="HEAD"?null:Uint8Array.from(atob(data),char=>char.charCodeAt(0));
    return new Response(body,{headers:{...responseHeaders,"Content-Type":type}});
  }
};
