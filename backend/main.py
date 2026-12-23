import csv
import io
import os
from contextlib import asynccontextmanager

import joblib
from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ValidationError, model_validator

from .text import email_text
from .train import ARTIFACT

MAX_BYTES = 2 * 1024 * 1024
MAX_ROWS = 500


class EmailInput(BaseModel, str_strip_whitespace=True):
    subject: str = Field(default="", max_length=300)
    body: str = Field(default="", max_length=20000)

    @model_validator(mode="after")
    def require_content(self):
        if not (self.subject.strip() or self.body.strip()):
            raise ValueError("Enter a subject or email body.")
        return self


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.bundle = joblib.load(ARTIFACT) if ARTIFACT.is_file() else None
    if app.state.bundle:
        vectorizer = app.state.bundle["vectorizer"]
        app.state.bundle["terms"] = vectorizer.get_feature_names_out()
    yield


app = FastAPI(title="SpamShield API", lifespan=lifespan)
origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
app.add_middleware(
    CORSMiddleware, allow_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
    allow_methods=["GET", "POST"], allow_headers=["Content-Type"],
)


def get_bundle(request: Request):
    bundle = request.app.state.bundle
    if bundle is None:
        raise HTTPException(503, "Model unavailable. Train it and restart the API.")
    return bundle


def classify(emails: list[EmailInput], bundle: dict) -> list[dict]:
    features = bundle["vectorizer"].transform([email_text(email.subject, email.body) for email in emails])
    model = bundle["model"]
    scores = model.predict_proba(features)[:, 1]
    weights = model.coef_[0] if hasattr(model, "coef_") else (
        model.feature_log_prob_[1] - model.feature_log_prob_[0]
    )
    results = []
    for index, (email, score) in enumerate(zip(emails, scores)):
        row = features.getrow(index)
        contributions = sorted(
            ((float(value * weights[term]), int(term)) for term, value in zip(row.indices, row.data)),
            reverse=True,
        )
        results.append({
            "subject": email.subject,
            "label": "spam" if score > 0.5 else "not_spam",
            "spam_probability": float(score),
            "keywords": [
                {"term": str(bundle["terms"][term]), "weight": round(weight, 6)}
                for weight, term in contributions[:8] if weight > 0
            ],
        })
    return results


@app.get("/api/health")
def health(request: Request):
    get_bundle(request)
    return {"status": "ready"}


@app.get("/api/metrics")
def metrics(request: Request):
    return get_bundle(request)["metrics"]


@app.post("/api/predict")
def predict(email: EmailInput, request: Request):
    return classify([email], get_bundle(request))[0]


def parse_csv(data: bytearray) -> list[EmailInput]:
    try:
        reader = csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
        headers = [header.strip().lower() for header in next(reader, [])]
        if sorted(headers) != ["body", "subject"]:
            raise HTTPException(422, "CSV must contain the columns subject and body.")
        emails = []
        for line, row in enumerate(reader, start=2):
            if not row:
                continue
            if len(emails) >= MAX_ROWS:
                raise HTTPException(422, f"Upload at most {MAX_ROWS} emails per file.")
            if len(row) != len(headers):
                raise HTTPException(422, f"CSV record {line} must contain two fields.")
            try:
                emails.append(EmailInput(**dict(zip(headers, row))))
            except ValidationError as exc:
                raise HTTPException(422, f"CSV record {line} is blank or exceeds the field limits.") from exc
    except (UnicodeError, csv.Error) as exc:
        raise HTTPException(422, "Upload a valid UTF-8 CSV file.") from exc
    if not emails:
        raise HTTPException(422, "CSV must contain at least one email.")
    return emails


@app.post("/api/batch")
async def batch(request: Request):
    bundle = get_bundle(request)
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "text/csv":
        raise HTTPException(415, "Send a UTF-8 CSV file as text/csv.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "CSV must be 2 MiB or smaller.")
        data.extend(chunk)
    return {"results": await run_in_threadpool(lambda: classify(parse_csv(data), bundle))}
