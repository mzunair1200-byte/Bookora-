"""Download the embedding model into the project at build time.

Vercel's writable disk is too small to fetch it on startup, so it ships with the deployment.
"""
import shutil
import urllib.request
from pathlib import Path

BASE = "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/"
# The 8-bit model keeps the bundle under Vercel's size limit; its vectors still match the FAISS index
FILES = {"model.onnx": "onnx/model_quantized.onnx"}
FILES.update({name: name for name in ("tokenizer.json", "config.json", "tokenizer_config.json", "special_tokens_map.json")})
TARGET = Path(__file__).resolve().parent.parent / "models" / "all-MiniLM-L6-v2"

TARGET.mkdir(parents=True, exist_ok=True)
for name, source in FILES.items():
    with urllib.request.urlopen(BASE + source, timeout=120) as response, open(TARGET / name, "wb") as out:
        shutil.copyfileobj(response, out)
    print(name, (TARGET / name).stat().st_size)
