FROM python:3.11-slim

WORKDIR /app

# System dependencies for PyAV / audio processing
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Create writable directories for uploads, movie JSONs, and Whisper cache
RUN mkdir -p uploads uploads/_tmp data/movies /tmp/hf_cache && chmod -R 777 /app /tmp/hf_cache

ENV HF_HOME=/tmp/hf_cache
ENV PORT=7860

EXPOSE 7860

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]
