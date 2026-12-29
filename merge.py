"""Merge adapter into a standalone checkpoint for serving."""
import argparse, torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel, PeftConfig
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument("--adapter",default="training/output/adapter");p.add_argument("--output",default="training/output/merged")
a=p.parse_args()
config=PeftConfig.from_pretrained(a.adapter)
base=AutoModelForCausalLM.from_pretrained(config.base_model_name_or_path,torch_dtype=torch.float16,low_cpu_mem_usage=True)
model=PeftModel.from_pretrained(base,a.adapter).merge_and_unload()
model.save_pretrained(a.output,safe_serialization=True);AutoTokenizer.from_pretrained(a.adapter).save_pretrained(a.output)
print("Merged model saved:",a.output)
