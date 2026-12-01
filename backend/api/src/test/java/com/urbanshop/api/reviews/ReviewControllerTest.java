package com.urbanshop.api.reviews;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class ReviewControllerTest {

    @Test
    void nomeCurtoProtegePrivacidade() {
        assertEquals("Ana L.", ReviewController.shortName("Ana Souza Lima"));
        assertEquals("Bruno", ReviewController.shortName("Bruno"));
        assertEquals("Cliente", ReviewController.shortName("  "));
    }
}
