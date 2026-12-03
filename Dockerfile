# Coolify / Docker için. Yalnız Python'un standart kütüphanesi: pip kurulumu yok.
# Sürüm .python-version ile aynı (3.12).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=3000

WORKDIR /app
COPY vercel.json yerel_sunucu.py sunucu.py tasima.py ./
COPY api ./api
COPY public ./public

# /yedek: günlük depo yedekleri (docker-compose.yaml'da birim olarak bağlanır)
RUN useradd --system --no-create-home --shell /usr/sbin/nologin pano \
    && mkdir /yedek && chown pano /yedek
USER pano

# Coolify commit'i SOURCE_COMMIT olarak verir; pano sürüm denetimi bu adı okur.
ARG SOURCE_COMMIT=""
ENV VERCEL_GIT_COMMIT_SHA=${SOURCE_COMMIT}

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:3000/', timeout=4)"]

CMD ["python", "sunucu.py"]
