import {topics} from '../lib/knowledge.js';
import {status} from '../lib/workflow.js';
export default function handler(req,res){
  if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
  res.setHeader('Cache-Control','no-store');
  return res.status(200).json({topics:topics(),status:status()});
}
