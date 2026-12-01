package com.urbanshop.api.orders;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;

/** Ações comuns quando um pedido é cancelado (ex.: devolver o cupom usado). */
final class OrderHooks {

    private OrderHooks() {
    }

    static void afterCancel(MongoTemplate mongo, Document order) {
        // Cupom usado no pedido volta a valer (inclusive os gerados por resgate do Urban Club).
        if (order.get("coupon") instanceof Document coupon && coupon.getString("code") != null) {
            mongo.updateFirst(new Query(Criteria.where("code").is(coupon.getString("code")).and("usedCount").gt(0)),
                    new Update().inc("usedCount", -1).pull("usedBy", order.getString("userId")), "coupons");
        }
    }
}
