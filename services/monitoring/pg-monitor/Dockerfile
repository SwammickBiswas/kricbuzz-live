FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir "psycopg[binary]==3.2.9" && test -s /etc/ssl/certs/ca-certificates.crt
COPY monitor.py .
CMD ["python","monitor.py"]
