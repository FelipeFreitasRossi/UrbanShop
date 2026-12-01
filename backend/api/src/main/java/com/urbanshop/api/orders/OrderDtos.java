package com.urbanshop.api.orders;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

/** Contratos de pedido entre o app e a API. Valores em reais (ex.: 189.9). */
public final class OrderDtos {

    private OrderDtos() {
    }

    public record ItemRequest(
            @NotBlank(message = "Produto inválido.") @Size(max = 40) String productId,
            @Size(max = 10) String size,
            @Size(max = 30) String color,
            @Min(value = 1, message = "Quantidade mínima é 1.") @Max(value = 10, message = "Máximo de 10 unidades por item.") int quantity) {
    }

    public record CreateOrderRequest(
            @NotEmpty(message = "Sua sacola está vazia.") @Size(max = 20, message = "Máximo de 20 itens por pedido.") List<@Valid ItemRequest> items,
            @Size(max = 40) String addressId,
            @Size(max = 300, message = "Observação muito longa.") String notes,
            @Size(max = 30) String couponCode,
            /** Gerado pelo app para não criar o mesmo pedido duas vezes se a internet cair. */
            @Size(max = 64) String requestId) {
    }

    public record QuoteRequest(
            @NotEmpty(message = "Sua sacola está vazia.") @Size(max = 20) List<@Valid ItemRequest> items,
            /** Endereço para calcular o frete (sem ele, usa o principal). */
            @Size(max = 40) String addressId,
            @Size(max = 30) String couponCode) {
    }

    public record QuoteItem(
            String productId,
            String name,
            String image,
            String size,
            String color,
            int quantity,
            double unitPrice,
            double total,
            int available,
            String problem) {
    }

    public record QuoteResponse(
            List<QuoteItem> items,
            double subtotal,
            double discount,
            double shipping,
            double total,
            double freeShippingFrom,
            boolean canCheckout,
            String couponCode,
            String couponLabel,
            /** Motivo de o cupom não valer (o pedido ainda pode ser feito sem ele). */
            String couponError,
            /** false quando o cliente ainda não tem endereço: o frete é uma estimativa. */
            boolean shippingKnown,
            int minDays,
            int maxDays,
            String deliveryText) {
    }

    public record OrderItem(
            String productId,
            String slug,
            String name,
            String image,
            String size,
            String color,
            int quantity,
            double unitPrice,
            double total) {
    }

    public record AddressSnapshot(
            String label,
            String zipCode,
            String street,
            String number,
            String complement,
            String neighborhood,
            String city,
            String state) {
    }

    public record StatusEvent(String status, String at, String note) {
    }

    public record Tracking(String carrier, String code, String url) {
    }

    public record OrderResponse(
            String number,
            String status,
            String createdAt,
            String updatedAt,
            List<OrderItem> items,
            double subtotal,
            double discount,
            String couponCode,
            double shipping,
            String deliveryText,
            double total,
            String paymentMethod,
            /** PENDING ou CONFIRMED. */
            String paymentStatus,
            /** pix, credit_card... (quando pago pelo Mercado Pago). */
            String paidWith,
            AddressSnapshot address,
            List<StatusEvent> history,
            Tracking tracking,
            String notes) {
    }

    public record OrderSummary(
            String number,
            String status,
            String createdAt,
            int itemCount,
            double total,
            String coverImage) {
    }
}
