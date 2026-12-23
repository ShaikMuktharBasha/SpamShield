import json
import shutil
import tarfile
from email import policy
from email.parser import BytesParser
from pathlib import Path
from urllib.request import urlopen

import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB

from .text import clean_text, email_text

ROOT = Path(__file__).resolve().parent
CORPUS_URL = "https://spamassassin.apache.org/old/publiccorpus/"
ARCHIVES = {
    "20030228_easy_ham.tar.bz2": 0,
    "20030228_hard_ham.tar.bz2": 0,
    "20030228_spam.tar.bz2": 1,
    "20030228_spam_2.tar.bz2": 1,
}
ARTIFACT = ROOT / "artifacts" / "model.joblib"
SEED = 42


def read_message(raw: bytes) -> str:
    message = BytesParser(policy=policy.default).parsebytes(raw)
    body = message.get_body(preferencelist=("plain", "html"))
    content = body.get_payload(decode=True) if body else None
    if content is None and body:
        content = str(body.get_payload()).encode("utf-8", errors="replace")
    try:
        decoded = (content or b"").decode(body.get_content_charset() or "utf-8", errors="replace")
    except (LookupError, AttributeError):
        decoded = (content or b"").decode("utf-8", errors="replace")
    return email_text(str(message.get("Subject", "")), decoded)


def load_corpus() -> pd.DataFrame:
    cache = ROOT / "data"
    cache.mkdir(exist_ok=True)
    rows = []
    for name, label in ARCHIVES.items():
        path = cache / name
        if not path.exists():
            partial = path.with_suffix(".partial")
            with urlopen(CORPUS_URL + name, timeout=40) as response, partial.open("wb") as out:
                shutil.copyfileobj(response, out)
            partial.replace(path)
        with tarfile.open(path, "r:bz2") as archive:
            for member in sorted(archive.getmembers(), key=lambda item: item.name):
                if not member.isfile() or not Path(member.name).name.split(".")[0].isdigit():
                    continue
                with archive.extractfile(member) as handle:
                    text = read_message(handle.read())
                normalized = clean_text(text)
                if normalized:
                    rows.append((text, normalized, label))
    frame = pd.DataFrame(rows, columns=["text", "normalized", "label"])
    conflicts = frame.groupby("normalized")["label"].transform("nunique")
    return frame[conflicts == 1].drop_duplicates("normalized")


def train() -> None:
    frame = load_corpus()
    development, test = train_test_split(frame, test_size=0.2, stratify=frame.label, random_state=SEED)
    train_set, validation = train_test_split(
        development, test_size=0.25, stratify=development.label, random_state=SEED
    )
    vectorizer = TfidfVectorizer(
        preprocessor=clean_text, ngram_range=(1, 2), min_df=2, sublinear_tf=True
    )
    features = vectorizer.fit_transform(train_set.text)
    validation_features = vectorizer.transform(validation.text)
    test_features = vectorizer.transform(test.text)
    models = {
        "Multinomial Naive Bayes": MultinomialNB(alpha=0.1),
        "Logistic Regression": LogisticRegression(C=10, max_iter=1000, random_state=SEED),
    }
    metrics = []
    for name, model in models.items():
        model.fit(features, train_set.label)
        predictions = model.predict(test_features)
        metrics.append({
            "name": name,
            "validation_f1": f1_score(validation.label, model.predict(validation_features), zero_division=0),
            "accuracy": accuracy_score(test.label, predictions),
            "precision": precision_score(test.label, predictions, zero_division=0),
            "recall": recall_score(test.label, predictions, zero_division=0),
            "f1": f1_score(test.label, predictions, zero_division=0),
            "confusion_matrix": confusion_matrix(test.label, predictions, labels=[0, 1]).tolist(),
        })
    best = max(metrics, key=lambda entry: entry["validation_f1"])["name"]
    metadata = {
        "dataset": "Apache SpamAssassin",
        "dataset_url": CORPUS_URL,
        "total": len(frame),
        "train_size": len(train_set),
        "validation_size": len(validation),
        "test_size": len(test),
        "best_model": best,
        "models": metrics,
    }
    ARTIFACT.parent.mkdir(exist_ok=True)
    partial = ARTIFACT.with_suffix(".tmp")
    joblib.dump({"model": models[best], "vectorizer": vectorizer, "metrics": metadata}, partial, compress=3)
    partial.replace(ARTIFACT)
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    train()
