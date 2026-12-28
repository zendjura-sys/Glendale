FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
EXPOSE 3000
USER nobody
CMD ["gunicorn", "-b", "0.0.0.0:3000", "-w", "2", "app:app"]
