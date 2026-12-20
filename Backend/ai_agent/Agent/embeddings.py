"""all-MiniLM-L6-v2 run with ONNX instead of PyTorch.

Same model and same (normalised) vectors, so the committed FAISS index still works, but a
fraction of the memory and disk, which is what lets the app fit a small server.
"""
from pathlib import Path

from fastembed import TextEmbedding
from langchain_core.embeddings import Embeddings

# Present only where the build ran scripts/fetch_model.py; elsewhere fastembed downloads and caches it
BUNDLED_MODEL = Path(__file__).resolve().parents[2] / "models" / "all-MiniLM-L6-v2"


class MiniLMEmbeddings(Embeddings):
    def __init__(self, model_name: str):
        # one thread: small hosts have a fraction of a CPU, and every thread costs memory
        bundled = str(BUNDLED_MODEL) if (BUNDLED_MODEL / "model.onnx").exists() else None
        self.model = TextEmbedding(model_name=model_name, threads=1, specific_model_path=bundled)

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [vector.tolist() for vector in self.model.embed(texts, batch_size=16)]

    def embed_query(self, text: str) -> list[float]:
        return self.embed_documents([text])[0]
