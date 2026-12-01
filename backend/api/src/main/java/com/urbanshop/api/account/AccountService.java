package com.urbanshop.api.account;

import java.time.Instant;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.urbanshop.api.account.AccountDtos.ChangePasswordRequest;
import com.urbanshop.api.account.AccountDtos.DeleteAccountRequest;
import com.urbanshop.api.account.AccountDtos.UpdateProfileRequest;
import com.urbanshop.api.addresses.Address;
import com.urbanshop.api.addresses.AddressRepository;
import com.urbanshop.api.auth.AuthService;
import com.urbanshop.api.auth.SessionService;
import com.urbanshop.api.auth.dto.AuthDtos.AddressRequest;
import com.urbanshop.api.auth.dto.AuthDtos.UserResponse;
import com.urbanshop.api.common.error.ApiException;
import com.urbanshop.api.common.security.CryptoService;
import com.urbanshop.api.common.validation.BrazilianDocuments;
import com.urbanshop.api.users.User;
import com.urbanshop.api.users.UserMapper;
import com.urbanshop.api.users.UserRepository;

/**
 * "Minha conta": dados pessoais, senha, endereços e os direitos da LGPD
 * (baixar uma cópia dos dados e excluir a conta).
 */
@Service
public class AccountService {

    private static final int MAX_ADDRESSES = 5;
    private static final List<String> OPEN_STATUSES = List.of("PAID", "PREPARING", "SHIPPED");

    private final UserRepository users;
    private final AddressRepository addresses;
    private final AuthService auth;
    private final SessionService sessions;
    private final PasswordEncoder passwordEncoder;
    private final CryptoService crypto;
    private final UserMapper mapper;
    private final MongoTemplate mongo;
    private final TransactionTemplate transaction;

    public AccountService(UserRepository users, AddressRepository addresses, AuthService auth, SessionService sessions,
            PasswordEncoder passwordEncoder, CryptoService crypto, UserMapper mapper, MongoTemplate mongo,
            PlatformTransactionManager transactionManager) {
        this.users = users;
        this.addresses = addresses;
        this.auth = auth;
        this.sessions = sessions;
        this.passwordEncoder = passwordEncoder;
        this.crypto = crypto;
        this.mapper = mapper;
        this.mongo = mongo;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    // ------------------------------------------------------------------ dados

    public UserResponse updateProfile(String userId, UpdateProfileRequest request) {
        User user = load(userId);
        Instant now = Instant.now();
        user.setName(request.name().trim().replaceAll("\\s+", " "));
        user.setPhone(BrazilianDocuments.onlyDigits(request.phone()));
        User.Consents c = user.getConsents();
        boolean marketing = request.marketing() != null ? request.marketing() : c != null && c.marketing();
        boolean birthday = request.birthdayCampaigns() != null ? request.birthdayCampaigns()
                : c != null && c.birthdayCampaigns();
        if (user.getBirthDate() == null) {
            birthday = false;
        }
        user.setConsents(new User.Consents(
                c == null ? now : c.termsAcceptedAt(),
                marketing,
                c != null && c.marketing() == marketing ? c.marketingUpdatedAt() : now,
                birthday,
                c != null && c.birthdayCampaigns() == birthday ? c.birthdayCampaignsUpdatedAt() : now));
        user.setUpdatedAt(now);
        users.save(user);
        return response(user);
    }

    public void changePassword(String userId, String currentSessionId, ChangePasswordRequest request) {
        User user = load(userId);
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Confira os campos destacados.",
                    Map.of("currentPassword", "Senha atual incorreta."));
        }
        if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Confira os campos destacados.",
                    Map.of("newPassword", "A nova senha precisa ser diferente da atual."));
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.setUpdatedAt(Instant.now());
        users.save(user);
        // Sai dos outros aparelhos; este continua conectado.
        sessions.revokeAll(userId, currentSessionId);
    }

    public void logoutOthers(String userId, String currentSessionId) {
        load(userId);
        sessions.revokeAll(userId, currentSessionId);
    }

    // ------------------------------------------------------------------ endereços

    public UserResponse addAddress(String userId, AddressRequest request) {
        load(userId);
        List<Address> list = addresses.findByUserIdOrderByCreatedAtAsc(userId);
        if (list.size() >= MAX_ADDRESSES) {
            throw ApiException.badRequest("Você pode salvar até " + MAX_ADDRESSES + " endereços.");
        }
        boolean verified = auth.verifyZipCode(request);
        Address address = AuthService.toAddress(request, userId, verified, Instant.now());
        boolean makeDefault = list.isEmpty() || Boolean.TRUE.equals(request.isDefault());
        address.setDefault(makeDefault);
        if (makeDefault) {
            clearDefault(list);
        }
        addresses.save(address);
        return response(load(userId));
    }

    public UserResponse updateAddress(String userId, String addressId, AddressRequest request) {
        List<Address> list = addresses.findByUserIdOrderByCreatedAtAsc(userId);
        Address current = find(list, addressId);
        boolean verified = auth.verifyZipCode(request);
        Address updated = AuthService.toAddress(request, userId, verified, Instant.now());
        updated.setId(current.getId());
        updated.setCreatedAt(current.getCreatedAt());
        boolean makeDefault = current.isDefault() || Boolean.TRUE.equals(request.isDefault());
        if (makeDefault && !current.isDefault()) {
            clearDefault(list);
        }
        updated.setDefault(makeDefault);
        addresses.save(updated);
        return response(load(userId));
    }

    public UserResponse deleteAddress(String userId, String addressId) {
        List<Address> list = addresses.findByUserIdOrderByCreatedAtAsc(userId);
        Address current = find(list, addressId);
        if (list.size() == 1) {
            throw ApiException.badRequest("Mantenha pelo menos um endereço de entrega.");
        }
        addresses.delete(current);
        if (current.isDefault()) {
            list.stream().filter(a -> !a.getId().equals(current.getId())).findFirst().ifPresent(a -> {
                a.setDefault(true);
                a.setUpdatedAt(Instant.now());
                addresses.save(a);
            });
        }
        return response(load(userId));
    }

    public UserResponse makeDefault(String userId, String addressId) {
        List<Address> list = addresses.findByUserIdOrderByCreatedAtAsc(userId);
        Address chosen = find(list, addressId);
        clearDefault(list);
        chosen.setDefault(true);
        chosen.setUpdatedAt(Instant.now());
        addresses.save(chosen);
        return response(load(userId));
    }

    private void clearDefault(List<Address> list) {
        for (Address a : list) {
            if (a.isDefault()) {
                a.setDefault(false);
                a.setUpdatedAt(Instant.now());
                addresses.save(a);
            }
        }
    }

    private static Address find(List<Address> list, String addressId) {
        return list.stream().filter(a -> a.getId().equals(addressId)).findFirst()
                .orElseThrow(() -> ApiException.notFound("Endereço não encontrado."));
    }

    // ------------------------------------------------------------------ LGPD

    /** Cópia de todos os dados pessoais do cliente (direito de acesso e portabilidade). */
    public Map<String, Object> export(String userId) {
        User user = load(userId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("geradoEm", Instant.now().toString());
        out.put("aviso", "Cópia dos seus dados pessoais guardados pela UrbanShop (LGPD, art. 18).");

        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("nome", user.getName());
        profile.put("email", user.getEmail());
        profile.put("celular", user.getPhone());
        profile.put("cpf", user.getCpfEncrypted() == null ? null : crypto.decrypt(user.getCpfEncrypted()));
        profile.put("dataNascimento", user.getBirthDate() == null ? null : user.getBirthDate().toString());
        profile.put("emailConfirmado", user.isEmailVerified());
        profile.put("contaCriadaEm", str(user.getCreatedAt()));
        profile.put("ultimoLogin", str(user.getLastLoginAt()));
        if (user.getConsents() != null) {
            User.Consents c = user.getConsents();
            profile.put("consentimentos", Map.of(
                    "termosAceitosEm", str(c.termsAcceptedAt()),
                    "novidadesPorEmail", c.marketing(),
                    "campanhasDeAniversario", c.birthdayCampaigns()));
        }
        out.put("perfil", profile);
        out.put("enderecos", addresses.findByUserIdOrderByCreatedAtAsc(userId).stream()
                .map(UserMapper::toAddressResponse).toList());
        out.put("pedidos", clean(mongo.find(new Query(Criteria.where("userId").is(userId)), Document.class, "orders"),
                "requestId", "seenByStore", "salesCounted", "userId"));
        out.put("urbanClub", Map.of(
                "cartao", clean(mongo.find(new Query(Criteria.where("userId").is(userId)), Document.class,
                        "loyalty_cards"), "userId", "version"),
                "extrato", clean(mongo.find(new Query(Criteria.where("userId").is(userId)), Document.class,
                        "loyalty_transactions"), "userId"),
                "resgates", clean(mongo.find(new Query(Criteria.where("userId").is(userId)), Document.class,
                        "loyalty_redemptions"), "userId")));
        out.put("newsletter", clean(mongo.find(new Query(Criteria.where("email").is(user.getEmail())), Document.class,
                "newsletter"), "_class"));
        out.put("favoritosESacola", clean(mongo.find(new Query(Criteria.where("_id").is(userId)), Document.class,
                "user_state")));
        out.put("avaliacoes", clean(mongo.find(new Query(Criteria.where("userId").is(userId)), Document.class,
                "reviews"), "userId"));
        out.put("sessoes", clean(mongo.find(new Query(Criteria.where("userId").is(userId)), Document.class, "sessions"),
                "tokenHash", "previousHashes", "userId"));
        return out;
    }

    /**
     * Exclui a conta (direito de eliminação). Os pedidos ficam guardados sem os dados pessoais,
     * porque a loja é obrigada a manter os registros de venda (obrigações fiscais).
     */
    public void delete(String userId, DeleteAccountRequest request) {
        User user = load(userId);
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Confira os campos destacados.",
                    Map.of("password", "Senha incorreta."));
        }
        boolean openOrders = mongo.exists(new Query(Criteria.where("userId").is(userId).and("status").in(OPEN_STATUSES)),
                "orders");
        if (openOrders) {
            throw ApiException.badRequest(
                    "Você tem pedidos em andamento. Assim que forem entregues, você pode excluir a conta.");
        }
        String email = user.getEmail();
        transaction.executeWithoutResult(status -> {
            Date now = new Date();
            String anon = "removido-" + userId + "@anonimo.invalid";
            mongo.updateMulti(new Query(Criteria.where("userId").is(userId)),
                    new Update().set("customer", new Document("name", "Cliente removido").append("email", null))
                            .set("shippingAddress.street", null).set("shippingAddress.number", null)
                            .set("shippingAddress.complement", null).set("shippingAddress.label", null)
                            .set("anonymizedAt", now),
                    "orders");
            mongo.remove(new Query(Criteria.where("userId").is(userId)), "addresses");
            mongo.remove(new Query(Criteria.where("userId").is(userId)), "loyalty_cards");
            mongo.remove(new Query(Criteria.where("userId").is(userId)), "loyalty_transactions");
            mongo.remove(new Query(Criteria.where("userId").is(userId)), "loyalty_redemptions");
            mongo.remove(new Query(Criteria.where("userId").is(userId)), "auth_tokens");
            mongo.updateMulti(new Query(Criteria.where("userId").is(userId)), new Update().set("active", false),
                    "coupons");
            mongo.remove(new Query(Criteria.where("email").is(email)), "newsletter");
            mongo.remove(new Query(Criteria.where("_id").is(userId)), "user_state");
            mongo.updateMulti(new Query(Criteria.where("userId").is(userId)),
                    new Update().set("authorName", "Cliente").set("userId", null), "reviews");

            user.setName("Cliente removido");
            user.setEmail(anon);
            user.setPhone(null);
            user.setCpfEncrypted(null);
            user.setCpfFingerprint(null);
            user.setBirthDate(null);
            user.setPasswordHash(passwordEncoder.encode(crypto.newUrlToken()));
            user.setEmailVerified(false);
            user.setActive(false);
            user.setConsents(null);
            user.setUpdatedAt(Instant.now());
            users.save(user);
        });
        sessions.revokeAll(userId, null);
    }

    // ------------------------------------------------------------------ apoio

    private User load(String userId) {
        return users.findById(userId).filter(User::isActive)
                .orElseThrow(() -> ApiException.unauthorized("Sessão inválida. Entre novamente."));
    }

    private UserResponse response(User user) {
        return mapper.toResponse(user, addresses.findByUserIdOrderByCreatedAtAsc(user.getId()));
    }

    private static List<Document> clean(List<Document> docs, String... drop) {
        for (Document d : docs) {
            for (String key : drop) {
                d.remove(key);
            }
            if (d.get("_id") != null) {
                d.put("_id", String.valueOf(d.get("_id")));
            }
            d.remove("_class");
        }
        return docs;
    }

    private static String str(Instant value) {
        return value == null ? null : value.toString();
    }
}
