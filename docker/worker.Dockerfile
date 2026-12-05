FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

WORKDIR /app

# Cài đặt công cụ xử lý PDF, Office, Ghostscript, font tiếng Việt và OCR
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    qpdf \
    ghostscript \
    tesseract-ocr \
    tesseract-ocr-vie \
    tesseract-ocr-eng \
    libreoffice-writer \
    libreoffice-calc \
    libreoffice-impress \
    fonts-dejavu-core \
    fonts-liberation \
    fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir "playwright>=1.49.0" \
    && playwright install --with-deps chromium

COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

RUN python -c "import urllib.request; urllib.request.urlretrieve('https://github.com/tesseract-ocr/tessdata_best/raw/main/vie.traineddata', '/usr/share/tesseract-ocr/5/tessdata/vie.traineddata')"

COPY backend /app

CMD ["celery", "-A", "app.workers.celery_app:celery_app", "worker", "--loglevel=info", "--concurrency=4"]
