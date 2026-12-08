const COOKIE = "ot_session";
const SESSION_DAYS = 30;
const ITERATIONS = 310000;
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json; charset=utf-8", "cache-control":"no-store", ...headers}});
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64 = value => Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
const random = n => crypto.getRandomValues(new Uint8Array(n));
const digest = async value => b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({name:"PBKDF2", salt, iterations:ITERATIONS, hash:"SHA-256"}, key, 256);
  return b64(bits);
}
const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
async function currentUser(request, env) {
  const raw = request.headers.get("Cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);
  if (!raw) return null;
  const session = await env.DB.prepare("SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?").bind(await digest(raw), Date.now()).first();
  if (!session) return null;
  return env.DB.prepare("SELECT id, username, avatar_url, created_at FROM users WHERE id=?").bind(session.user_id).first();
}
export async function onRequest({request, env}) {
  if (!env.DB) return json({error:"database_not_configured"}, 503);
  const url = new URL(request.url), path = url.pathname.replace(/^\/api\/?/,"");
  if (request.method==="OPTIONS") return new Response(null,{status:204,headers:{"Allow":"GET, POST, OPTIONS"}});
  if (path==="auth/me" && request.method==="GET") return json({user:await currentUser(request,env)});
  if (path==="auth/register" && request.method==="POST") {
    let body; try { body=await request.json(); } catch { return json({error:"invalid_json"},400); }
    const username=String(body.username||"").trim();
    const password=String(body.password||"");
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return json({error:"username_invalid"},400);
    if (password.length<10 || password.length>128) return json({error:"password_length"},400);
    const exists=await env.DB.prepare("SELECT id FROM users WHERE username_key=?").bind(username.toLowerCase()).first();
    if (exists) return json({error:"username_taken"},409);
    const id="OT-"+b64(random(9)).toUpperCase();
    const salt=random(16), hash=await passwordHash(password,salt);
    try {
      await env.DB.prepare("INSERT INTO users (id,username,username_key,password_hash,password_salt,created_at) VALUES (?,?,?,?,?,?)")
        .bind(id,username,username.toLowerCase(),hash,b64(salt),Date.now()).run();
    } catch { return json({error:"registration_failed"},409); }
    const token=b64(random(32)), expires=Date.now()+SESSION_DAYS*86400000;
    await env.DB.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)").bind(await digest(token),id,expires).run();
    return json({user:{id,username,avatar_url:null}},201,{"set-cookie":cookie(token,SESSION_DAYS*86400)});
  }
  if (path==="auth/login" && request.method==="POST") {
    let body; try { body=await request.json(); } catch { return json({error:"invalid_json"},400); }
    const username=String(body.username||"").trim().toLowerCase(), password=String(body.password||"");
    const user=await env.DB.prepare("SELECT id,username,password_hash,password_salt,avatar_url FROM users WHERE username_key=?").bind(username).first();
    if (!user || await passwordHash(password,unb64(user.password_salt))!==user.password_hash) return json({error:"login_invalid"},401);
    const token=b64(random(32)), expires=Date.now()+SESSION_DAYS*86400000;
    await env.DB.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)").bind(await digest(token),user.id,expires).run();
    return json({user:{id:user.id,username:user.username,avatar_url:user.avatar_url}},200,{"set-cookie":cookie(token,SESSION_DAYS*86400)});
  }
  if (path==="auth/logout" && request.method==="POST") {
    const raw=request.headers.get("Cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);
    if(raw) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(raw)).run();
    return json({ok:true},200,{"set-cookie":cookie("",0)});
  }
  if (path==="profile" && request.method==="PATCH") {
    const user=await currentUser(request,env); if(!user) return json({error:"unauthorized"},401);
    let body; try { body=await request.json(); } catch { return json({error:"invalid_json"},400); }
    const avatar=body.avatar_url==null ? null : String(body.avatar_url);
    if (avatar && (!avatar.startsWith("https://") || avatar.length>500)) return json({error:"avatar_url_invalid"},400);
    await env.DB.prepare("UPDATE users SET avatar_url=? WHERE id=?").bind(avatar,user.id).run();
    return json({user:{...user,avatar_url:avatar}});
  }
  return json({error:"not_found"},404);
}
