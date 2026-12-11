const COOKIE = "ot_session";
const SESSION_DAYS = 30;
const ITERATIONS = 310000;
const MAX_BODY_BYTES = 8192;

const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...headers
  }
});

const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64 = value => Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
const random = n => crypto.getRandomValues(new Uint8Array(n));
const digest = async value => b64(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)));

async function readJson(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_BODY_BYTES) return { error: "body_too_large", status: 413 };
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    return { error: "body_too_large", status: 413 };
  }
  let value;
  try { value = JSON.parse(text); }
  catch { return { error: "invalid_json", status: 400 }; }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "invalid_json", status: 400 };
  }
  return { value };
}

async function passwordHash(password,salt) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]
  );
  return b64(await crypto.subtle.deriveBits(
    {name:"PBKDF2",salt,iterations:ITERATIONS,hash:"SHA-256"}, key, 256
  ));
}

const cookie = (value,maxAge) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

function getSessionToken(request) {
  const entry = request.headers.get("Cookie")?.split(";")
    .map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="));
  if (!entry) return null;
  const token = entry.slice(COOKIE.length+1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

async function currentUser(request,env) {
  const raw = getSessionToken(request);
  if (!raw) return null;
  const session = await env.DB.prepare(
    "SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?"
  ).bind(await digest(raw),Date.now()).first();
  if (!session) return null;
  return env.DB.prepare(
    "SELECT id,username,avatar_url,created_at FROM users WHERE id=?"
  ).bind(session.user_id).first();
}

async function handleApi(request,env) {
  if (!env.DB) return json({error:"database_not_configured"},503);
  const path = new URL(request.url).pathname.replace(/^\/api\/?/,"");

  if (path === "auth/me") {
    if (request.method !== "GET") return json({error:"method_not_allowed"},405,{allow:"GET"});
    return json({user:await currentUser(request,env)});
  }

  if (path === "auth/register") {
    if (request.method !== "POST") return json({error:"method_not_allowed"},405,{allow:"POST"});
    const parsed = await readJson(request);
    if (parsed.error) return json({error:parsed.error},parsed.status);
    const username = String(parsed.value.username ?? "").trim();
    const password = typeof parsed.value.password === "string" ? parsed.value.password : "";
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return json({error:"username_invalid"},400);
    if (password.length < 10 || password.length > 128) return json({error:"password_length"},400);
    if (await env.DB.prepare("SELECT id FROM users WHERE username_key=?")
      .bind(username.toLowerCase()).first()) return json({error:"username_taken"},409);

    const id = "OT-" + b64(random(9)).toUpperCase();
    const salt = random(16), hash = await passwordHash(password,salt);
    try {
      await env.DB.prepare(
        "INSERT INTO users (id,username,username_key,password_hash,password_salt,created_at) VALUES (?,?,?,?,?,?)"
      ).bind(id,username,username.toLowerCase(),hash,b64(salt),Date.now()).run();
    } catch {
      return json({error:"registration_failed"},409);
    }

    const token = b64(random(32)), expires = Date.now()+SESSION_DAYS*86400000;
    await env.DB.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)")
      .bind(await digest(token),id,expires).run();
    return json({user:{id,username,avatar_url:null}},201,{
      "set-cookie":cookie(token,SESSION_DAYS*86400)
    });
  }

  if (path === "auth/login") {
    if (request.method !== "POST") return json({error:"method_not_allowed"},405,{allow:"POST"});
    const parsed = await readJson(request);
    if (parsed.error) return json({error:parsed.error},parsed.status);
    const username = String(parsed.value.username ?? "").trim().toLowerCase();
    const password = typeof parsed.value.password === "string" ? parsed.value.password : "";
    if (!username || password.length < 1 || password.length > 128) {
      return json({error:"login_invalid"},401);
    }
    const user = await env.DB.prepare(
      "SELECT id,username,password_hash,password_salt,avatar_url FROM users WHERE username_key=?"
    ).bind(username).first();
    if (!user || await passwordHash(password,unb64(user.password_salt)) !== user.password_hash) {
      return json({error:"login_invalid"},401);
    }

    const token = b64(random(32)), expires = Date.now()+SESSION_DAYS*86400000;
    await env.DB.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)")
      .bind(await digest(token),user.id,expires).run();
    return json({user:{id:user.id,username:user.username,avatar_url:user.avatar_url}},200,{
      "set-cookie":cookie(token,SESSION_DAYS*86400)
    });
  }

  if (path === "auth/logout") {
    if (request.method !== "POST") return json({error:"method_not_allowed"},405,{allow:"POST"});
    const raw = getSessionToken(request);
    if (raw) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?")
      .bind(await digest(raw)).run();
    return json({ok:true},200,{"set-cookie":cookie("",0)});
  }

  if (path === "profile") {
    if (request.method !== "PATCH") return json({error:"method_not_allowed"},405,{allow:"PATCH"});
    const user = await currentUser(request,env);
    if (!user) return json({error:"unauthorized"},401);
    const parsed = await readJson(request);
    if (parsed.error) return json({error:parsed.error},parsed.status);
    const avatar = parsed.value.avatar_url == null ? null : String(parsed.value.avatar_url);
    if (avatar && (!avatar.startsWith("https://") || avatar.length > 500)) {
      return json({error:"avatar_url_invalid"},400);
    }
    await env.DB.prepare("UPDATE users SET avatar_url=? WHERE id=?")
      .bind(avatar,user.id).run();
    return json({user:{...user,avatar_url:avatar}});
  }

  return json({error:"not_found"},404);
}

export default {
  async fetch(request,env,ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return handleApi(request,env);
    }
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("x-content-type-options","nosniff");
    headers.set("referrer-policy","strict-origin-when-cross-origin");
    headers.set("x-frame-options","DENY");
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};
