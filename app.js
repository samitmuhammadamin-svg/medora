const $=id=>document.getElementById(id);
const els={question:$('question'),messages:$('messages'),welcome:$('welcome'),form:$('questionForm'),send:$('sendButton'),history:$('history'),trace:$('trace'),sourceList:$('sourceList'),search:$('librarySearch'),category:$('categoryFilter'),grid:$('libraryGrid')};
let library=[], conversations=[], current=null, pending=false, requestEpoch=0;
const node=(tag,className,text)=>{const x=document.createElement(tag);if(className)x.className=className;if(text!==undefined)x.textContent=text;return x};
const button=(text,cls,fn)=>{const x=node('button',cls,text);x.type='button';x.addEventListener('click',fn);return x};
const append=(parent,...children)=>children.forEach(x=>parent.append(x));
function showView(view){
  $('chatView').classList.toggle('hidden',view!=='chat');$('libraryView').classList.toggle('hidden',view!=='library');$('pageTitle').textContent=view==='chat'?'Ask Medora':'Knowledge library';
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('selected',b.dataset.view===view));$('sidebar').classList.remove('open');
}
function renderHistory(){
  els.history.replaceChildren();
  if(!conversations.length){els.history.append(node('p','muted small','Your conversations will appear here.'));return}
  for(const conversation of [...conversations].reverse()){
    els.history.append(button(conversation.question,'',()=>{requestEpoch++;pending=false;els.send.disabled=false;current=conversation;renderConversation();showView('chat')}));
  }
}
function evidence(result){
  els.sourceList.replaceChildren();els.trace.replaceChildren();$('evidenceEmpty').classList.toggle('hidden',!!result?.sources?.length);
  if(!result){els.trace.append(node('p','muted small','Activity appears after you submit a question.'));return}
  result.sources.forEach((s,i)=>{
    const card=node('article','source-card');card.id='source-'+s.id;
    const link=node('a','','Read original source ↗');link.href=s.url;link.target='_blank';link.rel='noopener noreferrer';
    append(card,node('span','source-id','SOURCE '+(i+1)+' · '+s.source.split(' · ')[0]),node('strong','',s.title),node('p','',s.text),link);
    els.sourceList.append(card);
  });
  for(const step of result.trace){
    const row=node('div','trace-item'),desc=node('div');append(desc,node('strong','',step.name),node('p','',step.detail));append(row,node('span','trace-mark '+step.status,step.status==='attention'?'!':'✓'),desc);els.trace.append(row);
  }
}
function renderConversation(){
  els.messages.replaceChildren();
  els.welcome.classList.toggle('hidden',!!current);
  if(!current){evidence(null);return}
  els.messages.append(node('div','message-user',current.question));
  const wrap=node('div','message-ai'),body=node('div','answer-body');
  append(wrap,node('span','assistant-icon','✳'),body);els.messages.append(wrap);
  const title=node('div','answer-heading');title.append(node('strong','','Medora'));body.append(title);
  if(!current.result&&!current.error){const typing=node('div','typing');append(typing,node('i'),node('i'),node('i'));body.append(typing);evidence(null);return}
  if(current.error){body.append(node('p','',current.error));body.append(button('Try again','cite-button',()=>ask(current.question)));evidence(null);return}
  const r=current.result;
  if(r.type==='urgent')body.classList.add('urgent');
  title.append(node('span','mode-tag',r.type==='urgent'?'Urgent concern':r.type==='scope'?'General information only':r.type==='no-evidence'?'Insufficient evidence':r.mode==='model'?'Model-generated · reviewed':'Source summary'));
  for(const p of r.paragraphs){
    const para=node('p','',p.text);
    for(const id of p.ids){const idx=r.sources.findIndex(s=>s.id===id)+1;if(!idx)continue;para.append(button('['+idx+']','cite-button',()=>{$('evidencePanel').classList.add('open');$('source-'+id)?.scrollIntoView({block:'nearest',behavior:'smooth'});}));}
    body.append(para);
  }
  const actions=node('div','answer-actions');
  if(r.sources.length)actions.append(button('View references ('+r.sources.length+')','',()=>{$('evidencePanel').classList.add('open');$('source-'+r.sources[0].id)?.scrollIntoView({block:'nearest',behavior:'smooth'})}));
  const copy=button('Copy answer','',async()=>{const txt=r.paragraphs.map(p=>p.text).join('\n\n')+(r.sources.length?'\n\nSources:\n'+r.sources.map(s=>s.title+': '+s.url).join('\n'):'');try{await navigator.clipboard.writeText(txt);copy.textContent='Copied';setTimeout(()=>copy.textContent='Copy answer',1500)}catch{copy.textContent='Unable to copy'}});
  actions.append(copy);body.append(actions);evidence(r);
}
async function ask(text){
  const q=text.trim();if(!q||q.length>800||pending)return;
  showView('chat');els.question.value='';$('charCount').textContent='0/800';pending=true;els.send.disabled=true;
  const epoch=++requestEpoch;
  const c={question:q,result:null,error:null};conversations.push(c);current=c;renderHistory();renderConversation();window.scrollTo({top:0,behavior:'smooth'});
  try{
    const res=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q})});
    const result=await res.json();if(!res.ok)throw new Error(result.error||'The answer is unavailable.');c.result=result;
  }catch(e){c.error='Unable to retrieve an answer right now. Please try again.'}
  finally{if(epoch===requestEpoch){pending=false;els.send.disabled=false;if(current===c)renderConversation();els.question.focus({preventScroll:true})}else if(current===c)renderConversation()}
}
function renderLibrary(){
  const q=els.search.value.trim().toLowerCase(),category=els.category.value;
  const topics=library.filter(t=>(!category||t.category===category)&&(!q||[t.topic,t.category,...t.documents.map(d=>d.text+' '+d.keywords)].join(' ').toLowerCase().includes(q)));
  $('libraryCount').textContent=topics.length+' '+(topics.length===1?'topic':'topics');els.grid.replaceChildren();
  if(!topics.length){els.grid.append(node('p','muted','No matching topics. Try another search.'));return}
  for(const t of topics){
    const card=node('article','topic-card');
    append(card,node('div','topic-category',t.category),node('h2','',t.topic),node('p','',t.documents[0].text),button('Ask about this topic','',()=>ask('What is '+t.topic.toLowerCase()+'?')));els.grid.append(card);
  }
}
async function load(){
  try{
    const res=await fetch('/api/library');if(!res.ok)throw Error();const data=await res.json();library=data.topics;
    $('topicCount').textContent=library.length;$('status').replaceChildren(node('span','status-dot'),document.createTextNode(data.status.configured?'Model endpoint configured':'Source-only mode'));
    for(const c of [...new Set(library.map(t=>t.category))].sort()){const option=node('option','',c);option.value=c;els.category.append(option)}
    renderLibrary();
  }catch{$('status').textContent='Library unavailable';$('libraryCount').textContent='Unable to load the library. Reload to retry.'}
}
els.form.addEventListener('submit',e=>{e.preventDefault();ask(els.question.value)});
els.question.addEventListener('input',()=>{$('charCount').textContent=els.question.value.length+'/800'});
els.question.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();els.form.requestSubmit()}});
document.querySelectorAll('[data-question]').forEach(x=>x.addEventListener('click',()=>ask(x.dataset.question)));
document.querySelectorAll('[data-view]').forEach(x=>x.addEventListener('click',()=>showView(x.dataset.view)));
$('newChat').addEventListener('click',()=>{requestEpoch++;pending=false;els.send.disabled=false;current=null;showView('chat');renderConversation();els.question.value='';$('charCount').textContent='0/800';els.question.focus()});
$('clearHistory').addEventListener('click',()=>{requestEpoch++;pending=false;els.send.disabled=false;conversations=[];current=null;renderHistory();renderConversation()});
$('menuToggle').addEventListener('click',()=>$('sidebar').classList.toggle('open'));
$('showEvidence').addEventListener('click',()=>$('evidencePanel').classList.add('open'));
$('closeEvidence').addEventListener('click',()=>$('evidencePanel').classList.remove('open'));
$('privacy').addEventListener('click',()=>$('privacyDialog').showModal());
$('closePrivacy').addEventListener('click',()=>$('privacyDialog').close());$('understood').addEventListener('click',()=>$('privacyDialog').close());
els.search.addEventListener('input',renderLibrary);els.category.addEventListener('change',renderLibrary);
load();
