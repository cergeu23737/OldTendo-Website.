const toggle=document.querySelector('.menu-toggle');
const nav=document.querySelector('.nav-links');
if(toggle&&nav){toggle.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));});nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');toggle.setAttribute('aria-expanded','false');}));}
const year=document.getElementById('year');if(year)year.textContent=new Date().getFullYear();

// Единая авторизация OldTendo для всех разделов сайта.
(() => {
  const api='/api';
  const header=document.querySelector('.nav');
  if(!header)return;
  const link=document.createElement('button');
  link.className='nav-pill account-open';link.type='button';link.textContent='Аккаунт';
  link.style.cursor='pointer';header.appendChild(link);
  const panel=document.createElement('div');
  panel.className='account-panel';panel.hidden=true;
  panel.innerHTML=`<div class="account-card" role="dialog" aria-modal="true" aria-labelledby="account-title">
    <button class="account-close" type="button" aria-label="Закрыть">×</button>
    <div class="eyebrow">OLDTENDO ID</div><h2 id="account-title">аккаунт</h2>
    <p class="account-status" aria-live="polite">проверяем подключение…</p>
    <form class="account-form">
      <label>имя пользователя<input name="username" autocomplete="username" minlength="3" maxlength="20" required pattern="[A-Za-z0-9_]+"></label>
      <label>пароль<input name="password" type="password" autocomplete="current-password" minlength="10" maxlength="128" required></label>
      <div class="account-actions"><button class="button primary" type="submit" data-mode="login">войти</button><button class="button ghost" type="button" data-mode="register">создать аккаунт</button></div>
    </form>
    <div class="account-user" hidden></div>
    <small class="account-hint">имя: 3–20 символов A–Z, 0–9 или _. пароль: не менее 10 символов.</small>
  </div>`;
  document.body.appendChild(panel);
  const style=document.createElement('style');
  style.textContent=`.account-open{display:block;background:transparent;color:#fff;border:1px solid rgba(255,255,255,.15)}.account-panel{position:fixed;inset:0;z-index:100;background:#000b;display:grid;place-items:center;padding:18px}.account-panel[hidden]{display:none}.account-card{position:relative;width:min(440px,100%);padding:30px;background:#19191f;border:1px solid #ffffff22;border-radius:9px;box-shadow:0 20px 80px #0009}.account-card h2{font-size:32px;margin:8px 0 14px}.account-close{position:absolute;right:16px;top:12px;border:0;background:none;color:#fff;font-size:27px}.account-status{color:#c2c0c8;font-size:13px}.account-form label{display:block;margin:15px 0;color:#c7c5cc;font-size:12px}.account-form input{display:block;width:100%;margin-top:6px;padding:12px;background:#101014;color:#fff;border:1px solid #ffffff25;border-radius:5px;font:inherit}.account-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}.account-actions button{cursor:pointer}.account-hint{display:block;color:#8f8d97;margin-top:18px}.account-user{color:#eee}.account-user button{margin-top:16px;cursor:pointer}`;
  document.head.appendChild(style);
  const status=panel.querySelector('.account-status'),form=panel.querySelector('.account-form'),userBox=panel.querySelector('.account-user'),hint=panel.querySelector('.account-hint');
  const showUser=u=>{form.hidden=!!u;hint.hidden=!!u;userBox.hidden=!u;status.textContent=u?'вы вошли в OldTendo ID':'войдите или создайте аккаунт';userBox.innerHTML=u?'<p><b></b></p><p class="account-id"></p><button class="button ghost" type="button">выйти</button>':'';if(u){userBox.querySelector('b').textContent=u.username;userBox.querySelector('.account-id').textContent=u.id;userBox.querySelector('button').onclick=logout;link.textContent=u.username;}else link.textContent='Аккаунт';};
  async function request(path,opts={}){const r=await fetch(api+path,{credentials:'same-origin',headers:{'content-type':'application/json'},...opts});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'request_failed');return data;}
  async function logout(){try{await request('/auth/logout',{method:'POST'});showUser(null);}catch(e){status.textContent='не удалось выйти: '+e.message;}}
  async function refresh(){try{const data=await request('/auth/me');showUser(data.user);}catch(e){status.textContent='сервер аккаунтов ещё не подключён';}}
  link.onclick=()=>{panel.hidden=false;};
  panel.querySelector('.account-close').onclick=()=>panel.hidden=true;
  panel.addEventListener('click',e=>{if(e.target===panel)panel.hidden=true;});
  panel.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{form.dataset.mode=b.dataset.mode;form.querySelector('input[name=password]').autocomplete=b.dataset.mode==='register'?'new-password':'current-password';status.textContent=b.dataset.mode==='register'?'создание нового OldTendo ID':'вход в OldTendo ID';}));
  form.dataset.mode='login';
  form.addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(form);const mode=form.dataset.mode||'login';status.textContent=mode==='register'?'создаём аккаунт…':'входим…';try{const data=await request('/auth/'+mode,{method:'POST',body:JSON.stringify({username:fd.get('username'),password:fd.get('password')})});showUser(data.user);form.reset();}catch(err){const messages={username_invalid:'имя: 3–20 символов A–Z, 0–9 или _.',password_length:'пароль должен содержать от 10 до 128 символов.',username_taken:'это имя уже занято.',login_invalid:'неверное имя пользователя или пароль.'};status.textContent=messages[err.message]||'ошибка: '+err.message;}});
  refresh();
})();