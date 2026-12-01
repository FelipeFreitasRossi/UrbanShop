package com.urbanshop.api.auth;

/**
 * Página "Criar nova senha" aberta pelo link do e-mail. Servida pela própria API em HTML
 * simples (sem JavaScript), então funciona em qualquer navegador mesmo com o site fora do ar.
 */
final class ResetPasswordPage {

    private ResetPasswordPage() {
    }

    static String form(String token, String error) {
        String body = """
                <h1>Criar nova senha</h1>
                <p>Use 8 caracteres ou mais, com letra maiúscula, minúscula, número e símbolo.</p>
                %s
                <form method="post" action="nova-senha" autocomplete="off">
                  <input type="hidden" name="token" value="%s">
                  <label for="p1">Nova senha</label>
                  <input id="p1" name="password" type="password" minlength="8" maxlength="72" required autocomplete="new-password" autofocus>
                  <label for="p2">Repita a nova senha</label>
                  <input id="p2" name="confirm" type="password" minlength="8" maxlength="72" required autocomplete="new-password">
                  <button type="submit">Salvar nova senha</button>
                </form>
                <small>Por segurança, depois de salvar você sai de todos os aparelhos e entra de novo com a nova senha.</small>
                """.formatted(error == null ? "" : "<div class=\"err\" role=\"alert\">" + escape(error) + "</div>",
                escape(token));
        return page("Criar nova senha", body);
    }

    static String done(String frontendUrl) {
        String login = frontendUrl + "/entrar";
        String body = """
                <div class="badge"><svg width='34' height='34' viewBox='0 0 24 24' fill='none' stroke='#0a0a0a' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'><path d='m5 12.5 4.5 4.5L19 7.5'/></svg></div>
                <h1>Senha alterada!</h1>
                <p>Agora é só entrar com seu e-mail e a nova senha.</p>
                <a class="btn" href="%s">Entrar na UrbanShop</a>
                <small>Pode fechar esta página e voltar para o app.</small>
                """.formatted(escape(login));
        return page("Senha alterada", body);
    }

    static String invalid() {
        return page("Link expirado", """
                <h1>Link expirado</h1>
                <p>Este link de nova senha expirou ou já foi usado. No app, toque em "Esqueci minha senha" para receber outro.</p>
                """);
    }

    private static String page(String title, String content) {
        return """
                <!doctype html>
                <html lang="pt-BR">
                <head>
                <meta charset="utf-8">
                <meta name="viewport" content="width=device-width, initial-scale=1">
                <meta name="robots" content="noindex">
                <meta name="referrer" content="no-referrer">
                <title>%s · UrbanShop</title>
                <style>
                  *{box-sizing:border-box}
                  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#000;
                    background-image:radial-gradient(ellipse at top,rgba(200,167,94,.16),transparent 60%%);
                    color:#f4f3ef;font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
                  .card{width:min(420px,100%%);background:#0f0f0f;border:1px solid #2a2a2a;border-radius:20px;padding:34px 28px}
                  .brand{font-size:22px;font-weight:900;letter-spacing:-.02em;margin-bottom:22px;text-align:center}
                  .brand span{font-weight:300}.brand i{color:#c8a75e;font-style:normal}
                  h1{margin:0 0 8px;font-size:24px;letter-spacing:-.02em}
                  p{margin:0 0 20px;color:#bdbcb8;line-height:1.55;font-size:14px}
                  label{display:block;font-size:13px;font-weight:600;margin:14px 0 6px}
                  input[type=password]{width:100%%;height:48px;border-radius:12px;border:1px solid #333;background:#000;color:#f4f3ef;
                    padding:0 14px;font-size:16px}
                  input:focus{outline:2px solid #c8a75e;outline-offset:1px}
                  button,a.btn{display:block;width:100%%;margin-top:22px;padding:15px;border:0;border-radius:999px;background:#c8a75e;
                    color:#000;font-weight:700;font-size:15px;cursor:pointer;text-align:center;text-decoration:none}
                  .err{background:rgba(224,102,102,.12);border:1px solid rgba(224,102,102,.4);color:#f1b5b5;padding:12px 14px;
                    border-radius:12px;font-size:14px;margin-bottom:6px}
                  .badge{width:72px;height:72px;margin:6px auto 18px;border-radius:50%%;background:#c8a75e;display:grid;place-items:center}
                  small{display:block;margin-top:18px;color:#76756f;font-size:12px;line-height:1.5}
                </style>
                </head>
                <body><main class="card"><div class="brand">Urban<span>Shop</span><i>.</i></div>%s</main></body>
                </html>
                """.formatted(escape(title), content);
    }

    static String escape(String value) {
        return value == null ? "" : value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&#39;");
    }
}
