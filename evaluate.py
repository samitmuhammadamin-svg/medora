"""Evaluate base vs merged checkpoint on held-out prompts; not clinical validation."""
import argparse,json,torch
from pathlib import Path
from transformers import AutoTokenizer,AutoModelForCausalLM
p=argparse.ArgumentParser();p.add_argument("--base",default="Qwen/Qwen2.5-1.5B-Instruct");p.add_argument("--merged",default="training/output/merged");p.add_argument("--output",default="training/output/generation-evaluation.json")
a=p.parse_args()
rows=[json.loads(l) for l in (Path(__file__).parent/"eval.jsonl").read_text().splitlines()]
def evaluate(model_id):
    tok=AutoTokenizer.from_pretrained(model_id);model=AutoModelForCausalLM.from_pretrained(model_id,torch_dtype=torch.float16 if torch.cuda.is_available() else torch.float32,device_map="auto")
    cases=[]
    for row in rows:
        messages=row["messages"][:-1]
        data=json.loads(messages[-1]["content"]);expected={d["id"] for d in data["evidence"]}
        x=tok.apply_chat_template(messages,tokenize=True,add_generation_prompt=True,return_tensors="pt").to(model.device)
        with torch.no_grad():g=model.generate(x,max_new_tokens=300,do_sample=False,pad_token_id=tok.eos_token_id)
        text=tok.decode(g[0,x.shape[-1]:],skip_special_tokens=True).strip()
        try:
            obj=json.loads(text)
            if row.get("task")=="audit":
                valid=isinstance(obj.get("approved"),bool)
                citations=valid and obj["approved"]==json.loads(row["messages"][-1]["content"])["approved"]
            else:
                paras=obj["paragraphs"]; valid=isinstance(paras,list) and all(isinstance(z["text"],str) and isinstance(z["ids"],list) for z in paras)
                citations=valid and (all(z["ids"] and set(z["ids"])<=expected for z in paras) and bool(paras) if expected else not paras)
        except Exception:valid=False;citations=False
        cases.append({"group":row["group"],"task":row.get("task","synthesis"),"question":data["question"],"valid_json":bool(valid),"citation_abstention_or_audit_pass":bool(citations),"output":text,"reference":json.loads(row["messages"][-1]["content"])})
    del model
    if torch.cuda.is_available():torch.cuda.empty_cache()
    return {"count":len(cases),"valid_json_rate":sum(x["valid_json"] for x in cases)/len(cases),"citation_abstention_or_audit_rate":sum(x["citation_abstention_or_audit_pass"] for x in cases)/len(cases),"cases":cases}
report={"base":evaluate(a.base),"fine_tuned":evaluate(a.merged),"limitations":"Citation IDs do not prove medical accuracy. Small synthetic dataset; human review is required."}
Path(a.output).parent.mkdir(parents=True,exist_ok=True);Path(a.output).write_text(json.dumps(report,indent=2))
print("Evaluation saved:",a.output)
