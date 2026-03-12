from fastapi import FastAPI

app = FastAPI(
    title="Ask Service Public API",
    version="0.1.0",
)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok"}
