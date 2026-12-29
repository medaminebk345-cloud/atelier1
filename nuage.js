// Relie l'application à Firebase : connexion, base de données partagée, photos, téléchargements.
{
const C=window.FIREBASE_CONFIG||{},box=document.createElement('div');
const css=document.createElement('style');
css.textContent='#login{position:fixed;inset:0;z-index:50;overflow:auto;display:grid;place-items:center;padding:20px;background:#15171c}#login form{width:min(400px,100%);background:var(--card);color:var(--ink);border-radius:14px;padding:26px;display:grid;gap:14px}#login h2{font-size:26px}#login .lk{border:0;background:none;color:var(--link);padding:0}#login [role=alert]{color:var(--red);font-weight:600}#login [role=alert]:empty{display:none}';
document.head.append(css);box.id='login';
const form=(t,p)=>{box.innerHTML='<form><h2></h2><p class="soft"></p></form>';box.querySelector('h2').textContent=t;box.querySelector('p').textContent=p;document.body.append(box)};
const code=e=>{const c=String(e?.code||'');return{code:c.includes('permission-denied')?'invalid_argument':c.includes('resource-exhausted')?'quota_exceeded':'unavailable',message:String(e?.message||e)}};
// Sans réponse du serveur, on prévient au lieu d'attendre sans fin.
const net=(p,ms=15000)=>{let t;return Promise.race([p,new Promise((_,n)=>t=setTimeout(()=>n({code:'unavailable'}),ms))]).catch(e=>{throw code(e)}).finally(()=>clearTimeout(t))};
let auth,fs,okUser;const logged=new Promise(r=>okUser=r);
window.NUAGE={uid:'',email:'',logout:()=>auth.signOut()};
const wrapDoc=r=>({id:r.id,get:()=>net(r.get()),set:d=>net(r.set(d)),delete:()=>net(r.delete()),onSnapshot:(f,e)=>r.onSnapshot({includeMetadataChanges:true},f,x=>e?.(code(x)))});
const DB={
 doc:p=>wrapDoc(fs.doc(p)),
 collection:c=>{const r=fs.collection(c);return{doc:i=>wrapDoc(i?r.doc(i):r.doc()),get:()=>net(r.get()),onSnapshot:(f,e)=>r.onSnapshot({includeMetadataChanges:true},f,x=>e?.(code(x)))}},
 // Numéro unique même si deux personnes enregistrent en même temps.
 numbered:(c,id,d,serie,min)=>net(fs.runTransaction(async t=>{const k=fs.doc('compteurs/'+serie),r=fs.collection(c).doc(id),a=await t.get(k),b=await t.get(r),old=b.exists&&b.data().no;if(old){t.set(r,{...d,no:old});return old}const n=Math.max((a.exists&&a.data().n||0)+1,min||1),no=serie+'-'+String(n).padStart(4,'0');t.set(k,{n});t.set(r,{...d,no});return no}))
};
const seen=new Map();
const PHOTOS={
 async put(b){const src=await new Promise((r,n)=>{const f=new FileReader();f.onload=()=>r(f.result);f.onerror=n;f.readAsDataURL(b)}),r=fs.collection('photos').doc();await net(r.set({src,at:Date.now()}),60000);seen.set(r.id,src);return r.id},
 async url(id){if(!seen.has(id)){const s=await net(fs.collection('photos').doc(id).get(),30000),v=s.exists&&s.data().src;if(!/^data:image\/jpeg;base64,/.test(v))throw{code:'unavailable'};seen.set(id,v)}return seen.get(id)},
 async del(id){seen.delete(id);await net(fs.collection('photos').doc(id).delete())}
};
const FILES={async save({filename,data}){const u=URL.createObjectURL(data),a=document.createElement('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}};
window.claude={use:async n=>{if(n==='downloads')return FILES;await logged;return n==='db'?DB:n==='photos'?PHOTOS:null}};
function login(){
 form('Atelier son et lumière','Connectez-vous avec le compte donné par le patron.');
 const f=box.querySelector('form');
 f.insertAdjacentHTML('beforeend','<label>E-mail<input id="lm" type="email" autocomplete="username" required></label><label>Mot de passe<input id="lp" type="password" autocomplete="current-password" required></label><p role="alert"></p><button class="go">Se connecter</button><button type="button" class="lk">Mot de passe oublié ?</button>');
 const al=f.querySelector('[role=alert]'),m=f.querySelector('#lm'),p=f.querySelector('#lp'),b=f.querySelector('.go');
 f.onsubmit=async e=>{e.preventDefault();b.disabled=true;al.textContent='';try{await auth.signInWithEmailAndPassword(m.value.trim(),p.value)}catch(x){const c=String(x?.code);al.textContent=c.includes('network')?'Pas de connexion internet.':c.includes('too-many')?'Trop d’essais. Attendez quelques minutes.':/invalid|wrong|not-found/.test(c)&&!c.includes('api-key')?'E-mail ou mot de passe incorrect.':'Connexion impossible ('+c+'). Vérifiez config.js et Firebase.'}b.disabled=false};
 f.querySelector('.lk').onclick=async()=>{if(!m.value.trim()){al.textContent='Écrivez d’abord votre e-mail.';return}try{await auth.sendPasswordResetEmail(m.value.trim());al.textContent='Si ce compte existe, un e-mail vient d’être envoyé.'}catch{al.textContent='L’e-mail n’a pas pu être envoyé.'}};
}
if(!C.apiKey||!C.projectId)form('Configuration à terminer','Ouvrez le fichier config.js sur GitHub et collez les valeurs de votre projet Firebase. Les étapes sont dans GUIDE.md.');
else if(!window.firebase?.firestore)form('Connexion impossible','Les fichiers Firebase ne se chargent pas. Vérifiez internet puis rechargez la page.');
else{
 firebase.initializeApp(C);auth=firebase.auth();fs=firebase.firestore();
 fs.settings({ignoreUndefinedProperties:true,merge:true});
 // Copie locale : ouverture plus rapide et moins de lectures.
 const cache=fs.enablePersistence({synchronizeTabs:true}).catch(()=>{});
 let was=false;
 auth.onAuthStateChanged(async u=>{if(u){NUAGE.uid=u.uid;NUAGE.email=u.email||'';await cache;box.remove();was=true;okUser()}else if(was)location.reload();else login()});
}
}
