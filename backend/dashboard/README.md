# UrbanShop · Painel do lojista (Python / FastAPI)

Página separada da vitrine, só para a equipe da loja. Pelo painel dá para:

- receber os **pedidos** (aviso com som, notificação do navegador e e-mail) e avançar a situação: pagamento confirmado → em preparação → saiu para entrega → entregue;
- cadastrar e editar produtos (fotos por link ou enviadas do computador);
- colocar produtos em **destaque** (aba "Recomendados" da home) e em **promoção** (aba "Ofertas");
- criar as **recompensas do Urban Club**;
- ver gráficos gerados em Python (matplotlib) com os produtos mais vendidos, faturamento por dia, catálogo por categoria e membros do Urban Club.

O painel usa o mesmo MongoDB Atlas da API Java. A vitrine (app Expo) lê os produtos pela API Java (`GET /api/products`).

## Primeira vez (CMD do Windows)

```bat
cd C:\Users\User\Desktop\UrbanShop\backend\dashboard
py -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m app.cli configurar
python -m app.cli criar-admin
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Abra **http://localhost:8000** e entre com o e-mail e a senha criados no `criar-admin`.

## Dia a dia

```bat
cd C:\Users\User\Desktop\UrbanShop\backend\dashboard
.venv\Scripts\activate
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## Comandos úteis

| Comando | O que faz |
|---|---|
| `python -m app.cli configurar` | cria o `.env` (copia o MongoDB de `backend\api\.env` e gera a chave da sessão) |
| `python -m app.cli criar-admin` | cria o login do painel ou troca a senha |
| `python -m app.cli exemplos` | cadastra 18 produtos de exemplo com fotos reais (Pexels) |
| `python -m app.cli remover-exemplos` | apaga os produtos de exemplo |
| `python -m app.cli verificar` | testa a conexão com o MongoDB |

## Segurança

- O login do painel fica em uma coleção própria (`admin_users`). Clientes da loja não têm acesso.
- Senhas são guardadas com bcrypt. O acesso é bloqueado por 15 minutos depois de 5 senhas erradas.
- Há limite de tentativas por IP, cookie de sessão assinado (HttpOnly e SameSite=Strict), proteção CSRF em todos os formulários e cabeçalhos de segurança (CSP, X-Frame-Options e outros).
- Toda alteração fica registrada em `admin_audit`.
- As fotos enviadas são validadas, redimensionadas e salvas sem metadados (EXIF/GPS).
- O `.env` fica fora do Git (veja o `.gitignore`).

## Vendas

O cliente finaliza a compra no app (`/checkout`) e a API Java cria o pedido em `orders`, recalculando preço, frete e estoque. O painel avisa a loja (som + notificação + e-mail para `STORE_ORDERS_EMAIL` ou o Gmail configurado). Cada mudança de situação aparece para o comprador em **Meus pedidos** e gera um e-mail para ele. Cancelar devolve os itens ao estoque. Os gráficos de vendas contam pedidos a partir de "Pagamento confirmado".

## Fotos de exemplo

As fotos dos produtos de exemplo são do [Pexels](https://www.pexels.com/license/), que permite uso gratuito e comercial. Troque pelas fotos oficiais quando a loja tiver as próprias.
