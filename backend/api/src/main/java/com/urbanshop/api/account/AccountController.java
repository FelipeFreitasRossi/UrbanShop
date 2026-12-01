package com.urbanshop.api.account;

import java.util.Map;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.urbanshop.api.account.AccountDtos.ChangePasswordRequest;
import com.urbanshop.api.account.AccountDtos.DeleteAccountRequest;
import com.urbanshop.api.account.AccountDtos.UpdateProfileRequest;
import com.urbanshop.api.auth.dto.AuthDtos.AddressRequest;
import com.urbanshop.api.auth.dto.AuthDtos.UserResponse;

import jakarta.validation.Valid;

/**
 * Minha conta (cliente logado):
 *
 * PUT    /api/me                          nome, celular e consentimentos
 * POST   /api/me/password                 troca a senha (sai dos outros aparelhos)
 * POST   /api/me/addresses                novo endereço
 * PUT    /api/me/addresses/{id}           edita
 * DELETE /api/me/addresses/{id}           remove
 * POST   /api/me/addresses/{id}/default   torna principal
 * POST   /api/me/logout-others            sai dos outros aparelhos
 * GET    /api/me/export                   baixa uma cópia dos dados (LGPD)
 * POST   /api/me/delete                   exclui a conta (LGPD)
 */
@RestController
@RequestMapping("/api/me")
public class AccountController {

    private final AccountService account;

    public AccountController(AccountService account) {
        this.account = account;
    }

    @PutMapping
    public UserResponse update(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody UpdateProfileRequest request) {
        return account.updateProfile(jwt.getSubject(), request);
    }

    @PostMapping("/password")
    public ResponseEntity<Void> password(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody ChangePasswordRequest request) {
        account.changePassword(jwt.getSubject(), jwt.getClaimAsString("sid"), request);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/logout-others")
    public ResponseEntity<Void> logoutOthers(@AuthenticationPrincipal Jwt jwt) {
        account.logoutOthers(jwt.getSubject(), jwt.getClaimAsString("sid"));
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/addresses")
    public UserResponse addAddress(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AddressRequest request) {
        return account.addAddress(jwt.getSubject(), request);
    }

    @PutMapping("/addresses/{id}")
    public UserResponse updateAddress(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
            @Valid @RequestBody AddressRequest request) {
        return account.updateAddress(jwt.getSubject(), id, request);
    }

    @DeleteMapping("/addresses/{id}")
    public UserResponse deleteAddress(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return account.deleteAddress(jwt.getSubject(), id);
    }

    @PostMapping("/addresses/{id}/default")
    public UserResponse makeDefault(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return account.makeDefault(jwt.getSubject(), id);
    }

    @GetMapping("/export")
    public ResponseEntity<Map<String, Object>> export(@AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"meus-dados-urbanshop.json\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(account.export(jwt.getSubject()));
    }

    @PostMapping("/delete")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody DeleteAccountRequest request) {
        account.delete(jwt.getSubject(), request);
        return ResponseEntity.noContent().build();
    }
}
