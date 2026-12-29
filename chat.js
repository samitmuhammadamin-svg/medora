import {runWorkflow} from '../lib/workflow.js';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Method not allowed'});}
  let body=req.body;
  try{if(typeof body==='string')body=JSON.parse(body);}catch{return res.status(400).json({error:'Invalid request'});}
  if(!body||typeof body.question!=='string'||!body.question.trim()||body.question.length>800)return res.status(400).json({error:'Enter a question of 1–800 characters.'});
  try{return res.status(200).json(await runWorkflow(body.question));}catch{return res.status(500).json({error:'Unable to answer right now. Please try again.'});}
}
