# Medora — Medical Knowledge Assistant

Medora is a medical-education application with a curated source library, retrieval, a fine-tunable open-weight language model, and an automated answer workflow. It is intentionally **not** a diagnosis or patient-care system.

## What is ready

- Responsive medical reference interface: question input, topic search, evidence cards, session-only conversation history, activity trace and citation links.
- Working Node.js APIs under `api/`, deployable on Vercel without a database or API key.
- A custom knowledge dataset of 15 paraphrased evidence records across 12 topics, grounded in direct MedlinePlus links.
- BM25-style weighted lexical retrieval, query expansion/retry, and evidence-only fallback.
- An automated, bounded agent workflow for scope/safety routing, retrieval, synthesis, citation checking, second-pass review, and fallback.
- Reproducible LoRA fine-tuning and evaluation pipeline with 80 training examples and 20 held-out examples (including review examples).
- A remote model integration using an OpenAI-compatible API.

**Current status:** The application is ready in source-only mode. Model training and model hosting require a CUDA GPU and access to the pretrained model. Training has **not** been run in the development environment (no GPU or PyTorch), and no production Vercel deployment or live model endpoint is claimed. Model-connection tests use mocks. The small synthetic dataset demonstrates the method, not clinical performance.

## Architecture

```text
Browser — Vercel static assets (public/)
   |
   | POST /api/chat
   v
Vercel serverless JavaScript workflow
   |
   +-- Safety / scope router --> urgent or out-of-scope response
   |
   +-- Retriever --> custom medical knowledge.json (BM25)
   |                  retry with synonyms when evidence is sparse
   |
   +-- Synthesis --> HTTPS model endpoint: fine-tuned Qwen
   |             (when configured)
   |
   +-- Reviewer --> validate cited IDs + second model review
   |                  if unavailable/rejected: source-only fallback
   v
Answer + source links + actual workflow trace
```

The agents are bounded software roles, not independent autonomous clinical decision-makers. Only the synthesis and review roles use the LLM; routing, retrieval and verification checks are deterministic. The demo returns curated records directly and does not pretend to generate answers with a trained model. The review is not a guarantee of medical correctness.

## 1. Run the application locally

Prerequisite: Node.js 20.12+ (22 or 24 recommended).

```bash
npm run dev
```

Open **http://localhost:3000**. No dependencies are needed for the app. Try:
- What is type 2 diabetes?
- What is high blood pressure?
- Why do antibiotics not work on viral infections?
- I have chest pain right now (urgent routing demo)
- Give me an antibiotic dose (scope refusal)
- Explain quantum physics (no relevant evidence demo)

Run tests and build validation:
```bash
npm test
npm run build
```

## 2. Selected pretrained LLM

**Qwen/Qwen2.5-1.5B-Instruct** (Apache-2.0). A relatively compact instruction-tuned causal LLM suitable for a student GPU workflow. The objective is to adapt the answer format, evidence grounding and refusal behavior, not to turn the model into a medical professional.

Model card: https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct

LoRA modifies small trainable attention adapters, rather than fully updating the base model. The scripts use r=16, alpha=32, dropout=0.05; learning rate 2e-4, three epochs by default, assistant-only loss and reproducible seed 42. These are initial experimental settings, not optimized results. A T4-class GPU is a reasonable starting point; available memory varies.

## 3. Custom data and evaluation

- `data/knowledge.json`: evidence IDs, topics, medical text, keywords and primary reference links. Update it to expand retrieval.
- `training/prepare.py`: produces chat-format instruction examples from curated evidence, including citation and audit-format examples and abstentions.
- `training/train.jsonl`: 80 training examples.
- `training/eval.jsonl`: 20 held-out examples. Migraine, cholesterol and dehydration are held out by topic. This reduces direct topic overlap, but the dataset is small and synthetic.

The generated instruction examples are not real patient records. Evidence is paraphrased from the corresponding links. Before a real deployment, seek expert clinical review, add a much larger validated dataset and multilingual/edge-case testing, and implement access controls, rate limiting, monitoring and privacy protections.

Sources: reviewed MedlinePlus topic pages listed per record. A reference library is not an up-to-date clinical guideline database.

## 4. Fine-tune, evaluate and merge (GPU host or Colab)

Run these commands from the extracted project root on a CUDA-enabled Linux environment. Colab users can upload the ZIP, extract it, select a GPU runtime and run the same shell commands in notebook cells; the included `training/Medora_Training.ipynb` provides a starting workflow.
```bash
python -m pip install -r training/requirements.txt
python training/prepare.py
python training/train.py
python training/merge.py
python training/evaluate.py
```

Outputs:
- `training/output/adapter/`: PEFT adapter and tokenizer.
- `training/output/metrics.json`: measured before/after evaluation loss and training metrics.
- `training/output/merged/`: complete merged model for serving.
- `training/output/generation-evaluation.json`: base vs fine-tuned JSON-format and citation/abstention/audit scores on held-out examples.

No numeric model metrics are prefilled. Review actual generated results and inspect answers manually for clinical correctness; citation ID validity does not prove factual accuracy.

## 5. Serve the trained model

Vercel hosts the user-facing app and lightweight orchestration, not the GPU model weights. Its serverless resource limits make a separately hosted LLM appropriate. Use a GPU server or managed endpoint that exposes an OpenAI-compatible chat completion API for **your merged checkpoint**, not the untouched base model.

Example on a CUDA Linux server, using a separate environment suitable for your GPU:
```bash
pip install vllm
export VLLM_API_KEY='replace-with-a-long-secret'
vllm serve training/output/merged --served-model-name medora-qwen --host 0.0.0.0 --port 8000 --api-key "$VLLM_API_KEY" --max-model-len 4096
```

Put the service behind a secure HTTPS reverse proxy or managed endpoint and restrict access. The vLLM API key only covers supported API paths, so use gateway-level access control too. Do not expose a raw unauthenticated model server, use real patient data, or place the secret in frontend JavaScript.

For local testing, copy `.env.example` to `.env` and set:
```
MODEL_BASE_URL=http://127.0.0.1:8000/v1
MODEL_API_KEY=your-secret
MODEL_NAME=medora-qwen
```
Restart `npm run dev` and ask a question; a successfully synthesized and reviewed answer is marked “Model-generated · reviewed.” Any rejected or failed answer is returned as a clearly identified source summary.

vLLM documentation: https://docs.vllm.ai/en/latest/serving/online_serving/openai_compatible_server/

## 6. Deploy on Vercel

1. Unzip the archive and upload the **contents of the medora directory** to a GitHub repository, or choose that directory as your repository root in Vercel. Do not commit `.env`, any secrets, checkpoints or model weights.
2. Open Vercel → Add New → Project → import your repo. Select Framework Preset **Other**. The included `vercel.json` config sets the static directory to `public`, build command to `npm run build` and API function handling.
3. Click Deploy. The app works immediately in source-only mode.
4. For model mode, go to Project → Settings → Environment Variables. Set:
    - `MODEL_BASE_URL`: public HTTPS model base URL including /v1, for example https://your-model-host.example/v1
    - `MODEL_API_KEY`: server secret
    - `MODEL_NAME`: your served checkpoint name (for example medora-qwen)
5. Redeploy. Ask a supported educational question and confirm the activity includes synthesis and evidence review. A configured status does not imply that the remote model is healthy; the actual answer mode is shown per query.

Do not point Vercel to localhost; its cloud environment cannot reach your laptop's loopback.

Alternative: run `npx vercel` from the project root, sign in, choose project settings, then use `npx vercel --prod` after testing.

Official Vercel docs:
- https://vercel.com/docs/builds/configure-a-build
- https://vercel.com/docs/functions/runtimes/node-js
- https://vercel.com/docs/functions/limitations

## Repository map

```
public/             User-facing interface (HTML/CSS/JavaScript)
api/                Vercel functions
lib/                Retrieval and agent workflow
data/               Custom medical evidence dataset
training/           Dataset generation, LoRA, evaluation and model export
scripts/            Local server and build validation
tests/              Automated retrieval, routing and workflow checks
vercel.json         Vercel deployment configuration
.env.example        Server-only model connection settings
```

## Safety and privacy limitations

This is an educational prototype, not a medical device. The urgent-word router and language-model review are imperfect. Personal questions and medication decisions are routed away from LLM generation whenever detected. Users should not share medical records or personal data. Page history is memory-only; hosting providers can still log technical data or retain requests. No clinical accuracy, regulatory compliance or emergency-detection reliability is claimed.
