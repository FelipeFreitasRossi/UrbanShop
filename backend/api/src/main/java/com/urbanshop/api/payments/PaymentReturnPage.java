package com.urbanshop.api.payments;

import java.net.URI;

/** Página exibida quando o cliente volta do Checkout Pro do Mercado Pago. */
final class PaymentReturnPage {

    private PaymentReturnPage() {
    }

    static String render(String number, String result, String frontendUrl) {
        boolean ok = "ok".equals(result);
        boolean pending = "pendente".equals(result);
        String title = ok ? "Pagamento enviado!" : pending ? "Pagamento em análise" : "Pagamento não concluído";
        String text = ok
                ? "Volte para o app: assim que o Mercado Pago aprovar, seu pedido muda para \"Pagamento confirmado\" sozinho."
                : pending
                        ? "O Mercado Pago está analisando o pagamento. Você acompanha a situação pelo app."
                        : "O pagamento não foi aprovado. Volte para o app e tente de novo com PIX ou outro cartão.";
        String route = number == null ? "pedidos" : "pedido/" + number;
        String app = appLink(frontendUrl, route);
        String site = frontendUrl + "/" + route;
        String color = ok ? "#c8a75e" : pending ? "#d9a43b" : "#e06666";
        String icon = ok ? "<path d='m5 12.5 4.5 4.5L19 7.5'/>" : pending
                ? "<path d='M12 7v5l3 2'/>" : "<path d='M12 7v6'/><path d='M12 17h.01'/>";

        return """
                <!doctype html>
                <html lang="pt-BR"><head><meta charset="utf-8">
                <meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
                <title>%s · UrbanShop</title>
                <style>
                  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#000;
                  color:#f4f3ef;font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
                  .card{width:min(440px,100%%);background:#0f0f0f;border:1px solid #2a2a2a;border-radius:20px;padding:36px 28px;text-align:center}
                  .brand{font-size:22px;font-weight:900}.brand span{font-weight:300}.brand i{color:#c8a75e;font-style:normal}
                  .badge{width:76px;height:76px;margin:30px auto 20px;border-radius:50%%;display:grid;place-items:center;background:%s}
                  h1{margin:0 0 10px;font-size:26px}p{margin:0 0 28px;color:#bdbcb8;line-height:1.6}
                  .num{display:inline-block;margin:-12px 0 24px;padding:8px 14px;border:1px solid rgba(200,167,94,.4);border-radius:10px;font-weight:700}
                  a.btn{display:block;padding:15px 20px;border-radius:999px;text-decoration:none;font-weight:700;margin-top:10px}
                  a.gold{background:#c8a75e;color:#000}a.line{border:1px solid #3a3a3a;color:#f4f3ef}
                </style></head>
                <body><main class="card">
                  <div class="brand">Urban<span>Shop</span><i>.</i></div>
                  <div class="badge"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">%s</svg></div>
                  <h1>%s</h1><p>%s</p>%s
                  <a class="btn gold" href="%s">Voltar para o app</a>
                  <a class="btn line" href="%s">Continuar no navegador</a>
                </main></body></html>
                """.formatted(title, color, icon, title, text,
                number == null ? "" : "<div class=\"num\">Pedido " + number + "</div>",
                escape(app), escape(site));
    }

    private static String appLink(String frontendUrl, String route) {
        try {
            URI uri = URI.create(frontendUrl);
            if (uri.getPort() == 8081 && uri.getHost() != null) {
                return "exp://" + uri.getHost() + ":8081/--/" + route;
            }
        } catch (IllegalArgumentException ignored) {
            // usa o esquema do app
        }
        return "urbanshop://" + route;
    }

    private static String escape(String value) {
        return value.replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
