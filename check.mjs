import {readFileSync,existsSync,copyFileSync} from 'node:fs';
import {knowledge} from '../lib/knowledge.js';
for(const p of ['public/index.html','public/styles.css','public/app.js','api/chat.js','api/library.js']) if(!existsSync(p))throw Error('Missing '+p);
if(new Set(knowledge.map(x=>x.id)).size!==knowledge.length)throw Error('Duplicate evidence IDs');
console.log('Static assets and '+knowledge.length+' evidence records verified.');
