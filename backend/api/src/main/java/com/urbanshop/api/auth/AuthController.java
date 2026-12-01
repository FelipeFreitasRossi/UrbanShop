package com.urbanshop.api.auth;

import java.time.Duration;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.urbanshop.api.auth.dto.AuthDtos.EmailRequest;
import com.urbanshop.api.auth.dto.AuthDtos.LoginRequest;
import com.urbanshop.api.auth.dto.AuthDtos.LoginResponse;
import com.urbanshop.api.auth.dto.AuthDtos.MessageResponse;
import com.urbanshop.api.auth.dto.AuthDtos.RefreshRequest;
import com.urbanshop.api.auth.dto.AuthDtos.RegisterRequest;
import com.urbanshop.api.auth.dto.AuthDtos.ResetPasswordRequest;
import com.urbanshop.api.auth.dto.AuthDtos.UserResponse;
import com.urbanshop.api.common.error.ApiException;

import jakarta.validation.Valid;

/**
 * Rotas de autenticação usadas pelo app:
 *
 * POST /api/auth/register             cadastro (envia e-mail de confirmação)
 * POST /api/auth/login                login → token de acesso (15 min) + refresh token
 * POST /api/auth/refresh              renova o acesso (refresh token troca a cada uso)
 * GET  /api/auth/me                   dados do cliente logado
 * POST /api/auth/logout               encerra a sessão
 * GET  /api/auth/verify-email         link do e-mail de confirmação
 * POST /api/auth/resend-verification  reenvia a confirmação
 * POST /api/auth/forgot-password      envia link de nova senha
 * POST /api/auth/reset-password       define a nova senha (pelo app)
 * GET/POST /api/auth/nova-senha       página de nova senha aberta pelo link do e-mail
 *
 * No navegador o refresh token fica num cookie HttpOnly (o JavaScript não lê); o app de
 * celular recebe no corpo e guarda no armazenamento seguro do aparelho.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    static final String COOKIE = "us_rt";
    /** O site envia este cabeçalho: só assim o refresh token vai por cookie (e o pedido passa pelo CORS). */
    static final String WEB_HEADER = "X-UrbanShop-Client";

    private final AuthService auth;
    private final SessionService sessions;
    private final boolean secureCookie;
    private final String sameSite;

    public AuthController(AuthService auth, SessionService sessions,
            @Value("${app.api-url:http://localhost:8080}") String apiUrl,
            @Value("${app.session.cookie-same-site:Lax}") String sameSite) {
        this.auth = auth;
        this.sessions = sessions;
        this.secureCookie = apiUrl != null && apiUrl.startsWith("https://");
        this.sameSite = "None".equalsIgnoreCase(sameSite) ? "None" : "Strict".equalsIgnoreCase(sameSite) ? "Strict" : "Lax";
    }

    @PostMapping("/register")
    public ResponseEntity<MessageResponse> register(@Valid @RequestBody RegisterRequest request) {
        auth.register(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(new MessageResponse("Conta criada. Enviamos um link para confirmar seu e-mail."));
    }

    @PostMapping("/login")
    public ResponseEntity<LoginResponse> login(@Valid @RequestBody LoginRequest request,
            @RequestHeader(value = WEB_HEADER, required = false) String client,
            @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String userAgent) {
        return respond(auth.login(request, userAgent), "web".equals(client));
    }

    @PostMapping("/refresh")
    public ResponseEntity<LoginResponse> refresh(@RequestBody(required = false) RefreshRequest body,
            @CookieValue(value = COOKIE, required = false) String cookie,
            @RequestHeader(value = WEB_HEADER, required = false) String client,
            @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String userAgent) {
        boolean web = "web".equals(client);
        String raw = web ? cookie : body == null ? null : body.refreshToken();
        try {
            return respond(auth.refresh(raw, userAgent), web);
        } catch (ApiException e) {
            if (web) {
                return ResponseEntity.status(e.getStatus()).header(HttpHeaders.SET_COOKIE, clearCookie().toString()).build();
            }
            throw e;
        }
    }

    private ResponseEntity<LoginResponse> respond(AuthService.Authenticated result, boolean web) {
        LoginResponse body = result.body();
        if (!web) {
            return ResponseEntity.ok(body);
        }
        ResponseCookie.ResponseCookieBuilder cookie = ResponseCookie.from(COOKIE, result.session().refreshToken())
                .httpOnly(true)
                .secure(secureCookie || "None".equals(sameSite))
                .sameSite(sameSite)
                .path("/api/auth");
        if (result.session().remember()) {
            cookie.maxAge(sessions.rememberTtl());
        }
        LoginResponse withoutRefresh = new LoginResponse(body.accessToken(), body.expiresIn(), body.user(), null,
                body.remember());
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cookie.build().toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store").body(withoutRefresh);
    }

    private ResponseCookie clearCookie() {
        return ResponseCookie.from(COOKIE, "").httpOnly(true).secure(secureCookie || "None".equals(sameSite))
                .sameSite(sameSite).path("/api/auth").maxAge(Duration.ZERO).build();
    }

    @GetMapping("/me")
    public UserResponse me(@AuthenticationPrincipal Jwt jwt) {
        return auth.me(jwt.getSubject());
    }

    /** Encerra a sessão: o refresh token e o token de acesso dela deixam de valer na hora. */
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@RequestBody(required = false) RefreshRequest body,
            @CookieValue(value = COOKIE, required = false) String cookie,
            @AuthenticationPrincipal Jwt jwt) {
        String raw = cookie != null ? cookie : body == null ? null : body.refreshToken();
        auth.logout(raw, jwt == null ? null : jwt.getClaimAsString("sid"));
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, clearCookie().toString()).build();
    }

    /** Aberto pelo link do e-mail: confirma e leva o cliente para a tela de login do app. */
    @GetMapping("/verify-email")
    public ResponseEntity<String> verifyEmail(@RequestParam(required = false) String token) {
        boolean ok = auth.verifyEmail(token);
        // Mostra uma página própria (não depende do servidor do Expo estar aberto).
        return ResponseEntity.status(ok ? HttpStatus.OK : HttpStatus.BAD_REQUEST)
                .contentType(MediaType.TEXT_HTML)
                .header("Content-Security-Policy",
                        "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
                .header("Cache-Control", "no-store")
                .header("Referrer-Policy", "no-referrer")
                .body(EmailConfirmedPage.render(ok, auth.frontendUrl()));
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<Void> resendVerification(@Valid @RequestBody EmailRequest request) {
        auth.resendVerification(request.email());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<Void> forgotPassword(@Valid @RequestBody EmailRequest request) {
        auth.forgotPassword(request.email());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/reset-password")
    public ResponseEntity<Void> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        auth.resetPassword(request.token(), request.password());
        return ResponseEntity.noContent().build();
    }

    // ------------------------------------------------ página de nova senha (link do e-mail)

    @GetMapping("/nova-senha")
    public ResponseEntity<String> resetPage(@RequestParam(required = false) String token) {
        if (token == null || token.isBlank() || token.length() > 200 || !auth.isResetTokenValid(token)) {
            return html(HttpStatus.BAD_REQUEST, ResetPasswordPage.invalid());
        }
        return html(HttpStatus.OK, ResetPasswordPage.form(token, null));
    }

    @PostMapping(value = "/nova-senha", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    public ResponseEntity<String> resetFromPage(@RequestParam(required = false) String token,
            @RequestParam(required = false) String password, @RequestParam(required = false) String confirm) {
        if (token == null || token.isBlank() || token.length() > 200 || !auth.isResetTokenValid(token)) {
            return html(HttpStatus.BAD_REQUEST, ResetPasswordPage.invalid());
        }
        if (password == null || !password.matches(com.urbanshop.api.auth.dto.AuthDtos.STRONG_PASSWORD)) {
            return html(HttpStatus.BAD_REQUEST,
                    ResetPasswordPage.form(token, com.urbanshop.api.auth.dto.AuthDtos.STRONG_PASSWORD_MESSAGE));
        }
        if (!password.equals(confirm)) {
            return html(HttpStatus.BAD_REQUEST, ResetPasswordPage.form(token, "As duas senhas não são iguais."));
        }
        try {
            auth.resetPassword(token, password);
        } catch (ApiException e) {
            return html(HttpStatus.BAD_REQUEST, ResetPasswordPage.invalid());
        }
        return html(HttpStatus.OK, ResetPasswordPage.done(auth.frontendUrl()));
    }

    private static ResponseEntity<String> html(HttpStatus status, String body) {
        return ResponseEntity.status(status)
                .contentType(MediaType.TEXT_HTML)
                .header("Content-Security-Policy",
                        "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
                .header("Cache-Control", "no-store")
                .header("Referrer-Policy", "no-referrer")
                .body(body);
    }
}
