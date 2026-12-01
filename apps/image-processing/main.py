"""Remoção de fundo das fotos de peças (rembg + ONNX Runtime).

POST /cutout recebe a foto original e devolve o recorte sem fundo e a
miniatura, nos tamanhos do handoff: WebP transparente de até 1024 px e
miniatura de 320 px. O serviço não guarda nada: quem chama grava no Storage.
"""

import base64
import hmac
import io
import os

from fastapi import FastAPI, Header, HTTPException, Request
from PIL import Image, ImageOps
from rembg import new_session, remove

MODEL = os.environ.get("REMBG_MODEL", "isnet-general-use")
TOKEN = os.environ.get("SERVICE_TOKEN", "")
MAX_BYTES = 8 * 1024 * 1024
CUTOUT_SIDE = 1024
THUMBNAIL_SIDE = 320
# Fração da imagem ocupada pela peça. Fora desta faixa o recorte não é
# confiável (nada foi encontrado, ou o fundo inteiro foi mantido).
MIN_SUBJECT = 0.02
MAX_SUBJECT = 0.97
# Fração da caixa da peça que precisa estar preenchida. Abaixo disto sobrou só
# o contorno: acontece com peça clara em fundo claro, e o recorte fica vazado.
MIN_FILL = 0.15
# Pixels com alfa acima disto contam como parte da peça.
ALPHA_THRESHOLD = 24

app = FastAPI(title="Vestory image processing")
session = new_session(MODEL)


def to_webp(image: Image.Image, side: int) -> str:
    copy = image.copy()
    copy.thumbnail((side, side), Image.LANCZOS)
    buffer = io.BytesIO()
    copy.save(buffer, format="WEBP", quality=88, method=4)
    return base64.b64encode(buffer.getvalue()).decode("ascii")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "model": MODEL}


@app.post("/cutout")
async def cutout(request: Request, authorization: str | None = Header(default=None)) -> dict:
    if TOKEN and not hmac.compare_digest(authorization or "", f"Bearer {TOKEN}"):
        raise HTTPException(status_code=401, detail={"code": "UNAUTHORIZED", "message": "Token inválido."})

    body = await request.body()
    if not body:
        raise HTTPException(status_code=400, detail={"code": "EMPTY_BODY", "message": "Envie a imagem no corpo."})
    if len(body) > MAX_BYTES:
        raise HTTPException(status_code=413, detail={"code": "TOO_LARGE", "message": "Imagem acima de 8 MB."})

    try:
        original = Image.open(io.BytesIO(body))
        # Aplica a rotação do EXIF antes de recortar; o resultado sai sem EXIF.
        original = ImageOps.exif_transpose(original).convert("RGB")
    except Exception as error:  # Pillow lança tipos diferentes por formato
        raise HTTPException(status_code=415, detail={"code": "INVALID_IMAGE", "message": "Não é uma imagem válida."}) from error

    result = remove(original, session=session, post_process_mask=True).convert("RGBA")
    alpha = result.getchannel("A").point(lambda value: 255 if value > ALPHA_THRESHOLD else 0)
    box = alpha.getbbox()
    coverage = alpha.histogram()[255] / (alpha.width * alpha.height)
    opaque = alpha.histogram()[255]
    fill = opaque / ((box[2] - box[0]) * (box[3] - box[1])) if box else 0.0
    if box is None or coverage < MIN_SUBJECT or coverage > MAX_SUBJECT or fill < MIN_FILL:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "NO_SUBJECT",
                "message": "Não foi possível separar a peça do fundo.",
                "coverage": round(coverage, 4),
                "fill": round(fill, 4),
            },
        )

    # Enquadra na peça, com uma folga de 4% para a sombra da borda não ser cortada.
    pad = round(max(result.width, result.height) * 0.04)
    left, top, right, bottom = box
    cropped = result.crop(
        (max(0, left - pad), max(0, top - pad), min(result.width, right + pad), min(result.height, bottom + pad))
    )
    return {
        "cutout": to_webp(cropped, CUTOUT_SIDE),
        "thumbnail": to_webp(cropped, THUMBNAIL_SIDE),
        "mediaType": "image/webp",
        "coverage": round(coverage, 4),
        "fill": round(fill, 4),
    }
