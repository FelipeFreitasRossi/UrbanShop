package com.urbanshop.api.shipping;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.urbanshop.api.addresses.ViaCepClient;
import com.urbanshop.api.common.error.ApiException;

/** GET /api/shipping/quote?cep=01001000&subtotal=189.90 — prazo e valor do frete (página do produto e sacola). */
@RestController
@RequestMapping("/api/shipping")
public class ShippingController {

    public record QuoteResponse(String cep, String city, String state, double price, boolean free, double freeFrom,
            int minDays, int maxDays, String deliveryText) {
    }

    private final ShippingService shipping;
    private final ViaCepClient viaCep;

    public ShippingController(ShippingService shipping, ViaCepClient viaCep) {
        this.shipping = shipping;
        this.viaCep = viaCep;
    }

    @GetMapping("/quote")
    public ResponseEntity<QuoteResponse> quote(@RequestParam String cep,
            @RequestParam(required = false, defaultValue = "0") double subtotal) {
        String digits = cep == null ? "" : cep.replaceAll("\\D", "");
        if (digits.length() != 8) {
            throw ApiException.badRequest("Digite um CEP com 8 números.");
        }
        ViaCepClient.Result place = viaCep.lookup(digits);
        if (place.status() == ViaCepClient.Status.NOT_FOUND) {
            throw ApiException.badRequest("CEP não encontrado.");
        }
        if (place.status() == ViaCepClient.Status.UNAVAILABLE) {
            throw new ApiException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
                    "Não foi possível consultar o CEP agora. Tente de novo.");
        }
        long subtotalCents = Math.max(0, Math.round(Math.min(subtotal, 100_000) * 100));
        ShippingService.Quote q = shipping.quote(place.state(), Math.max(subtotalCents, 1));
        return ResponseEntity.ok(new QuoteResponse(digits.substring(0, 5) + "-" + digits.substring(5), place.city(),
                place.state(), q.priceCents() / 100.0, q.free(), q.freeFromCents() / 100.0, q.minDays(), q.maxDays(),
                q.deliveryText()));
    }
}
