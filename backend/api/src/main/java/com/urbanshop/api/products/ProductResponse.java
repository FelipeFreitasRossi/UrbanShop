package com.urbanshop.api.products;

import java.util.List;

/**
 * Produto como a vitrine (app Expo) recebe. Preços em reais (ex.: 189.9).
 * Os produtos são cadastrados pelo painel Python (backend/dashboard).
 */
public record ProductResponse(
        String id,
        String slug,
        String name,
        String description,
        String category,
        String subcategory,
        String gender,
        List<String> images,
        double price,
        Double promotionalPrice,
        List<String> sizes,
        List<Color> colors,
        int stock,
        String sku,
        String status,
        boolean featured,
        String createdAt) {

    public record Color(String name, String hex) {
    }
}
