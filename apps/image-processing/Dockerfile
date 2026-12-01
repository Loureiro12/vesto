# Espelho público da AWS para a imagem oficial do Python (evita o limite de pulls do Docker Hub).
FROM public.ecr.aws/docker/library/python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    U2NET_HOME=/models \
    REMBG_MODEL=isnet-general-use

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

# Baixa o modelo na construção da imagem, para o serviço não depender de rede
# nem demorar na primeira chamada.
RUN python -c "import os; from rembg import new_session; new_session(os.environ['REMBG_MODEL'])"

COPY main.py .
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
