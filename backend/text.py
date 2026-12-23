import html
import re
import unicodedata


def clean_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", html.unescape(text))
    text = re.sub(r"(?is)<(script|style)\b[^>]*>.*?</\1\s*>", " ", text)
    text = re.sub(r"(?s)<[a-zA-Z!/][^>]*>", " ", text)
    text = re.sub(r"(?i)\b(?:https?://|www\.)[^\s<>]+", " urltoken ", text)
    text = re.sub(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}", " emailtoken ", text)
    return " ".join(text.lower().split())


def email_text(subject: str, body: str) -> str:
    return f"{subject}\n{body}"
