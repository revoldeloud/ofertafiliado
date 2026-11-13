import os, json, time, hashlib
from pathlib import Path
from typing import Literal
import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from dotenv import load_dotenv

load_dotenv()
app = FastAPI(title='Central de Afiliados', version='0.1.0')
STORE = Path(__file__).parent / 'campaigns.json'

class Search(BaseModel):
    marketplace: Literal['shopee', 'mercadolivre'] = 'shopee'
    niche: str = Field(min_length=2, max_length=100)
    keywords: str = Field(min_length=2, max_length=150)
    limit: int = Field(default=10, ge=1, le=30)

class Campaign(BaseModel):
    name: str
    marketplace: Literal['shopee', 'mercadolivre']
    niche: str
    keywords: str
    chat_id: str
    interval_minutes: int = Field(ge=15)
    enabled: bool = False

class Publish(BaseModel):
    chat_id: str
    title: str
    price: float = Field(ge=0)
    url: str
    image_url: str | None = None

@app.get('/health')
def health():
    return {'status':'ok','mode':'credentials_required'}

@app.post('/products/search')
async def search_products(req: Search):
    if req.marketplace == 'mercadolivre':
        raise HTTPException(501, 'Busca afiliada automatizada do Mercado Livre depende de acesso oficial específico; não há integração simulada.')
    app_id, secret = os.getenv('SHOPEE_APP_ID'), os.getenv('SHOPEE_SECRET')
    if not app_id or not secret:
        raise HTTPException(424, 'Configure SHOPEE_APP_ID e SHOPEE_SECRET')
    keyword = f'{req.niche} {req.keywords}'.strip()
    query = ('query { productOfferV2(keyword: '+json.dumps(keyword,ensure_ascii=False)+f', page: 1, limit: {req.limit}) '+'{ nodes { itemId productName productLink offerLink imageUrl priceMin priceMax priceDiscountRate ratingStar commissionRate } pageInfo { hasNextPage } } }')
    body = json.dumps({'query':query}, separators=(',',':'), ensure_ascii=False)
    ts = str(int(time.time()))
    signature = hashlib.sha256(f'{app_id}{ts}{body}{secret}'.encode()).hexdigest()
    headers = {'Content-Type':'application/json','Authorization':f'SHA256 Credential={app_id}, Timestamp={ts}, Signature={signature}'}
    async with httpx.AsyncClient(timeout=20) as client:
        try:
            response = await client.post('https://open-api.affiliate.shopee.com.br/graphql',content=body.encode(),headers=headers)
            response.raise_for_status()
            result = response.json()
        except (httpx.HTTPError,ValueError) as exc:
            raise HTTPException(502, f'Erro de comunicação com Shopee: {type(exc).__name__}')
    if result.get('errors'):
        raise HTTPException(502, {'shopee_errors':result['errors']})
    return {'marketplace':'shopee','products':result.get('data',{}).get('productOfferV2',{}).get('nodes',[])}

@app.get('/campaigns')
def campaigns():
    return json.loads(STORE.read_text()) if STORE.exists() else []

@app.post('/campaigns')
def save_campaign(campaign: Campaign):
    existing = campaigns()
    existing.append(campaign.model_dump())
    STORE.write_text(json.dumps(existing,indent=2,ensure_ascii=False))
    return {'saved':True,'campaign':campaign,'note':'Agendamento automático ainda não ativado; campanhas são salvas como configuração.'}

@app.post('/publish/telegram')
async def publish(req: Publish):
    token = os.getenv('TELEGRAM_BOT_TOKEN')
    if not token:
        raise HTTPException(424,'Configure TELEGRAM_BOT_TOKEN')
    if not req.url.startswith('https://'):
        raise HTTPException(400,'Use link HTTPS válido')
    text = f'🛍 {req.title}\n💰 R$ {req.price:.2f}\n🔗 {req.url}\n#publicidade'
    method = 'sendPhoto' if req.image_url else 'sendMessage'
    payload = {'chat_id':req.chat_id, 'photo':req.image_url, 'caption':text} if req.image_url else {'chat_id':req.chat_id,'text':text}
    async with httpx.AsyncClient(timeout=20) as client:
        try:
            response = await client.post(f'https://api.telegram.org/bot{token}/{method}',json=payload)
            result = response.json()
        except (httpx.HTTPError,ValueError):
            raise HTTPException(502,'Falha de conexão com Telegram')
    if not result.get('ok'):
        raise HTTPException(502,{'telegram_error':result.get('description','erro desconhecido')})
    return {'sent':True,'message_id':result['result']['message_id']}
