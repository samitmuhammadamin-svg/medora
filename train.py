"""LoRA SFT with assistant-only loss. Run on a CUDA GPU."""
import argparse, json, torch
from pathlib import Path
from datasets import Dataset
from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainingArguments
from peft import LoraConfig, get_peft_model, TaskType

P=Path(__file__).resolve().parent
parser=argparse.ArgumentParser()
parser.add_argument("--model",default="Qwen/Qwen2.5-1.5B-Instruct")
parser.add_argument("--epochs",type=float,default=3)
parser.add_argument("--output",default=str(P/"output"))
parser.add_argument("--max-length",type=int,default=768)
args=parser.parse_args()
if not torch.cuda.is_available():
    raise SystemExit("CUDA GPU required. Run on Colab GPU or another GPU host.")
out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
torch.manual_seed(42)
tok=AutoTokenizer.from_pretrained(args.model)
if tok.pad_token is None:tok.pad_token=tok.eos_token
def load(path):
    rows=[]
    for line in path.read_text().splitlines():
        messages=json.loads(line)["messages"]
        prefix=tok.apply_chat_template(messages[:-1],tokenize=True,add_generation_prompt=True)
        full=tok.apply_chat_template(messages,tokenize=True,add_generation_prompt=False)
        if full[:len(prefix)] != prefix: raise ValueError("Chat template prefix mismatch")
        if len(full)>args.max_length:continue
        rows.append({"input_ids":full,"attention_mask":[1]*len(full),"labels":[-100]*len(prefix)+full[len(prefix):]})
    if not rows:raise ValueError("Empty dataset; run prepare.py and check maximum length.")
    return Dataset.from_list(rows)
def collate(rows):
    n=max(len(r["input_ids"]) for r in rows)
    n=(n+7)//8*8
    return {key:torch.tensor([r[key]+[pad]*(n-len(r[key])) for r in rows],dtype=torch.long)
            for key,pad in [("input_ids",tok.pad_token_id),("attention_mask",0),("labels",-100)]}
train=load(P/"train.jsonl");evalset=load(P/"eval.jsonl")
bf16=torch.cuda.is_bf16_supported()
model=AutoModelForCausalLM.from_pretrained(args.model,torch_dtype=torch.bfloat16 if bf16 else torch.float16)
model.config.use_cache=False
model=get_peft_model(model,LoraConfig(task_type=TaskType.CAUSAL_LM,r=16,lora_alpha=32,lora_dropout=.05,
     target_modules=["q_proj","k_proj","v_proj","o_proj"]))
model.enable_input_require_grads()
model.print_trainable_parameters()
settings=TrainingArguments(output_dir=str(out/"checkpoints"),num_train_epochs=args.epochs,
    per_device_train_batch_size=1,per_device_eval_batch_size=1,gradient_accumulation_steps=8,
    learning_rate=2e-4,warmup_ratio=.1,logging_steps=1,eval_strategy="epoch",save_strategy="epoch",
    save_total_limit=2,bf16=bf16,fp16=not bf16,gradient_checkpointing=True,report_to="none",seed=42)
trainer=Trainer(model=model,args=settings,train_dataset=train,eval_dataset=evalset,data_collator=collate)
baseline=trainer.evaluate()
result=trainer.train()
metrics=trainer.evaluate()
adapter=out/"adapter";trainer.model.save_pretrained(adapter);tok.save_pretrained(adapter)
(out/"metrics.json").write_text(json.dumps({"base_model":args.model,"train_examples":len(train),"eval_examples":len(evalset),"before_training":baseline,"after_training":metrics,"training":result.metrics},indent=2))
print("Saved adapter and measured metrics to",out)
