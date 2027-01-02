// Relie l'application à Firebase : connexion, base de données partagée, photos, téléchargements.
{
const KEYS=['apiKey','authDomain','projectId','storageBucket','messagingSenderId','appId'];
let C=window.FIREBASE_CONFIG||{},essai=false;
// config.js vide : on utilise les valeurs collées dans ce navigateur pendant l'installation.
if(!C.apiKey)try{const v=JSON.parse(localStorage.getItem('atelier-config'));if(v?.apiKey){C=v;essai=true}}catch{}
const box=document.createElement('div');
const css=document.createElement('style');
css.textContent='#login{position:fixed;inset:0;z-index:50;overflow:auto;display:grid;place-items:center;padding:20px;background:#0b4569 url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 800 600\' preserveAspectRatio=\'xMidYMid slice\' fill=\'none\' stroke=\'%232fa3d9\' stroke-width=\'7\' opacity=\'.35\'%3E%3Cpath d=\'M0 90h150l70 70v120M0 130h130l50 50v170M0 170h110l30 30v140M800 510H640l-80-80V320M800 470H660l-60-60V280M800 430H680l-40-40V260\'/%3E%3Cg%3E%3Ccircle cx=\'220\' cy=\'292\' r=\'12\'/%3E%3Ccircle cx=\'180\' cy=\'362\' r=\'12\'/%3E%3Ccircle cx=\'140\' cy=\'352\' r=\'12\'/%3E%3Ccircle cx=\'560\' cy=\'308\' r=\'12\'/%3E%3Ccircle cx=\'600\' cy=\'268\' r=\'12\'/%3E%3Ccircle cx=\'640\' cy=\'248\' r=\'12\'/%3E%3C/g%3E%3C/svg%3E") center/cover}#login form{width:min(400px,100%);background:var(--bg);color:var(--ink);border-radius:12px;padding:26px;display:grid;gap:14px}#login h2{font-size:26px}#login form>.go,#login #su{width:100%}#login hr{width:100%;border:0;border-top:1px solid var(--line);margin:0}#login textarea{font:14px/1.4 monospace}#login summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600;color:var(--link)}#login .lk{border:0;background:none;color:var(--link);padding:0}#login [role=alert]{color:var(--red);font-weight:600}#login [role=alert]:empty{display:none}';
document.head.append(css);box.id='login';
const form=(t,p)=>{box.innerHTML='<form><h2></h2><p class="soft"></p></form>';box.querySelector('h2').textContent=t;box.querySelector('p').textContent=p;document.body.append(box)};
const code=e=>{const c=String(e?.code||'');return{code:c==='conflict'?c:c.includes('permission-denied')?'invalid_argument':c.includes('resource-exhausted')?'quota_exceeded':'unavailable',message:String(e?.message||e)}};
// Sans réponse du serveur, on prévient au lieu d'attendre sans fin.
const net=(p,ms=15000)=>{let t;return Promise.race([p,new Promise((_,n)=>t=setTimeout(()=>n({code:'unavailable'}),ms))]).catch(e=>{throw code(e)}).finally(()=>clearTimeout(t))};
let auth,fs,okUser;const logged=new Promise(r=>okUser=r);
window.NUAGE={essai,uid:'',email:'',nom:'',poste:'',admin:false,fact:false,stock:false,logout:()=>auth.signOut()};
const wrapDoc=r=>({id:r.id,get:()=>net(r.get()),set:d=>net(r.set(d)),delete:()=>net(r.delete()),onSnapshot:(f,e)=>r.onSnapshot({includeMetadataChanges:true},f,x=>e?.(code(x)))});
const DB={
 doc:p=>wrapDoc(fs.doc(p)),
 collection:c=>{const r=fs.collection(c);return{doc:i=>wrapDoc(i?r.doc(i):r.doc()),get:()=>net(r.get()),onSnapshot:(f,e)=>r.onSnapshot({includeMetadataChanges:true},f,x=>e?.(code(x)))}},
 // Écrit seulement si la fiche n'a pas changé depuis sa lecture : personne n'efface le travail d'un autre.
 guard:(c,id,d,upd)=>net(fs.runTransaction(async t=>{const r=fs.collection(c).doc(id),b=await t.get(r);if(upd!==null&&(!b.exists||(b.data().upd||0)!==upd))throw{code:'conflict'};t.set(r,d)})),
 // Numéro unique même si deux personnes enregistrent en même temps.
 numbered:(c,id,d,serie,min)=>net(fs.runTransaction(async t=>{const k=fs.doc('compteurs/'+serie),r=fs.collection(c).doc(id),a=await t.get(k),b=await t.get(r),old=b.exists&&b.data().no;if(old){t.set(r,{...d,no:old});return old}const n=Math.max((a.exists&&a.data().n||0)+1,min||1),no=serie+'-'+String(n).padStart(4,'0');t.set(k,{n});t.set(r,{...d,no});return no}))
};
const seen=new Map();
// On garde seulement les dernières photos en mémoire : un téléphone n'en a pas beaucoup.
const keep=(id,v)=>{seen.set(id,v);if(seen.size>60)seen.delete(seen.keys().next().value)};
const PHOTOS={
 async put(b){const src=await new Promise((r,n)=>{const f=new FileReader();f.onload=()=>r(f.result);f.onerror=n;f.readAsDataURL(b)}),r=fs.collection('photos').doc();await net(r.set({src,at:Date.now()}),60000);keep(r.id,src);return r.id},
 async url(id){if(!seen.has(id)){const s=await net(fs.collection('photos').doc(id).get(),30000),v=s.exists&&s.data().src;if(!/^data:image\/jpeg;base64,/.test(v))throw{code:'unavailable'};keep(id,v)}return seen.get(id)},
 async del(id){seen.delete(id);await net(fs.collection('photos').doc(id).delete())}
};
const FILES={async save({filename,data}){const u=URL.createObjectURL(data),a=document.createElement('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}};
window.claude={use:async n=>{if(n==='downloads')return FILES;await logged;return n==='db'?DB:n==='photos'?PHOTOS:null}};
function login(){
 form('Atelier son et lumière','Connectez-vous à votre compte.');
 const f=box.querySelector('form');
 f.insertAdjacentHTML('beforeend','<label>E-mail<input id="lm" type="email" autocomplete="username" required></label><label>Mot de passe<input id="lp" type="password" autocomplete="current-password" required></label><p role="alert"></p><button class="go">Se connecter</button><button type="button" class="lk">Mot de passe oublié ?</button><hr><button type="button" id="su">Créer un compte</button>');f.querySelector('#su').onclick=signup;
 const al=f.querySelector('[role=alert]'),m=f.querySelector('#lm'),p=f.querySelector('#lp'),b=f.querySelector('.go');
 f.onsubmit=async e=>{e.preventDefault();b.disabled=true;al.textContent='';try{await auth.signInWithEmailAndPassword(m.value.trim(),p.value)}catch(x){const c=String(x?.code);al.textContent=c.includes('network')?'Pas de connexion internet.':c.includes('too-many')?'Trop d’essais. Attendez quelques minutes.':c.includes('user-disabled')?'Ce compte est désactivé.':/invalid|wrong|not-found/.test(c)&&!c.includes('api-key')?'E-mail ou mot de passe incorrect.':'Connexion impossible ('+c+'). Vérifiez config.js et Firebase.'}b.disabled=false};
 f.querySelector('.lk').onclick=async()=>{if(!m.value.trim()){al.textContent='Écrivez d’abord votre e-mail.';return}try{await auth.sendPasswordResetEmail(m.value.trim());al.textContent='Si ce compte existe, un e-mail vient d’être envoyé.'}catch{al.textContent='L’e-mail n’a pas pu être envoyé.'}};
}
const POSTES=['Technicien réparation','Technicien son','Technicien lumière','Accueil et clients','Magasin et pièces','Comptabilité','Gérant','Stagiaire'];
const F_NOM='<label>Votre nom complet<input id="sn" autocomplete="name" maxlength="60" required></label><label>Votre rôle dans l’entreprise<input id="sr" list="sl" maxlength="60" placeholder="Choisissez ou écrivez" required><datalist id="sl">'+POSTES.map(x=>'<option value="'+x+'">').join('')+'</datalist></label>';
let prof=null;
const clean=v=>v.trim().replace(/\s+/g,' ');
function signup(){
 form('Créer un compte','Votre demande sera envoyée à l’administrateur. Vous pourrez entrer dès qu’il l’aura acceptée.');
 const f=box.querySelector('form');
 f.insertAdjacentHTML('beforeend',F_NOM+'<label>E-mail<input id="sm" type="email" autocomplete="username" required></label><label>Mot de passe (6 caractères ou plus)<input id="sp" type="password" autocomplete="new-password" minlength="6" required></label><p role="alert"></p><button class="go">Envoyer ma demande</button><button type="button" class="lk">J’ai déjà un compte</button>');
 const q=i=>f.querySelector(i),al=q('[role=alert]'),b=q('.go');q('.lk').onclick=login;
 f.onsubmit=async e=>{e.preventDefault();const nom=clean(q('#sn').value),poste=clean(q('#sr').value);if(!nom||!poste){al.textContent='Écrivez votre nom et votre rôle.';return}b.disabled=true;al.textContent='';prof={nom,poste};
  try{await auth.createUserWithEmailAndPassword(q('#sm').value.trim(),q('#sp').value)}catch(x){prof=null;const c=String(x?.code);al.textContent=c.includes('already-in-use')?'Cet e-mail a déjà un compte. Connectez-vous.':c.includes('weak')?'Mot de passe trop court : 6 caractères ou plus.':c.includes('invalid-email')?'Cet e-mail n’est pas valide.':c.includes('network')?'Pas de connexion internet.':c.includes('operation-not-allowed')?'Activez Email/Password dans Firebase, page Authentication.':'Compte non créé ('+c+').'}b.disabled=false};
}
// Pages affichées à une personne connectée mais pas encore admise.
function hold(t,p,o={}){
 form(t,p);const f=box.querySelector('form');f.onsubmit=e=>e.preventDefault();
 if(o.uid){const d=document.createElement('details');d.innerHTML='<summary>Vous êtes le patron et vous installez l’application ?</summary><p class="sm" style="margin:10px 0">1. Copiez les règles, déjà remplies avec votre identifiant.<br>2. Dans Firebase : Firestore Database, onglet Rules. Effacez tout, collez, puis Publish.<br>3. Revenez ici et appuyez sur Vérifier.</p><button type="button" class="go" style="width:100%">Copier les règles</button><p class="sm" role="status" style="margin:8px 0 0"></p><textarea readonly rows="6" hidden style="margin-top:8px"></textarea>';
  d.querySelector('button').onclick=async()=>{const st=d.querySelector('[role=status]'),ta=d.querySelector('textarea');try{const q=await fetch('firestore.rules',{cache:'no-store'});if(!q.ok)throw 0;const t=(await q.text()).replace('UID_DU_PATRON',NUAGE.uid);if(!t.includes(NUAGE.uid))throw 0;ta.value=t;try{await navigator.clipboard.writeText(t);st.textContent='Règles copiées. Collez-les dans Firebase.'}catch{ta.hidden=false;ta.select();st.textContent='Copiez le texte ci-dessous.'}}catch{st.textContent='Le fichier firestore.rules manque sur GitHub. Votre identifiant : '+NUAGE.uid}};f.append(d)}
 if(o.again){const b=document.createElement('button');b.className='go';b.textContent='Vérifier';b.onclick=()=>location.reload();f.append(b)}
 const x=document.createElement('button');x.className='lk';x.textContent='Se déconnecter';x.onclick=()=>auth.signOut();f.append(x);
}
function profil(u,ref){
 form('Terminez votre compte','Connecté avec '+(u.email||'')+'. Il manque votre nom et votre rôle.');const f=box.querySelector('form');
 f.insertAdjacentHTML('beforeend',F_NOM+'<p role="alert"></p><button class="go">Envoyer ma demande</button>');
 f.onsubmit=async e=>{e.preventDefault();const nom=clean(f.querySelector('#sn').value),poste=clean(f.querySelector('#sr').value);if(!nom||!poste)return;const b=f.querySelector('.go');b.disabled=true;try{await ask(u,ref,{nom,poste})}catch{b.disabled=false;f.querySelector('[role=alert]').textContent='Demande non envoyée. Vérifiez la connexion et réessayez.'}};
}
const ask=(u,ref,p)=>net(ref.set({nom:p.nom,poste:p.poste,email:u.email||'',etat:'attente',role:'equipe',at:Date.now()}));
// Le patron inscrit dans firestore.rules est admis tout de suite.
const isBoss=async()=>{try{await net(fs.doc('config/main').get({source:'server'}));return true}catch{return false}};
function admit(u){
 const ref=fs.collection('membres').doc(u.uid);let inside=false,busy=false,droits='',last=null,seen_=null;
 const key=m=>[m.etat,m.role,!!m.fact,!!m.stock].join();
 // Toujours dire ce qui se passe, même si la base ne répond pas.
 form('Connexion…','Ouverture de votre compte.');
 const lent=setTimeout(()=>hold('La base de données ne répond pas','Vérifiez internet. Si c’est la première installation : dans Firebase, ouvrez Firestore Database et vérifiez que la base est créée.',{again:1}),12000);
 // Une étape à la fois : un changement arrivé pendant une étape est traité juste après.
 const step=async()=>{
  if(busy||last===seen_)return;const s=seen_=last,m=s.exists?s.data():null,cached=s.metadata.fromCache;
  if(inside){if(!cached&&(!m||key(m)!==droits))location.reload();return}
  if(!cached||m?.etat==='actif')clearTimeout(lent);
  if(m?.etat==='actif'){inside=true;droits=key(m);Object.assign(NUAGE,{nom:m.nom,poste:m.poste,admin:m.role==='admin',fact:!!m.fact,stock:!!m.stock});box.remove();okUser();return}
  if(cached)return;
  busy=true;
  try{
   if(!m){if(!prof)profil(u,ref);else{const p=prof;prof=null;try{await ask(u,ref,p)}catch{profil(u,ref)}}}
   else{let ok=false;if(await isBoss())try{await net(ref.set({...m,etat:'actif',role:'admin'}));ok=true}catch{}
    if(!ok&&m.etat==='attente')hold('Demande envoyée',m.nom+', votre demande ('+m.poste+') attend l’accord de l’administrateur. Cette page s’ouvrira toute seule quand il aura accepté.',{uid:1,again:1});
    else if(!ok)hold(m.etat==='refuse'?'Demande refusée':'Accès suspendu','Contactez l’administrateur de l’atelier si c’est une erreur.')}
  }finally{busy=false}
  step();
 };
 ref.onSnapshot({includeMetadataChanges:true},s=>{last=s;step()},()=>{clearTimeout(lent);hold('Règles à publier','La base de données refuse l’accès. Publiez le fichier firestore.rules dans Firebase, page Firestore Database, onglet Rules.',{uid:1,again:1})});
}
const configJs=v=>'// Valeurs du projet Firebase. Ce ne sont pas des mots de passe.\nwindow.FIREBASE_CONFIG = '+JSON.stringify(v,null,2)+';\n';
function install(){
 form('Relier Firebase','Dans Firebase : Project settings, General, Your apps. Copiez tout le bloc firebaseConfig et collez-le ici.');const f=box.querySelector('form');
 f.insertAdjacentHTML('beforeend','<label>Bloc firebaseConfig<textarea id="cfgt" rows="8" spellcheck="false" required></textarea></label><p role="alert"></p><button class="go">Relier</button>');
 f.onsubmit=e=>{e.preventDefault();const t=f.querySelector('#cfgt').value,v={};for(const k of KEYS){const m=t.match(new RegExp('["\']?'+k+'["\']?\\s*:\\s*["\']([^"\']+)["\']'));if(m)v[k]=m[1]}
  if(!v.apiKey||!v.projectId||!v.authDomain||!v.appId){f.querySelector('[role=alert]').textContent='Je ne trouve pas toutes les valeurs. Copiez le bloc entier, de apiKey jusqu’à appId.';return}
  try{localStorage.setItem('atelier-config',JSON.stringify(v))}catch{}
  form('C’est relié','Téléchargez config.js et mettez-le sur GitHub à la place de l’ancien. Sans ce fichier, les autres personnes ne pourront pas entrer.');const g=box.querySelector('form');g.onsubmit=e=>e.preventDefault();
  g.insertAdjacentHTML('beforeend','<button type="button" class="go" id="cj">Télécharger config.js</button><button type="button" id="ct">Continuer</button>');
  g.querySelector('#cj').onclick=()=>FILES.save({filename:'config.js',data:new Blob([configJs(v)],{type:'text/javascript'})});g.querySelector('#ct').onclick=()=>location.reload()};
}
if(!C.apiKey||!C.projectId)install();
else if(!window.firebase?.firestore)form('Connexion impossible','Les fichiers Firebase ne se chargent pas. Vérifiez internet puis rechargez la page.');
else{
 firebase.initializeApp(C);auth=firebase.auth();fs=firebase.firestore();
 try{fs.settings({ignoreUndefinedProperties:true,merge:true})}catch{}
 // Copie locale : ouverture plus rapide et moins de lectures.
 let cache;try{cache=Promise.resolve(fs.enablePersistence({synchronizeTabs:true})).catch(()=>{})}catch{}
 let was=false;
 auth.onAuthStateChanged(async u=>{if(u){NUAGE.uid=u.uid;NUAGE.email=u.email||'';was=true;await cache;admit(u)}else if(was)location.reload();else login()});
}
}
