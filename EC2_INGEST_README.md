# EC2 Bulk Document Ingestion Runbook

> Goal: ingest a large dump of documents into the Content Library **on EC2**, so your laptop doesn't have to do hours of OpenAI embedding + Groq Vision + Docling work. Once a file is processed, its chunks land in MongoDB Atlas immediately and show up in the Content Library page locally.

---

## How it works

```
+-------------------+               +---------------------+
|  Your laptop      |   browser     |   Content Library   |
|  npm run dev      | ────────────► |   UI (React)        |
+-------------------+               +---------------------+
        ▲                                      ▲
        │ reads same DB                        │
        │                                      │
+-------------------+   embeddings   +---------------------+
|  EC2 (Ubuntu)     │ ────────────► │      OpenAI         │
|                   │                +---------------------+
|  bulk_ingest.js   │   parse PDF    +---------------------+
|  docling-service  │ ────────────► │      Groq Vision    │
|                   │                +---------------------+
|                   │   chunks       +---------------------+
|                   │ ────────────► │   MongoDB Atlas     │ ◄─ same cluster
+-------------------+                +---------------------+
```

Both your laptop API and EC2 talk to the **same MongoDB Atlas cluster** (the one in `server/.env`). EC2 only does ingestion; the UI and API stay on your laptop.

---

## Prerequisites

- An Ubuntu 22.04 EC2 instance, public IP known, `.pem` SSH key in hand.
- The instance should have **≥ 4 GB RAM** and **≥ 30 GB EBS** (Docling + ML libs are heavy on disk).
- Outbound internet (the default — security groups don't restrict outbound).
- Inbound: only port **22** (SSH). No need to expose 5000/5001.
- Your local copy of this repo with a working `server/.env`.

---

## Step 1 — Whitelist EC2 in MongoDB Atlas

Without this, the script will hang on `MongoServerSelectionError`.

1. Go to **MongoDB Atlas → Network Access**.
2. Click **+ Add IP Address**.
3. Enter your EC2 public IPv4 (e.g., `54.123.45.67/32`).
4. Confirm. (Status goes green within ~30 s.)

> Tip: when you're done with the ingest, remove this entry to keep the surface small.

---

## Step 2 — SSH into EC2

```bash
chmod 400 your-key.pem                    # only need to do once
ssh -i your-key.pem ubuntu@<EC2_PUBLIC_IP>
```

If your AMI is Amazon Linux instead of Ubuntu, the user is `ec2-user` and you'll need to adjust apt → yum (out of scope here; please use Ubuntu).

---

## Step 3 — Get the code on EC2

Pick **one** option.

### Option A (cleaner): clone from GitHub
```bash
cd ~
git clone https://github.com/hosmithak/responsive-project.git
cd responsive-project
```

### Option B: scp from your laptop
On your **laptop**, from the project root:
```bash
ssh -i your-key.pem ubuntu@<EC2_PUBLIC_IP> "mkdir -p ~/responsive-project"
scp -i your-key.pem -r server docling-service scripts \
    ubuntu@<EC2_PUBLIC_IP>:~/responsive-project/
```

---

## Step 4 — Run the setup script

Back on the **EC2 box**:
```bash
cd ~/responsive-project
bash scripts/setup_ec2.sh
```

This installs:
- Node.js 20 + `npm install` for `server/`
- Python 3.11 venv + `pip install` for `docling-service/`
- `poppler-utils` (provides `pdftotext` and `pdftoppm` used by the PDF pipeline)
- `tmux` (so you can detach long-running jobs)

It takes **5–15 minutes** the first time, mostly because Docling pulls a large set of PyTorch wheels.

---

## Step 5 — Copy your `.env` to EC2

The setup script intentionally does NOT copy `.env` (it has secrets). On your **laptop**:

```bash
scp -i your-key.pem ./server/.env \
    ubuntu@<EC2_PUBLIC_IP>:~/responsive-project/server/.env
```

Sanity check on EC2:
```bash
grep -E "^(MONGO_URI|OPENAI_API_KEY|DOCLING_SERVICE_URL)=" ~/responsive-project/server/.env
```

---

## Step 6 — Start the Docling service in the background

On EC2:
```bash
cd ~/responsive-project/docling-service
source venv/bin/activate
nohup python app.py > docling.log 2>&1 &
echo "Docling PID: $!"
```

Verify (the first request loads the ML model and may take ~30 s):
```bash
curl http://localhost:5001/health
# => {"service":"docling-parser","status":"ok"}
```

To later stop it: `kill $(pgrep -f "python app.py")`

> **Don't want Docling at all?** You can skip Step 6 entirely and pass `--skip-docling` to the ingest command in Step 8. The default pipeline still runs and produces searchable chunks; you just lose the Docling-parsed variant.

---

## Step 7 — Upload your document dump from laptop to EC2

Your docs are on your laptop, so we just push them up over SSH. Use **rsync** — it's resumable (if your wifi drops, just re-run the same command and it picks up where it left off).

On your **laptop**, run:
```bash
# 1. Create the destination folder on EC2
ssh -i your-key.pem ubuntu@<EC2_PUBLIC_IP> "mkdir -p ~/docs-to-ingest"

# 2. Push the docs (NOTE the trailing slashes — they matter for rsync)
rsync -avz --progress -e "ssh -i your-key.pem" \
    /path/to/your/docs/  ubuntu@<EC2_PUBLIC_IP>:~/docs-to-ingest/
```

Replace `/path/to/your/docs/` with the actual folder on your laptop that contains the PDFs/DOCX/etc.

If your dump is already a single zip, alternative:
```bash
scp -i your-key.pem ./docs.zip ubuntu@<EC2_PUBLIC_IP>:~/
ssh -i your-key.pem ubuntu@<EC2_PUBLIC_IP>
sudo apt-get install -y unzip
unzip ~/docs.zip -d ~/docs-to-ingest
```

Sanity check on EC2 (count + sample):
```bash
find ~/docs-to-ingest -type f | wc -l            # how many files
find ~/docs-to-ingest -maxdepth 3 -type f | head # first few paths
```

---

## Step 8 — Run the ingester (inside tmux)

`tmux` keeps the job running even if your laptop sleeps or you `exit` the SSH session.

```bash
tmux new -s ingest
cd ~/responsive-project/server
node bulk_ingest.js ~/docs-to-ingest --concurrency=3
```

You'll see live output like:
```
[2026-04-25T13:21:08.123Z] (1/520) Darwinbox-XOXODAY INTEGRATION.pdf
[2026-04-25T13:21:38.412Z] OK    Darwinbox-XOXODAY INTEGRATION.pdf default=42 docling=8
[2026-04-25T13:21:38.500Z] (2/520) Career Page Integration Documentation.pdf
...
```

**Detach (keep it running):** press `Ctrl+B` then `D`. You can `exit` SSH safely.
**Reattach later:** `ssh ...` then `tmux attach -t ingest`.

### Useful flags

| Flag | Purpose |
|---|---|
| `--concurrency=3` | How many files to process in parallel (default 2). Bump only if you have a lot of OpenAI quota. |
| `--category=Security` | Sets the `category` on every doc + chunk. |
| `--tags=rfp,2024` | Comma-separated tags. |
| `--skip-docling` | Skip the Docling pipeline (faster, ~half the chunks). |
| `--dry-run` | Walk the folder and just print files, don't touch DB / APIs. |
| `--no-resume` | Force re-ingest of files already present (default behaviour skips them). |
| `--log=/path/file.log` | Where to write the log (default `./bulk_ingest.log`). |

### Try a tiny test first

Before running on the whole dump:
```bash
mkdir -p ~/docs-test
cp ~/docs-to-ingest/<one-small-file>.pdf ~/docs-test/
node bulk_ingest.js ~/docs-test --concurrency=1
```
If that shows `OK <name> default=N docling=M` and your local Content Library now lists the doc, you're good — proceed to the full dump.

---

## Step 9 — Verify on your laptop

1. Open the Content Library in your browser.
2. Switch to the **Documents** tab. New files should be there with their chunk counts.
3. (Optional) hit the debug endpoint:
   ```bash
   curl http://localhost:5000/api/library/debug/chunks \
        -H "Authorization: Bearer <your-token>"
   ```

If something looks off:
- Tail the log on EC2: `tail -f ~/responsive-project/server/bulk_ingest.log`
- See per-file counts in Mongo:
  ```js
  db.documents.find({}, {filename: 1}).limit(5)
  db.documentchunks.aggregate([
    { $group: { _id: "$filename", n: { $sum: 1 } } },
    { $sort: { n: -1 } }, { $limit: 10 }
  ])
  ```

---

## Step 10 — Tear down

When you're done:
1. Remove the EC2 IP from MongoDB Atlas Network Access.
2. Either **stop** the EC2 instance (cheap, you can resume) or **terminate** it (free, you lose the disk).
3. If you want to keep the log file, before stopping:
   ```bash
   # On EC2 — bundle the log
   tar czf ingest-log.tgz ~/responsive-project/server/bulk_ingest.log
   # Then on your LAPTOP — pull it down
   scp -i your-key.pem ubuntu@<EC2_PUBLIC_IP>:~/ingest-log.tgz ./
   ```
   (You don't need to keep the docs themselves on EC2 — they've already been chunked into MongoDB Atlas.)

---

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `MongoServerSelectionError: ...` | EC2 IP not in Atlas whitelist (Step 1). |
| `OPENAI_API_KEY is not set` | `.env` not copied to `server/.env` (Step 5). |
| Many files `FAIL default=failed docling=failed (no chunks)` | Two separate causes — fix both: (a) `sudo apt-get install -y poppler-utils` so `pdftotext`/`pdftoppm` exist; (b) start the docling service (Step 6) and `curl http://localhost:5001/health` to confirm. The script now refuses to start if poppler-utils is missing. |
| `pdftotext error: spawn pdftotext ENOENT` / `pdftoppm error: spawn pdftoppm ENOENT` | `poppler-utils` not installed. Run `sudo apt-get update && sudo apt-get install -y poppler-utils`. |
| `Failed to reach Docling service ... ECONNREFUSED 127.0.0.1:5001` | Docling service not running. Either redo Step 6 (`nohup python app.py > docling.log 2>&1 &` inside the venv) **or** rerun the ingester with `--skip-docling` to ignore Docling entirely. |
| `pdftotext: command not found` | Same fix: install `poppler-utils`. |
| 429 errors from OpenAI in log | Lower `--concurrency` (try 1). |
| Job stops when you `exit` SSH | You forgot `tmux`. Use `tmux new -s ingest` in Step 8. |
| Files weren't processed | Are extensions in the supported list? `.pdf .docx .txt .csv .xlsx .xls .png .jpg .jpeg`. The script silently skips others. |
| Want to wipe everything and retry | `node -e "require('./src/models/DocumentChunk').deleteMany({}).then(()=>process.exit())"` (and same for `Document`) — **destructive!** |

---

## File reference

- `server/bulk_ingest.js` — the headless ingester. Reuses `embeddingService`, `groqVisionService`, `pdfTextExtractor`, `pdfImageExtractor`, `doclingService`, and the `Document` / `DocumentChunk` Mongoose models exactly as the `/api/library/upload` route does.
- `scripts/setup_ec2.sh` — installs all OS + Node + Python deps on a fresh Ubuntu 22.04 box.
- `docling-service/app.py` — the existing Flask wrapper around Docling. Listens on port 5001.
