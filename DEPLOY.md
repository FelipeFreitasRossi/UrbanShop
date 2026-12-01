# Colocar a UrbanShop no ar

Guia para publicar a loja. Faça com calma, uma parte de cada vez. Nenhuma senha vai neste arquivo nem no GitHub: todas ficam nas **variáveis de ambiente** do provedor (o equivalente ao `.env` na nuvem).

## Visão geral

| Parte | Pasta | O que é | Onde pode rodar |
|---|---|---|---|
| Banco de dados | — | MongoDB Atlas (já existe) | Atlas |
| API | `backend/api` | Java / Spring Boot, porta 8080 | Render, Railway, Fly.io, VPS (usa o `Dockerfile`) |
| Painel do lojista | `backend/dashboard` | Python / FastAPI, porta 8000 | Render, Railway, Fly.io, VPS (usa o `Dockerfile`) |
| Site | `frontend` | Expo (React Native Web) exportado como site estático | Vercel, Netlify, Cloudflare Pages |
| Apps Android/iOS | `frontend` | Gerados pelo EAS (Expo) | Google Play / App Store |

Sugestão de endereços (troque pelo seu domínio):

- `https://urbanshop.com.br` → site
- `https://api.urbanshop.com.br` → API
- `https://painel.urbanshop.com.br` → painel (não divulgue)

> Site e API no **mesmo domínio principal** (`urbanshop.com.br` e `api.urbanshop.com.br`) é o ideal: o login no navegador usa um cookie seguro que funciona direto assim.

---

## 1. MongoDB Atlas

1. **Database Access**: crie um usuário só para a loja, com senha forte (o gerador do Atlas serve).
2. **Network Access**: libere os IPs dos servidores da API e do painel. Se o provedor não tiver IP fixo, use `0.0.0.0/0` **somente** com senha forte.
3. **Backups**: no plano pago do Atlas, ative os backups automáticos. No gratuito, rode de vez em quando no seu computador:
   ```
   cd backend\dashboard
   python -m app.cli backup
   ```
   A cópia fica em `backend\dashboard\backups\` (tem dados pessoais: guarde em local seguro; ela nunca vai para o GitHub).

## 2. API (Java)

No provedor, crie um serviço a partir do repositório usando a pasta `backend/api` e o `Dockerfile` dela. Variáveis de ambiente:

| Variável | Valor |
|---|---|
| `MONGODB_URI` | string de conexão do Atlas |
| `MONGODB_DATABASE` | `urbanshop` |
| `JWT_SECRET` | o mesmo do seu `.env` (ou gere outro: todos precisarão entrar de novo) |
| `DATA_ENCRYPTION_KEY` | **exatamente o mesmo do seu `.env`**. Se mudar, os CPFs já salvos não abrem mais |
| `FRONTEND_URL` | `https://urbanshop.com.br` |
| `API_URL` | `https://api.urbanshop.com.br` |
| `CORS_ALLOWED_ORIGINS` | `https://urbanshop.com.br,https://www.urbanshop.com.br` |
| `DASHBOARD_URL` | `https://painel.urbanshop.com.br` |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM` | dados do serviço de e-mail (item 5) |
| `STORE_ORDERS_EMAIL` | e-mail que recebe os avisos de novo pedido |
| `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_PUBLIC_KEY` | credenciais de **produção** (item 6) |
| `MERCADOPAGO_WEBHOOK_SECRET` | assinatura secreta dos webhooks (item 6) |
| `SESSION_COOKIE_SAMESITE` | `Lax` (use `None` só se site e API ficarem em domínios diferentes) |

Teste: abra `https://api.urbanshop.com.br/actuator/health` → deve aparecer `{"status":"UP"}`.

## 3. Painel (Python)

Serviço a partir da pasta `backend/dashboard` com o `Dockerfile` dela:

| Variável | Valor |
|---|---|
| `MONGODB_URI`, `MONGODB_DATABASE` | os mesmos da API |
| `SESSION_SECRET` | o do seu `.env` do painel |
| `COOKIE_SECURE` | `true` |
| `MEDIA_BASE_URL` | `https://painel.urbanshop.com.br/media` (só usado sem Cloudinary) |
| `CLOUDINARY_URL` | recomendado (item 7). Sem ele, as fotos ficam no disco do servidor, que em muitos provedores **apaga tudo a cada atualização** |
| `FRONTEND_URL` e `MAIL_*` | iguais aos da API (e-mails de situação do pedido) |

Depois de no ar: entre, vá em **Minha conta** e **ative a verificação em duas etapas**. Para criar acesso para outra pessoa, use **Equipe** (perfil *Equipe* não vê Frete, Equipe nem o Registro de atividades).

## 4. Site (Expo Web)

1. Na pasta `frontend`, crie o `.env` de produção com `EXPO_PUBLIC_API_URL=https://api.urbanshop.com.br`.
2. Gere o site:
   ```
   npx expo export --platform web
   ```
3. Publique a pasta `dist` na Vercel/Netlify/Cloudflare Pages (ou conecte o repositório e use o comando acima como *build command* e `dist` como *output*).
4. Antes de publicar, preencha os dados da empresa em `frontend/src/config/site.ts` e `frontend/src/config/legal.ts` (CNPJ, e-mail, endereço, encarregado de dados). Em modo desenvolvimento as páginas institucionais mostram o que falta. Peça para um advogado revisar os textos.

## 5. E-mail

Gmail com senha de app serve para testes, mas tem limite diário e pode cair no spam. Para a loja no ar, use um serviço de e-mail transacional com **SMTP** (por exemplo Brevo, Resend, Amazon SES, Mailgun):

1. Cadastre e **verifique o domínio** (o serviço mostra os registros SPF, DKIM e DMARC para colocar no DNS).
2. Copie host, porta, usuário e senha SMTP para `MAIL_*` na API e no painel.
3. `MAIL_FROM` = `UrbanShop <nao-responda@urbanshop.com.br>`.

## 6. Mercado Pago (produção)

1. Mercado Pago → Suas integrações → sua aplicação → **Credenciais de produção** (precisa da conta verificada).
2. `MERCADOPAGO_ACCESS_TOKEN` = Access Token de produção (`APP_USR-...`) e `MERCADOPAGO_PUBLIC_KEY` = Public Key de produção.
3. **Webhooks**: URL `https://api.urbanshop.com.br/api/payments/webhook`, evento *Pagamentos*. Copie a "assinatura secreta" para `MERCADOPAGO_WEBHOOK_SECRET`.
4. Faça uma compra real de valor baixo com PIX e outra com cartão, e confira se o pedido muda para "Pagamento confirmado" sozinho.

## 7. Fotos no Cloudinary (recomendado)

1. Crie uma conta no Cloudinary.
2. No Dashboard, copie a **API environment variable** (`cloudinary://...`) para `CLOUDINARY_URL` no painel.
3. Fotos enviadas a partir daí vão para o Cloudinary (entrega rápida pelo mundo todo). As antigas continuam funcionando enquanto o endereço delas existir.

## 8. Apps Android e iOS (EAS)

1. `npm install -g eas-cli` e `eas login`.
2. Em `frontend/eas.json`, troque `https://api.SEU-DOMINIO.com` pelo endereço real da API.
3. Em `frontend/app.config.ts`, troque `com.urbanshop.app` pelo identificador definitivo (ex.: `br.com.urbanshop`). **Não dá para mudar depois de publicar.**
4. Teste no Android: `eas build -p android --profile preview` (gera um APK para instalar).
5. Lojas: `eas build --profile production` e `eas submit`. Precisa de conta de desenvolvedor no Google Play e no Apple Developer Program.

## 9. Monitoramento de erros (opcional)

O [Sentry](https://sentry.io) avisa por e-mail quando algo quebra:

- Site/app: `npx expo install @sentry/react-native` e siga o guia "Expo" do Sentry.
- API: siga o guia "Spring Boot" do Sentry (uma dependência no `pom.xml` + a variável `SENTRY_DSN`).
- Painel: `pip install "sentry-sdk[fastapi]"` + `sentry_sdk.init(dsn=os.environ["SENTRY_DSN"])` no `main.py`.

Configure o Sentry para **não enviar dados pessoais** (opção `sendDefaultPii` desligada).

## 10. Nota fiscal (NF-e)

A loja não emite nota fiscal sozinha. Converse com seu contador sobre a obrigação no seu regime (MEI, Simples Nacional...). Caminhos comuns:

- **ERP com loja virtual** (ex.: Bling, Tiny/Olist): você importa os pedidos (o painel exporta em **Vendas → Exportar planilha**) e o ERP emite a nota.
- **API de emissão** (ex.: Focus NFe, NFE.io, eNotas): dá para integrar à API Java para emitir automaticamente quando o pedido é pago — fica como uma próxima etapa.
- **Emissor do seu estado/prefeitura**, para volumes pequenos.

## Checklist antes de divulgar

- [ ] `.env` de nenhuma pasta está no GitHub (o `.gitignore` já bloqueia).
- [ ] API, painel e site abrem com **https://**.
- [ ] Cadastro → e-mail de confirmação chega e abre a página certa.
- [ ] "Esqueci minha senha" → o link abre a página de nova senha.
- [ ] Compra de teste com PIX e cartão confirmada automaticamente.
- [ ] Frete configurado em **Painel → Frete**; cupom de boas-vindas criado em **Cupons**.
- [ ] Recompensas do Urban Club cadastradas.
- [ ] Verificação em duas etapas ativa no painel.
- [ ] Dados da empresa preenchidos em `site.ts` e `legal.ts`; textos revisados.
- [ ] Produtos de exemplo removidos: `python -m app.cli remover-exemplos`.
