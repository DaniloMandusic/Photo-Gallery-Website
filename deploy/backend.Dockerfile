FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --requirement /app/backend/requirements.txt \
    && groupadd --gid 10001 gallery \
    && useradd --uid 10001 --gid gallery --no-create-home gallery \
    && mkdir -p /data/media \
    && chown -R gallery:gallery /data
COPY backend/app /app/backend/app
USER 10001:10001
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-proxy-headers"]
