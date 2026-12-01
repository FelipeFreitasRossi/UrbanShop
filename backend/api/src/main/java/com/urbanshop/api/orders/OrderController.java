package com.urbanshop.api.orders;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.urbanshop.api.orders.OrderDtos.CreateOrderRequest;
import com.urbanshop.api.orders.OrderDtos.OrderResponse;
import com.urbanshop.api.orders.OrderDtos.OrderSummary;
import com.urbanshop.api.orders.OrderDtos.QuoteRequest;
import com.urbanshop.api.orders.OrderDtos.QuoteResponse;

import jakarta.validation.Valid;

/** Pedidos do cliente logado. Todas as rotas exigem login. */
@RestController
@RequestMapping("/api/orders")
public class OrderController {

    private final OrderService orders;

    public OrderController(OrderService orders) {
        this.orders = orders;
    }

    /** Confere preços, frete e estoque antes de fechar o pedido. */
    @PostMapping("/quote")
    public QuoteResponse quote(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody QuoteRequest request) {
        return orders.quote(jwt == null ? null : jwt.getSubject(), request);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public OrderResponse create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody CreateOrderRequest request) {
        return orders.create(jwt.getSubject(), request);
    }

    @GetMapping
    public List<OrderSummary> list(@AuthenticationPrincipal Jwt jwt) {
        return orders.list(jwt.getSubject());
    }

    @GetMapping("/{number}")
    public OrderResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable String number) {
        return orders.get(jwt.getSubject(), number);
    }
}
