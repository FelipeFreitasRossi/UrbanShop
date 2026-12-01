package com.urbanshop.api.payments;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import com.urbanshop.api.common.error.ApiException;

/**
 * Chamadas à API do Mercado Pago. O Access Token fica só no servidor (.env),
 * nunca no app.
 */
@Component
public class MercadoPagoClient {

    private static final Logger log = LoggerFactory.getLogger(MercadoPagoClient.class);
    private static final ParameterizedTypeReference<Map<String, Object>> JSON = new ParameterizedTypeReference<>() {
    };

    private final RestClient client;
    private final String accessToken;

    public MercadoPagoClient(@Value("${app.mercadopago.access-token:}") String accessToken) {
        this.accessToken = normalize(accessToken);
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(6));
        factory.setReadTimeout(Duration.ofSeconds(15));
        this.client = RestClient.builder()
                .baseUrl("https://api.mercadopago.com")
                .requestFactory(factory)
                .defaultHeader("Authorization", "Bearer " + this.accessToken)
                .build();
    }

    /** Aceita o token colado com aspas, espaços ou "Bearer " na frente. */
    static String normalize(String raw) {
        String token = raw == null ? "" : raw.trim();
        if (token.length() >= 2 && (token.startsWith("\"") && token.endsWith("\"")
                || token.startsWith("'") && token.endsWith("'"))) {
            token = token.substring(1, token.length() - 1).trim();
        }
        if (token.regionMatches(true, 0, "Bearer ", 0, 7)) {
            token = token.substring(7).trim();
        }
        return token;
    }

    /** Public Key (formato TEST-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx) colada no lugar do Access Token. */
    boolean looksLikePublicKey() {
        return accessToken.matches("(?i)(TEST|APP_USR)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    }

    /**
     * Ao iniciar a API, confere o token no Mercado Pago e mostra o resultado no console
     * (sem nunca escrever o token). Roda em segundo plano para não atrasar a inicialização.
     */
    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    public void checkOnStartup() {
        if (!configured()) {
            log.info("Mercado Pago: MERCADOPAGO_ACCESS_TOKEN não definido (pagamento online desligado).");
            return;
        }
        if (looksLikePublicKey()) {
            log.warn("Mercado Pago: o valor do MERCADOPAGO_ACCESS_TOKEN parece ser a PUBLIC KEY. "
                    + "Copie o campo \"Access Token\" (é bem mais longo).");
            return;
        }
        Thread.ofVirtual().start(() -> {
            try {
                Map<String, Object> me = client.get().uri("/users/me").retrieve().body(JSON);
                log.info("Mercado Pago conectado: conta {} ({}).", me == null ? "?" : me.get("nickname"),
                        testMode() ? "credenciais de teste" : "PRODUÇÃO");
            } catch (RestClientResponseException e) {
                log.warn("Mercado Pago recusou o Access Token ({}). Confira o MERCADOPAGO_ACCESS_TOKEN no .env "
                        + "(sem aspas e sem espaços) e reinicie a API.", e.getStatusCode().value());
            } catch (RestClientException e) {
                log.warn("Não foi possível falar com o Mercado Pago ao iniciar: {}", e.getMessage());
            }
        });
    }

    public boolean configured() {
        return !accessToken.isBlank();
    }

    /** Credenciais de teste começam com TEST-. */
    public boolean testMode() {
        return accessToken.startsWith("TEST-");
    }

    public Map<String, Object> createPayment(Map<String, Object> body, String idempotencyKey) {
        return call(() -> client.post().uri("/v1/payments")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Idempotency-Key", idempotencyKey)
                .body(body)
                .retrieve()
                .body(JSON));
    }

    public Map<String, Object> createPreference(Map<String, Object> body) {
        return call(() -> client.post().uri("/checkout/preferences")
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(JSON));
    }

    public Map<String, Object> getPayment(String id) {
        return call(() -> client.get().uri("/v1/payments/{id}", id).retrieve().body(JSON));
    }

    /** Pagamentos ligados ao pedido (external_reference = número do pedido), mais recentes primeiro. */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> searchByReference(String externalReference) {
        Map<String, Object> body = call(() -> client.get()
                .uri(b -> b.path("/v1/payments/search")
                        .queryParam("external_reference", externalReference)
                        .queryParam("sort", "date_created")
                        .queryParam("criteria", "desc")
                        .queryParam("limit", 20)
                        .build())
                .retrieve()
                .body(JSON));
        Object results = body == null ? null : body.get("results");
        return results instanceof List<?> list ? (List<Map<String, Object>>) list : List.of();
    }

    private Map<String, Object> call(java.util.function.Supplier<Map<String, Object>> request) {
        if (!configured()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    "O pagamento online ainda não foi configurado pela loja.");
        }
        if (looksLikePublicKey()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Mercado Pago: foi colada a Public Key no lugar do Access Token. Copie o campo \"Access Token\" "
                            + "no painel do Mercado Pago e cole no .env da API.");
        }
        try {
            return request.get();
        } catch (RestClientResponseException e) {
            String body = e.getResponseBodyAsString();
            log.warn("Mercado Pago respondeu {}: {}", e.getStatusCode(), body);
            throw new ApiException(HttpStatus.BAD_GATEWAY, explain(e.getStatusCode().value(), body));
        } catch (RestClientException e) {
            log.warn("Mercado Pago indisponível: {}", e.getMessage());
            throw new ApiException(HttpStatus.BAD_GATEWAY,
                    "Não foi possível falar com o Mercado Pago agora. Tente de novo.");
        }
    }

    /** Traduz os erros mais comuns do Mercado Pago para algo que dá para resolver. */
    static String explain(int status, String body) {
        String text = body == null ? "" : body.toLowerCase(java.util.Locale.ROOT);
        if (status == 401 || text.contains("invalid access token") || text.contains("unauthorized")) {
            return "Mercado Pago: Access Token inválido. No painel do Mercado Pago, copie o campo \"Access Token\" "
                    + "(não a Public Key) e cole no .env da API sem aspas; depois reinicie a API.";
        }
        if (text.contains("key enabled for qr") || text.contains("13253")) {
            return "Mercado Pago: a conta da loja não tem chave PIX cadastrada. Cadastre uma chave PIX na conta Mercado Pago (ou use um vendedor de teste) e tente de novo.";
        }
        if (text.contains("payer email forbidden") || text.contains("invalid users involved")
                || text.contains("invalid_users_involved") || text.contains("collector and payer")) {
            return "Mercado Pago: o comprador não pode usar o mesmo e-mail da conta Mercado Pago da loja. Teste com outra conta de cliente.";
        }
        if (text.contains("financial identity") || text.contains("without key")) {
            return "Mercado Pago: a conta da loja ainda não está habilitada para PIX. Verifique a conta no Mercado Pago.";
        }
        if (text.contains("date_of_expiration")) {
            return "Mercado Pago: data de expiração do PIX recusada. Confira o relógio do computador.";
        }
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"message\"\\s*:\\s*\"([^\"]{1,160})\"").matcher(body == null ? "" : body);
        return m.find() ? "Mercado Pago recusou: " + m.group(1) : "O Mercado Pago recusou a solicitação. Tente de novo em instantes.";
    }
}
