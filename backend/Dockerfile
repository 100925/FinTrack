FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py domain.py models.py ./
CMD ["sh", "-c", "flask --app app init-db && exec gunicorn --workers 2 --threads 4 --timeout 75 -b 0.0.0.0:${PORT:-5000} app:app"]
