package com.urbanshop.api.auth;

import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import com.mongodb.client.result.UpdateResult;
import com.urbanshop.api.common.error.ApiException;
import com.urbanshop.api.common.security.CryptoService;

/**
 * Sessões de login (refresh tokens).
 *
 * - O token de acesso (JWT) dura pouco (15 min) e carrega o id da sessão ("sid").
 * - O refresh token renova o acesso e TROCA a cada uso (rotação). Se um refresh token antigo
 *   for reaproveitado (sinal de roubo), a sessão inteira é encerrada.
 * - Sair, trocar a senha ou excluir a conta encerram as sessões na hora: o JWT de uma sessão
 *   encerrada deixa de ser aceito (conferido com cache de 20 s).
 * - Só o hash SHA-256 do refresh token fica no banco.
 */
@Service
public class SessionService {

    static final String SESSIONS = "sessions";
    private static final Logger log = LoggerFactory.getLogger(SessionService.class);
    private static final Duration CACHE_TTL = Duration.ofSeconds(20);
    /** Dois pedidos de renovação quase juntos (duas abas) não são tratados como roubo. */
    private static final Duration REUSE_GRACE = Duration.ofSeconds(30);

    public record Started(String sessionId, String refreshToken, boolean remember, Instant expiresAt) {
    }

    private record Cached(boolean active, Instant checkedAt) {
    }

    private final MongoTemplate mongo;
    private final CryptoService crypto;
    private final Duration rememberTtl;
    private final Duration shortTtl;
    private final Map<String, Cached> cache = new ConcurrentHashMap<>();

    public SessionService(MongoTemplate mongo, CryptoService crypto,
            @Value("${app.session.remember-days:30}") long rememberDays,
            @Value("${app.session.short-hours:12}") long shortHours) {
        this.mongo = mongo;
        this.crypto = crypto;
        this.rememberTtl = Duration.ofDays(Math.max(1, rememberDays));
        this.shortTtl = Duration.ofHours(Math.max(1, shortHours));
    }

    public Started start(String userId, boolean remember, String userAgent) {
        Instant now = Instant.now();
        Instant expires = now.plus(remember ? rememberTtl : shortTtl);
        String raw = crypto.newUrlToken();
        ObjectId id = new ObjectId();
        mongo.insert(new Document("_id", id)
                .append("userId", userId)
                .append("tokenHash", crypto.sha256(raw))
                .append("previousHashes", List.of())
                .append("remember", remember)
                .append("userAgent", trim(userAgent))
                .append("createdAt", Date.from(now))
                .append("lastUsedAt", Date.from(now))
                .append("rotatedAt", Date.from(now))
                .append("expiresAt", Date.from(expires))
                .append("revokedAt", null), SESSIONS);
        return new Started(id.toHexString(), raw, remember, expires);
    }

    /** Troca o refresh token por um novo. Devolve a sessão e o novo token. */
    public Started rotate(String rawRefresh, String userAgent) {
        if (rawRefresh == null || rawRefresh.isBlank() || rawRefresh.length() > 200) {
            throw ApiException.unauthorized("Sessão expirada. Entre novamente.");
        }
        String hash = crypto.sha256(rawRefresh);
        Instant now = Instant.now();
        Document session = mongo.findOne(new Query(Criteria.where("tokenHash").is(hash)), Document.class, SESSIONS);

        if (session == null) {
            Document reused = mongo.findOne(new Query(Criteria.where("previousHashes").is(hash)), Document.class,
                    SESSIONS);
            if (reused != null) {
                Date rotatedAt = reused.getDate("rotatedAt");
                boolean race = rotatedAt != null && rotatedAt.toInstant().plus(REUSE_GRACE).isAfter(now);
                if (!race) {
                    log.warn("Refresh token reutilizado: sessão {} encerrada por segurança.", reused.get("_id"));
                    revoke(reused.getObjectId("_id").toHexString());
                }
            }
            throw ApiException.unauthorized("Sessão expirada. Entre novamente.");
        }
        if (session.get("revokedAt") != null || session.getDate("expiresAt").toInstant().isBefore(now)) {
            throw ApiException.unauthorized("Sessão expirada. Entre novamente.");
        }

        String raw = crypto.newUrlToken();
        boolean remember = Boolean.TRUE.equals(session.get("remember"));
        // Sessão "lembrar de mim" estende o prazo a cada uso; a curta mantém o prazo original.
        Instant expires = remember ? now.plus(rememberTtl) : session.getDate("expiresAt").toInstant();
        UpdateResult result = mongo.updateFirst(
                new Query(Criteria.where("_id").is(session.getObjectId("_id")).and("tokenHash").is(hash)),
                new Update().set("tokenHash", crypto.sha256(raw))
                        .push("previousHashes").slice(-5).each(hash)
                        .set("lastUsedAt", Date.from(now))
                        .set("rotatedAt", Date.from(now))
                        .set("expiresAt", Date.from(expires))
                        .set("userAgent", trim(userAgent)),
                SESSIONS);
        if (result.getModifiedCount() == 0) {
            throw ApiException.unauthorized("Sessão expirada. Entre novamente.");
        }
        return new Started(session.getObjectId("_id").toHexString(), raw, remember, expires);
    }

    public String userIdOf(String sessionId) {
        Document s = find(sessionId);
        return s == null ? null : s.getString("userId");
    }

    /** Encerra a sessão do refresh token informado (botão "Sair"). */
    public void revokeByRefresh(String rawRefresh) {
        if (rawRefresh == null || rawRefresh.isBlank() || rawRefresh.length() > 200) {
            return;
        }
        Document s = mongo.findOne(new Query(Criteria.where("tokenHash").is(crypto.sha256(rawRefresh))),
                Document.class, SESSIONS);
        if (s != null) {
            revoke(s.getObjectId("_id").toHexString());
        }
    }

    public void revoke(String sessionId) {
        if (!ObjectId.isValid(sessionId)) {
            return;
        }
        mongo.updateFirst(new Query(Criteria.where("_id").is(new ObjectId(sessionId))),
                new Update().set("revokedAt", new Date()), SESSIONS);
        cache.put(sessionId, new Cached(false, Instant.now()));
    }

    /** Encerra todas as sessões do cliente (menos a atual, se informada). */
    public void revokeAll(String userId, String exceptSessionId) {
        Criteria where = Criteria.where("userId").is(userId).and("revokedAt").is(null);
        if (exceptSessionId != null && ObjectId.isValid(exceptSessionId)) {
            where = where.and("_id").ne(new ObjectId(exceptSessionId));
        }
        List<Document> open = mongo.find(new Query(where), Document.class, SESSIONS);
        mongo.updateMulti(new Query(where), new Update().set("revokedAt", new Date()), SESSIONS);
        open.forEach(s -> cache.put(s.getObjectId("_id").toHexString(), new Cached(false, Instant.now())));
    }

    /** Usado na validação de cada JWT: a sessão ainda vale? */
    public boolean isActive(String sessionId) {
        Instant now = Instant.now();
        Cached cached = cache.get(sessionId);
        if (cached != null && cached.checkedAt().plus(CACHE_TTL).isAfter(now)) {
            return cached.active();
        }
        Document s = find(sessionId);
        boolean active = s != null && s.get("revokedAt") == null
                && s.getDate("expiresAt") != null && s.getDate("expiresAt").toInstant().isAfter(now);
        if (cache.size() > 50_000) {
            cache.clear();
        }
        cache.put(sessionId, new Cached(active, now));
        return active;
    }

    public Duration rememberTtl() {
        return rememberTtl;
    }

    private Document find(String sessionId) {
        if (sessionId == null || !ObjectId.isValid(sessionId)) {
            return null;
        }
        return mongo.findOne(new Query(Criteria.where("_id").is(new ObjectId(sessionId))), Document.class, SESSIONS);
    }

    private static String trim(String value) {
        return value == null ? null : value.length() > 200 ? value.substring(0, 200) : value;
    }
}
