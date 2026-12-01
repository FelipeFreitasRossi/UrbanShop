package com.urbanshop.api.payments;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.urbanshop.api.config.AppProperties;
import com.urbanshop.api.orders.OrderDtos.OrderResponse;
import com.urbanshop.api.payments.PaymentService.CardRequest;
import com.urbanshop.api.payments.PaymentService.CardResult;
import com.urbanshop.api.payments.PaymentService.CheckoutResponse;
import com.urbanshop.api.payments.PaymentService.PaymentConfig;
import com.urbanshop.api.payments.PaymentService.PixResponse;

/**
 * POST /api/orders/{number}/payment/pix       gera o PIX (QR Code + copia e cola)
 * POST /api/orders/{number}/payment/checkout  link do Checkout Pro (cartão)
 * POST /api/orders/{number}/payment/sync      confere no Mercado Pago se já foi pago
 * POST /api/payments/webhook                  aviso do Mercado Pago (produção)
 * GET  /api/payments/return                   página de volta do Checkout Pro
 */
@RestController
public class PaymentController {

    private final PaymentService payments;
    private final String frontendUrl;

    public PaymentController(PaymentService payments, AppProperties properties) {
        this.payments = payments;
        this.frontendUrl = properties.frontendUrl() == null ? "" : properties.frontendUrl().replaceAll("/+$", "");
    }

    @PostMapping("/api/orders/{number}/payment/pix")
    public PixResponse pix(@AuthenticationPrincipal Jwt jwt, @PathVariable String number) {
        return payments.startPix(jwt.getSubject(), number);
    }

    @GetMapping("/api/payments/config")
    public PaymentConfig config() {
        return payments.config();
    }

    /** Cartão digitado dentro do app: recebe só o token (o número do cartão vai direto ao Mercado Pago). */
    @PostMapping("/api/orders/{number}/payment/card")
    public CardResult card(@AuthenticationPrincipal Jwt jwt, @PathVariable String number, @RequestBody CardRequest request) {
        return payments.payCard(jwt.getSubject(), number, request);
    }

    @PostMapping("/api/orders/{number}/payment/checkout")
    public CheckoutResponse checkout(@AuthenticationPrincipal Jwt jwt, @PathVariable String number) {
        return payments.startCheckout(jwt.getSubject(), number);
    }

    @PostMapping("/api/orders/{number}/payment/sync")
    public OrderResponse sync(@AuthenticationPrincipal Jwt jwt, @PathVariable String number) {
        return payments.sync(jwt.getSubject(), number);
    }

    @PostMapping("/api/payments/webhook")
    public ResponseEntity<Void> webhook(
            @RequestParam(name = "type", required = false) String type,
            @RequestParam(name = "data.id", required = false) String dataId,
            @RequestHeader(name = "x-signature", required = false) String signature,
            @RequestHeader(name = "x-request-id", required = false) String requestId) {
        try {
            payments.webhook(type, dataId, signature, requestId);
        } catch (RuntimeException ignored) {
            // Responde 200 mesmo assim; o app também confere o pagamento sozinho.
        }
        return ResponseEntity.ok().build();
    }

    @GetMapping("/api/payments/return")
    public ResponseEntity<String> backFromCheckout(
            @RequestParam(name = "order", required = false) String order,
            @RequestParam(name = "r", required = false) String result) {
        String number = order != null && order.matches("URB-[0-9]{6}-[A-Z0-9]{5}") ? order : null;
        return ResponseEntity.status(HttpStatus.OK)
                .contentType(MediaType.TEXT_HTML)
                .header("Content-Security-Policy",
                        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
                .header("Cache-Control", "no-store")
                .header("Referrer-Policy", "no-referrer")
                .body(PaymentReturnPage.render(number, result == null ? "" : result, frontendUrl));
    }
}
