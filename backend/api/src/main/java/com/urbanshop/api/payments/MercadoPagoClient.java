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
        this.accessToken = accessToken == null ? "" : accessToken.trim();
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(6));
        factory.setReadTimeout(Duration.ofSeconds(15));
        this.client = RestClient.builder()
                .baseUrl("https://api.mercadopago.com")
                .requestFactory(factory)
                .defaultHeader("Authorization", "Bearer " + this.accessToken)
                .build();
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
            return "Mercado Pago: Access Token inválido. Confira o MERCADOPAGO_ACCESS_TOKEN no .env da API.";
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
