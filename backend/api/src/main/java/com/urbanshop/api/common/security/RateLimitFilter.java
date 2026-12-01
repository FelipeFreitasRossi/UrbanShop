package com.urbanshop.api.common.security;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Limite de tentativas por IP.
 *
 * - Geral: no máximo 300 requisições por minuto por IP em toda a API (freia robôs que
 *   varrem endereços pela barra de URL ou tentam derrubar o servidor).
 * - Rotas sensíveis (login, cadastro, senha, pedidos): limites bem menores.
 *
 * Funciona em memória — suficiente para um servidor. Ao rodar várias instâncias
 * da API, trocar por um limitador compartilhado (ex.: Redis).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RateLimitFilter extends OncePerRequestFilter {

    private record Rule(int maxRequests, Duration window) {
    }

    private static final Map<String, Rule> RULES = Map.ofEntries(
            Map.entry("/api/auth/login", new Rule(10, Duration.ofMinutes(5))),
            Map.entry("/api/auth/register", new Rule(5, Duration.ofMinutes(15))),
            Map.entry("/api/auth/forgot-password", new Rule(5, Duration.ofMinutes(15))),
            Map.entry("/api/auth/reset-password", new Rule(10, Duration.ofMinutes(15))),
            Map.entry("/api/auth/resend-verification", new Rule(5, Duration.ofMinutes(15))),
            Map.entry("/api/newsletter", new Rule(5, Duration.ofMinutes(15))),
            Map.entry("/api/orders", new Rule(10, Duration.ofMinutes(10))),
            Map.entry("/api/orders/quote", new Rule(60, Duration.ofMinutes(5))),
            Map.entry("/api/auth/refresh", new Rule(30, Duration.ofMinutes(5))),
            Map.entry("/api/auth/nova-senha", new Rule(10, Duration.ofMinutes(15))),
            Map.entry("/api/me/password", new Rule(5, Duration.ofMinutes(15))),
            Map.entry("/api/me/delete", new Rule(5, Duration.ofMinutes(15))));

    private static final Rule GLOBAL = new Rule(300, Duration.ofMinutes(1));
    /** Tentativas de pagamento com cartão (evita robôs testando cartões roubados). */
    private static final Rule CARD = new Rule(8, Duration.ofMinutes(15));
    /** Resgates do Urban Club. */
    private static final Rule REDEEM = new Rule(10, Duration.ofMinutes(10));

    private final Map<String, Deque<Instant>> hits = new ConcurrentHashMap<>();

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        String ip = request.getRemoteAddr();
        Instant now = Instant.now();

        Rule rule = GLOBAL;
        boolean blocked = !allow("*|" + ip, GLOBAL, now);
        if (!blocked && "POST".equalsIgnoreCase(request.getMethod()) && RULES.containsKey(path)) {
            rule = RULES.get(path);
            blocked = !allow(path + "|" + ip, rule, now);
        }
        if (!blocked && "POST".equalsIgnoreCase(request.getMethod()) && path.endsWith("/reviews")) {
            rule = REDEEM;
            blocked = !allow("review|" + ip, REDEEM, now);
        }
        if (!blocked && "POST".equalsIgnoreCase(request.getMethod()) && path.endsWith("/redeem")) {
            rule = REDEEM;
            blocked = !allow("redeem|" + ip, REDEEM, now);
        }
        if (!blocked && "POST".equalsIgnoreCase(request.getMethod()) && path.endsWith("/payment/card")) {
            rule = CARD;
            blocked = !allow("card|" + ip, CARD, now);
        }

        if (blocked) {
            response.setStatus(429);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            response.setHeader("Retry-After", String.valueOf(rule.window().toSeconds()));
            response.getWriter().write(
                    "{\"status\":429,\"message\":\"Muitas tentativas. Aguarde um pouco e tente novamente.\"}");
            return;
        }

        // Limpeza ocasional para a memória não crescer sem limite.
        if (hits.size() > 10_000) {
            Instant cutoff = now.minus(Duration.ofHours(1));
            hits.entrySet().removeIf(e -> {
                synchronized (e.getValue()) {
                    Instant last = e.getValue().peekLast();
                    return last == null || last.isBefore(cutoff);
                }
            });
        }
        chain.doFilter(request, response);
    }

    private boolean allow(String key, Rule rule, Instant now) {
        Deque<Instant> window = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (window) {
            while (!window.isEmpty() && window.peekFirst().isBefore(now.minus(rule.window()))) {
                window.pollFirst();
            }
            if (window.size() >= rule.maxRequests()) {
                return false;
            }
            window.addLast(now);
            return true;
        }
    }
}
