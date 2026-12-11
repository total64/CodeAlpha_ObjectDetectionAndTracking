FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend /app/backend
COPY src /app/src
COPY pyproject.toml /app/pyproject.toml

ENV PYTHONPATH=/app
EXPOSE 8000

CMD ["python", "-m", "src.main"]
