package com.urbanshop.api.products;

import java.util.List;

/** Página de resultados no formato que o app espera. */
public record PageResponse<T>(List<T> content, int page, int size, long totalElements, int totalPages) {
}
