package com.urbanshop.api.account;

import com.urbanshop.api.auth.dto.AuthDtos;
import com.urbanshop.api.common.validation.Phone;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Contratos da área "Minha conta". */
public final class AccountDtos {

    private AccountDtos() {
    }

    public record UpdateProfileRequest(
            @NotBlank(message = "Informe seu nome completo.")
            @Size(max = 120, message = "Nome muito longo.")
            @Pattern(regexp = "^\\s*\\S{2,}(\\s+\\S{2,})+\\s*$", message = "Informe nome e sobrenome.")
            String name,
            @NotBlank(message = "Informe seu celular.") @Phone String phone,
            Boolean marketing,
            Boolean birthdayCampaigns) {
    }

    public record ChangePasswordRequest(
            @NotBlank(message = "Informe a senha atual.") @Size(max = 72) String currentPassword,
            @NotBlank(message = "Crie uma senha.")
            @Pattern(regexp = AuthDtos.STRONG_PASSWORD, message = AuthDtos.STRONG_PASSWORD_MESSAGE)
            String newPassword) {
    }

    public record DeleteAccountRequest(
            @NotBlank(message = "Informe sua senha.") @Size(max = 72) String password,
            @NotBlank(message = "Digite EXCLUIR para confirmar.")
            @Pattern(regexp = "^EXCLUIR$", message = "Digite EXCLUIR (em maiúsculas) para confirmar.")
            String confirmation) {
    }
}
