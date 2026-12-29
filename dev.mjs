import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import chat from '../api/chat.js';
import library from '../api/library.js';
if(existsSync('.env')) process.loadEnvFile('.env');
const port=Number(process.env.PORT||3000);
const root=resolve('public'); const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/api/chat'||path==='/api/library'){
    let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16000){res.writeHead(413);return res.end();}}
    req.body=raw;res.status=function(n){this.statusCode=n;return this};res.json=function(x){this.setHeader('Content-Type','application/json');this.end(JSON.stringify(x));return this};
    return (path==='/api/chat'?chat:library)(req,res);
  }
  try{
    const file=resolve(join(root,path==='/'?'index.html':decodeURIComponent(path)));
    if(!file.startsWith(root+'/')) throw Error('Forbidden');
    const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(data);
  }catch{res.writeHead(404);res.end('Not found');}
}).listen(port,()=>console.log('Medora is running at http://localhost:'+port));
