# SpamShield

SpamShield classifies individual emails and CSV batches using scikit-learn. The dashboard shows spam probabilities, the terms that increased each score, browser-local scan history, and model performance.

## Run locally

Use Python 3.11 and Node.js 22. From the project root:

```sh
python -m venv .venv
# Activate .venv for your shell, then run:
python -m pip install -r requirements.txt
python -m backend.train
python -m uvicorn backend.main:app --port 8000
```

In another terminal:

```sh
npm ci
npm run dev
```

Open the Vite URL. The dashboard opens by default, with a bottom navigation dock and a product home link in the header. Vite proxies local API requests to port 8000.

## Dataset and evaluation

Training uses the February 2003 easy ham, hard ham, spam and spam_2 archives from the [Apache SpamAssassin Public Corpus](https://spamassassin.apache.org/old/publiccorpus/). See the [corpus readme](https://spamassassin.apache.org/old/publiccorpus/readme.html) for provenance and terms. Cached archives are excluded from version control.

The pipeline parses MIME subjects and bodies, normalizes text, and removes identical normalized emails and conflicting labels. It uses a stratified 60/20/20 split with seed 42. Unigram and bigram TF-IDF is fitted on training data. Validation spam F1 selects the active model. The test split measures accuracy, spam precision, recall, F1, and both confusion matrices. The Joblib bundle contains the fitted vectorizer, classifier and evaluation metrics. Load only trusted Joblib files.

A spam probability is the classifier's estimate from text. Keywords indicate positive contributions to spam log odds. Performance on this historical, primarily English corpus may differ from performance on current inboxes.

## API and CSV

- `GET /api/health` reports model availability.
- `GET /api/metrics` returns split details and metrics.
- `POST /api/predict` accepts JSON with `subject` and/or `body`.
- `POST /api/batch` accepts raw UTF-8 CSV with content type `text/csv` and `subject,body` headers. Limits are 300 subject characters, 20,000 body characters, 500 records, and 2 MiB per file.

Each email needs at least one nonblank field. History keeps the latest 1,000 results in the current browser, including subject and influential terms. The service processes message bodies for inference. History and exports omit full message bodies.

## Checks

Train the model before running the API tests.

```sh
python -m pip install httpx==0.28.1
python -m unittest discover -s backend/tests -v
npm run typecheck
npm run build
```

## Deployment

The optional [Gmail Chrome extension](extension/README.md) scans the connected mailbox using the local API and adds a red label to emails classified as spam.

Import `render.yaml` as a [Render Blueprint](https://render.com/docs/blueprint-spec). Set `CORS_ORIGINS` to the Vercel frontend origin or a comma-separated list of origins without trailing slashes.

Import the repository root as a [Vite project on Vercel](https://vercel.com/docs/frameworks/frontend/vite). Set `VITE_API_URL` to the Render API service origin and deploy.
