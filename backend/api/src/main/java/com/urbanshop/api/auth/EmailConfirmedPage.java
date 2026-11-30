package com.urbanshop.api.auth;

import java.net.URI;

/**
 * Página que abre quando o cliente clica no link de confirmação do e-mail.
 *
 * É servida pela própria API (HTML simples, sem JavaScript), então funciona
 * em qualquer navegador mesmo que o site/app não esteja aberto — antes, o link
 * redirecionava para o servidor do Expo e podia ficar em tela preta.
 */
final class EmailConfirmedPage {

    private EmailConfirmedPage() {
    }

    static String render(boolean ok, String frontendUrl) {
        String site = frontendUrl + "/entrar?verificado=" + (ok ? "ok" : "erro");
        String app = appLink(frontendUrl, ok);
        String title = ok ? "E-mail confirmado!" : "Link expirado";
        String text = ok
                ? "Sua conta UrbanShop está ativa. Volte para o app e entre com seu e-mail e senha para comprar, curtir produtos e acumular pontos no Urban Club."
                : "Este link de confirmação expirou ou já foi usado. Abra o app, tente entrar com seu e-mail e peça um novo link de confirmação.";
        String icon = ok
                ? "<svg width='34' height='34' viewBox='0 0 24 24' fill='none' stroke='#0a0a0a' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'><path d='m5 12.5 4.5 4.5L19 7.5'/></svg>"
                : "<svg width='30' height='30' viewBox='0 0 24 24' fill='none' stroke='#0a0a0a' stroke-width='2.6' stroke-linecap='round'><path d='M12 7v6'/><path d='M12 17h.01'/></svg>";

        return """
                <!doctype html>
                <html lang="pt-BR">
                <head>
                <meta charset="utf-8">
                <meta name="viewport" content="width=device-width, initial-scale=1">
                <meta name="robots" content="noindex">
                <title>%s · UrbanShop</title>
                <style>
                  *{box-sizing:border-box}
                  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#000;
                    background-image:radial-gradient(ellipse at top,rgba(200,167,94,.16),transparent 60%%);
                    color:#f4f3ef;font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
                  .card{width:min(440px,100%%);background:#0f0f0f;border:1px solid #2a2a2a;border-radius:20px;padding:36px 28px;text-align:center;
                    animation:up .5s cubic-bezier(.2,.8,.2,1) both}
                  .brand{font-size:22px;font-weight:900;letter-spacing:-.02em}.brand span{font-weight:300}.brand i{color:#c8a75e;font-style:normal}
                  .badge{width:76px;height:76px;margin:30px auto 20px;border-radius:50%%;background:#c8a75e;display:grid;place-items:center;
                    box-shadow:0 0 0 10px rgba(200,167,94,.14),0 0 40px rgba(200,167,94,.35);animation:pop .6s .15s cubic-bezier(.3,1.6,.5,1) both}
                  .badge.err{background:#e06666;box-shadow:0 0 0 10px rgba(224,102,102,.14)}
                  h1{margin:0 0 10px;font-size:26px;letter-spacing:-.02em}
                  p{margin:0 0 28px;color:#bdbcb8;line-height:1.6;font-size:15px}
                  a.btn{display:block;padding:15px 20px;border-radius:999px;text-decoration:none;font-weight:700;margin-top:10px}
                  a.gold{background:#c8a75e;color:#000}a.line{border:1px solid #3a3a3a;color:#f4f3ef}
                  small{display:block;margin-top:22px;color:#76756f;font-size:12px}
                  @keyframes up{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
                  @keyframes pop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
                  @media (prefers-reduced-motion:reduce){.card,.badge{animation:none}}
                </style>
                </head>
                <body>
                <main class="card">
                  <div class="brand">Urban<span>Shop</span><i>.</i></div>
                  <div class="badge%s">%s</div>
                  <h1>%s</h1>
                  <p>%s</p>
                  <a class="btn gold" href="%s">Abrir o app UrbanShop</a>
                  <a class="btn line" href="%s">Continuar no navegador</a>
                  <small>Pode fechar esta página. Se o app já estiver aberto, é só voltar para ele.</small>
                </main>
                </body>
                </html>
                """.formatted(title, ok ? "" : " err", icon, title, text, escape(app), escape(site));
    }

    /**
     * Link que abre o app no celular.
     * Em desenvolvimento (Expo Go, porta 8081) usa exp://IP:8081/--/rota; em produção, urbanshop://rota.
     */
    static String appLink(String frontendUrl, boolean ok) {
        String route = "entrar?verificado=" + (ok ? "ok" : "erro");
        try {
            URI uri = URI.create(frontendUrl);
            if (uri.getPort() == 8081 && uri.getHost() != null) {
                return "exp://" + uri.getHost() + ":8081/--/" + route;
            }
        } catch (IllegalArgumentException ignored) {
            // endereço inválido: usa o esquema do app
        }
        return "urbanshop://" + route;
    }

    private static String escape(String value) {
        return value.replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
