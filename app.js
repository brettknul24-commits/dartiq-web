'use strict';
const $=id=>document.getElementById(id), blank=()=>({legs:[],preds:[],money:[]});
const cfg=window.DARTIQ_CONFIG||{};let client=null,user=null,revision=0,draft=null,queue=Promise.resolve(),blocked=false,epoch=0,pending=0;
const status=t=>{$('status').textContent=t}, sync=t=>{$('sync').textContent=t};
function configured(){try{return new URL(cfg.url).protocol==='https:'&&typeof cfg.key==='string'&&(cfg.key.startsWith('sb_publishable_')||cfg.key.split('.').length===3)&&!cfg.key.startsWith('sb_secret_')}catch{return false}}
function publicKey(){if(!configured())return false;if(cfg.key.startsWith('sb_publishable_'))return true;try{return JSON.parse(atob(cfg.key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='anon'}catch{return false}}
function valid(s){return s&&['legs','preds','money'].every(k=>Array.isArray(s[k]))&&JSON.stringify(s).length<=1000000}
function showLogin(msg=''){epoch++;user=null;draft=null;blocked=false;$('frame').removeAttribute('srcdoc');$('app').hidden=true;$('login').hidden=false;status(msg);$('password').value='';$('signIn').disabled=!client}
function downloadBackup(){if(!draft)return;const u=URL.createObjectURL(new Blob([JSON.stringify({version:1,...draft},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='dartiq-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
async function openSession(session){const current=++epoch;user=session.user;blocked=false;draft=null;$('signIn').disabled=true;status('Privéarchief en accountgegevens ophalen…');try{
 const [record,archive]=await Promise.all([client.from('dartiq_state').select('payload,revision').eq('user_id',user.id).maybeSingle(),client.storage.from('dartiq-private').download('research.html')]);
 if(current!==epoch)return;if(record.error)throw record.error;if(archive.error)throw archive.error;
 revision=record.data?.revision??0;draft=record.data?.payload??blank();if(!valid(draft))throw Error('Ongeldige opgeslagen gegevens');
 const source=await archive.data.text();if(current!==epoch)return;
 if(!source.includes('__DARTIQ_INITIAL_STATE__'))throw Error('Onjuist archiefbestand');
 // Escape data before injecting into a raw-text script; prevents closing-tag injection.
 const safe=JSON.stringify(draft).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
 $('frame').srcdoc=source.replace('__DARTIQ_INITIAL_STATE__',()=>safe);$('login').hidden=true;$('app').hidden=false;$('backup').hidden=true;sync('Privéaccount · opgeslagen');
 }catch(e){if(current!==epoch)return;showLogin('Archief niet beschikbaar: controleer accountrechten en installatie. '+(e.message||''));}}
async function persist(snapshot,uid,at){if(blocked||!user||user.id!==uid||epoch!==at)return;try{
 let result;if(revision===0){result=await client.from('dartiq_state').insert({user_id:uid,payload:snapshot,revision:1}).select('revision').single()}else{result=await client.from('dartiq_state').update({payload:snapshot,revision:revision+1}).eq('user_id',uid).eq('revision',revision).select('revision').maybeSingle()}
 if(epoch!==at)return;if(result.error||!result.data)throw Error('Opslag mislukt of versieconflict');revision=result.data.revision;sync('Opgeslagen · '+new Date().toLocaleTimeString('nl-NL'));}
 catch(e){if(epoch!==at)return;blocked=true;sync('NIET opgeslagen. Download je back-up en herlaad.');$('backup').hidden=false;}}
window.addEventListener('message',e=>{if(e.source!==$('frame').contentWindow||e.origin!=='null'||!user||$('app').hidden||e.data?.type!=='dartiq-save'||!valid(e.data.state))return;draft=structuredClone(e.data.state);if(blocked)return;sync('Synchroniseren…');const snapshot=structuredClone(draft),uid=user.id,at=epoch;pending++;queue=queue.then(()=>persist(snapshot,uid,at)).finally(()=>{pending--});});
window.addEventListener('beforeunload',e=>{if(pending||blocked){e.preventDefault();e.returnValue='';}});
$('backup').onclick=downloadBackup;
$('refresh').onclick=async()=>{await queue;if(blocked&&!confirm('Niet-opgeslagen wijzigingen gaan verloren. Heb je een back-up gedownload?'))return;const {data}=await client.auth.getSession();if(data.session)await openSession(data.session);else showLogin('Log opnieuw in.');};
$('logout').onclick=async()=>{await queue;if(blocked&&!confirm('Niet-opgeslagen wijzigingen gaan verloren. Uitloggen?'))return;const {error}=await client.auth.signOut();if(error){sync('Uitloggen mislukt; probeer opnieuw.');return}showLogin('Uitgelogd.');};
$('loginForm').onsubmit=async e=>{e.preventDefault();if(!client)return;$('signIn').disabled=true;status('Inloggen…');try{const {data,error}=await client.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});$('password').value='';if(error)throw error;await openSession(data.session)}catch(e){status('Inloggen mislukt. Controleer je gegevens of vraag de beheerder.');$('signIn').disabled=false}};
(async()=>{if(!publicKey()||!window.supabase){showLogin('Nog niet geconfigureerd. De beheerder moet Supabase en hosting activeren.');return;}client=window.supabase.createClient(cfg.url,cfg.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});client.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')showLogin('Uitgelogd.');});const {data,error}=await client.auth.getSession();if(!error&&data.session)await openSession(data.session);else showLogin();})();
