import {readFileSync} from 'node:fs';
export const knowledge = JSON.parse(readFileSync(new URL('../data/knowledge.json', import.meta.url),'utf8'));
const stop = new Set('a an the of in to for is are was were i my me you your what how when why can could should do does did with and or it about tell please information explain give have has be on from as health medical mean means'.split(' '));
const synonyms = {hba1c:'a1c', htn:'hypertension', bp:'blood pressure', sugar:'glucose', diabetic:'diabetes', influenza:'flu', dehydration:'fluid', migraine:'headache', wheezing:'wheeze', meds:'medication', cholesterol:'lipid'};
const tokens = str => (str.toLowerCase().match(/[a-z0-9]+/g)||[]).filter(x=>!stop.has(x)).map(x=>x.length>4&&x.endsWith('s')?x.slice(0,-1):x);
const corpus = knowledge.map(doc=>({doc, tokens:tokens([doc.title, doc.topic, doc.keywords, doc.text].join(' '))}));
const df = new Map();
for (const row of corpus) for(const word of new Set(row.tokens)) df.set(word,(df.get(word)||0)+1);
const avg = corpus.reduce((n,row)=>n+row.tokens.length,0)/corpus.length;
export function retrieve(query, expanded=false) {
  let q=tokens(query);
  if(expanded) q=[...q,...q.flatMap(word=>tokens(synonyms[word]||''))];
  q=[...new Set(q)];
  if(!q.length) return [];
  return corpus.map(({doc,tokens:t})=>{
    let score=0;
    const keywordSet=new Set(tokens(doc.keywords+' '+doc.topic));
    for(const word of q){
      const count=t.filter(x=>x===word).length;
      if(!count) continue;
      const idf=Math.log(1+(corpus.length-(df.get(word)||0)+0.5)/((df.get(word)||0)+0.5));
      score+=idf*(count*2.2)/(count+1.2*(0.25+0.75*t.length/avg))*(keywordSet.has(word)?1.5:1);
    }
    return {doc,score};
  }).filter(r=>r.score>0).sort((a,b)=>b.score-a.score).filter((r,i,arr)=>r.score>=Math.max(2.3,arr[0].score*0.44)).slice(0,3).map(r=>r.doc);
}
export function topics(){
  return Object.values(knowledge.reduce((all,d)=>{if(!all[d.topic]) all[d.topic]={topic:d.topic,category:d.category,documents:[]};all[d.topic].documents.push(d);return all;},{}));
}
