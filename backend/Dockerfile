FROM python:3.12-slim

WORKDIR /app

RUN pip install uv

COPY pyproject.toml .
COPY app/ app/

RUN uv pip install --system .

EXPOSE 8000
